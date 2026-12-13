import test from "node:test";
import assert from "node:assert/strict";
import * as dialogue from "../src/advisor/dialogue";
import { renderGroundedReply } from "../src/advisor/grounding";

const base = {
  budgetVnd: 20000000,
  purpose: "programming",
  brands: [],
  unresolved: [],
};
const products = [
  {
    sku: "M1L008",
    brand: "ASUS",
    model: "Zenbook 14",
    priceVnd: 17900000,
    rank: 2,
    ramGb: 32,
    ssdGb: 1000,
    weightKg: 1.2,
    cpu: "Ryzen",
    available: true,
  },
];
const reply = (needs: any = base, extra: any = {}) => ({
  intent: "update",
  reply:
    "Ngân sách 20 triệu để học lập trình nhé. Bạn muốn thêm tiêu chí nào hay xác nhận để mình tìm máy?",
  needs,
  offerConfirmation: true,
  referencedSkus: [],
  ...extra,
});
const response = (raw: any) =>
  new Response(
    JSON.stringify({
      choices: [
        { finish_reason: "stop", message: { content: JSON.stringify(raw) } },
      ],
      usage: { prompt_tokens: 50, completion_tokens: 60, total_tokens: 110 },
    }),
  );
const run = (text: string, current: any, raw: any, extra: any = {}) =>
  dialogue.interpretDialogue(text, current, {
    key: "offline",
    model: "fixture",
    history: [],
    products: [],
    awaitingConfirmation: false,
    ...extra,
    fetch: async () => response(raw),
  });

test("dialogue transports the conversation and actual recommended products and uses the model reply verbatim", async () => {
  let request: any;
  const history = [
    { role: "user" as const, text: "Tôi học lập trình, tối đa 20 triệu" },
    { role: "assistant" as const, text: "Máy thứ hai là ASUS Zenbook 14." },
  ];
  const answer =
    "Máy thứ hai là {{M1L008.name}}, có RAM {{M1L008.ram}} và nặng {{M1L008.weight}}. Bạn thường mang máy đi học không?";
  const result = await dialogue.interpretDialogue(
    "Máy thứ hai thì sao?",
    base,
    {
      key: "offline",
      model: "fixture",
      history,
      products,
      awaitingConfirmation: false,
      fetch: async (_u, o) => {
        request = JSON.parse(String(o?.body));
        return response(
          reply(base, {
            intent: "answer",
            reply: answer,
            offerConfirmation: false,
            referencedSkus: ["M1L008"],
          }),
        );
      },
    },
  );
  assert.equal(result.status, "ok");
  assert.equal(result.turn?.reply, answer);
  assert.equal(result.turn?.intent, "answer");
  assert.equal(
    renderGroundedReply(answer, base, products, ["M1L008"], true),
    "Máy thứ hai là ASUS Zenbook 14, có RAM 32 GB và nặng 1,2 kg. Bạn thường mang máy đi học không?",
  );
  assert.ok(
    request.messages.some(
      (m: any) => m.role === "assistant" && m.content === history[1].text,
    ),
  );
  assert.ok(
    request.messages.some(
      (m: any) => m.role === "user" && m.content === history[0].text,
    ),
  );
  assert.equal(request.messages.at(-1).content, "Máy thứ hai thì sao?");
  assert.match(request.messages[0].content, /M1L008/);
  assert.match(request.messages[0].content, /17900000/);
  assert.equal(result.usage?.total_tokens, 110);
});

test("relative money and correction accept the model semantic state instead of the old literal-number rules", async () => {
  const oldIssue =
    "Mẹ mình mới tài trợ thêm 5tr nữa, hãy nâng ngân sách lên cho mình đi";
  for (const text of [
    oldIssue,
    "ý tui là giá không vượt quá 25tr thay vì 20tr á",
  ]) {
    const result = await run(
      text,
      { ...base, unresolved: [oldIssue] },
      reply(
        { ...base, budgetVnd: 25000000 },
        {
          reply:
            "Vậy mình nâng ngân sách lên 25 triệu để học lập trình nhé. Bạn xác nhận để mình tìm máy chứ?",
        },
      ),
    );
    assert.equal(result.status, "ok");
    assert.equal(result.turn?.needs.budgetVnd, 25000000);
    assert.deepEqual(result.turn?.needs.unresolved, []);
  }
});

test("weather is a contextual answer without changing needs or asking a fixed budget question", async () => {
  const prose =
    "Mình không có dữ liệu thời tiết trực tiếp ở Đà Nẵng. Khi quay lại chọn laptop, mình vẫn giữ nhu cầu học lập trình trong 20 triệu của bạn nhé.";
  const result = await run(
    "Bạn thấy thời tiết ở Đà Nẵng hôm nay thế nào",
    base,
    reply(base, { intent: "answer", reply: prose, offerConfirmation: false }),
  );
  assert.equal(result.turn?.reply, prose);
  assert.deepEqual(result.turn?.needs, base);
  assert.equal(result.turn?.offerConfirmation, false);
});

test("confirmation must match a previously offered valid snapshot; changed needs and ambiguous refusal cannot rank", async () => {
  const confirm = reply(base, {
    intent: "confirm",
    reply: "Mình sẽ tìm máy theo nhu cầu đã chốt.",
    offerConfirmation: false,
  });
  assert.equal(
    (
      await run("Chốt vậy, tìm giúp mình", base, confirm, {
        awaitingConfirmation: true,
      })
    ).status,
    "ok",
  );
  for (const [text, current, raw, eligible] of [
    ["Chốt vậy", base, confirm, false],
    [
      "Đồng ý, đổi lên 25tr luôn",
      base,
      { ...confirm, needs: { ...base, budgetVnd: 25000000 } },
      true,
    ],
    ["không", base, confirm, true],
    ["không…", base, confirm, true],
    ["đồng ý", { ...base, unresolved: ["pin 10 giờ"] }, confirm, true],
  ] as const) {
    assert.equal(
      (await run(text, current, raw, { awaitingConfirmation: eligible }))
        .status,
      "unavailable",
    );
  }
});

test("product claims require server-resolved facts; false prices, invented products and FPS cannot be emitted as literal facts", async () => {
  for (const text of [
    "ASUS Zenbook 14 chỉ có giá 1 đồng và đạt 999 FPS.",
    "Máy QuantumBook 99 giá 5 triệu đang có hàng.",
    "{{INVENTED.name}} có giá {{INVENTED.price}}.",
    "{{M1L008.fps}}",
  ]) {
    const r = await run(
      "Máy này thế nào?",
      base,
      reply(base, {
        intent: "answer",
        reply: text,
        offerConfirmation: false,
        referencedSkus: text.includes("INVENTED") ? [] : ["M1L008"],
      }),
      { products },
    );
    assert.equal(r.status, "unavailable");
  }
  const r = await run(
    "Máy này thế nào?",
    base,
    reply(base, {
      intent: "answer",
      reply:
        "{{M1L008.name}} có giá {{M1L008.price}}, RAM {{M1L008.ram}}. Bạn thường mở nhiều ứng dụng cùng lúc không?",
      offerConfirmation: false,
      referencedSkus: ["M1L008"],
    }),
    { products },
  );
  assert.equal(r.status, "ok");
});

test("a general weather reply may restate the verified budget without being mistaken for a product price claim", async () => {
  const recorded =
    "Mình không có dữ liệu thời tiết nên không xem được tình hình Đà Nẵng hôm nay, bạn thông cảm nhé. Nếu cần chọn máy để mang đi lại nhiều ở Đà Nẵng thì mình có thể tư vấn thêm về trọng lượng trong tầm 20.000.000 đồng.";
  const r = await run(
    "Thời tiết Đà Nẵng thế nào?",
    base,
    reply(base, {
      intent: "answer",
      reply: recorded,
      offerConfirmation: false,
      referencedSkus: [],
    }),
    { products },
  );
  assert.equal(r.status, "ok");
  assert.equal(r.turn?.reply, recorded);
  const wrong = await run(
    "Thời tiết Đà Nẵng thế nào?",
    base,
    reply(base, {
      intent: "answer",
      reply: recorded.replace("20.000.000", "30.000.000"),
      offerConfirmation: false,
      referencedSkus: [],
    }),
    { products },
  );
  assert.equal(wrong.status, "unavailable");
});

test("invalid fields, imaginary product references and mutation disguised as answer fail closed without regex fallback", async () => {
  for (const raw of [
    reply({ ...base, budgetVnd: -1 }),
    reply({ ...base, weights: { price: 1 } }),
    reply(base, { reply: "" }),
    reply(base, { intent: "answer", referencedSkus: ["INVENTED"] }),
    reply({ ...base, budgetVnd: 90000000 }, { intent: "answer" }),
    reply({ purpose: "programming", unresolved: [] }),
    {
      patch: { budgetVnd: 20000000 },
      quotes: { budgetVnd: "20tr" },
      unresolved: [],
    },
  ]) {
    const result = await run("20tr học lập trình", base, raw, { products });
    assert.equal(result.status, "unavailable");
    assert.equal(result.validationStatus, "invalid");
    assert.equal(result.turn, undefined);
  }
});

test("recommendation phase accepts only an answer grounded in actual results and preserves the needs", async () => {
  const good = reply(base, {
    intent: "answer",
    offerConfirmation: false,
    referencedSkus: ["M1L008"],
    reply:
      "{{M1L008.name}} có RAM {{M1L008.ram}}, đáng cân nhắc nếu bạn thường mở nhiều công cụ học tập. Giá theo danh sách là {{M1L008.price}}.",
  });
  assert.equal(
    (
      await run("Đúng nhu cầu, gợi ý máy", base, good, {
        products,
        phase: "recommendation",
        rankingStatus: "ranked",
      })
    ).status,
    "ok",
  );
  assert.equal(
    (
      await run(
        "Đúng nhu cầu, gợi ý máy",
        base,
        reply({ ...base, budgetVnd: 30000000 }),
        { products, phase: "recommendation", rankingStatus: "ranked" },
      )
    ).status,
    "unavailable",
  );
});

test("provider failures remain operational failures and never generate a fake understood summary", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return new Response("failure", { status: 503 });
  };
  const missing = await dialogue.interpretDialogue(
    "20tr",
    {},
    { key: "", model: "", fetch: fetcher },
  );
  assert.equal(missing.status, "not_configured");
  assert.equal(calls, 0);
  const unavailable = await dialogue.interpretDialogue(
    "20tr",
    {},
    { key: "offline", model: "fixture", fetch: fetcher },
  );
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.turn, undefined);
  const invalid = await run("20tr", {}, { garbage: true });
  assert.equal(invalid.status, "unavailable");
  assert.equal(invalid.validationStatus, "invalid");
  const timeout = await dialogue.interpretDialogue(
    "20tr",
    {},
    {
      key: "offline",
      model: "fixture",
      timeoutMs: 10,
      fetch: async (_u, o) =>
        new Promise((_r, reject) =>
          o?.signal?.addEventListener("abort", () =>
            reject(new Error("deadline")),
          ),
        ),
    },
  );
  assert.equal(timeout.status, "unavailable");
});

test("provider submits a named structured reply tool even with plain conversation history; unknown tools are rejected", async () => {
  let request: any;
  const raw = reply(base, {
    intent: "answer",
    offerConfirmation: false,
    reply: "Mình chưa có dữ liệu thời tiết trực tiếp.",
  });
  const toolResponse = (name: string) =>
    new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              content: null,
              tool_calls: [
                {
                  id: "call_fixture",
                  type: "function",
                  function: { name, arguments: JSON.stringify(raw) },
                },
              ],
            },
          },
        ],
      }),
    );
  const result = await dialogue.interpretDialogue("Thời tiết thế nào?", base, {
    key: "offline",
    model: "fixture",
    history: [{ role: "assistant", text: "Bạn xem các máy bên dưới nhé." }],
    fetch: async (_u, o) => {
      request = JSON.parse(String(o?.body));
      return toolResponse("submit_advisor_turn");
    },
  });
  assert.equal(result.status, "ok");
  assert.equal(result.turn?.reply, raw.reply);
  assert.deepEqual(request.tool_choice, {
    type: "function",
    function: { name: "submit_advisor_turn" },
  });
  assert.equal(request.response_format, undefined);
  const unknown = await dialogue.interpretDialogue("Thời tiết thế nào?", base, {
    key: "offline",
    model: "fixture",
    fetch: async () => toolResponse("change_stock"),
  });
  assert.equal(unknown.status, "unavailable");
});

test("completed ranking is an explicit server result, not another customer confirmation request", async () => {
  let request: any;
  await dialogue.interpretDialogue("Đúng nhu cầu, gợi ý máy", base, {
    key: "offline",
    model: "fixture",
    phase: "recommendation",
    rankingStatus: "ranked",
    products,
    fetch: async (_u, o) => {
      request = JSON.parse(String(o?.body));
      return response(
        reply(base, { intent: "answer", offerConfirmation: false }),
      );
    },
  });
  assert.equal(request.messages.at(-1).role, "system");
  assert.match(request.messages.at(-1).content, /already completed/);
  assert.deepEqual(
    request.tools[0].function.parameters.properties.intent.enum,
    ["answer"],
  );
});

test("comparison price differences come from both referenced products rather than model arithmetic", async () => {
  const compared = [
    { ...products[0], rank: 1 },
    {
      ...products[0],
      sku: "M1L001",
      model: "Zenbook 14 OLED UX3405MA",
      priceVnd: 19900000,
      rank: 2,
    },
  ];
  const prose =
    "{{M1L001.name}} có giá {{M1L001.price}}, {{M1L001.priceDifferenceToM1L008}} so với {{M1L008.name}}. Bạn ưu tiên màn hình hay tiết kiệm chi phí?";
  const result = await run(
    "Vì sao nên mua máy thứ hai?",
    base,
    reply(base, {
      intent: "answer",
      offerConfirmation: false,
      reply: prose,
      referencedSkus: ["M1L001", "M1L008"],
    }),
    { products: compared },
  );
  assert.equal(result.status, "ok");
  assert.equal(
    renderGroundedReply(prose, base, compared, ["M1L001", "M1L008"], true),
    "ASUS Zenbook 14 OLED UX3405MA có giá 19.900.000 đồng, cao hơn 2.000.000 đồng so với ASUS Zenbook 14. Bạn ưu tiên màn hình hay tiết kiệm chi phí?",
  );
  assert.throws(() =>
    renderGroundedReply(
      "{{M1L001.priceDifferenceToM1L008}}",
      base,
      compared,
      ["M1L001"],
      true,
    ),
  );
  assert.throws(() =>
    renderGroundedReply(
      "{{M1L001.priceDifferenceToFAKE}}",
      base,
      compared,
      ["M1L001"],
      true,
    ),
  );
  assert.equal(
    renderGroundedReply(
      "{{M1L008.priceDifferenceToM1L001}}",
      base,
      compared,
      ["M1L001", "M1L008"],
      true,
    ),
    "thấp hơn 2.000.000 đồng",
  );
  assert.equal(
    renderGroundedReply(
      "{{M1L008.priceDifferenceToM1L001}}",
      base,
      [compared[0], { ...compared[1], priceVnd: 17900000 }],
      ["M1L001", "M1L008"],
      true,
    ),
    "bằng giá",
  );
});

test("provider cannot choose confirmation when the server has no offered snapshot, including recovery turns", async () => {
  let request: any;
  const result = await dialogue.interpretDialogue("Tôi xác nhận", base, {
    key: "offline",
    model: "fixture",
    products,
    awaitingConfirmation: false,
    history: [
      { role: "assistant", text: "Bạn xác nhận để tìm lại máy nhé?" },
      { role: "assistant", text: "Mình đang gặp sự cố kết nối." },
    ],
    fetch: async (_u, o) => {
      request = JSON.parse(String(o?.body));
      return response(reply(base));
    },
  });
  assert.equal(result.status, "ok");
  assert.deepEqual(
    request.tools[0].function.parameters.properties.intent.enum,
    ["update", "answer"],
  );
});
