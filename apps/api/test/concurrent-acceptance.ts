// HTTP acceptance on a disposable PostgreSQL schema. Never seed public or call AI.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { cpus, totalmem, platform, release } from "node:os";
import { parse } from "dotenv";
import { Pool } from "pg";
import { createApplication } from "../src/app";
import { migrate } from "../src/database/migrate";
import { seedRankingFixture, parameters } from "./ranking-fixture";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
  assertOrderAccounting,
} from "./helpers/acceptance-safety";

const root = resolve(__dirname, "../../..");
type Sample = { operation: string; status: number; ms: number };
const samples: Sample[] = [];
const report: any = {
  startedAt: new Date().toISOString(),
  status: "running",
  scope:
    "10 concurrent HTTP sessions; synthetic data; AI budget exhausted; private PostgreSQL schema",
  limitations: [
    "Not live DeepSeek concurrency or latency",
    "Not acceptance of real catalogue evidence or reference parameters",
    "Not browser rendering or a sustained capacity test",
    "No speed pass threshold agreed",
  ],
  checks: [],
};
let stage = "preflight",
  inFlight = 0,
  peakInFlight = 0,
  externalAttempts = 0;
const originalFetch = globalThis.fetch;
let base = "";
function check(label: string, body: () => void) {
  body();
  report.checks.push(label);
}
async function wave<T>(
  items: readonly T[],
  run: (item: T, index: number) => Promise<void>,
) {
  const results = await Promise.allSettled(items.map(run));
  const failed = results.find(
    (r): r is PromiseRejectedResult => r.status === "rejected",
  );
  if (failed) throw failed.reason;
}
async function publicInventory(pool: Pool) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const tables = (
      await c.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      )
    ).rows;
    const result = [];
    for (const { tablename } of tables) {
      const name = '"' + tablename.replaceAll('"', '""') + '"';
      const row = (
        await c.query(
          `SELECT count(*)::int AS rows,md5(coalesce(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text)),'')) AS hash FROM public.${name} t`,
        )
      ).rows[0];
      result.push({ table: tablename, ...row });
    }
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
async function main() {
  assert.deepEqual(
    process.argv.slice(2),
    ["--isolated"],
    "Use --isolated explicitly",
  );
  const env = parse(readFileSync(resolve(root, "apps/api/.env")));
  assert.ok(env.DATABASE_URL, "Missing local DATABASE_URL");
  const connectionString = localConnectionString(
    env.DATABASE_URL,
    env.PGPASSWORD,
  );
  // Replace provider configuration only in this process before starting the app.
  process.env.DEEPSEEK_API_KEY = "isolated-test-no-real-key";
  process.env.DEEPSEEK_MODEL = "isolated-test";
  process.env.DEEPSEEK_DAILY_CALL_LIMIT = "0";
  process.env.APP_ORIGINS = "http://127.0.0.1:5173";
  process.env.NODE_ENV = "test";
  globalThis.fetch = (async (input: any, init?: any) => {
    const target = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
    );
    if (!base || target.origin !== base) {
      externalAttempts++;
      throw new Error("External fetch blocked by acceptance harness");
    }
    return originalFetch(input, init);
  }) as typeof fetch;
  const schema = "acceptance_" + randomUUID().replaceAll("-", "");
  assert.match(schema, /^acceptance_[a-f0-9]{32}$/);
  const control = new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10000,
  });
  let verifiedConnections = 0;
  const poolOptions = {
    connectionString,
    options: `-c search_path=${schema}`,
    max: 10,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10000,
    onConnect: async (client: any) => {
      await assertPrivateSchema(client, schema);
      verifiedConnections++;
    },
  };
  const pool = new Pool(poolOptions);
  let created = false,
    app: Awaited<ReturnType<typeof createApplication>> | undefined,
    before: unknown;
  const users = Array.from({ length: 10 }, (_, i) => ({
    index: i,
    accountId: "",
    cookies: new Map<string, string>(),
    session: null as any,
    cart: null as any,
    order: null as any,
    checkout: null as any,
    needs: {
      confirmed: true,
      budgetVnd: (20 + i) * 1000000,
      purpose: ["office_study", "programming", "gaming"][i % 3],
      brands: [],
      unresolved: [],
    },
  }));
  async function call(
    user: (typeof users)[number],
    operation: string,
    path: string,
    method = "GET",
    body?: unknown,
    origin = "http://127.0.0.1:5173",
  ) {
    const start = performance.now();
    inFlight++;
    peakInFlight = Math.max(peakInFlight, inFlight);
    try {
      const response = await fetch(base + "/api" + path, {
        method,
        signal: AbortSignal.timeout(15000),
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          "X-Requested-With": "HuyLaptop",
          Cookie: [...user.cookies].map(([k, v]) => k + "=" + v).join("; "),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await response.json();
      samples.push({
        operation,
        status: response.status,
        ms: Math.round((performance.now() - start) * 100) / 100,
      });
      for (const raw of response.headers.getSetCookie()) {
        const cookie = raw.split(";")[0],
          at = cookie.indexOf("=");
        user.cookies.set(cookie.slice(0, at), cookie.slice(at + 1));
      }
      return { status: response.status, data };
    } finally {
      inFlight--;
    }
  }
  try {
    before = await publicInventory(control);
    report.environment = {
      platform: platform(),
      osRelease: release(),
      node: process.version,
      cpu: cpus()[0]?.model,
      logicalCpus: cpus().length,
      ramGiB: Math.round(totalmem() / 1024 ** 3),
      postgres: (await control.query("SHOW server_version")).rows[0]
        .server_version,
      poolMax: 10,
      host: "localhost",
    };
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const setup = await pool.connect();
    try {
      await migrate(setup);
      await seedRankingFixture(setup);
    } finally {
      setup.release();
    }
    await pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      JSON.stringify(parameters()),
    ]);
    await pool.query(
      "UPDATE products SET stock_quantity=5 WHERE sku='FIXTURE'",
    );
    app = await createApplication({
      pool,
      onApplicationShutdown: async () => {},
    } as any);
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    stage = "register_setup";
    // Existing scrypt guard admits at most 4 concurrent derivations. Prepare users
    // serially; the measured scenario is 10 already authenticated shopping sessions.
    for (const u of users) {
      const r = await call(u, "register_setup", "/auth/register", "POST", {
        name: "Synthetic " + u.index,
        email: `load${u.index}@example.test`,
        password: "Synthetic only " + randomUUID(),
      });
      assert.equal(r.status, 201);
      assert.equal(r.data.account.role, "customer");
      u.accountId = r.data.account.id;
    }
    check("10 distinct authenticated sessions", () =>
      assert.equal(
        new Set(users.map((u) => u.cookies.get("huy_session"))).size,
        10,
      ),
    );
    const start = performance.now();
    stage = "catalogue";
    await wave(users, async (u) => {
      const r = await call(
        u,
        "catalogue",
        "/products?brand=Fixture&maxPrice=20000000&inStock=true",
      );
      assert.equal(r.status, 200);
      assert.equal(r.data.total, 1);
      assert.equal(r.data.items[0].sku, "FIXTURE");
    });
    await wave(users, async (u) => {
      const r = await call(u, "product", "/products/FIXTURE");
      assert.equal(r.status, 200);
      assert.equal(r.data.commercial.stock_quantity, 5);
    });
    stage = "advisor";
    await wave(users, async (u) => {
      const r = await call(u, "advisor_start", "/advisor/session", "POST", {});
      assert.equal(r.status, 201);
      u.session = r.data.session;
    });
    await wave(users, async (u) => {
      const r = await call(
        u,
        "advisor_budget_limit",
        "/advisor/messages",
        "POST",
        {
          sessionId: u.session.id,
          version: u.session.version,
          requestId: randomUUID(),
          text: "Tôi cần laptop văn phòng, ngân sách tối đa 20 triệu.",
        },
      );
      assert.equal(r.status, 201);
      assert.equal(r.data.session.chatStatus, "budget_exhausted");
      u.session = r.data.session;
    });
    await wave(users, async (u) => {
      const r = await call(u, "advisor_confirm", "/advisor/needs", "POST", {
        sessionId: u.session.id,
        version: u.session.version,
        requestId: randomUUID(),
        needs: u.needs,
      });
      assert.equal(r.status, 201);
      assert.equal(r.data.session.result.status, "ranked");
      assert.equal(r.data.session.result.items[0].sku, "FIXTURE");
      assert.deepEqual(r.data.session.needs, u.needs);
      u.session = r.data.session;
    });
    check(
      "Manual confirmation and ranking work for all 10 sessions after AI budget exhaustion",
      () =>
        assert.equal(new Set(users.map((u) => u.session.result.id)).size, 10),
    );
    stage = "cart";
    await wave(users, async (u) => {
      const r = await call(u, "cart_add", "/cart/items", "POST", {
        sku: "FIXTURE",
        quantity: 1,
      });
      assert.equal(r.status, 200);
      u.cart = r.data;
      u.checkout = {
        requestId: randomUUID(),
        cartVersion: r.data.version,
        recipient: {
          name: "Synthetic " + u.index,
          phone: "0901234567",
          address: "Isolated test address",
        },
        items: [{ sku: "FIXTURE", quantity: 1, unitPrice: 15000000 }],
      };
    });
    stage = "checkout";
    await wave(users, async (u) => {
      const r = await call(u, "checkout", "/orders", "POST", u.checkout);
      assert.ok([201, 409].includes(r.status));
      if (r.status === 201) {
        u.order = r.data;
        assert.equal(r.data.total, 15000000);
        assert.equal(r.data.payment, "paid");
      } else assert.equal(r.data.code, "STOCK_CHANGED");
    });
    const winners = users.filter((u) => u.order),
      losers = users.filter((u) => !u.order);
    check(
      "10 concurrent checkouts for 5 units produce exactly 5 orders and 5 stock conflicts",
      () => {
        assert.equal(winners.length, 5);
        assert.equal(losers.length, 5);
      },
    );
    assert.equal(
      (
        await pool.query(
          "SELECT stock_quantity FROM products WHERE sku='FIXTURE'",
        )
      ).rows[0].stock_quantity,
      0,
    );
    stage = "checkout_replay";
    await wave(
      winners.flatMap((u) => [u, u]),
      async (u) => {
        const r = await call(
          u,
          "checkout_replay",
          "/orders",
          "POST",
          u.checkout,
        );
        assert.equal(r.status, 201);
        assert.equal(r.data.id, u.order.id);
      },
    );
    check(
      "Retrying every successful checkout twice preserves the same order",
      () => assert.equal(new Set(winners.map((u) => u.order.id)).size, 5),
    );
    stage = "ownership";
    await wave(users, async (u) => {
      const other = winners.find((w) => w.index !== u.index)!;
      assert.equal(
        (await call(u, "order_cross_owner", "/orders/" + other.order.id))
          .status,
        404,
      );
      assert.equal(
        (await call(u, "admin_denied", "/admin/orders")).status,
        403,
      );
      assert.equal(
        (
          await call(
            u,
            "csrf_denied",
            "/cart/items",
            "POST",
            { sku: "FIXTURE", quantity: 1 },
            "https://hostile.example.test",
          )
        ).status,
        403,
      );
    });
    check(
      "All sessions are denied cross-owner orders, admin access and hostile-origin writes",
      () => {},
    );
    stage = "cancel";
    await wave(
      winners.flatMap((u) => [u, u]),
      async (u) => {
        const r = await call(
          u,
          "cancel_replay",
          "/orders/" + u.order.id + "/cancel",
          "POST",
          {},
        );
        assert.equal(r.status, 200);
        assert.equal(r.data.status, "cancelled");
        assert.equal(r.data.payment, "refunded");
      },
    );
    stage = "rate_limit";
    const limit = await call(
      users[0],
      "advisor_rate_limit",
      "/advisor/needs",
      "POST",
      {
        sessionId: users[0].session.id,
        version: users[0].session.version,
        requestId: randomUUID(),
        needs: users[0].needs,
      },
    );
    assert.equal(limit.status, 429);
    await wave(users, async (u) => {
      const r = await call(u, "advisor_reload", "/advisor/session");
      assert.equal(r.status, 200);
      assert.deepEqual(r.data.session, u.session);
      const cart = await call(u, "cart_reload", "/cart");
      assert.equal(cart.status, 200);
      assert.equal(cart.data.items.length, u.order ? 0 : 1);
    });
    check(
      "The 31st advisor write returns 429 and saved sessions/carts remain intact",
      () => {},
    );
    stage = "invariants";
    const q = await pool.query(`SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM orders) AS orders,
      (SELECT count(*)::int FROM orders WHERE status='cancelled' AND total_vnd=15000000) AS cancelled,
      (SELECT count(*)::int FROM payments WHERE status='refunded' AND amount_vnd=15000000) AS refunded,
      (SELECT count(*)::int FROM stock_movements WHERE kind='sale' AND quantity=1) AS sales,
      (SELECT count(*)::int FROM stock_movements WHERE kind='restock' AND quantity=1) AS restocks,
      (SELECT stock_quantity FROM products WHERE sku='FIXTURE') AS stock,
      (SELECT count(*)::int FROM ranking_runs) AS rankings,
      (SELECT count(*)::int FROM advisor_requests WHERE status='complete') AS completed_advisor_requests,
      (SELECT count(*)::int FROM advisor_ai_daily) AS provider_budget_rows`);
    report.invariants = q.rows[0];
    check(
      "Database totals: 5 cancellations/refunds/sales/restocks, stock restored to 5, 10 ranking snapshots",
      () =>
        assert.deepEqual(q.rows[0], {
          users: 10,
          orders: 5,
          cancelled: 5,
          refunded: 5,
          sales: 5,
          restocks: 5,
          stock: 5,
          rankings: 10,
          completed_advisor_requests: 20,
          provider_budget_rows: 0,
        }),
    );
    const accounts = (
      await pool.query(`SELECT o.id,o.user_id,o.total_vnd::int AS total,o.status,
      (SELECT jsonb_agg(jsonb_build_object('amount',p.amount_vnd,'status',p.status)) FROM payments p WHERE p.order_id=o.id) AS payments,
      (SELECT jsonb_agg(jsonb_build_object('sku',i.sku,'quantity',i.quantity,'unitPrice',i.unit_price) ORDER BY i.sku) FROM order_items i WHERE i.order_id=o.id) AS items,
      (SELECT jsonb_agg(jsonb_build_object('kind',s.kind,'sku',s.sku,'quantity',s.quantity) ORDER BY s.kind,s.sku) FROM stock_movements s WHERE s.order_id=o.id) AS movements
      FROM orders o ORDER BY o.id`)
    ).rows;
    check(
      "Every order has its correct owner, line item, payment, sale and restock exactly once",
      () =>
        assertOrderAccounting(
          accounts,
          new Map(winners.map((u) => [u.order.id, u.accountId])),
        ),
    );
    report.perOrderAccountingVerified = accounts.length;
    check(
      "Every physical database connection passed the private-schema guard",
      () =>
        assert.ok(
          verifiedConnections > 0 && verifiedConnections === pool.totalCount,
        ),
    );
    report.privateConnectionsVerified = verifiedConnections;
    check("No attempt to call an external provider", () =>
      assert.equal(externalAttempts, 0),
    );
    check("Peak HTTP concurrency is exactly 10", () =>
      assert.equal(peakInFlight, 10),
    );
    report.elapsedMs = Math.round(performance.now() - start);
    report.status = "pass";
  } finally {
    stage = report.status === "pass" ? "cleanup" : stage;
    report.cleanup = [];
    await finishCleanup(
      [
        {
          name: "app",
          run: async () => {
            await app?.close();
          },
        },
        {
          name: "pool",
          run: async () => {
            await pool.end();
          },
        },
        {
          name: "schema",
          run: async () => {
            if (created) {
              await control.query(`DROP SCHEMA "${schema}" CASCADE`);
              report.privateSchemaRemoved =
                (
                  await control.query(
                    "SELECT 1 FROM pg_namespace WHERE nspname=$1",
                    [schema],
                  )
                ).rowCount === 0;
              assert.equal(report.privateSchemaRemoved, true);
            }
          },
        },
        {
          name: "public_inventory",
          run: async () => {
            if (before) {
              const after = await publicInventory(control);
              report.publicTablesUnchanged =
                JSON.stringify(before) === JSON.stringify(after);
              report.publicInventory = after;
              assert.equal(
                report.publicTablesUnchanged,
                true,
                "Public data changed during test; investigate concurrent writers",
              );
            }
          },
        },
        {
          name: "control",
          run: async () => {
            await control.end();
          },
        },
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
    report.status = "fail";
    report.failedStage = stage;
    // No connection strings, secrets, response bodies or cookies in persisted diagnostics.
    report.failure =
      error instanceof assert.AssertionError
        ? "Assertion failed; inspect the named stage and status samples"
        : "Execution or cleanup failed";
    report.assertionLine =
      error instanceof assert.AssertionError
        ? error.stack?.match(/concurrent-acceptance\.ts:(\d+):\d+/)?.[1]
        : undefined;
    process.exitCode = 1;
  })
  .finally(() => {
    report.finishedAt = new Date().toISOString();
    report.peakHttpConcurrency = peakInFlight;
    report.externalFetchAttempts = externalAttempts;
    report.requests = samples.length;
    report.timings = Object.fromEntries(
      [...new Set(samples.map((s) => s.operation))].map((operation) => {
        const rows = samples.filter((s) => s.operation === operation),
          times = rows.map((s) => s.ms).sort((a, b) => a - b);
        return [
          operation,
          {
            n: times.length,
            statuses: rows.reduce(
              (a, s) => {
                a[s.status] = (a[s.status] ?? 0) + 1;
                return a;
              },
              {} as Record<number, number>,
            ),
            p50Ms: times[Math.ceil(times.length * 0.5) - 1],
            p95Ms: times[Math.ceil(times.length * 0.95) - 1],
            maxMs: times.at(-1),
          },
        ];
      }),
    );
    report.samples = samples;
    report.codeSha256 = createHash("sha256")
      .update(readFileSync(__filename))
      .digest("hex");
    report.helperSha256 = createHash("sha256")
      .update(readFileSync(resolve(__dirname, "helpers/acceptance-safety.ts")))
      .digest("hex");
    report.fixtureSha256 = createHash("sha256")
      .update(readFileSync(resolve(__dirname, "ranking-fixture.ts")))
      .digest("hex");
    const output = resolve(
      root,
      "docs/acceptance/results/concurrency",
      report.startedAt.replaceAll(":", "-") + ".json",
    );
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
    console.log(
      JSON.stringify({
        status: report.status,
        failedStage: report.failedStage,
        checks: report.checks.length,
        requests: report.requests,
        peak: peakInFlight,
        report: output,
      }),
    );
  });
