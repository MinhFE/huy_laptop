import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authDatabase } from "./auth-database";
import { AdvisorService } from "../src/advisor/service";
import { summarizeNeeds } from "../src/advisor/conversation";
import { needs, parameters, seedRankingFixture } from "./ranking-fixture";

test("review regression: failed or processing edits cannot resurrect the previous summary through confirmation", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  try {
    const start = await advisor.start({}),
      identity = { advisorToken: start.token },
      base = { ...needs, unresolved: [] };
    for (const status of ["unavailable", "processing"]) {
      await f.pool.query(
        "UPDATE advisor_sessions SET pending_needs=$2,chat_status=$3,messages=$4 WHERE id=$1",
        [
          start.state.id,
          JSON.stringify(base),
          status,
          JSON.stringify([
            { role: "assistant", text: summarizeNeeds(base) },
            { role: "user", text: "Đổi sang 15 triệu" },
          ]),
        ],
      );
      if (status === "processing")
        await f.pool.query(
          "INSERT INTO advisor_requests(session_id,request_id,fingerprint,status) VALUES($1,$2,'fixture','pending')",
          [start.state.id, randomUUID()],
        );
      const current = (await advisor.get(identity))!;
      const send = () =>
        advisor.send(identity, {
          sessionId: current.id,
          version: current.version,
          requestId: randomUUID(),
          text: "Đúng rồi, gợi ý đi",
        });
      if (status === "processing") await assert.rejects(send);
      else assert.equal((await send()).canConfirm, false);
      assert.equal((await advisor.get(identity))?.canConfirm, false);
      assert.equal(
        (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
          .n,
        0,
      );
    }
  } finally {
    await f.db.close();
  }
});

test("review regression: old pending forms become readable summaries, old confirmed results survive reload", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  try {
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    await f.pool.query(
      "UPDATE advisor_sessions SET pending_needs=$2,chat_status='ok',messages=$3 WHERE id=$1",
      [
        start.state.id,
        JSON.stringify(needs),
        JSON.stringify([
          {
            role: "assistant",
            text: "Mình đã điền đề xuất vào biểu mẫu. Vui lòng kiểm tra và xác nhận yêu cầu trước khi tìm máy.",
          },
        ]),
      ],
    );
    const pending = (await advisor.get(identity))!;
    assert.match(pending.messages.at(-1)!.text, /20[.]000[.]000/);
    assert.doesNotMatch(pending.messages.at(-1)!.text, /biểu mẫu/);
    assert.equal(pending.canConfirm, true);
    const result = {
      status: "ranked",
      message: "Saved result",
      items: [{ sku: "FIXTURE" }],
    };
    await f.pool.query(
      "UPDATE advisor_sessions SET needs=$2,pending_needs=NULL,chat_status=NULL,result=$3,messages=$4 WHERE id=$1",
      [
        start.state.id,
        JSON.stringify(needs),
        JSON.stringify(result),
        JSON.stringify([{ role: "assistant", text: result.message }]),
      ],
    );
    const legacy = (await advisor.get(identity))!;
    assert.equal(legacy.chatStatus, "confirmed");
    assert.deepEqual(legacy.result, result);
  } finally {
    await f.db.close();
  }
});

test("review regression: abandoned processing expires into retry and unavailable ranking retries the saved needs", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  try {
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    await f.pool.query(
      "UPDATE advisor_sessions SET pending_needs=$2,chat_status='processing' WHERE id=$1",
      [start.state.id, JSON.stringify(needs)],
    );
    await f.pool.query(
      "INSERT INTO advisor_requests(session_id,request_id,fingerprint,status,created_at) VALUES($1,$2,'fixture','pending',now()-interval '40 seconds')",
      [start.state.id, randomUUID()],
    );
    const expired = (await advisor.get(identity))!;
    assert.equal(expired.chatStatus, "unavailable");
    assert.equal(expired.canConfirm, false);
    assert.match(expired.messages.at(-1)!.text, /thử lại/);
    await seedRankingFixture(f.pool);
    await f.pool.query(
      "UPDATE advisor_sessions SET chat_status='ok',messages=$2 WHERE id=$1",
      [
        start.state.id,
        JSON.stringify([{ role: "assistant", text: summarizeNeeds(needs) }]),
      ],
    );
    let s = (await advisor.get(identity))!;
    s = await advisor.confirm(identity, {
      sessionId: s.id,
      version: s.version,
      requestId: randomUUID(),
    });
    assert.equal(s.result?.status, "unavailable");
    await f.pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      JSON.stringify(parameters()),
    ]);
    const retried = await advisor.confirm(identity, {
      sessionId: s.id,
      version: s.version,
      requestId: randomUUID(),
    });
    assert.equal(retried.result?.status, "ranked");
    assert.equal(retried.needs?.budgetVnd, 20000000);
  } finally {
    await f.db.close();
  }
});

test("review regression: missing money unit asks the unit instead of inventing a minimum-price conflict", () => {
  const text = summarizeNeeds({
    budgetVnd: 20000000,
    purpose: "programming",
    unresolved: ["Ngân sách chưa có đơn vị tiền tệ."],
  });
  assert.match(text, /đơn vị|triệu đồng/);
  assert.doesNotMatch(text, /thấp nhất.*cao hơn/);
});
