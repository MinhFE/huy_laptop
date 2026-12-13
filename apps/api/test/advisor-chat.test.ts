import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authDatabase } from "./auth-database";
import { AdvisorService } from "../src/advisor/service";
import { fixtureDialogue } from "./helpers/dialogue-fixture";
import { interpretDialogue } from "../src/advisor/dialogue";
import { parameters, seedRankingFixture } from "./ranking-fixture";

test("chat summarizes natural needs, confirms server state once, then invalidates results when needs change", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  const old = [
    process.env.DEEPSEEK_API_KEY,
    process.env.DEEPSEEK_MODEL,
    process.env.DEEPSEEK_DAILY_CALL_LIMIT,
  ];
  try {
    process.env.DEEPSEEK_API_KEY = "offline";
    process.env.DEEPSEEK_MODEL = "fixture";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "10";
    await seedRankingFixture(f.pool);
    await f.pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      JSON.stringify(parameters()),
    ]);
    advisor.interpret = fixtureDialogue;
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    const send = (s: any, text: string) =>
      advisor.send(identity, {
        sessionId: s.id,
        version: s.version,
        requestId: randomUUID(),
        text,
      });
    const summary = await send(
      start.state,
      "Tôi cần mua laptop khoảng 20tr để học lập trình",
    );
    assert.equal(summary.canConfirm, true);
    assert.equal(summary.result, null);
    assert.equal(summary.pendingNeeds?.budgetVnd, 20000000);
    assert.match(summary.messages.at(-1)!.text, /lập trình/);
    assert.match(summary.messages.at(-1)!.text, /20[. ]?000[. ]?000|20 triệu/);
    assert.doesNotMatch(
      summary.messages.at(-1)!.text,
      /biểu mẫu|Ngân sách.*bao nhiêu/,
    );
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          sessionId: summary.id,
          version: summary.version,
          requestId: randomUUID(),
          needs: {
            confirmed: true,
            budgetVnd: 90000000,
            purpose: "gaming",
            brands: [],
            unresolved: [],
          },
        }),
      { status: 400 },
    );
    const confirmation = {
      sessionId: summary.id,
      version: summary.version,
      requestId: randomUUID(),
      text: "Đúng rồi, gợi ý đi",
    };
    const confirmed = await advisor.send(identity, confirmation);
    assert.equal(confirmed.needs?.budgetVnd, 20000000);
    assert.equal(confirmed.needs?.purpose, "programming");
    assert.equal(confirmed.canConfirm, false);
    assert.equal(confirmed.result?.status, "ranked");
    assert.deepEqual(await advisor.send(identity, confirmation), confirmed);
    assert.equal(
      (await f.pool.query("SELECT calls FROM advisor_ai_daily")).rows[0].calls,
      3,
    );
    assert.equal(
      (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
    const changed = await send(confirmed, "Mình có 15tr");
    assert.equal(changed.result, null);
    assert.equal(changed.pendingNeeds?.purpose, "programming");
    assert.equal(changed.pendingNeeds?.budgetVnd, 15000000);
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          sessionId: summary.id,
          version: summary.version,
          requestId: randomUUID(),
        }),
      { status: 409 },
    );
    const again = await advisor.confirm(identity, {
      sessionId: changed.id,
      version: changed.version,
      requestId: randomUUID(),
    });
    assert.equal(again.needs?.budgetVnd, 15000000);
    assert.deepEqual(await advisor.get(identity), again);
  } finally {
    ["DEEPSEEK_API_KEY", "DEEPSEEK_MODEL", "DEEPSEEK_DAILY_CALL_LIMIT"].forEach(
      (k, i) => {
        if (old[i] === undefined) delete process.env[k];
        else process.env[k] = old[i];
      },
    );
    await f.db.close();
  }
});

test("missing purpose and unsupported requirements are explained in chat and cannot be confirmed away", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  const old = [
    process.env.DEEPSEEK_API_KEY,
    process.env.DEEPSEEK_MODEL,
    process.env.DEEPSEEK_DAILY_CALL_LIMIT,
  ];
  try {
    process.env.DEEPSEEK_API_KEY = "offline";
    process.env.DEEPSEEK_MODEL = "fixture";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "10";
    advisor.interpret = fixtureDialogue;
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    const send = (s: any, text: string) =>
      advisor.send(identity, {
        sessionId: s.id,
        version: s.version,
        requestId: randomUUID(),
        text,
      });
    let s = await send(start.state, "Tầm 20 triệu");
    assert.equal(s.canConfirm, false);
    assert.match(s.messages.at(-1)!.text, /chủ yếu|mục đích/);
    assert.doesNotMatch(s.messages.at(-1)!.text, /bao nhiêu/);
    s = await send(s, "Học lập trình, bắt buộc pin 10 giờ");
    assert.equal(s.canConfirm, false);
    assert.match(s.messages.at(-1)!.text, /pin/);
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          sessionId: s.id,
          version: s.version,
          requestId: randomUUID(),
        }),
      { status: 400 },
    );
    s = await send(s, "không");
    assert.equal(s.result, null);
    assert.equal(s.canConfirm, false);
    assert.ok(s.pendingNeeds?.unresolved);
    s = await send(s, "Bỏ yêu cầu pin");
    assert.equal(s.canConfirm, true);
    assert.deepEqual(s.pendingNeeds?.unresolved, []);
  } finally {
    ["DEEPSEEK_API_KEY", "DEEPSEEK_MODEL", "DEEPSEEK_DAILY_CALL_LIMIT"].forEach(
      (k, i) => {
        if (old[i] === undefined) delete process.env[k];
        else process.env[k] = old[i];
      },
    );
    await f.db.close();
  }
});

test("a model-offered summary with unchanged filters remains confirmable instead of being overwritten by an old ranking", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  const old = [
    process.env.DEEPSEEK_API_KEY,
    process.env.DEEPSEEK_MODEL,
    process.env.DEEPSEEK_DAILY_CALL_LIMIT,
  ];
  try {
    process.env.DEEPSEEK_API_KEY = "offline";
    process.env.DEEPSEEK_MODEL = "fixture";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "30";
    await seedRankingFixture(f.pool);
    await f.pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      JSON.stringify(parameters()),
    ]);
    for (const intent of ["update", "answer"]) {
      advisor.interpret = fixtureDialogue;
      const start = await advisor.start({}),
        identity = { advisorToken: start.token };
      const send = (s: any, text: string) =>
        advisor.send(identity, {
          sessionId: s.id,
          version: s.version,
          requestId: randomUUID(),
          text,
        });
      let s = await send(
        start.state,
        "Tôi cần mua laptop khoảng 20tr để học lập trình",
      );
      s = await send(s, "Đúng rồi, gợi ý đi");
      const original = s.result!.id;
      advisor.interpret = (text, current, options) =>
        interpretDialogue(text, current, {
          ...options,
          key: "offline",
          model: "fixture",
          fetch: async () =>
            new Response(
              JSON.stringify({
                choices: [
                  {
                    finish_reason: "stop",
                    message: {
                      content: JSON.stringify({
                        intent,
                        needs: {
                          budgetVnd: 20000000,
                          purpose: "programming",
                          brands: [],
                          unresolved: [],
                        },
                        reply:
                          "Mình chưa có FPS của Liên Minh. Nếu vẫn chọn máy học lập trình trong {{needs.budget}}, bạn xác nhận để mình tìm lại nhé?",
                        offerConfirmation: true,
                        referencedSkus: [],
                      }),
                    },
                  },
                ],
              }),
            ),
        });
      s = await send(
        s,
        "Tìm lại máy học lập trình, có chơi Liên Minh giải trí nữa",
      );
      assert.equal(s.canConfirm, true, intent);
      assert.equal(s.result, null);
      assert.equal(s.pendingNeeds?.budgetVnd, 20000000);
      assert.equal((await advisor.get(identity))?.canConfirm, true);
      advisor.interpret = fixtureDialogue;
      s = await send(s, "Đúng rồi, gợi ý đi");
      assert.equal(s.chatStatus, "confirmed");
      assert.equal(s.result?.status, "ranked");
      assert.notEqual(s.result?.id, original);
    }
  } finally {
    ["DEEPSEEK_API_KEY", "DEEPSEEK_MODEL", "DEEPSEEK_DAILY_CALL_LIMIT"].forEach(
      (k, i) => {
        if (old[i] === undefined) delete process.env[k];
        else process.env[k] = old[i];
      },
    );
    await f.db.close();
  }
});
