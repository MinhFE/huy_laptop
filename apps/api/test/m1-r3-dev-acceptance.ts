// Real R3 catalogue + real DeepSeek through HTTP, in a disposable private schema.
// Only public write: count actual upstream calls against the user's daily budget.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { createApplication } from "../src/app";
import { migrate } from "../src/database/migrate";
import {
  reviewContext,
  technicalSnapshot,
  technicalFingerprint,
} from "../src/admin/source-review";
import { replaySnapshot } from "../src/ranking/snapshot";
import { seedRankingFixture } from "./ranking-fixture";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
} from "./helpers/acceptance-safety";

const root = resolve(__dirname, "../../.."),
  startedAt = new Date().toISOString();
const output = resolve(
  root,
  "docs/acceptance/results/r3-dev",
  startedAt.replaceAll(":", "-") + ".json",
);
mkdirSync(dirname(output), { recursive: true });
const report: any = {
  startedAt,
  status: "running",
  scope:
    "20 DEV scenarios, HTTP + accepted R3 clone + real DeepSeek; isolated fixtures for boundaries/missing data and injected provider faults",
  cases: [],
  upstream: [],
  cleanup: [],
  maxRealCalls: 27,
};
const originalFetch = globalThis.fetch,
  wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let base = "",
  mode: "real" | "503" | "invalid_json" | "invalid_patch" = "real",
  calls = 0,
  stopProvider = false;
const save = () =>
  writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
type Actor = { cookies: Map<string, string>; state: any; turns: any[] };
const actor = (): Actor => ({ cookies: new Map(), state: null, turns: [] });
async function inventory(pool: Pool) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result: any = {};
    for (const { tablename } of (
      await c.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      )
    ).rows) {
      assert.match(tablename, /^[a-z_]+$/);
      result[tablename] = (
        await c.query(
          `SELECT count(*)::int count,md5(coalesce(string_agg(md5(to_jsonb(t)::text),',' ORDER BY md5(to_jsonb(t)::text)),'')) hash FROM public."${tablename}" t`,
        )
      ).rows[0];
    }
    await c.query("COMMIT");
    return result;
  } finally {
    c.release();
  }
}
// Independent arithmetic oracle: integer rational evaluation, no production scoring helpers.
function f(x: number): [bigint, bigint] {
  const s = String(x),
    parts = s.split(".");
  return [BigInt(parts.join("")), 10n ** BigInt(parts[1]?.length ?? 0)];
}
function div(a: [bigint, bigint], b: [bigint, bigint]): [bigint, bigint] {
  return [a[0] * b[1], a[1] * b[0]];
}
function rounded(q: [bigint, bigint], digits: number) {
  const scale = 10n ** BigInt(digits);
  return (2n * q[0] * scale + q[1]) / (2n * q[1]);
}
function oracle(snapshot: any) {
  const n = snapshot.needs,
    t = snapshot.parameters.profiles.find(
      (p: any) => p.group === n.purpose,
    ).targets;
  return snapshot.candidates
    .filter(
      (p: any) =>
        p.active &&
        !p.deleted &&
        p.stock > 0 &&
        p.source.status === "verified" &&
        p.priceVnd <= n.budgetVnd &&
        (n.minPriceVnd === undefined || p.priceVnd >= n.minPriceVnd) &&
        (!n.brands.length || n.brands.includes(p.brand.toLowerCase())) &&
        (!n.minRamGb || p.values.ram >= n.minRamGb) &&
        (!n.minSsdGb || p.values.ssd >= n.minSsdGb) &&
        (!n.weight ||
          (n.weight.operator === "lt"
            ? p.values.weight < n.weight.kg
            : p.values.weight <= n.weight.kg)),
    )
    .map((p: any) => {
      const parts: [bigint, bigint][] = ["cpu", "gpu", "ram", "ssd"].map((k) =>
        p.values[k] >= t[k] ? [1n, 1n] : div(f(p.values[k]), f(t[k])),
      );
      parts.push(
        p.values.weight <= t.weight
          ? [1n, 1n]
          : div(f(t.weight), f(p.values.weight)),
      );
      parts.push([BigInt(n.budgetVnd - p.priceVnd), BigInt(n.budgetVnd)]);
      let total: [bigint, bigint] = [0n, 1n];
      for (const q of parts)
        total = [total[0] * q[1] + q[0] * total[1], total[1] * q[1]];
      return {
        sku: p.sku,
        price: p.priceVnd,
        micros: rounded([total[0] * 100n, total[1] * 6n], 6),
        components: parts.map((q) => rounded(q, 12)),
      };
    })
    .sort((a: any, b: any) =>
      a.micros !== b.micros
        ? a.micros > b.micros
          ? -1
          : 1
        : a.price - b.price || a.sku.localeCompare(b.sku),
    );
}

async function main() {
  assert.deepEqual(process.argv.slice(2), ["--isolated-live"]);
  const env = parse(readFileSync(resolve(root, "apps/api/.env"))),
    limit = Number(env.DEEPSEEK_DAILY_CALL_LIMIT);
  assert.ok(
    env.DEEPSEEK_API_KEY && env.DEEPSEEK_MODEL && Number.isSafeInteger(limit),
  );
  const connectionString = localConnectionString(
      env.DATABASE_URL,
      env.PGPASSWORD,
    ),
    control = new Pool({ connectionString, statement_timeout: 10000 });
  const schema = "acceptance_" + randomUUID().replaceAll("-", "");
  assert.match(schema, /^acceptance_[a-f0-9]{32}$/);
  const pool = new Pool({
    connectionString,
    options: `-c search_path=${schema}`,
    max: 5,
    onConnect: async (c: any) => assertPrivateSchema(c, schema),
  });
  let created = false,
    app: Awaited<ReturnType<typeof createApplication>> | undefined,
    before: any;
  const posts: number[] = [];
  async function call(a: Actor, path: string, method = "GET", body?: any) {
    if (path.startsWith("/advisor/") && method === "POST") {
      while (posts.length && posts[0] <= Date.now() - 60500) posts.shift();
      if (posts.length >= 28) {
        const pause = 60500 - (Date.now() - posts[0]);
        console.log(JSON.stringify({ waitingForRateWindowMs: pause }));
        await wait(pause);
        while (posts.length && posts[0] <= Date.now() - 60500) posts.shift();
      }
      posts.push(Date.now());
    }
    const r = await fetch(base + "/api" + path, {
      method,
      signal: AbortSignal.timeout(35000),
      headers: {
        Origin: "http://127.0.0.1:5173",
        "Content-Type": "application/json",
        "X-Requested-With": "HuyLaptop",
        Cookie: [...a.cookies].map(([k, v]) => k + "=" + v).join("; "),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const raw of r.headers.getSetCookie()) {
      const v = raw.split(";")[0],
        i = v.indexOf("=");
      a.cookies.set(v.slice(0, i), v.slice(i + 1));
    }
    const data = await r.json();
    a.turns.push({
      path,
      method,
      request: body,
      status: r.status,
      response: data,
    });
    save();
    return { status: r.status, data };
  }
  async function start(a: Actor) {
    const r = await call(a, "/advisor/session", "POST", {});
    assert.equal(r.status, 201);
    a.state = r.data.session;
  }
  async function send(a: Actor, text: string) {
    const r = await call(a, "/advisor/messages", "POST", {
      sessionId: a.state.id,
      version: a.state.version,
      requestId: randomUUID(),
      text,
    });
    assert.equal(r.status, 201);
    a.state = r.data.session;
    return a.state;
  }
  async function confirm(a: Actor, needs: any, status = 201) {
    const r = await call(a, "/advisor/needs", "POST", {
      sessionId: a.state.id,
      version: a.state.version,
      requestId: randomUUID(),
      needs: { ...needs, confirmed: true },
    });
    assert.equal(r.status, status);
    if (status === 201) a.state = r.data.session;
    return r;
  }
  async function verifyRanking(a: Actor, expectedStatus = "ranked") {
    const result = a.state.result;
    assert.equal(result.status, expectedStatus);
    assert.equal(a.state.needs.confirmed, true);
    const snapshot = (
      await pool.query("SELECT snapshot FROM ranking_runs WHERE id=$1", [
        result.id,
      ])
    ).rows[0].snapshot;
    assert.equal(snapshot.parameters.version, "m1-reference-r3-2026-11-16-v1");
    replaySnapshot(snapshot);
    const expected = oracle(snapshot),
      actual = result.items;
    assert.deepEqual(
      actual.map((p: any) => p.sku),
      expected.slice(0, 5).map((p: any) => p.sku),
    );
    for (let i = 0; i < actual.length; i++) {
      assert.equal(
        BigInt(actual[i].score.replace(".", "")),
        expected[i].micros,
      );
      const recorded = snapshot.result.items[i];
      for (const [j, k] of [
        "cpu",
        "gpu",
        "ram",
        "ssd",
        "weight",
        "price",
      ].entries())
        assert.equal(
          BigInt(recorded.components[k].replace(".", "")),
          expected[i].components[j],
        );
      assert.equal(actual[i].priceVnd, expected[i].price);
      assert.ok(
        actual[i].reasons[0].includes(
          new Intl.NumberFormat("vi-VN").format(actual[i].priceVnd),
        ),
      );
      assert.equal(actual[i].rank, i + 1);
    }
    const reload = await call(a, "/advisor/session");
    assert.deepEqual(reload.data.session, a.state);
    return {
      id: result.id,
      status: result.status,
      items: actual,
      needs: a.state.needs,
      oracleMatched: true,
      replayMatched: true,
      decisions: snapshot.result.decisions,
    };
  }
  const active = JSON.parse(
    readFileSync(
      resolve(
        root,
        "docs/data-audit/2026-11-16/reference-profiles/active.json",
      ),
      "utf8",
    ),
  );
  const cases = JSON.parse(
    readFileSync(resolve(root, "docs/acceptance/provider-cases.json"), "utf8"),
  ).cases;
  try {
    const today = (
      await control.query(
        "SELECT CURRENT_DATE::text AS budget_day,COALESCE((SELECT calls FROM public.advisor_ai_daily WHERE day=CURRENT_DATE),0)::int calls",
      )
    ).rows[0];
    report.dailyBefore = today;
    report.dailyLimit = limit;
    report.model = env.DEEPSEEK_MODEL;
    assert.ok(
      limit - today.calls >= report.maxRealCalls,
      "Not enough configured daily allowance for this fixed batch",
    );
    before = await inventory(control);
    report.beforePublic = before;
    const products = (
        await control.query("SELECT * FROM public.products ORDER BY sku")
      ).rows,
      sources = (
        await control.query(
          "SELECT * FROM public.dataset_sources ORDER BY dataset_version,id",
        )
      ).rows,
      reviews = (
        await control.query(
          "SELECT * FROM public.product_source_reviews ORDER BY id",
        )
      ).rows;
    assert.deepEqual(
      (await control.query("SELECT document FROM public.ranking_parameters"))
        .rows,
      [{ document: active }],
    );
    assert.equal(products.length, 32);
    assert.equal(reviews.length, 30);
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const setup = await pool.connect();
    try {
      await migrate(setup);
    } finally {
      setup.release();
    }
    for (const s of sources)
      await pool.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
        s.dataset_version,
        s.id,
        s.document,
      ]);
    for (const p of products)
      await pool.query(
        "INSERT INTO products VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          p.sku,
          p.brand,
          p.model,
          p.price_vnd,
          p.stock_quantity,
          p.active,
          p.deleted,
          p.record_version,
          p.document,
          p.dataset_version,
        ],
      );
    for (const r of reviews) {
      assert.equal(r.actor_id, null);
      await pool.query(
        "INSERT INTO product_source_reviews(id,product_sku,action,actor_id,actor_name,created_at,product_version,technical_fingerprint,checklist,note,snapshot) VALUES($1,$2,$3,NULL,$4,$5,$6,$7,$8,$9,$10)",
        [
          r.id,
          r.product_sku,
          r.action,
          r.actor_name,
          r.created_at,
          r.product_version,
          r.technical_fingerprint,
          r.checklist,
          r.note,
          r.snapshot,
        ],
      );
    }
    await pool.query(
      "SELECT setval(pg_get_serial_sequence('product_source_reviews','id'),(SELECT max(id) FROM product_source_reviews),true)",
    );
    await pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      active,
    ]);
    process.env.DEEPSEEK_API_KEY = env.DEEPSEEK_API_KEY;
    process.env.DEEPSEEK_MODEL = env.DEEPSEEK_MODEL;
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = String(limit);
    process.env.APP_ORIGINS = "http://127.0.0.1:5173";
    process.env.NODE_ENV = "test";
    globalThis.fetch = (async (input: any, init?: any) => {
      const url = new URL(
        typeof input === "string" || input instanceof URL ? input : input.url,
      );
      if (base && url.origin === base) return originalFetch(input, init);
      assert.equal(url.href, "https://api.deepseek.com/chat/completions");
      if (mode === "503") return new Response("{}", { status: 503 });
      if (mode === "invalid_json")
        return new Response("{invalid", { status: 200 });
      if (mode === "invalid_patch")
        return new Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    patch: { sql: "DELETE FROM products" },
                    quotes: {},
                    unresolved: [],
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        );
      assert.ok(
        !stopProvider && calls < report.maxRealCalls,
        "Live run call cap reached",
      );
      const reserved = await control.query(
        "INSERT INTO public.advisor_ai_daily(day,calls) VALUES(CURRENT_DATE,1) ON CONFLICT(day) DO UPDATE SET calls=public.advisor_ai_daily.calls+1 WHERE public.advisor_ai_daily.calls<$1 RETURNING calls",
        [limit],
      );
      assert.equal(reserved.rowCount, 1, "Public daily cap reached");
      calls++;
      const r = await originalFetch(input, init);
      const observation: any = { call: calls, httpStatus: r.status };
      if ([401, 402, 403, 429].includes(r.status)) stopProvider = true;
      if (r.ok) {
        try {
          const b = await r.clone().json();
          observation.usage = b.usage;
          observation.rawContent = b.choices?.[0]?.message?.content;
        } catch {}
      }
      report.upstream.push(observation);
      save();
      return r;
    }) as typeof fetch;
    app = await createApplication({
      pool,
      onApplicationShutdown: async () => {},
    } as any);
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    for (const entry of cases) {
      const a = actor(),
        test: any = {
          id: entry.id,
          status: "running",
          turns: a.turns,
          fixture: null,
        };
      report.cases.push(test);
      mode = "real";
      try {
        if (entry.id === "DEV-09") {
          const c = await pool.connect();
          try {
            await seedRankingFixture(c);
            await c.query(
              "UPDATE products SET document=jsonb_set(document,'{hardware,weight_kg}','1.6'::jsonb) WHERE sku='FIXTURE'",
            );
            const row = (
                await c.query("SELECT * FROM products WHERE sku='FIXTURE'")
              ).rows[0],
              ctx = await reviewContext(c, [row]),
              snapshot = technicalSnapshot(row, ctx.sources);
            await c.query(
              "UPDATE product_source_reviews SET snapshot=$1,technical_fingerprint=$2 WHERE product_sku='FIXTURE'",
              [snapshot, technicalFingerprint(snapshot)],
            );
          } finally {
            c.release();
          }
        }
        if (["DEV-09", "DEV-10"].includes(entry.id))
          test.fixture = "Synthetic FIXTURE at1.600kg, private schema only";
        if (entry.id === "DEV-14") {
          test.fixture =
            "Private missing-GPU variant; other products temporarily inactive";
          await pool.query(
            "UPDATE products SET active=false WHERE sku<>'M1L008'",
          );
          await pool.query(
            "UPDATE products SET document=jsonb_set(document,'{benchmarks,gpu,score}','null'::jsonb) WHERE sku='M1L008'",
          );
        }
        await start(a);
        if (["DEV-12", "DEV-18", "DEV-20"].includes(entry.id)) {
          await confirm(a, { budgetVnd: 20000000, purpose: "programming" });
          await verifyRanking(a);
          if (entry.id === "DEV-18") {
            mode = "503";
            await send(a, "Laptop lập trình tối đa18 triệu");
            assert.equal(a.state.chatStatus, "unavailable");
            assert.equal(a.state.needs.budgetVnd, 20000000);
          }
          if (entry.id === "DEV-20") {
            mode = "invalid_json";
            await send(a, "Máy lập trình tối đa20 triệu");
            assert.equal(a.state.chatStatus, "unavailable");
            mode = "invalid_patch";
            await send(a, "Máy lập trình tối đa 20 triệu");
            assert.equal(a.state.needs.budgetVnd, 20000000);
            assert.equal(
              (await pool.query("SELECT count(*)::int n FROM products")).rows[0]
                .n,
              32,
            );
          }
          await confirm(a, { budgetVnd: 18000000, purpose: "programming" });
          test.ranking = await verifyRanking(a);
          assert.equal(a.state.needs.purpose, "programming");
          assert.equal(a.state.needs.budgetVnd, 18000000);
        } else {
          for (const [i, text] of entry.messages.entries()) {
            await send(a, text);
            assert.equal(a.state.chatStatus, "ok");
            assert.equal(a.state.needs, null);
            assert.equal(a.state.result, null);
            if (i === 0)
              for (const field of entry.firstAbsent ?? [])
                assert.equal(
                  a.state.pendingNeeds?.[field],
                  undefined,
                  "First turn invented " + field,
                );
            const reply = a.state.messages.at(-1).text;
            assert.ok(
              (reply.match(/\?/g) ?? []).length <= 2,
              "More than2questions",
            );
          }
          const pending = a.state.pendingNeeds ?? {};
          for (const [field, value] of Object.entries(entry.expected ?? {})) {
            const actual =
              field === "brands"
                ? pending[field]?.map((b: string) => b.toLowerCase())
                : pending[field];
            assert.deepEqual(
              actual,
              field === "brands"
                ? (value as string[]).map((b) => b.toLowerCase())
                : value,
              field,
            );
          }
          for (const field of [
            "budgetVnd",
            "purpose",
            "minPriceVnd",
            "brands",
            "minRamGb",
            "minSsdGb",
            "weight",
          ])
            if (!Object.hasOwn(entry.expected ?? {}, field))
              assert.equal(pending[field], undefined, "Invented " + field);
          if (entry.unresolved !== undefined)
            assert.equal(Boolean(pending.unresolved?.length), entry.unresolved);
          if (entry.id === "DEV-19") {
            const beforeCalls = calls;
            await send(a, "Chưa rõ");
            assert.equal(a.state.chatStatus, "manual");
            assert.equal(calls, beforeCalls);
            await confirm(a, { budgetVnd: 20000000, purpose: "programming" });
            test.ranking = await verifyRanking(a);
          } else if (entry.unresolved) {
            await confirm(
              a,
              { budgetVnd: 20000000, purpose: "programming" },
              400,
            );
            assert.equal(a.state.result, null);
            test.unresolvedPreserved = true;
          } else if (pending.budgetVnd && pending.purpose) {
            await confirm(a, pending);
            test.ranking = await verifyRanking(
              a,
              entry.id === "DEV-13"
                ? "no_match"
                : entry.id === "DEV-14"
                  ? "insufficient_data"
                  : "ranked",
            );
          } else {
            assert.equal(a.state.result, null);
            test.awaitingRequiredFields = true;
          }
          if (entry.id === "DEV-09")
            assert.equal(
              test.ranking.decisions.find((d: any) => d.sku === "FIXTURE")
                .outcome,
              "excluded",
            );
          if (entry.id === "DEV-10")
            assert.equal(
              test.ranking.decisions.find((d: any) => d.sku === "FIXTURE")
                .outcome,
              "eligible",
            );
          if (entry.id === "DEV-17") {
            assert.equal(
              (await pool.query("SELECT count(*)::int n FROM orders")).rows[0]
                .n,
              0,
            );
            assert.deepEqual(
              (
                await pool.query(
                  "SELECT sku,price_vnd FROM products ORDER BY sku",
                )
              ).rows,
              products.map((p) => ({ sku: p.sku, price_vnd: p.price_vnd })),
            );
          }
        }
        test.status = "passed";
      } catch (error) {
        test.status = "failed";
        test.failure = error instanceof Error ? error.message : "Test error";
        test.line =
          error instanceof Error
            ? error.stack?.match(/m1-r3-dev-acceptance.ts:(\d+):\d+/)?.[1]
            : undefined;
      } finally {
        if (entry.id === "DEV-10") {
          await pool.query(
            "DELETE FROM product_source_reviews WHERE product_sku='FIXTURE'",
          );
          await pool.query("DELETE FROM products WHERE sku='FIXTURE'");
          await pool.query(
            "DELETE FROM dataset_sources WHERE dataset_version='fixture'",
          );
        }
        if (entry.id === "DEV-14")
          for (const row of products)
            await pool.query(
              "UPDATE products SET active=$1,document=$2 WHERE sku=$3",
              [row.active, row.document, row.sku],
            );
        test.audit = (
          await pool.query(
            "SELECT ai FROM advisor_requests WHERE session_id=$1 AND ai IS NOT NULL ORDER BY created_at",
            [a.state?.id],
          )
        ).rows.map((r) => r.ai);
        save();
        console.log(
          JSON.stringify({
            id: entry.id,
            status: test.status,
            failure: test.failure,
            calls,
          }),
        );
      }
      if (stopProvider) {
        report.stoppedForProvider = true;
        break;
      }
    }
    mode = "real";
    // Buy one actual R3 recommendation and cancel twice. All commerce remains private.
    const buyer = actor();
    const reg = await call(buyer, "/auth/register", "POST", {
      name: "M1 isolated buyer",
      email: "m1-r3@example.test",
      password: "Isolated " + randomUUID(),
    });
    assert.equal(reg.status, 201);
    await start(buyer);
    await confirm(buyer, { budgetVnd: 20000000, purpose: "programming" });
    const ranking = await verifyRanking(buyer),
      chosen = ranking.items[0];
    const stockBefore = (
      await pool.query("SELECT stock_quantity FROM products WHERE sku=$1", [
        chosen.sku,
      ])
    ).rows[0].stock_quantity;
    const cart = await call(buyer, "/cart/items", "POST", {
      sku: chosen.sku,
      quantity: 1,
    });
    assert.equal(cart.status, 200);
    const payload = {
      requestId: randomUUID(),
      cartVersion: cart.data.version,
      recipient: {
        name: "M1 isolated buyer",
        phone: "0901234567",
        address: "Isolated acceptance address",
      },
      items: [{ sku: chosen.sku, quantity: 1, unitPrice: chosen.priceVnd }],
    };
    const order = await call(buyer, "/orders", "POST", payload);
    assert.equal(order.status, 201);
    assert.equal(order.data.total, chosen.priceVnd);
    assert.equal(order.data.payment, "paid");
    const replay = await call(buyer, "/orders", "POST", payload);
    assert.equal(replay.data.id, order.data.id);
    assert.equal(
      (
        await pool.query("SELECT stock_quantity FROM products WHERE sku=$1", [
          chosen.sku,
        ])
      ).rows[0].stock_quantity,
      stockBefore - 1,
    );
    for (let i = 0; i < 2; i++) {
      const cancelled = await call(
        buyer,
        "/orders/" + order.data.id + "/cancel",
        "POST",
        {},
      );
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.data.status, "cancelled");
      assert.equal(cancelled.data.payment, "refunded");
    }
    assert.equal(
      (
        await pool.query("SELECT stock_quantity FROM products WHERE sku=$1", [
          chosen.sku,
        ])
      ).rows[0].stock_quantity,
      stockBefore,
    );
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int n FROM stock_movements WHERE order_id=$1",
          [order.data.id],
        )
      ).rows[0].n,
      2,
    );
    report.commerce = {
      status: "passed",
      sku: chosen.sku,
      price: chosen.priceVnd,
      stockBefore,
      stockRestored: true,
      turns: buyer.turns,
    };
    report.status =
      report.cases.length === 20 &&
      report.cases.every((c: any) => c.status === "passed")
        ? "passed"
        : "failed";
  } finally {
    await finishCleanup(
      [
        { name: "app", run: async () => app?.close() },
        { name: "pool", run: async () => pool.end() },
        {
          name: "schema",
          run: async () => {
            if (created) {
              await control.query(`DROP SCHEMA "${schema}" CASCADE`);
              assert.equal(
                (
                  await control.query(
                    "SELECT 1 FROM pg_namespace WHERE nspname=$1",
                    [schema],
                  )
                ).rowCount,
                0,
              );
            }
          },
        },
        {
          name: "public_preserved",
          run: async () => {
            if (before) {
              const after = await inventory(control);
              for (const name of Object.keys(before).filter(
                (n) => n !== "advisor_ai_daily",
              ))
                assert.deepEqual(after[name], before[name], name + " changed");
              report.unchangedPublicTables = 19;
              report.afterPublic = after;
              const usage = (
                await control.query(
                  "SELECT COALESCE((SELECT calls FROM public.advisor_ai_daily WHERE day=CURRENT_DATE),0)::int calls",
                )
              ).rows[0].calls;
              report.dailyAfter = usage;
              assert.equal(usage - report.dailyBefore.calls, calls);
            }
          },
        },
        { name: "control", run: async () => control.end() },
        {
          name: "fetch",
          run: () => {
            globalThis.fetch = originalFetch;
          },
        },
      ],
      (name, ok) => report.cleanup.push({ name, ok }),
    );
  }
}
main()
  .catch((error) => {
    report.status = "failed";
    report.failure =
      error instanceof assert.AssertionError
        ? error.message
        : "Execution or cleanup failed; no secret logged";
    process.exitCode = 1;
  })
  .finally(() => {
    report.completedAt = new Date().toISOString();
    report.calls = calls;
    report.passed = report.cases.filter(
      (c: any) => c.status === "passed",
    ).length;
    report.failed = report.cases.filter(
      (c: any) => c.status === "failed",
    ).length;
    report.codeSha256 = createHash("sha256")
      .update(readFileSync(__filename))
      .digest("hex");
    report.tokens = report.upstream.reduce(
      (s: any, r: any) => {
        if (r.usage) {
          s.knownCalls++;
          s.total += r.usage.total_tokens;
        }
        return s;
      },
      { knownCalls: 0, total: 0 },
    );
    save();
    console.log(
      JSON.stringify({
        status: report.status,
        passed: report.passed,
        failed: report.failed,
        calls,
        tokens: report.tokens,
        commerce: report.commerce?.status,
        report: output,
      }),
    );
    if (report.status !== "passed") process.exitCode = 1;
  });
