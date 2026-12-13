// Disposable real PostgreSQL + real Vite browser acceptance; never mutates public.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { createApplication } from "../src/app";
import { migrate } from "../src/database/migrate";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
} from "./helpers/acceptance-safety";
import { withProductImage } from "./admin-fixture";

async function inventory(pool: Pool) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const rows = [];
    for (const { tablename } of (
      await c.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      )
    ).rows) {
      const name = '"' + tablename.replaceAll('"', '""') + '"';
      rows.push({
        table: tablename,
        ...(
          await c.query(
            `SELECT count(*)::int AS rows,md5(coalesce(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text)),'')) AS hash FROM public.${name} t`,
          )
        ).rows[0],
      });
    }
    await c.query("COMMIT");
    return rows;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
async function main() {
  assert.deepEqual(process.argv.slice(2), ["--isolated"]);
  const root = resolve(__dirname, "../../.."),
    output = resolve(root, "docs/ui-redesign/admin-v1.4/implementation");
  mkdirSync(output, { recursive: true });
  const env = parse(readFileSync(resolve(root, "apps/api/.env"))),
    connectionString = localConnectionString(env.DATABASE_URL, env.PGPASSWORD),
    schema = "acceptance_" + randomUUID().replaceAll("-", "");
  const base = "http://127.0.0.1:5174";
  process.env.APP_ORIGINS = base;
  process.env.NODE_ENV = "test";
  process.env.DEEPSEEK_API_KEY = "isolated-no-key";
  process.env.DEEPSEEK_DAILY_CALL_LIMIT = "0";
  const control = new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10000,
  });
  const pool = new Pool({
    connectionString,
    options: `-c search_path=${schema}`,
    max: 10,
    onConnect: (c) => assertPrivateSchema(c, schema),
  });
  const report: any = {
    startedAt: new Date().toISOString(),
    scope:
      "Private PostgreSQL schema, synthetic product; public table hashes checked",
    checks: [],
    cleanup: [],
  };
  let app: any,
    web: any,
    created = false,
    before: any;
  try {
    before = await inventory(control);
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const c = await pool.connect();
    try {
      await migrate(c);
    } finally {
      c.release();
    }
    app = await createApplication({
      pool,
      onApplicationShutdown: async () => {},
    } as any);
    await app.listen(0, "127.0.0.1");
    const api = await app.getUrl();
    const { createServer } = await import("vite");
    web = await createServer({
      root: resolve(root, "apps/web"),
      configFile: resolve(root, "apps/web/vite.config.js"),
      server: {
        host: "127.0.0.1",
        port: 5174,
        strictPort: true,
        proxy: { "/api": api },
      },
    });
    await web.listen();
    let cookie = "";
    const call = async (path: string, method = "GET", body?: unknown) => {
      const r = await fetch(api + "/api" + path, {
        method,
        headers: {
          Origin: base,
          "Content-Type": "application/json",
          "X-Requested-With": "HuyLaptop",
          Cookie: cookie,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const value = r.headers
        .getSetCookie()
        .find((x) => x.startsWith("huy_session="));
      if (value) cookie = value.split(";")[0];
      return r;
    };
    const register = await call("/auth/register", "POST", {
      name: "Admin kiểm thử",
      email: "evidence@example.test",
      password: "Synthetic-" + randomUUID(),
    });
    assert.equal(register.status, 201);
    await pool.query(
      "UPDATE users SET role='admin' WHERE email='evidence@example.test'",
    );
    const createdProduct = await call("/admin/products", "POST", {
      ...(await withProductImage(call)),
      cpu: "AMD Ryzen 7",
      gpu: "GPU kiểm thử",
      ram: 32,
      ssd: 1024,
      weight: 1.4,
      cpuBenchmark: "Geekbench 6",
      cpuVersion: "6.2.2",
      cpuScore: 12000,
      cpuSource: "https://example.test/review",
      cpuAccessed: "2026-11-01",
      gpuBenchmark: "Time Spy",
      gpuScore: 8000,
      gpuSource: "https://example.test/review",
      gpuAccessed: "2026-11-01",
      conditions:
        "32GB RAM, 1TB SSD, Performance mode, same run; weight 1.4 kg excluding charger.",
    });
    assert.equal(createdProduct.status, 201);
    await pool.query(
      "UPDATE products SET document=jsonb_set(document,'{quality,issues}',$1) WHERE sku='ADMINTEST1'",
      [JSON.stringify(["confirm_tested_ssd_capacity"])],
    );
    const path = "/admin/products/ADMINTEST1",
      detail = async () => {
        const r = await call(path);
        assert.equal(r.status, 200);
        return r.json();
      },
      edit = async (changes: any) => {
        const d = await detail(),
          { sku, ...body } = d.form;
        const r = await call(path, "PATCH", {
          ...body,
          ...changes,
          version: d.version,
        });
        assert.equal(r.status, 200);
        return r.json();
      };
    const { runReviewEvidence } =
      await import("../../../scripts/check-review-evidence.mjs");
    report.checks = await runReviewEvidence({
      base,
      cookie,
      call,
      detail,
      edit,
      output,
    });
    // Competing confirmations must serialize on the product row.
    let d = await detail();
    if (d.review.current) {
      const r = await call(path + "/source-review/reopen", "POST", {
        version: d.version,
        fingerprint: d.review.fingerprint,
      });
      assert.equal(r.status, 201);
      d = await r.json();
    }
    const payload = {
      version: d.version,
      fingerprint: d.review.fingerprint,
      checklist: { configuration: true, cpu: true, gpu: true, conflicts: true },
      note: "Synthetic race check",
    };
    const count = d.review.history.length;
    const responses = await Promise.all([
      call(path + "/source-review", "POST", payload),
      call(path + "/source-review", "POST", payload),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await detail()).review.history.length, count + 1);
    report.checks.push(
      "PostgreSQL concurrent confirmation: one success, one stale conflict, one history event",
    );
    report.status = "passed";
  } catch (e) {
    report.status = "failed";
    report.error = String(e);
    throw e;
  } finally {
    try {
      await finishCleanup(
        [
          {
            name: "web closed",
            run: async () => {
              await web?.close();
            },
          },
          {
            name: "API closed",
            run: async () => {
              await app?.close();
            },
          },
          { name: "private connections closed", run: () => pool.end() },
          {
            name: "private schema removed",
            run: async () => {
              if (created) {
                assert.match(schema, /^acceptance_[a-f0-9]{32}$/);
                await control.query(`DROP SCHEMA "${schema}" CASCADE`);
              }
            },
          },
          {
            name: "public table hashes unchanged",
            run: async () => {
              if (before) {
                const after = await inventory(control);
                assert.deepEqual(after, before);
                report.publicTables = after.length;
              }
            },
          },
          { name: "control closed", run: () => control.end() },
        ],
        (name, ok) => report.cleanup.push({ name, ok }),
      );
    } finally {
      report.finishedAt = new Date().toISOString();
      writeFileSync(
        resolve(output, "checks.json"),
        JSON.stringify(report, null, 2),
      );
    }
  }
  console.log(JSON.stringify(report, null, 2));
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
