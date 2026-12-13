import "dotenv/config";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { interpretNeeds, PROMPT_VERSION } from "../src/advisor/provider";

// Explicit opt-in; never part of npm test. No live product/account/database writes.
async function main() {
  if (!process.argv.includes("--live"))
    throw new Error("Explicit --live is required");
  const model = process.env.DEEPSEEK_MODEL,
    key = process.env.DEEPSEEK_API_KEY,
    cap = Number(process.env.DEEPSEEK_DAILY_CALL_LIMIT);
  if (!key || !model || !Number.isSafeInteger(cap) || cap < 1)
    throw new Error("Provider configuration/call cap missing");
  const bytes = fs.readFileSync("../../docs/acceptance/provider-cases.json"),
    suite = JSON.parse(bytes.toString());
  const selected = process.argv
    .find((v) => v.startsWith("--cases="))
    ?.slice(8)
    .split(",");
  const cases = suite.cases.filter(
    (c: any) => !selected || selected.includes(c.id),
  );
  const report: any = {
    suite: suite.version,
    suiteSha256: createHash("sha256").update(bytes).digest("hex"),
    promptVersion: PROMPT_VERSION,
    model,
    scope: suite.scope,
    startedAt: new Date().toISOString(),
    maxCalls: Math.min(suite.maxCalls, cap),
    calls: 0,
    cases: [],
  };
  const directory = "../../docs/acceptance/results/provider-live";
  fs.mkdirSync(directory, { recursive: true });
  const path =
    directory + "/" + report.startedAt.replaceAll(":", "-") + ".json";
  const save = () =>
    fs.writeFileSync(path, JSON.stringify(report, null, 2) + "\n");
  for (const entry of cases) {
    if (entry.offline) {
      report.cases.push({
        id: entry.id,
        status: "offline_separate",
        reason: entry.offline,
      });
      continue;
    }
    let current: Record<string, any> = {};
    const turns: any[] = [],
      failures: string[] = [];
    for (const text of entry.messages) {
      if (report.calls >= report.maxCalls) {
        failures.push("run_call_cap");
        break;
      }
      report.calls++;
      let httpStatus: number | null = null,
        rawContent: string | null = null;
      const result = await interpretNeeds(text, current, {
        fetch: async (url, options) => {
          const response = await fetch(url, options);
          httpStatus = response.status;
          if (response.ok) {
            try {
              const body = await response.clone().json();
              rawContent =
                typeof body.choices?.[0]?.message?.content === "string"
                  ? body.choices[0].message.content
                  : null;
            } catch {}
          }
          return response;
        },
      });
      if (result.status === "ok") current = result.proposal ?? current;
      else failures.push("provider_" + result.status);
      turns.push({ text, httpStatus, rawContent, result, state: current });
      if (turns.length === 1)
        for (const field of entry.firstAbsent ?? [])
          if (current[field] !== undefined)
            failures.push("first_turn_invented_" + field);
      report.currentCase = entry.id;
      report.currentTurns = turns;
      save();
      // Explicit calls only; no retries. Authentication/quota failures stop the batch.
      if (
        httpStatus === 401 ||
        httpStatus === 402 ||
        httpStatus === 403 ||
        httpStatus === 429
      ) {
        report.stoppedForHttpStatus = httpStatus;
        break;
      }
    }
    for (const [field, value] of Object.entries(entry.expected ?? {})) {
      const actual =
        field === "brands" && Array.isArray(current[field])
          ? current[field].map((v: string) => v.toLowerCase())
          : current[field];
      const expected =
        field === "brands" && Array.isArray(value)
          ? value.map((v: string) => v.toLowerCase())
          : value;
      if (!isDeepStrictEqual(actual, expected))
        failures.push("incorrect_" + field);
    }
    for (const field of entry.absent ?? [])
      if (current[field] !== undefined) failures.push("unexpected_" + field);
    for (const field of [
      "budgetVnd",
      "purpose",
      "minPriceVnd",
      "brands",
      "minRamGb",
      "minSsdGb",
      "weight",
    ])
      if (
        current[field] !== undefined &&
        !Object.hasOwn(entry.expected ?? {}, field)
      )
        failures.push("unexpected_" + field);
    if (
      entry.unresolved !== undefined &&
      Boolean(current.unresolved?.length) !== entry.unresolved
    )
      failures.push("unresolved_state");
    report.cases.push({
      id: entry.id,
      status: failures.length ? "failed" : "passed",
      failures: [...new Set(failures)],
      turns,
    });
    delete report.currentCase;
    delete report.currentTurns;
    save();
    console.log(
      JSON.stringify({
        id: entry.id,
        status: report.cases.at(-1).status,
        failures,
        turns: turns.length,
      }),
    );
    if (report.stoppedForHttpStatus) break;
  }
  report.completedAt = new Date().toISOString();
  report.tokens = report.cases
    .flatMap((c: any) => c.turns ?? [])
    .reduce(
      (sum: any, t: any) => {
        const u = t.result.usage;
        if (u) {
          sum.prompt += u.prompt_tokens;
          sum.completion += u.completion_tokens;
          sum.total += u.total_tokens;
          sum.knownCalls++;
        }
        return sum;
      },
      { prompt: 0, completion: 0, total: 0, knownCalls: 0 },
    );
  save();
  console.log(
    JSON.stringify({
      report: path,
      calls: report.calls,
      tokens: report.tokens,
      passed: report.cases.filter((c: any) => c.status === "passed").length,
      failed: report.cases.filter((c: any) => c.status === "failed").length,
    }),
  );
  if (
    report.cases.some((c: any) => c.status === "failed") ||
    report.stoppedForHttpStatus
  )
    process.exitCode = 1;
}
main().catch(() => {
  console.error(
    "Live provider check stopped. Check private configuration and selected test cases; no secrets printed.",
  );
  process.exitCode = 1;
});
