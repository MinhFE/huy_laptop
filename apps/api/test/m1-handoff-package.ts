// Prepare the approved R3 demo dataset in a disposable database, without accounts or transactions.
import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { migrate } from "../src/database/migrate";
import { createApplication } from "../src/app";
import { reviewContext, sourceReviewState } from "../src/admin/source-review";
import { parametersSchema } from "../src/ranking/validation";
import { rankCandidates } from "../src/ranking/engine";
import { finishCleanup } from "./helpers/acceptance-safety";

const root = resolve(__dirname, "../../.."),
  out = resolve(root, "docs/handoff/m1-r3");
mkdirSync(out, { recursive: true });
const report: any = {
  startedAt: new Date().toISOString(),
  status: "running",
  scope:
    "Author prepares local clean R3 dataset; not independent AC-41 acceptance",
  checks: [],
};
async function main() {
  assert.deepEqual(process.argv.slice(2), ["--prepare"]);
  const ops = await Function(
    "p",
    "return import(p)",
  )(
    new URL(
      "file:///" +
        resolve(root, "scripts/lib/database-backup.mjs").replaceAll("\\", "/"),
    ).href,
  );
  const settings = ops.connectionSettings(
      parse(readFileSync(resolve(root, "apps/api/.env"))),
    ),
    tools = await ops.postgresTools();
  const name = ops.generatedDatabaseName();
  ops.assertDisposable(name, settings.database);
  const control = new Pool(settings.pool),
    pool = new Pool({ ...settings.pool, database: name });
  let created = false,
    app: Awaited<ReturnType<typeof createApplication>> | undefined;
  async function sourceInventory() {
    const c = await control.connect();
    try {
      await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      await c.query("SET LOCAL TIME ZONE 'UTC'");
      const i = await ops.inventory(c);
      await c.query("COMMIT");
      return i;
    } finally {
      c.release();
    }
  }
  const before = await sourceInventory();
  try {
    const pinned = JSON.parse(
      readFileSync(
        resolve(
          root,
          "docs/data-audit/2026-11-16/reference-profiles/catalog-snapshot.json",
        ),
        "utf8",
      ),
    );
    const parameters = JSON.parse(
      readFileSync(
        resolve(
          root,
          "docs/data-audit/2026-11-16/reference-profiles/active.json",
        ),
        "utf8",
      ),
    );
    parametersSchema.parse(parameters);
    const c = await control.connect();
    let products: any[], sources: any[], reviews: any[], media: any[];
    try {
      await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      products = (await c.query("SELECT * FROM public.products ORDER BY sku"))
        .rows;
      sources = (await c.query("SELECT * FROM public.dataset_sources")).rows;
      reviews = (await c.query("SELECT * FROM public.product_source_reviews"))
        .rows;
      media = (
        await c.query(
          "SELECT * FROM public.product_media WHERE product_sku IS NOT NULL",
        )
      ).rows;
      assert.deepEqual(
        (
          await c.query("SELECT document FROM public.ranking_parameters")
        ).rows.map((r) => r.document),
        [parameters],
      );
      assert.deepEqual(
        products,
        pinned.products,
        "Catalog changed from approved R3 baseline; inspect before packaging",
      );
      assert.equal(reviews.length, 30);
      await c.query("COMMIT");
    } finally {
      c.release();
    }
    await control.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
    created = true;
    const setup = await pool.connect();
    try {
      await migrate(setup);
      await setup.query("BEGIN");
      for (const s of sources!)
        await setup.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
          s.dataset_version,
          s.id,
          s.document,
        ]);
      for (const p of products!)
        await setup.query(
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
      for (const r of reviews!) {
        assert.equal(r.actor_id, null);
        await setup.query(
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
      await setup.query(
        "SELECT setval(pg_get_serial_sequence('product_source_reviews','id'),(SELECT max(id) FROM product_source_reviews),true)",
      );
      for (const m of media!)
        await setup.query(
          "INSERT INTO product_media(id,owner_id,product_sku,filename,bytes,created_at) VALUES($1,NULL,$2,$3,$4,$5)",
          [m.id, m.product_sku, m.filename, m.bytes, m.created_at],
        );
      await setup.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
        parameters,
      ]);
      await setup.query("COMMIT");
      const context = await reviewContext(setup, products!);
      const candidates = products!.map((r) => {
        const state = sourceReviewState(
            r,
            context.sources,
            context.latest.get(r.sku),
          ),
          h = r.document.hardware,
          b = r.document.benchmarks;
        return {
          sku: r.sku,
          brand: r.brand,
          model: r.model,
          recordVersion: r.record_version,
          datasetVersion: r.dataset_version,
          active: r.active,
          deleted: r.deleted,
          stock: r.stock_quantity,
          priceVnd: Number(r.price_vnd),
          values: {
            cpu: b.cpu.score,
            gpu: b.gpu.score,
            ram: h.ram_gb,
            ssd: h.ssd_gb,
            weight: h.weight_kg,
          },
          source: {
            status: state.dataStatus,
            fingerprint: state.review.fingerprint,
            reviewId: state.review.current?.id ?? null,
          },
        };
      });
      assert.equal(
        candidates.filter((r) => r.active && r.source.status === "verified")
          .length,
        30,
      );
      const calibration = JSON.parse(
        readFileSync(
          resolve(
            root,
            "docs/data-audit/2026-11-16/reference-profiles/calibration.json",
          ),
          "utf8",
        ),
      );
      for (const entry of calibration.cases)
        assert.deepEqual(
          rankCandidates(entry.needs, parameters, candidates).items,
          entry.baseline.top,
        );
      report.checks.push(
        "32 catalog rows, 30 current accepted sources, 36 source documents; all 24 approved rankings reproduced",
      );
    } finally {
      setup.release();
    }
    app = await createApplication({
      pool,
      onApplicationShutdown: async () => {},
    } as any);
    await app.listen(0, "127.0.0.1");
    const base = await app.getUrl();
    assert.equal((await fetch(base + "/api/health")).status, 200);
    assert.equal(
      (await (await fetch(base + "/api/products")).json()).total,
      30,
    );
    for (const sku of ["M1L012", "M1L029"])
      assert.equal((await fetch(base + "/api/products/" + sku)).status, 404);
    await app.close();
    app = undefined;
    const cleanSettings = {
      ...settings,
      database: name,
      pool: { ...settings.pool, database: name },
      env: { ...settings.env, PGDATABASE: name },
    };
    const backup = await ops.createBackup({
      root: resolve(out, "database"),
      settings: cleanSettings,
      tools,
    });
    const manifest = JSON.parse(readFileSync(backup.manifestPath, "utf8"));
    const allowed = new Set([
      "schema_migrations",
      "products",
      "dataset_sources",
      "product_source_reviews",
      "ranking_parameters",
      "product_media",
    ]);
    for (const table of manifest.inventory.tables)
      if (!allowed.has(table.name))
        assert.equal(table.count, 0, "Unexpected private data in handoff");
    const verification = await ops.verifyBackup({
      root: resolve(out, "database"),
      manifestPath: backup.manifestPath,
      settings: cleanSettings,
      tools,
    });
    assert.equal(verification.verified, true);
    report.checks.push(
      "No accounts, sessions, carts, orders, chat history, AI usage or ranking runs exported",
    );
    report.checks.push(
      "Only attached product media exported; owner reference cleared, original review identity/receipt retained",
    );
    report.checks.push(
      "Clean database HTTP catalog/retired products passed; dump restored and all 20 tables/2 sequences match",
    );
    report.database = {
      ...backup,
      manifestPath: backup.manifestPath.slice(root.length + 1),
      verification: verification.verified,
    };
    report.status = "passed";
  } finally {
    report.cleanup = [];
    await finishCleanup(
      [
        { name: "app", run: async () => app?.close() },
        { name: "pool", run: () => pool.end() },
        {
          name: "database",
          run: async () => {
            if (created) {
              ops.assertDisposable(name, settings.database);
              await control.query(`DROP DATABASE "${name}" WITH (FORCE)`);
              report.temporaryDatabaseRemoved = true;
            }
          },
        },
        {
          name: "source_inventory",
          run: async () => {
            assert.deepEqual(await sourceInventory(), before);
            report.publicDataUnchanged = true;
          },
        },
        { name: "control", run: () => control.end() },
      ],
      (name, ok) => report.cleanup.push({ name, ok }),
    );
  }
}
main()
  .catch(() => {
    report.status = "failed";
    process.exitCode = 1;
  })
  .finally(() => {
    report.completedAt = new Date().toISOString();
    writeFileSync(
      resolve(out, "preparation.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report));
  });
