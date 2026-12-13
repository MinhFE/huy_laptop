import "reflect-metadata";
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { migrate } from "../src/database/migrate";
import { AdvisorService } from "../src/advisor/service";
import { summarizeNeeds } from "../src/advisor/conversation";
import { needs, parameters, seedRankingFixture } from "./ranking-fixture";

async function main() {
  process.env.DEEPSEEK_API_KEY = "";
  process.env.DEEPSEEK_DAILY_CALL_LIMIT = "0";
  const control = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });
  const schema = "advisor_check_" + randomUUID().replaceAll("-", "");
  if (!/^advisor_check_[a-f0-9]{32}$/.test(schema))
    throw new Error("Invalid test schema");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    options: `-c search_path=${schema}`,
    max: 5,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10000,
  });
  let created = false;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const setup = await pool.connect();
    try {
      await migrate(setup);
      await migrate(setup);
      await seedRankingFixture(setup);
    } finally {
      setup.release();
    }
    await pool.query("INSERT INTO ranking_parameters VALUES(true,$1)", [
      JSON.stringify(parameters()),
    ]);
    const advisor = new AdvisorService({ pool } as any),
      start = await advisor.start({}),
      identity = { advisorToken: start.token };
    await pool.query(
      "UPDATE advisor_sessions SET pending_needs=$2,chat_status='ok',messages=$3 WHERE id=$1",
      [
        start.state.id,
        JSON.stringify(needs),
        JSON.stringify([{ role: "assistant", text: summarizeNeeds(needs) }]),
      ],
    );
    const body = {
      sessionId: start.state.id,
      version: 0,
      requestId: randomUUID(),
      needs,
    };
    const concurrent = await Promise.allSettled([
      advisor.confirm(identity, body),
      advisor.confirm(identity, { ...body, requestId: randomUUID() }),
    ]);
    assert.equal(concurrent.filter((x) => x.status === "fulfilled").length, 1);
    const rejected = concurrent.find(
      (x) => x.status === "rejected",
    ) as PromiseRejectedResult;
    assert.equal(rejected.reason.status, 409);
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
    const saved = (await advisor.get(identity))!;
    assert.equal(saved.version, 2);
    assert.equal(saved.result?.items[0].score, "79.166667");
    await pool.query(
      "UPDATE advisor_sessions SET pending_needs=$2,chat_status='ok',messages=$3 WHERE id=$1",
      [
        start.state.id,
        JSON.stringify(needs),
        JSON.stringify([{ role: "assistant", text: summarizeNeeds(needs) }]),
      ],
    );
    const beforeFailure = await advisor.get(identity);
    await pool.query(`CREATE FUNCTION reject_advisor_request() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Intentional advisor request failure'; END $$;
   CREATE TRIGGER reject_advisor_request BEFORE INSERT ON advisor_requests FOR EACH ROW EXECUTE FUNCTION reject_advisor_request();`);
    await assert.rejects(
      () =>
        advisor.confirm(identity, {
          ...body,
          version: saved.version,
          requestId: randomUUID(),
        }),
      /Intentional/,
    );
    assert.deepEqual(await advisor.get(identity), beforeFailure);
    assert.equal(
      (await pool.query("SELECT count(*)::int AS n FROM ranking_runs")).rows[0]
        .n,
      1,
    );
    console.log(
      "PASS: advisor isolated PostgreSQL migration, competing version updates, one atomic ranking snapshot and full confirmation rollback.",
    );
  } finally {
    await pool.end();
    if (created) await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
}
main().catch((error) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : "Advisor PostgreSQL verification failed.",
  );
  process.exitCode = 1;
});
