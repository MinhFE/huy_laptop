import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApplication } from "../src/app";
import { authDatabase } from "./auth-database";
import { AuthSecurity } from "../src/auth/security";

test("HTTP auth enforces cookie/origin/body/ownership and role boundaries", async () => {
  const { db, pool } = await authDatabase();
  const app = await createApplication({
    pool,
    onApplicationShutdown: async () => {},
  } as any);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl(),
    origin = "http://127.0.0.1:5173";
  const call = (
    path: string,
    method = "GET",
    body?: unknown,
    cookie = "",
    extra: Record<string, string> = {},
  ) =>
    fetch(base + "/api" + path, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Requested-With": "HuyLaptop",
        Cookie: cookie,
        ...extra,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const credentials = {
    name: "Khách HTTP",
    email: "http@example.test",
    password: "Secure password 123",
  };
  try {
    for (const extra of [
      { Origin: "https://hostile.example" },
      { Origin: "null" },
      { "X-Requested-With": "" },
      { "Content-Type": "text/plain" },
      { Origin: "" },
    ]) {
      assert.equal(
        (await call("/auth/register", "POST", credentials, "", extra)).status,
        403,
      );
    }
    assert.equal(
      (await call("/auth/register", "POST", { ...credentials, role: "admin" }))
        .status,
      400,
    );
    const response = await call("/auth/register", "POST", credentials);
    assert.equal(response.status, 201);
    const setCookie = response.headers.get("set-cookie")!;
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Path=\//);
    assert.match(setCookie, /Max-Age=604800/);
    assert.match(response.headers.get("cache-control")!, /no-store/);
    const cookie = setCookie.split(";")[0],
      { account } = await response.json();
    assert.equal(account.role, "customer");
    assert.ok(!JSON.stringify(account).includes("password"));
    assert.equal(
      (await (await call("/auth/session", "GET", undefined, cookie)).json())
        .account.id,
      account.id,
    );
    assert.equal(
      (await call("/admin/session", "GET", undefined, cookie)).status,
      403,
    );
    assert.equal(
      (
        await call(
          "/account/profile",
          "PATCH",
          { name: "HTTP saved", phone: "0901234567", address: "HCM" },
          cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await call(
          "/account/profile",
          "PATCH",
          { name: "X", phone: "", address: "", role: "admin" },
          cookie,
        )
      ).status,
      400,
    );
    const login = await call(
      "/auth/login",
      "POST",
      { email: credentials.email, password: credentials.password },
      cookie,
    );
    assert.equal(login.status, 200);
    const freshCookie = login.headers.get("set-cookie")!.split(";")[0];
    assert.equal(
      (await (await call("/auth/session", "GET", undefined, cookie)).json())
        .account,
      null,
    );
    await db.query("UPDATE users SET role='admin' WHERE id=$1", [account.id]);
    assert.equal(
      (await call("/admin/session", "GET", undefined, freshCookie)).status,
      200,
    );
    const logout = await call("/auth/logout", "POST", {}, freshCookie);
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get("set-cookie")!, /Max-Age=0/);
    assert.equal(
      (
        await call(
          "/account/profile",
          "PATCH",
          { name: "X", phone: "", address: "" },
          freshCookie,
        )
      ).status,
      401,
    );
    assert.equal(
      (await call("/admin/session", "GET", undefined, freshCookie)).status,
      401,
    );
    const wrong = await call("/auth/login", "POST", {
      email: credentials.email,
      password: "wrong",
    });
    const absent = await call("/auth/login", "POST", {
      email: "absent@example.test",
      password: "wrong",
    });
    assert.equal(wrong.status, 401);
    assert.equal((await wrong.json()).message, (await absent.json()).message);
    assert.equal(
      (
        await call("/auth/register", "POST", {
          ...credentials,
          name: "x".repeat(20000),
        })
      ).status,
      413,
    );
  } finally {
    await app.close();
    await db.close();
  }
});

test("login throttling ignores spoofed forwarding headers and expires its window", () => {
  let now = 0;
  const security = new AuthSecurity(() => now);
  const req = {
    method: "POST",
    headers: {
      origin: "http://127.0.0.1:5173",
      "content-type": "application/json",
      "x-requested-with": "HuyLaptop",
    },
    socket: { remoteAddress: "127.0.0.1" },
    body: { email: " GUESS@example.test " },
  };
  for (let i = 0; i < 10; i++) security.throttle(req);
  assert.throws(
    () =>
      security.throttle({
        ...req,
        headers: { ...req.headers, "x-forwarded-for": "1.2.3.4" },
      }),
    { status: 429 },
  );
  now = 15 * 60 * 1000 + 1;
  assert.doesNotThrow(() => security.throttle(req));
  for (let i = 0; i < 29; i++)
    security.throttle({
      ...req,
      body: { email: `different${i}@example.test` },
    });
  assert.throws(
    () => security.throttle({ ...req, body: { email: "new@example.test" } }),
    { status: 429 },
  );
});
