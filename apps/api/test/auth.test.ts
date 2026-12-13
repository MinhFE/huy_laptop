import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { migrate } from "../src/database/migrate";
import { authDatabase } from "./auth-database";
import { hashPassword, verifyPassword } from "../src/auth/password";
import { registrationSchema, profileSchema } from "../src/auth/validation";

const credentials = {
  name: "Người kiểm thử",
  email: "auth-test@example.test",
  password: "A secure test password",
};

test("account validation normalizes identity and rejects mass assignment", () => {
  assert.equal(
    registrationSchema.parse({
      ...credentials,
      email: " AUTH-Test@Example.Test ",
    }).email,
    credentials.email,
  );
  for (const extra of [{ role: "admin" }, { id: "another" }, { phone: "123" }])
    assert.equal(
      registrationSchema.safeParse({ ...credentials, ...extra }).success,
      false,
    );
  assert.equal(
    registrationSchema.safeParse({ ...credentials, password: "short" }).success,
    false,
  );
  assert.equal(
    registrationSchema.safeParse({ ...credentials, name: "  " }).success,
    false,
  );
  assert.equal(
    profileSchema.safeParse({
      name: "Huy",
      phone: "0901234567",
      address: "HCM",
      email: "other@example.test",
    }).success,
    false,
  );
  assert.equal(
    profileSchema.safeParse({ name: "Huy", phone: "invalid", address: "" })
      .success,
    false,
  );
});

test("password hashes use unique salts and verify the full password", async () => {
  const first = await hashPassword(credentials.password),
    second = await hashPassword(credentials.password);
  assert.notEqual(first, second);
  assert.ok(!first.includes(credentials.password));
  assert.equal(await verifyPassword(credentials.password, first), true);
  assert.equal(await verifyPassword(credentials.password + "x", first), false);
  assert.equal(await verifyPassword(credentials.password, "broken"), false);
});

test("accounts persist, rotate and revoke sessions; profile and roles are server-owned", async () => {
  const { db, auth } = await authDatabase();
  try {
    const first = await auth.register(credentials);
    assert.equal(first.account.role, "customer");
    assert.equal(first.account.phone, "");
    assert.deepEqual(Object.keys(first.account).sort(), [
      "address",
      "email",
      "id",
      "name",
      "phone",
      "role",
    ]);
    const stored = await db.query<any>("SELECT password_hash FROM users");
    assert.ok(stored.rows[0].password_hash.startsWith("scrypt$"));
    const sessions = await db.query<any>(
      "SELECT token_hash FROM user_sessions",
    );
    assert.notEqual(sessions.rows[0].token_hash, first.token);
    await assert.rejects(
      () => auth.register({ ...credentials, email: "AUTH-TEST@EXAMPLE.TEST" }),
      { status: 409 },
    );
    await assert.rejects(
      () => auth.login({ ...credentials, password: "bad" }),
      { status: 400 },
    ); // login rejects extra name
    await assert.rejects(
      () => auth.login({ email: credentials.email, password: "bad" }),
      { status: 401 },
    );
    const missing = await auth
      .login({ email: "missing@example.test", password: "bad" })
      .catch((e) => e);
    const wrong = await auth
      .login({ email: credentials.email, password: "bad" })
      .catch((e) => e);
    assert.equal(missing.message, wrong.message);
    const next = await auth.login(
      { email: credentials.email, password: credentials.password },
      first.token,
    );
    assert.equal(await auth.session(first.token), null);
    assert.equal((await auth.session(next.token))?.id, first.account.id);
    assert.equal(await auth.session("tampered"), null);
    await assert.rejects(() => auth.requireRole(next.token, "admin"), {
      status: 403,
    });
    const second = await auth.register({
      ...credentials,
      email: "other@example.test",
    });
    await assert.rejects(
      () =>
        auth.updateProfile(next.token, {
          name: "changed",
          phone: "",
          address: "",
          id: second.account.id,
        }),
      { status: 400 },
    );
    const updated = await auth.updateProfile(next.token, {
      name: " Huy ",
      phone: "0901234567",
      address: " Hồ Chí Minh ",
    });
    assert.equal(updated.name, "Huy");
    assert.equal(updated.email, credentials.email);
    assert.equal((await auth.session(second.token))?.name, credentials.name);
    await db.query(
      "UPDATE user_sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1",
      [first.account.id],
    );
    assert.equal(await auth.session(next.token), null);
    await assert.rejects(
      () =>
        auth.updateProfile(next.token, { name: "X", phone: "", address: "" }),
      { status: 401 },
    );
    await auth.logout(second.token);
    assert.equal(await auth.session(second.token), null);
    await assert.rejects(() => auth.requireRole(second.token, "customer"), {
      status: 401,
    });
    assert.equal((await db.query("SELECT * FROM users")).rows.length, 2);
  } finally {
    await db.close();
  }
});
