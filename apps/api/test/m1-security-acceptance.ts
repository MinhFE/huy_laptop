// AC-40: no live provider calls or live database writes.
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { parse } from "dotenv";
import { createApplication } from "../src/app";
import { AdvisorService } from "../src/advisor/service";
import { authDatabase } from "./auth-database";

const root = resolve(__dirname, "../../.."),
  report: any = {
    checkedAt: new Date().toISOString(),
    checks: [],
    status: "running",
  };
async function main() {
  const env = parse(readFileSync(resolve(root, "apps/api/.env")));
  const secrets = [
    env.DEEPSEEK_API_KEY,
    env.PGPASSWORD,
    env.DATABASE_URL,
  ].filter((s): s is string => !!s && s.length >= 8);
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  const files = walk(resolve(root, "apps/web/dist"));
  assert.ok(files.length > 0);
  for (const file of files) {
    const content = readFileSync(file);
    for (const secret of secrets)
      assert.equal(
        content.includes(Buffer.from(secret)),
        false,
        "Secret found in web build",
      );
  }
  report.checks.push({
    name: "Actual configured secrets absent from production frontend",
    files: files.length,
    configuredSecretsChecked: secrets.length,
  });
  const sentinel = "synthetic-db-password-" + randomUUID(),
    logs: string[] = [],
    oldError = console.error,
    oldWarn = console.warn;
  let app: Awaited<ReturnType<typeof createApplication>> | undefined;
  try {
    console.error = (...args) => {
      logs.push(args.join(" "));
    };
    console.warn = (...args) => {
      logs.push(args.join(" "));
    };
    const fail = async () => {
      throw new Error("postgresql://user:" + sentinel + "@localhost/private");
    };
    app = await createApplication({
      pool: { query: fail, connect: fail },
      onApplicationShutdown: async () => {},
    } as any);
    await app.listen(0, "127.0.0.1");
    const response = await fetch((await app.getUrl()) + "/api/auth/login", {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:5173",
        "X-Requested-With": "HuyLaptop",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: "failure@example.test",
        password: "Synthetic password",
      }),
    });
    assert.equal(response.status, 500);
    const body = await response.text();
    assert.ok(!body.includes(sentinel));
    assert.ok(!logs.join("\n").includes(sentinel));
    assert.equal(
      JSON.parse(body).message,
      "Chưa thực hiện được thao tác. Vui lòng thử lại.",
    );
    report.checks.push({
      name: "Injected database exception sanitized in HTTP and captured warning/error log",
      status: response.status,
      rawSecretExposed: false,
    });
  } finally {
    console.error = oldError;
    console.warn = oldWarn;
    await app?.close();
  }
  const f = await authDatabase(),
    previousFetch = globalThis.fetch,
    keys = ["DEEPSEEK_API_KEY", "DEEPSEEK_MODEL", "DEEPSEEK_DAILY_CALL_LIMIT"],
    previous = keys.map((k) => process.env[k]);
  try {
    const privateFields = {
      name: "Private Recipient " + randomUUID(),
      email: "private@example.test",
      password: "Private Password " + randomUUID(),
      phone: "0901234567",
      address: "Private address " + randomUUID(),
    };
    const auth = await f.auth.register({
      name: privateFields.name,
      email: privateFields.email,
      password: privateFields.password,
    });
    await f.auth.updateProfile(auth.token, {
      name: privateFields.name,
      phone: privateFields.phone,
      address: privateFields.address,
    });
    process.env.DEEPSEEK_API_KEY = "synthetic-provider-secret";
    process.env.DEEPSEEK_MODEL = "isolated";
    process.env.DEEPSEEK_DAILY_CALL_LIMIT = "1";
    let calls = 0;
    globalThis.fetch = (async (url: any, options: any) => {
      assert.equal(url, "https://api.deepseek.com/chat/completions");
      calls++;
      const body = JSON.parse(options.body),
        content = body.messages.map((m: any) => m.content).join("\n");
      for (const value of [
        ...Object.values(privateFields),
        auth.token,
        process.env.DEEPSEEK_API_KEY!,
      ])
        assert.ok(
          !content.includes(value),
          "Profile/auth leaked to provider payload",
        );
      assert.deepEqual(
        Object.keys(JSON.parse(body.messages[1].content)).sort(),
        ["currentNeeds", "latestMessage"],
      );
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                content: JSON.stringify({
                  patch: { budgetVnd: 20000000 },
                  quotes: { budgetVnd: "20 triệu" },
                  unresolved: [],
                }),
              },
            },
          ],
        }),
      );
    }) as typeof fetch;
    const advisor = new AdvisorService({ pool: f.pool } as any),
      session = await advisor.start({ authToken: auth.token });
    const result = await advisor.send(
      { authToken: auth.token, advisorToken: session.token },
      {
        sessionId: session.state.id,
        version: 0,
        requestId: randomUUID(),
        text: "20 triệu",
      },
    );
    assert.equal(result.chatStatus, "ok");
    assert.equal(calls, 1);
    const audit = JSON.stringify(
      (await f.db.query("SELECT ai FROM advisor_requests")).rows,
    );
    assert.ok(!audit.includes("synthetic-provider-secret"));
    assert.ok(!audit.includes(auth.token));
    report.checks.push({
      name: "Signed-in advisor adapter sends needs/message only, not linked profile or auth secrets",
      interceptedCalls: calls,
      realProviderCalls: 0,
    });
  } finally {
    globalThis.fetch = previousFetch;
    keys.forEach((k, i) => {
      if (previous[i] === undefined) delete process.env[k];
      else process.env[k] = previous[i];
    });
    await f.db.close();
  }
  report.status = "passed";
}
main()
  .catch(() => {
    report.status = "failed";
    process.exitCode = 1;
  })
  .finally(() => {
    report.codeSha256 = createHash("sha256")
      .update(readFileSync(__filename))
      .digest("hex");
    writeFileSync(
      resolve(root, "docs/acceptance/results/2026-11-17-security.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    console.log(JSON.stringify(report));
  });
