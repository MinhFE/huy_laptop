import { summarizeNeeds } from "../src/advisor/conversation";
import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { authDatabase } from "./auth-database";
import { createApplication } from "../src/app";
import { needs } from "./ranking-fixture";

test("advisor HTTP protects mutation origin and cookies and clears guest chat on login/logout", async () => {
  const f = await authDatabase(),
    app = await createApplication({
      pool: f.pool,
      onApplicationShutdown: async () => {},
    } as any);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const call = (
    path: string,
    method = "GET",
    body?: unknown,
    cookie = "",
    origin = "http://127.0.0.1:5173",
  ) =>
    fetch(base + "/api" + path, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Requested-With": "HuyLaptop",
        Cookie: cookie,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    const empty = await call("/advisor/session");
    assert.equal(empty.status, 200);
    assert.equal((await empty.json()).session, null);
    assert.equal(empty.headers.get("cache-control"), "no-store");
    assert.equal(
      (await call("/advisor/session", "POST", {}, "", "https://hostile.test"))
        .status,
      403,
    );
    const started = await call("/advisor/session", "POST", {});
    assert.equal(started.status, 201);
    const cookie = started.headers.getSetCookie()[0].split(";")[0],
      { session } = await started.json();
    assert.match(
      started.headers.getSetCookie()[0],
      /HttpOnly; SameSite=Strict/,
    );
    assert.equal(
      (
        await call(
          "/advisor/needs",
          "POST",
          { sessionId: session.id, version: 0, requestId: randomUUID(), needs },
          cookie,
        )
      ).status,
      400,
    );
    await f.pool.query(
      "UPDATE advisor_sessions SET pending_needs=$2,chat_status='ok',messages=$3 WHERE id=$1",
      [
        session.id,
        JSON.stringify(needs),
        JSON.stringify([{ role: "assistant", text: summarizeNeeds(needs) }]),
      ],
    );
    assert.equal(
      (
        await call(
          "/advisor/needs",
          "POST",
          { sessionId: session.id, version: 0, requestId: randomUUID(), needs },
          cookie,
        )
      ).status,
      201,
    );
    const reg = await call(
      "/auth/register",
      "POST",
      {
        name: "HTTP advisor",
        email: "advisor-http@example.test",
        password: "Safe password 123",
      },
      cookie,
    );
    assert.equal(reg.status, 201);
    assert.ok(
      reg.headers
        .getSetCookie()
        .some((c) => /huy_advisor=;.*Max-Age=0/.test(c)),
    );
    assert.equal(
      (await (await call("/advisor/session", "GET", undefined, cookie)).json())
        .session,
      null,
    );
    assert.equal(
      (
        await call(
          "/advisor/needs",
          "POST",
          { sessionId: session.id, version: 1, requestId: randomUUID(), needs },
          cookie,
        )
      ).status,
      409,
    );
    assert.equal(
      (await call("/advisor/session", "POST", { ownerId: "forged" })).status,
      400,
    );
  } finally {
    await app.close();
    await f.db.close();
  }
});
