// Explicit, bounded live-provider regression. Writes only the existing shared daily quota.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";
import { Pool } from "pg";
import { localConnectionString } from "./helpers/acceptance-safety";
import { interpretNeeds, PROMPT_VERSION } from "../src/advisor/provider";
import { confirmedNeeds, summarizeNeeds } from "../src/advisor/conversation";
const root = resolve(__dirname, "../../.."),
  at = new Date().toISOString(),
  folder = resolve(root, "docs/acceptance/results/advisor-v28-live");
mkdirSync(folder, { recursive: true });
const file = resolve(folder, at.replaceAll(":", "-") + ".json");
const report: any = {
  startedAt: at,
  promptVersion: PROMPT_VERSION,
  status: "running",
  maxCalls: 5,
  calls: 0,
  turns: [],
  scope:
    "Synthetic needs only; no chat/account/product/order writes. Shared daily call quota reserved atomically.",
};
const save = () => writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
async function main() {
  assert.deepEqual(process.argv.slice(2), ["--live"]);
  const env = parse(readFileSync(resolve(root, "apps/api/.env"))),
    limit = Number(env.DEEPSEEK_DAILY_CALL_LIMIT);
  assert.ok(env.DEEPSEEK_API_KEY && env.DEEPSEEK_MODEL);
  assert.ok(Number.isSafeInteger(limit) && limit > 0);
  const pool = new Pool({
    connectionString: localConnectionString(env.DATABASE_URL, env.PGPASSWORD),
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
  try {
    const before = (
      await pool.query(
        "SELECT CURRENT_DATE::text AS budget_day,COALESCE((SELECT calls FROM advisor_ai_daily WHERE day=CURRENT_DATE),0)::int AS calls",
      )
    ).rows[0];
    assert.ok(
      limit - before.calls >= 5,
      "Not enough configured quota for the fixed batch",
    );
    report.dailyBefore = before;
    report.model = env.DEEPSEEK_MODEL;
    report.limit = limit;
    let current: Record<string, unknown> = {};
    for (const [index, text] of [
      "Tôi cần mua laptop khoảng 20tr để học lập trình",
      "Mình cần 32 GB RAM",
      "Mình muốn mua ASUS nhé",
      "Bỏ yêu cầu RAM",
      "Tầm 20 triệu",
    ].entries()) {
      if (index === 4) current = {};
      const result = await interpretNeeds(text, current, {
        key: env.DEEPSEEK_API_KEY,
        model: env.DEEPSEEK_MODEL,
        fetch: async (url, options) => {
          assert.equal(url, "https://api.deepseek.com/chat/completions");
          assert.ok(report.calls < 5);
          const reservation = await pool.query(
            "INSERT INTO advisor_ai_daily(day,calls) VALUES(CURRENT_DATE,1) ON CONFLICT(day) DO UPDATE SET calls=advisor_ai_daily.calls+1 WHERE advisor_ai_daily.calls<$1 RETURNING calls",
            [limit],
          );
          assert.equal(reservation.rowCount, 1);
          report.calls++;
          return fetch(url, options);
        },
      });
      const turn: any = {
        text,
        result,
        summary: result.proposal ? summarizeNeeds(result.proposal) : null,
      };
      report.turns.push(turn);
      save();
      assert.equal(result.status, "ok");
      current = result.proposal!;
      assert.equal(current.budgetVnd, 20000000);
      assert.deepEqual(current.unresolved, []);
      if (index < 4) {
        assert.equal(current.purpose, "programming");
        assert.ok(confirmedNeeds(current));
      } else {
        assert.equal(current.purpose, undefined);
        assert.equal(confirmedNeeds(current), null);
      }
      if (index === 1 || index === 2) assert.equal(current.minRamGb, 32);
      if (index === 2 || index === 3)
        assert.deepEqual(
          (current.brands as string[]).map((v) => v.toLowerCase()),
          ["asus"],
        );
      if (index === 3) assert.equal(current.minRamGb, undefined);
      turn.passed = true;
      save();
      console.log(
        JSON.stringify({
          case: index + 1,
          passed: true,
          validationStatus: result.validationStatus,
        }),
      );
    }
    report.dailyAfter = (
      await pool.query(
        "SELECT calls FROM advisor_ai_daily WHERE day=CURRENT_DATE",
      )
    ).rows[0].calls;
    report.status = "passed";
  } finally {
    await pool.end();
  }
}
main()
  .catch((e) => {
    report.status = "failed";
    report.failure =
      e instanceof assert.AssertionError
        ? e.message
        : "Provider/configuration check failed";
    process.exitCode = 1;
  })
  .finally(() => {
    report.completedAt = new Date().toISOString();
    save();
    console.log(
      JSON.stringify({
        status: report.status,
        calls: report.calls,
        report: file,
      }),
    );
  });
