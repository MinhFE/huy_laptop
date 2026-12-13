import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authDatabase } from "./auth-database";
import { migrate } from "../src/database/migrate";
import { runRanking } from "../src/ranking/repository";
import { replaySnapshot } from "../src/ranking/snapshot";
import { needs, parameters, seedRankingFixture } from "./ranking-fixture";

test("migration is additive/idempotent; no config is active; incomplete runs are captured privately", async () => {
  const f = await authDatabase();
  try {
    await seedRankingFixture(f.pool);
    await migrate(f.pool as any);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM ranking_parameters"))
        .rows[0].n,
      0,
    );
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM products")).rows[0].n,
      1,
    );
    const run = await runRanking(f.pool as any, randomUUID(), needs);
    assert.equal(run.result.status, "parameters_unavailable");
    assert.equal(run.result.items.length, 0);
    const stored = (await f.pool.query("SELECT * FROM ranking_runs")).rows[0];
    assert.equal(stored.id, run.id);
    assert.equal(stored.snapshot.candidates.length, 1);
    assert.equal(stored.snapshot.sourceEvidence.length, 1);
    assert.equal(stored.snapshot.ai.status, "not_called");
    assert.equal(stored.snapshot.ai.model, null);
    assert.ok(!JSON.stringify(stored.snapshot).includes("Synthetic reviewer"));
    assert.deepEqual(replaySnapshot(stored.snapshot), run.result);
    await assert.rejects(() =>
      runRanking(f.pool as any, "not-a-session", needs),
    );
    await assert.rejects(() =>
      runRanking(f.pool as any, randomUUID(), { ...needs, budgetVnd: 0 }),
    );
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM ranking_runs"))
        .rows[0].n,
      1,
    );
  } finally {
    await f.db.close();
  }
});

test("trusted projection rejects changed/reopened sources despite legacy accepted; snapshots remain replayable", async () => {
  const f = await authDatabase();
  try {
    await seedRankingFixture(f.pool);
    await f.pool.query(
      "INSERT INTO ranking_parameters(singleton,document) VALUES(true,$1)",
      [JSON.stringify(parameters())],
    );
    const session = randomUUID(),
      first = await runRanking(f.pool as any, session, needs);
    assert.equal(first.result.items[0].score, "79.166667");
    const stored = (
      await f.pool.query("SELECT snapshot FROM ranking_runs WHERE id=$1", [
        first.id,
      ])
    ).rows[0].snapshot;
    assert.equal(
      stored.sourceEvidence[0].technical.benchmarks.gpu.metric,
      "graphics",
    );
    await f.pool.query(
      "UPDATE products SET price_vnd=20000000,record_version=record_version+1 WHERE sku='FIXTURE'",
    );
    const second = await runRanking(f.pool as any, session, needs);
    assert.equal(second.result.items[0].score, "75.000000");
    assert.deepEqual(replaySnapshot(stored), first.result);
    await f.pool.query(
      "UPDATE dataset_sources SET document=jsonb_set(document,'{evidence_locator}','\"Changed source\"'::jsonb)",
    );
    const changed = await runRanking(f.pool as any, session, needs);
    assert.equal(changed.result.status, "insufficient_data");
    assert.equal(
      changed.result.decisions[0].reasons.includes("unverified_source"),
      true,
    );
    assert.equal(
      (
        await f.pool.query(
          "SELECT document->'quality'->>'m1_data_acceptance' AS state FROM products",
        )
      ).rows[0].state,
      "accepted",
    );
    assert.deepEqual(replaySnapshot(stored), first.result);
    await f.pool.query(
      "UPDATE dataset_sources SET document=jsonb_set(document,'{evidence_locator}','\"Synthetic source\"'::jsonb)",
    );
    await f.pool.query(
      "INSERT INTO product_source_reviews(product_sku,action,actor_name,product_version,technical_fingerprint,checklist,note,snapshot) SELECT product_sku,'reopen',actor_name,product_version,technical_fingerprint,checklist,'Reopened fixture',snapshot FROM product_source_reviews LIMIT 1",
    );
    assert.equal(
      (await runRanking(f.pool as any, session, needs)).result.status,
      "insufficient_data",
    );
    await f.pool.query("DELETE FROM dataset_sources");
    assert.equal(
      (await runRanking(f.pool as any, session, needs)).result.status,
      "insufficient_data",
    );
    await f.pool.query("UPDATE ranking_parameters SET document='{}'::jsonb");
    assert.equal(
      (await runRanking(f.pool as any, session, needs)).result.status,
      "invalid_parameters",
    );
    assert.deepEqual(replaySnapshot(stored), first.result);
    const altered = structuredClone(stored);
    altered.candidates[0].priceVnd = 1;
    assert.throws(() => replaySnapshot(altered), /checksum/);
    const unknown = structuredClone(stored);
    unknown.algorithmVersion = "future";
    assert.throws(() => replaySnapshot(unknown), /version/);
  } finally {
    await f.db.close();
  }
});

test("run insertion failure rolls back and always releases its connection", async () => {
  const f = await authDatabase();
  try {
    await seedRankingFixture(f.pool);
    let released = false,
      rolledBack = false;
    const wrapped = {
      connect: async () => ({
        query: async (sql: string, values?: unknown[]) => {
          if (sql.startsWith("INSERT INTO ranking_runs"))
            throw new Error("Intentional snapshot insert failure");
          if (sql === "ROLLBACK") rolledBack = true;
          return f.pool.query(sql, values);
        },
        release: () => {
          released = true;
        },
      }),
    };
    await assert.rejects(
      () => runRanking(wrapped as any, randomUUID(), needs),
      /Intentional snapshot/,
    );
    assert.equal(released, true);
    assert.equal(rolledBack, true);
    assert.equal(
      (await f.pool.query("SELECT count(*)::int AS n FROM ranking_runs"))
        .rows[0].n,
      0,
    );
  } finally {
    await f.db.close();
  }
});
