// Regression: independent sessions must not conflict merely because they share an AI quota row.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { migrate } from "../src/database/migrate";
import { AdvisorService } from "../src/advisor/service";
import { fixtureDialogue } from "./helpers/dialogue-fixture";
import {
  localConnectionString,
  assertPrivateSchema,
  finishCleanup,
} from "./helpers/acceptance-safety";

async function main() {
  assert.deepEqual(process.argv.slice(2), ["--isolated"]);
  const env = parse(readFileSync(resolve(__dirname, "../.env"))),
    connectionString = localConnectionString(env.DATABASE_URL, env.PGPASSWORD);
  const schema = "acceptance_" + randomUUID().replaceAll("-", ""),
    control = new Pool({ connectionString }),
    pool = new Pool({
      connectionString,
      options: `-c search_path=${schema}`,
      max: 10,
      onConnect: async (c: any) => assertPrivateSchema(c, schema),
    });
  let created = false;
  try {
    await control.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    const c = await pool.connect();
    try {
      await migrate(c);
    } finally {
      c.release();
    }
    process.env.DEEPSEEK_API_KEY = "offline-regression";
    process.env.DEEPSEEK_MODEL = "offline";
    const advisor = new AdvisorService({ pool } as any);
    let providerCalls = 0;
    advisor.interpret = async (text, current, options) => {
      providerCalls++;
      return fixtureDialogue(text, current, options);
    };
    const send = (s: any) =>
      advisor.send(
        { advisorToken: s.token },
        {
          sessionId: s.state.id,
          version: 0,
          requestId: randomUUID(),
          text: "Máy lập trình tối đa 20 triệu",
        },
      );
    for (const cap of [10, 3]) {
      process.env.DEEPSEEK_DAILY_CALL_LIMIT = String(cap);
      await pool.query("DELETE FROM advisor_ai_daily");
      providerCalls = 0;
      const sessions = [];
      for (let i = 0; i < 10; i++) sessions.push(await advisor.start({}));
      const outcomes = await Promise.allSettled(sessions.map(send));
      const failures = outcomes
        .filter((r) => r.status === "rejected")
        .map((r) => (r as PromiseRejectedResult).reason.status);
      console.log(
        JSON.stringify({
          cap,
          fulfilled: outcomes.length - failures.length,
          rejectedStatuses: failures,
          providerCalls,
        }),
      );
      assert.deepEqual(
        failures,
        [],
        "Distinct sessions must not receive false version conflicts from shared quota contention",
      );
      const states = outcomes.map(
        (r) => (r as PromiseFulfilledResult<any>).value,
      );
      assert.equal(states.filter((s) => s.chatStatus === "ok").length, cap);
      assert.equal(
        states.filter((s) => s.chatStatus === "budget_exhausted").length,
        10 - cap,
      );
      assert.equal(providerCalls, cap);
      assert.equal(
        (
          await pool.query(
            "SELECT calls FROM advisor_ai_daily WHERE day=CURRENT_DATE",
          )
        ).rows[0].calls,
        cap,
      );
      for (const s of sessions) {
        const state = await advisor.get({ advisorToken: s.token });
        assert.equal(state?.version, 2);
        assert.equal(
          state?.messages.filter((m) => m.role === "user").length,
          1,
        );
      }
    }
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "10";
    await pool.query("DELETE FROM advisor_ai_daily");
    providerCalls = 0;
    const same = await advisor.start({});
    const raced = await Promise.allSettled([send(same), send(same)]);
    assert.equal(raced.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      (raced.find((r) => r.status === "rejected") as PromiseRejectedResult)
        .reason.status,
      409,
    );
    assert.equal(providerCalls, 1);
    console.log(
      "PASS: ten independent sessions, exact quota cap, one provider call per accepted message, same-session version conflicts retained.",
    );
  } finally {
    await finishCleanup(
      [
        { name: "pool", run: () => pool.end() },
        {
          name: "schema",
          run: async () => {
            if (created) {
              assert.match(schema, /^acceptance_[a-f0-9]{32}$/);
              await control.query(`DROP SCHEMA "${schema}" CASCADE`);
            }
          },
        },
        { name: "control", run: () => control.end() },
      ],
      () => {},
    );
  }
}
main().catch((error) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : "Isolated quota regression failed",
  );
  process.exitCode = 1;
});
