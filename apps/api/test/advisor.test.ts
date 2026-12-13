import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authDatabase } from "./auth-database";
import { AdvisorService } from "../src/advisor/service";
import { summarizeNeeds } from "../src/advisor/conversation";
import { needs, parameters, seedRankingFixture } from "./ranking-fixture";
import { DIALOGUE_VERSION as PROMPT_VERSION } from "../src/advisor/dialogue";
import { fixtureDialogue, fixtureTurn } from "./helpers/dialogue-fixture";
const stageNeeds = (pool: any, id: string, value = needs) =>
  pool.query(
    "UPDATE advisor_sessions SET pending_needs=$2,chat_status='ok',messages=$3 WHERE id=$1",
    [
      id,
      JSON.stringify(value),
      JSON.stringify([{ role: "assistant", text: summarizeNeeds(value) }]),
    ],
  );

test("advisor capability persists, isolates visitors, resets and cannot survive auth transitions", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  try {
    assert.equal(await advisor.get({}), null);
    const first = await advisor.start({}),
      identity = { advisorToken: first.token };
    assert.equal((await advisor.get(identity))?.id, first.state.id);
    assert.equal(await advisor.get({ advisorToken: randomUUID() }), null);
    assert.ok(!JSON.stringify(first.state).includes(first.token));
    const other = await advisor.start({});
    assert.notEqual(other.state.id, first.state.id);
    await assert.rejects(
      () =>
        advisor.confirm(
          { advisorToken: other.token },
          {
            sessionId: first.state.id,
            version: 0,
            requestId: randomUUID(),
            needs,
          },
        ),
      { status: 409 },
    );
    const next = await advisor.start(identity, true);
    assert.notEqual(next.state.id, first.state.id);
    assert.equal(await advisor.get(identity), null);
    const registered = await f.auth.register(
      {
        name: "Advisor guest",
        email: "advisor@example.test",
        password: "Safe password 123",
      },
      undefined,
      next.token,
    );
    assert.equal(await advisor.get({ advisorToken: next.token }), null);
    const signed = await advisor.start({ authToken: registered.token });
    assert.equal(await advisor.get({ advisorToken: signed.token }), null);
    assert.equal(
      (
        await advisor.get({
          advisorToken: signed.token,
          authToken: registered.token,
        })
      )?.id,
      signed.state.id,
    );
    await f.auth.logout(registered.token, signed.token);
    assert.equal(
      await advisor.get({
        advisorToken: signed.token,
        authToken: registered.token,
      }),
      null,
    );
  } finally {
    await f.db.close();
  }
});

test("confirmation atomically saves safe ranked results; replay/stale version/invalid needs cannot create extra runs", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  try {
    await seedRankingFixture(f.pool);
    await f.pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      JSON.stringify(parameters()),
    ]);
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    await stageNeeds(f.pool, start.state.id);
    const input = {
      sessionId: start.state.id,
      version: 0,
      requestId: randomUUID(),
      needs,
    };
    const state = await advisor.confirm(identity, input);
    assert.equal(state.version, 2);
    assert.equal(state.result?.status, "ranked");
    assert.equal(state.result?.items[0].score, "79.166667");
    assert.equal(state.result?.items[0].displayScore, "79.17");
    assert.ok(state.result?.items[0].reasons.length);
    assert.ok(!JSON.stringify(state).includes("technicalFingerprint"));
    assert.ok(!JSON.stringify(state).includes("decisions"));
    assert.ok(!JSON.stringify(state).includes("components"));
    assert.deepEqual(await advisor.confirm(identity, input), state);
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          ...input,
          needs: { ...needs, budgetVnd: 30000000 },
        }),
      { status: 409 },
    );
    await assert.rejects(
      () => advisor.confirm(identity, { ...input, requestId: randomUUID() }),
      { status: 409 },
    );
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          ...input,
          version: 1,
          requestId: randomUUID(),
          needs: { ...needs, confirmed: false },
        }),
      { status: 400 },
    );
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM ranking_runs"))
        .rows[0].n,
      1,
    );
    await f.pool.query("UPDATE ranking_parameters SET document='{}'::jsonb");
    await stageNeeds(f.pool, start.state.id);
    const unavailable = await advisor.confirm(identity, {
      ...input,
      version: state.version,
      requestId: randomUUID(),
    });
    assert.equal(unavailable.result?.status, "unavailable");
    assert.deepEqual(unavailable.needs, state.needs);
    assert.equal(unavailable.result?.items.length, 0);
  } finally {
    await f.db.close();
  }
});

test("advisor confirmation failure rolls back needs, messages, version and ranking snapshot", async () => {
  const f = await authDatabase();
  try {
    const advisor = new AdvisorService({ pool: f.pool } as any),
      start = await advisor.start({}),
      identity = { advisorToken: start.token };
    await stageNeeds(f.pool, start.state.id);
    const before = await advisor.get(identity);
    const wrapped = {
      ...f.pool,
      connect: async () => ({
        query: async (sql: string, values?: unknown[]) => {
          if (sql.startsWith("INSERT INTO advisor_requests"))
            throw new Error("Intentional advisor write failure");
          return f.pool.query(sql, values);
        },
        release: () => {},
      }),
    };
    await assert.rejects(
      () =>
        new AdvisorService({ pool: wrapped } as any).confirm(identity, {
          sessionId: start.state.id,
          version: 0,
          requestId: randomUUID(),
          needs,
        }),
      /Intentional/,
    );
    assert.deepEqual(await advisor.get(identity), before);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM ranking_runs"))
        .rows[0].n,
      0,
    );
  } finally {
    await f.db.close();
  }
});

test("chat outage persists and proposed needs require confirmation; in-flight messages block old confirmations", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  const prior = {
    key: process.env.DEEPSEEK_API_KEY,
    model: process.env.DEEPSEEK_MODEL,
    limit: process.env.DEEPSEEK_DAILY_CALL_LIMIT,
  };
  try {
    delete process.env.DEEPSEEK_API_KEY;
    delete process.env.DEEPSEEK_MODEL;
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    const body = {
      sessionId: start.state.id,
      version: 0,
      requestId: randomUUID(),
      text: "20 triệu",
    };
    const fallback = await advisor.send(identity, body);
    assert.equal(fallback.needs, null);
    assert.equal(fallback.messages.length, 3);
    assert.match(fallback.messages[2].text, /kết nối|thử lại/);
    assert.doesNotMatch(fallback.messages[2].text, /biểu mẫu|bảng bên cạnh/);
    assert.deepEqual(await advisor.send(identity, body), fallback);
    process.env.DEEPSEEK_API_KEY = "offline-test";
    process.env.DEEPSEEK_MODEL = "deepseek-flash";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "5";
    let calls = 0;
    advisor.interpret = async (text, current, options) => {
      calls++;
      return fixtureDialogue(text, current, options);
    };
    const proposed = await advisor.send(identity, {
      ...body,
      version: fallback.version,
      requestId: randomUUID(),
      text: "20 triệu lập trình",
    });
    assert.equal(proposed.needs, null);
    assert.equal(proposed.pendingNeeds?.purpose, "programming");
    assert.equal(calls, 1);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM ranking_runs"))
        .rows[0].n,
      0,
    );
    let finish!: () => void, started!: () => void;
    const running = new Promise<void>((r) => (started = r));
    advisor.interpret = () =>
      new Promise((resolve) => {
        finish = () =>
          resolve({
            status: "ok",
            turn: fixtureTurn("20 triệu", {}, {}),
            model: "deepseek-flash",
            promptVersion: PROMPT_VERSION,
            durationMs: 1,
          });
        started();
      });
    const pending = advisor.send(identity, {
      ...body,
      version: proposed.version,
      requestId: randomUUID(),
    });
    await running;
    const current = (await advisor.get(identity))!;
    assert.equal(current.canConfirm, false);
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          sessionId: current.id,
          version: current.version,
          requestId: randomUUID(),
          needs,
        }),
      { status: 409 },
    );
    await advisor.start(identity, true);
    finish();
    await assert.rejects(() => pending, { status: 409 });
    assert.equal(await advisor.get(identity), null);
    assert.equal(
      (
        await f.pool.query(
          "SELECT count(*)::int AS n FROM advisor_requests WHERE status='discarded'",
        )
      ).rows[0].n,
      1,
    );
  } finally {
    for (const [key, value] of Object.entries({
      DEEPSEEK_API_KEY: prior.key,
      DEEPSEEK_MODEL: prior.model,
      DEEPSEEK_DAILY_CALL_LIMIT: prior.limit,
    }))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    await f.db.close();
  }
});

test("unresolved requirements and failed withdrawals block confirmation while the model is offline", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  try {
    const start = await advisor.start({}),
      identity = { advisorToken: start.token };
    await f.pool.query(
      "UPDATE advisor_sessions SET pending_needs=$2 WHERE id=$1",
      [
        start.state.id,
        JSON.stringify({ ...needs, unresolved: ["bắt buộc pin 10 giờ"] }),
      ],
    );
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          sessionId: start.state.id,
          version: 0,
          requestId: randomUUID(),
          needs,
        }),
      { status: 400 },
    );
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM ranking_runs"))
        .rows[0].n,
      0,
    );
    const withdrawn = await advisor.send(identity, {
      sessionId: start.state.id,
      version: 0,
      requestId: randomUUID(),
      text: "Bỏ các yêu cầu chưa rõ",
    });
    assert.deepEqual(withdrawn.pendingNeeds?.unresolved, [
      "bắt buộc pin 10 giờ",
    ]);
    assert.equal(withdrawn.canConfirm, false);
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          sessionId: start.state.id,
          version: withdrawn.version,
          requestId: randomUUID(),
          needs,
        }),
      { status: 400 },
    );
  } finally {
    await f.db.close();
  }
});

test("whole chat deadline bounds waiting for a database connection and releases a late connection", async () => {
  let released = false;
  const advisor = new AdvisorService({
    pool: {
      connect: () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve({
                release: () => {
                  released = true;
                },
              }),
            40,
          ),
        ),
    },
  } as any);
  await assert.rejects(
    () =>
      advisor.send(
        {},
        {
          sessionId: randomUUID(),
          version: 0,
          requestId: randomUUID(),
          text: "20 triệu",
        },
        10,
      ),
    { status: 503 },
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(released, true);
});

test("provider call cap is shared across sessions; chat continues beyond three clarifications and secrets are not saved", async () => {
  const f = await authDatabase(),
    advisor = new AdvisorService({ pool: f.pool } as any);
  const previous = [
    process.env.DEEPSEEK_API_KEY,
    process.env.DEEPSEEK_MODEL,
    process.env.DEEPSEEK_DAILY_CALL_LIMIT,
  ];
  try {
    process.env.DEEPSEEK_API_KEY = "offline-only";
    process.env.DEEPSEEK_MODEL = "deepseek-flash";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "1";
    let calls = 0;
    advisor.interpret = async (text, current, options) => {
      calls++;
      return fixtureDialogue(text, current, options);
    };
    const a = await advisor.start({}),
      b = await advisor.start({});
    const send = (token: string, s: any, text = "20 triệu") =>
      advisor.send(
        { advisorToken: token },
        { sessionId: s.id, version: s.version, requestId: randomUUID(), text },
      );
    let current = await send(a.token, a.state);
    const capped = await send(b.token, b.state);
    assert.equal(calls, 1);
    assert.equal(capped.chatStatus, "budget_exhausted");
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "10";
    current = await send(a.token, current);
    current = await send(a.token, current);
    assert.equal(calls, 3);
    current = await send(a.token, current);
    assert.equal(calls, 4);
    assert.equal(current.chatStatus, "ok");
    const before = JSON.stringify(await advisor.get({ advisorToken: a.token }));
    await assert.rejects(
      () => send(a.token, current, "mật khẩu: synthetic-secret"),
      { status: 400 },
    );
    assert.equal(
      JSON.stringify(await advisor.get({ advisorToken: a.token })),
      before,
    );
  } finally {
    ["DEEPSEEK_API_KEY", "DEEPSEEK_MODEL", "DEEPSEEK_DAILY_CALL_LIMIT"].forEach(
      (key, i) => {
        if (previous[i] === undefined) delete process.env[key];
        else process.env[key] = previous[i];
      },
    );
    await f.db.close();
  }
});
