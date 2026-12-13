import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { migrate } from "../src/database/migrate";
import { runRanking } from "../src/ranking/repository";
import { replaySnapshot } from "../src/ranking/snapshot";
import { needs, parameters, seedRankingFixture } from "./ranking-fixture";

async function main() {
  const control = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });
  const schema = "ranking_check_" + randomUUID().replaceAll("-", "");
  if (!/^ranking_check_[a-f0-9]{32}$/.test(schema))
    throw new Error("Invalid isolated test schema");
  let created = false;
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    options: `-c search_path=${schema}`,
    max: 5,
    statement_timeout: 10000,
  });
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const setup = await pool.connect();
    try {
      await migrate(setup);
      await seedRankingFixture(setup);
      await migrate(setup);
    } finally {
      setup.release();
    }
    await pool.query(
      "INSERT INTO ranking_parameters(singleton,document) VALUES(true,$1)",
      [JSON.stringify(parameters())],
    );
    await assert.rejects(
      () =>
        pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
          JSON.stringify(parameters()),
        ]),
      { code: "23505" },
    );
    await assert.rejects(
      () =>
        pool.query("INSERT INTO ranking_parameters VALUES(false,$1)", [
          JSON.stringify(parameters()),
        ]),
      { code: "23514" },
    );
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM products")).rows[0].n,
      1,
    );
    const session = randomUUID();
    let edited = false;
    const interleaved = {
      connect: async () => {
        const client = await pool.connect();
        return {
          release: () => client.release(),
          query: async (sql: string, values?: unknown[]) => {
            const result = await client.query(sql, values);
            if (!edited && sql.startsWith("SELECT sku,brand")) {
              edited = true;
              const writer = await pool.connect();
              try {
                await writer.query("BEGIN");
                await writer.query(
                  "UPDATE products SET price_vnd=20000000,record_version=record_version+1 WHERE sku='FIXTURE'",
                );
                await writer.query(
                  "UPDATE dataset_sources SET document=jsonb_set(document,'{evidence_locator}','\"Changed concurrently\"'::jsonb)",
                );
                const next = parameters();
                next.version = "synthetic-m1-v2";
                next.profiles[0].targets.gpu = 2500;
                await writer.query(
                  "UPDATE ranking_parameters SET document=$1",
                  [JSON.stringify(next)],
                );
                await writer.query("COMMIT");
              } catch (error) {
                await writer.query("ROLLBACK");
                throw error;
              } finally {
                writer.release();
              }
            }
            return result;
          },
        };
      },
    };
    const first = await runRanking(interleaved as Pool, session, needs);
    assert.equal(edited, true);
    assert.equal(first.result.items[0].score, "79.166667");
    assert.equal(first.result.parameterVersion, "synthetic-m1-v1");
    const snapshot = (
      await pool.query("SELECT snapshot FROM ranking_runs WHERE id=$1", [
        first.id,
      ])
    ).rows[0].snapshot;
    assert.equal(snapshot.candidates[0].priceVnd, 15000000);
    assert.equal(snapshot.sourceEvidence[0].status, "verified");
    assert.equal(
      snapshot.sourceEvidence[0].technical.sources.FIXTURE.evidence_locator,
      "Synthetic source",
    );
    assert.deepEqual(replaySnapshot(snapshot), first.result);
    const second = await runRanking(pool, session, needs);
    assert.equal(second.result.status, "insufficient_data");
    assert.equal(second.result.parameterVersion, "synthetic-m1-v2");
    await pool.query(
      "UPDATE dataset_sources SET document=jsonb_set(document,'{evidence_locator}','\"Synthetic source\"'::jsonb)",
    );
    const third = await runRanking(pool, session, needs);
    assert.equal(third.result.items[0].score, "83.333333");
    assert.deepEqual(replaySnapshot(snapshot), first.result);
    const before = (
      await pool.query("SELECT count(*)::int AS n FROM ranking_runs")
    ).rows[0].n;
    await pool.query(`CREATE FUNCTION reject_rank_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Intentional ranking insert failure'; END $$;
   CREATE TRIGGER reject_rank_insert BEFORE INSERT ON ranking_runs FOR EACH ROW EXECUTE FUNCTION reject_rank_insert();`);
    await assert.rejects(
      () => runRanking(pool, session, needs),
      /Intentional ranking insert failure/,
    );
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM ranking_runs")).rows[0]
        .n,
      before,
    );
    console.log(
      "PASS: isolated PostgreSQL migration/singleton constraints, concurrent product/source/parameter snapshot consistency, historical replay and atomic rollback.",
    );
  } finally {
    await pool.end();
    // Only the schema created and validated by this invocation is removed.
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
}
main().catch((error) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : "Ranking PostgreSQL verification failed.",
  );
  process.exitCode = 1;
});
