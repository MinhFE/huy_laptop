import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { authDatabase } from "./auth-database";
import { AdvisorService } from "../src/advisor/service";
import { interpretDialogue } from "../src/advisor/dialogue";
import { parameters, seedRankingFixture } from "./ranking-fixture";

const base = {
  budgetVnd: 20000000,
  purpose: "programming",
  brands: [],
  unresolved: [],
};
const turn = (
  needs: any,
  reply: string,
  intent = "update",
  offerConfirmation = true,
  referencedSkus: string[] = [],
) => ({ needs, reply, intent, offerConfirmation, referencedSkus });
async function fixture() {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  const keys = [
      "DEEPSEEK_API_KEY",
      "DEEPSEEK_MODEL",
      "DEEPSEEK_DAILY_CALL_LIMIT",
    ],
    old = keys.map((k) => process.env[k]);
  process.env.DEEPSEEK_API_KEY = "offline";
  process.env.DEEPSEEK_MODEL = "fixture";
  process.env.DEEPSEEK_DAILY_CALL_LIMIT = "30";
  await seedRankingFixture(f.pool);
  await f.pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
    JSON.stringify(parameters()),
  ]);
  let next: any,
    calls: any[] = [];
  advisor.interpret = ((text: any, current: any, options: any) => {
    calls.push({ text, current, options });
    return interpretDialogue(text, current, {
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
                  content: JSON.stringify(
                    typeof next === "function"
                      ? next(text, current, options)
                      : next,
                  ),
                },
              },
            ],
          }),
        ),
    });
  }) as any;
  const start = await advisor.start({}),
    identity = { advisorToken: start.token };
  return {
    ...f,
    advisor,
    identity,
    start: start.state,
    calls,
    set: (value: any) => {
      next = value;
    },
    send: (s: any, text: string) =>
      advisor.send(identity, {
        sessionId: s.id,
        version: s.version,
        requestId: randomUUID(),
        text,
      }),
    confirm: (s: any) =>
      advisor.confirm(identity, {
        sessionId: s.id,
        version: s.version,
        requestId: randomUUID(),
      }),
    close: async () => {
      keys.forEach((k, i) =>
        old[i] === undefined
          ? delete process.env[k]
          : (process.env[k] = old[i]),
      );
      await f.db.close();
    },
  };
}

test("user regression: recommendation → weather → +5m → 25 instead of20 follows context and resolves old uncertainty", async () => {
  const f = await fixture();
  try {
    f.set(
      turn(
        base,
        "Bạn học lập trình với ngân sách tối đa 20 triệu. Bạn muốn thêm tiêu chí hay xác nhận để mình chọn máy?",
      ),
    );
    let s = await f.send(
      f.start,
      "Tôi cần laptop để học lập trình, giá khoảng 20tr trở lại",
    );
    assert.equal(s.canConfirm, true);
    assert.match(s.messages.at(-1)!.text, /Bạn học lập trình/);
    f.set(
      turn(
        base,
        "Mình đã chọn các máy trong tầm tiền; bạn có thể hỏi thêm về từng máy nhé.",
        "answer",
        false,
      ),
    );
    s = await f.confirm(s);
    assert.equal(s.result?.status, "ranked");
    const id = s.result!.id;
    assert.match(s.messages.at(-1)!.text, /Mình đã chọn/);
    assert.equal(s.canConfirm, false);
    f.set(
      turn(
        base,
        "Mình chưa có dữ liệu thời tiết trực tiếp ở Đà Nẵng. Các máy vừa gợi ý vẫn ở đây để bạn xem nhé.",
        "answer",
        false,
      ),
    );
    s = await f.send(s, "Bạn thấy thời tiết ở Đà Nẵng hôm nay thế nào");
    assert.equal(s.result?.id, id);
    assert.equal(s.chatStatus, "confirmed");
    assert.equal(s.pendingNeeds, null);
    assert.doesNotMatch(s.messages.at(-1)!.text, /xác nhận|bao nhiêu/);
    const context = f.calls.at(-1).options;
    assert.ok(context.history.some((m: any) => /Tôi cần laptop/.test(m.text)));
    assert.ok(context.products.length > 0);
    const changed = { ...base, budgetVnd: 25000000 };
    f.set(
      turn(
        changed,
        "Thêm 5 triệu vào mức 20 triệu thì ngân sách mới là 25 triệu. Vẫn học lập trình nhé; bạn xác nhận để mình tìm lại chứ?",
      ),
    );
    s = await f.send(
      s,
      "Mẹ mình mới tài trợ thêm 5tr nữa, hãy nâng ngân sách lên cho mình đi",
    );
    assert.equal(s.pendingNeeds?.budgetVnd, 25000000);
    assert.equal(s.result, null);
    assert.equal(s.canConfirm, true);
    f.set(
      turn(
        changed,
        "Đúng rồi, mình đã ghi mức tối đa 25 triệu thay cho 20 triệu. Bạn xác nhận để mình chọn lại máy nhé.",
      ),
    );
    s = await f.send(s, "ý tui là giá không vượt quá 25tr thay vì 20tr á");
    assert.deepEqual(s.pendingNeeds?.unresolved, []);
    assert.equal(s.pendingNeeds?.budgetVnd, 25000000);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
    const persisted = await f.advisor.get(f.identity);
    assert.deepEqual(persisted, s);
    assert.ok(!JSON.stringify(s.messages).includes("confirmationFor"));
  } finally {
    await f.close();
  }
});

test("follow-up receives the ranked SKU order and actual hardware; asking a price does not change budget or rerank", async () => {
  const f = await fixture();
  try {
    f.set(
      turn(
        base,
        "Tối đa 20 triệu để lập trình nhé. Bạn chốt để mình tìm máy chứ?",
      ),
    );
    let s = await f.send(f.start, "20tr lập trình");
    f.set(
      turn(base, "Mình đã tìm được các lựa chọn dưới đây.", "answer", false),
    );
    s = await f.confirm(s);
    const original = s.result!;
    const sku = original.items[0].sku;
    f.set((_t: any, _c: any, o: any) =>
      turn(
        base,
        "Máy đó có giá {{" + sku + ".price}} theo danh sách vừa gợi ý.",
        "answer",
        false,
        [sku],
      ),
    );
    s = await f.send(s, "Máy đầu tiên giá bao nhiêu?");
    assert.equal(s.result?.id, original.id);
    assert.equal(s.needs?.budgetVnd, 20000000);
    const p = f.calls.at(-1).options.products[0];
    assert.equal(p.sku, sku);
    assert.equal(p.rank, 1);
    assert.equal(p.priceVnd, original.items[0].priceVnd);
    assert.ok(p.hardware);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
  } finally {
    await f.close();
  }
});

test("natural confirmation uses the model intent, narrates actual results and replay cannot duplicate ranking/provider calls", async () => {
  const f = await fixture();
  try {
    f.set(
      turn(
        base,
        "Bạn cần máy học lập trình tối đa 20 triệu. Nếu đúng, mình tìm máy nhé?",
      ),
    );
    let s = await f.send(f.start, "Tôi học lập trình, 20 triệu");
    f.set((_t: any, _c: any, o: any) =>
      o.phase === "recommendation"
        ? turn(
            base,
            "Mình đã đối chiếu nhu cầu với các máy đang có.",
            "answer",
            false,
          )
        : turn(
            base,
            "Được, mình tìm theo các tiêu chí đã chốt.",
            "confirm",
            false,
          ),
    );
    const input = {
      sessionId: s.id,
      version: s.version,
      requestId: randomUUID(),
      text: "Chuẩn luôn, chọn giúp mình vài con đi",
    };
    s = await f.advisor.send(f.identity, input);
    assert.equal(s.result?.status, "ranked");
    assert.match(s.messages.at(-1)!.text, /đối chiếu/);
    assert.equal(f.calls.length, 3);
    assert.deepEqual(await f.advisor.send(f.identity, input), s);
    assert.equal(f.calls.length, 3);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
  } finally {
    await f.close();
  }
});

test("failed edit cannot authorize an old confirmation; unsupported requirement can be resolved by natural clarification", async () => {
  const f = await fixture();
  try {
    f.set(
      turn(
        { ...base, unresolved: ["pin 10 giờ"] },
        "Mình chưa có số đo pin 10 giờ. Bạn muốn bỏ điều kiện pin để tìm theo ngân sách và việc học lập trình không?",
        "update",
        false,
      ),
    );
    let s = await f.send(f.start, "20 triệu học lập trình, pin 10 giờ");
    assert.equal(s.canConfirm, false);
    f.set(
      turn(
        base,
        "Mình bỏ yêu cầu pin, giữ tối đa 20 triệu cho học lập trình. Bạn xác nhận để mình tìm máy nhé?",
      ),
    );
    s = await f.send(s, "Vậy thôi bỏ vụ pin đi");
    assert.equal(s.canConfirm, true);
    assert.deepEqual(s.pendingNeeds?.unresolved, []);
    f.set({ invalid: true });
    s = await f.send(s, "Nâng ngân sách thêm 5 triệu");
    assert.equal(s.canConfirm, false);
    assert.equal(s.chatStatus, "unavailable");
    await assert.rejects(() => f.confirm(s), { status: 400 });
    assert.equal(
      (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
        .n,
      0,
    );
  } finally {
    await f.close();
  }
});

test("interrupted committed ranking recovers the same result and completes replay instead of ranking twice", async () => {
  const f = await fixture();
  try {
    f.set(turn(base, "Lập trình tối đa 20 triệu, bạn xác nhận nhé?"));
    let s = await f.send(f.start, "20 triệu lập trình");
    f.set(turn(base, "Các máy được chọn dưới đây.", "answer", false));
    s = await f.confirm(s);
    const request = {
        sessionId: s.id,
        version: s.version,
        requestId: randomUUID(),
      },
      messages = [...s.messages.slice(0, -1)];
    (messages.at(-1) as any).rankingFor = s.result!.id;
    await f.pool.query(
      "UPDATE advisor_sessions SET chat_status='processing',messages=$2 WHERE id=$1",
      [s.id, JSON.stringify(messages)],
    );
    await f.pool.query(
      "INSERT INTO advisor_requests(session_id,request_id,fingerprint,status,created_at) VALUES($1,$2,$3,'pending',now()-interval '40 seconds')",
      [
        s.id,
        request.requestId,
        createHash("sha256").update(JSON.stringify(request)).digest("hex"),
      ],
    );
    const recovered = (await f.advisor.get(f.identity))!;
    assert.equal(recovered.chatStatus, "confirmed");
    assert.equal(recovered.result?.id, s.result?.id);
    assert.equal(recovered.pendingNeeds, null);
    assert.deepEqual(await f.advisor.confirm(f.identity, request), recovered);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
  } finally {
    await f.close();
  }
});

test("a recovered answer-only follow-up restores accepted cards after provider outage without another confirmation", async () => {
  const f = await fixture();
  try {
    f.set(turn(base, "20 triệu học lập trình nhé, bạn xác nhận chứ?"));
    let s = await f.send(f.start, "20 triệu lập trình");
    f.set(turn(base, "Các máy đã được chọn.", "answer", false));
    s = await f.confirm(s);
    const id = s.result!.id;
    f.set({ invalid: true });
    s = await f.send(s, "Máy thứ hai thì sao?");
    assert.equal(s.chatStatus, "unavailable");
    assert.equal(s.canConfirm, false);
    f.set(
      turn(
        base,
        "Mình đã xem lại danh sách máy vừa gợi ý cho bạn.",
        "answer",
        false,
      ),
    );
    s = await f.send(s, "Máy thứ hai thì sao?");
    assert.equal(s.chatStatus, "confirmed");
    assert.equal(s.result?.id, id);
    assert.equal(s.pendingNeeds, null);
  } finally {
    await f.close();
  }
});

test("new model answers mentioning the former form are never rewritten or turned into confirmation on reload", async () => {
  const f = await fixture();
  try {
    f.set(
      turn(
        base,
        "Bạn không cần điền biểu mẫu để trao đổi thêm với mình.",
        "update",
        false,
      ),
    );
    const s = await f.send(f.start, "Tôi có phải điền biểu mẫu không?");
    assert.equal(s.canConfirm, false);
    const reread = (await f.advisor.get(f.identity))!;
    assert.deepEqual(reread, s);
    assert.equal(reread.canConfirm, false);
  } finally {
    await f.close();
  }
});

test("ranked facts stay frozen while current public price and technical-change status are distinguished", async () => {
  const f = await fixture();
  try {
    f.set(turn(base, "20 triệu lập trình nhé, bạn chốt chứ?"));
    let s = await f.send(f.start, "20 triệu lập trình");
    f.set(turn(base, "Đây là các lựa chọn.", "answer", false));
    s = await f.confirm(s);
    const sku = s.result!.items[0].sku;
    await f.pool.query(
      "UPDATE products SET price_vnd=19000000,document=jsonb_set(document,'{hardware,ram_gb}','null'::jsonb) WHERE sku=$1",
      [sku],
    );
    f.set(
      turn(
        base,
        "Thông số hiện tại đã có thay đổi so với lần gợi ý trước.",
        "answer",
        false,
        [sku],
      ),
    );
    s = await f.send(s, "RAM máy đầu tiên là bao nhiêu?");
    const p = f.calls.at(-1).options.products[0];
    assert.equal(p.hardware.ram_gb, 16);
    assert.equal(p.priceVnd, s.result!.items[0].priceVnd);
    assert.equal(p.currentPriceVnd, 19000000);
    assert.equal(p.technicalChanged, true);
  } finally {
    await f.close();
  }
});

test("restating identical accepted needs preserves the current result despite an update label", async () => {
  const f = await fixture();
  try {
    f.set(turn(base, "20 triệu lập trình nhé, bạn chốt chứ?"));
    let s = await f.send(f.start, "20 triệu lập trình");
    f.set(turn(base, "Các lựa chọn được tìm dưới đây.", "answer", false));
    s = await f.confirm(s);
    const id = s.result!.id;
    f.set(
      turn(
        base,
        "Mình vẫn giữ mức 20 triệu để học lập trình như bạn đã chọn.",
        "update",
        false,
      ),
    );
    s = await f.send(s, "Ý tui vẫn là 20 triệu đó");
    assert.equal(s.result?.id, id);
    assert.equal(s.chatStatus, "confirmed");
    assert.equal(s.pendingNeeds, null);
    assert.equal(s.canConfirm, false);
  } finally {
    await f.close();
  }
});

test("a factual contract failure is repaired once by the model, quota-counted, before publishing the reply", async () => {
  const f = await fixture();
  try {
    f.set(turn(base, "20 triệu lập trình nhé, bạn chốt chứ?"));
    let s = await f.send(f.start, "20 triệu lập trình");
    f.set((_t: any, _n: any, o: any) =>
      o.repair
        ? turn(
            base,
            "Bạn có thể cân nhắc {{FIXTURE.name}}, giá {{FIXTURE.price}}, RAM {{FIXTURE.ram}}.",
            "answer",
            false,
            ["FIXTURE"],
          )
        : turn(
            base,
            "Fixture Synthetic có giá 1 đồng và đạt 999 FPS.",
            "answer",
            false,
            ["FIXTURE"],
          ),
    );
    s = await f.confirm(s);
    assert.match(s.messages.at(-1)!.text, /15.000.000 đồng/);
    assert.doesNotMatch(s.messages.at(-1)!.text, /gián đoạn|999 FPS/);
    assert.equal(f.calls.length, 3);
    assert.equal(
      (await f.pool.query("SELECT calls FROM advisor_ai_daily")).rows[0].calls,
      3,
    );
    assert.equal(
      (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
  } finally {
    await f.close();
  }
});

test("invalid model output cannot loop repairs or exceed the remaining daily quota", async () => {
  for (const limit of [1, 2]) {
    const f = await fixture();
    try {
      process.env.DEEPSEEK_DAILY_CALL_LIMIT = String(limit);
      f.set({ invalid: true });
      const s = await f.send(f.start, "20 triệu học lập trình");
      assert.equal(s.chatStatus, "unavailable");
      assert.equal(s.canConfirm, false);
      assert.equal(f.calls.length, limit);
      assert.equal(
        (await f.pool.query("SELECT calls FROM advisor_ai_daily")).rows[0]
          .calls,
        limit,
      );
      assert.equal(
        (await f.pool.query("SELECT count(*)::int n FROM ranking_runs")).rows[0]
          .n,
        0,
      );
      assert.deepEqual(await f.advisor.get(f.identity), s);
      assert.equal(f.calls.length, limit);
    } finally {
      await f.close();
    }
  }
});
