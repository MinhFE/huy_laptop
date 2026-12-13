import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { createPool } from "../src/database/connection";
import { migrate } from "../src/database/migrate";
import { seed } from "../src/database/seed";
import { AuthService } from "../src/auth/service";
import { CommerceService } from "../src/commerce/service";
const schema = "commerce_test_" + randomUUID().replaceAll("-", "");
const control = createPool();
async function run() {
  if (!/^commerce_test_[a-f0-9]{32}$/.test(schema))
    throw new Error("Invalid test schema");
  await control.query(`CREATE SCHEMA "${schema}"`);
  // Only the private schema, never fall back to public application tables.
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    options: `-c search_path=${schema}`,
    max: 10,
    statement_timeout: 10000,
  });
  try {
    const client = await pool.connect();
    try {
      await migrate(client);
      await seed(
        client,
        JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8")),
      );
    } finally {
      client.release();
    }
    const database = { pool } as any,
      auth = new AuthService(database),
      commerce = new CommerceService(database, auth);
    const a = await auth.register({
        name: "A",
        email: "a@example.test",
        password: "test-password",
      }),
      b = await auth.register({
        name: "B",
        email: "b@example.test",
        password: "test-password",
      });
    await auth.createAdmin({
      name: "Admin",
      email: "admin@example.test",
      password: "test-password",
    });
    const admin = await auth.login({
      email: "admin@example.test",
      password: "test-password",
    });
    const request = (cart: any) => ({
      requestId: randomUUID(),
      cartVersion: cart.version,
      recipient: { name: "Test", phone: "0901234567", address: "Test address" },
      items: cart.items.map((i: any) => ({
        sku: i.product.sku,
        quantity: i.quantity,
        unitPrice: i.product.commercial.price_vnd,
      })),
    });
    await pool.query("UPDATE products SET stock_quantity=1 WHERE sku='M1L001'");
    const [ca, cb] = await Promise.all([
      commerce.addItem(a.token, { sku: "M1L001", quantity: 1 }),
      commerce.addItem(b.token, { sku: "M1L001", quantity: 1 }),
    ]);
    const final = await Promise.allSettled([
      commerce.checkout(a.token, request(ca)),
      commerce.checkout(b.token, request(cb)),
    ]);
    assert.equal(final.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      final.filter((r) => r.status === "rejected" && r.reason.status === 409)
        .length,
      1,
    );
    assert.equal(
      (
        await pool.query(
          "SELECT stock_quantity FROM products WHERE sku='M1L001'",
        )
      ).rows[0].stock_quantity,
      0,
    );
    const winner = final[0].status === "fulfilled" ? a : b,
      winning = (
        final.find(
          (r) => r.status === "fulfilled",
        ) as PromiseFulfilledResult<any>
      ).value;
    await Promise.all([
      commerce.cancel(winner.token, winning.id),
      commerce.cancel(winner.token, winning.id),
    ]);
    assert.equal(
      (
        await pool.query(
          "SELECT stock_quantity FROM products WHERE sku='M1L001'",
        )
      ).rows[0].stock_quantity,
      1,
    );
    assert.equal(
      (
        await pool.query(
          "SELECT * FROM stock_movements WHERE order_id=$1 AND kind='restock'",
          [winning.id],
        )
      ).rowCount,
      1,
    );
    await commerce.removeItem(a.token, "M1L001");
    await commerce.removeItem(b.token, "M1L001");
    const body = request(
      await commerce.addItem(a.token, { sku: "M1L002", quantity: 1 }),
    );
    const before = (
      await pool.query("SELECT stock_quantity FROM products WHERE sku='M1L002'")
    ).rows[0].stock_quantity;
    const duplicates = await Promise.all(
      Array.from({ length: 4 }, () => commerce.checkout(a.token, body)),
    );
    assert.equal(new Set(duplicates.map((o) => o.id)).size, 1);
    assert.equal(
      (
        await pool.query(
          "SELECT stock_quantity FROM products WHERE sku='M1L002'",
        )
      ).rows[0].stock_quantity,
      before - 1,
    );
    const order = duplicates[0];
    await commerce.adminTransition(admin.token, order.id, {
      status: "confirmed",
    });
    const race = await Promise.allSettled([
      commerce.cancel(a.token, order.id),
      commerce.adminTransition(admin.token, order.id, { status: "shipping" }),
    ]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
    const saved = await commerce.getOrder(a.token, order.id);
    assert.ok(["cancelled", "shipping"].includes(saved.status));
    assert.equal(
      saved.payment,
      saved.status === "cancelled" ? "refunded" : "paid",
    );
    assert.equal(
      (
        await pool.query(
          "SELECT stock_quantity FROM products WHERE sku='M1L002'",
        )
      ).rows[0].stock_quantity,
      saved.status === "cancelled" ? before : before - 1,
    );
    const rollback = request(
      await commerce.addItem(b.token, { sku: "M1L003", quantity: 1 }),
    );
    const stock = (
      await pool.query("SELECT stock_quantity FROM products WHERE sku='M1L003'")
    ).rows[0].stock_quantity;
    await pool.query(
      "CREATE FUNCTION fail_payment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$; CREATE TRIGGER fail_payment BEFORE INSERT ON payments FOR EACH ROW EXECUTE FUNCTION fail_payment();",
    );
    await assert.rejects(() => commerce.checkout(b.token, rollback));
    assert.equal(
      (
        await pool.query(
          "SELECT stock_quantity FROM products WHERE sku='M1L003'",
        )
      ).rows[0].stock_quantity,
      stock,
    );
    assert.equal(
      (
        await pool.query(
          "SELECT * FROM checkout_requests WHERE request_id=$1",
          [rollback.requestId],
        )
      ).rowCount,
      0,
    );
    assert.equal((await commerce.getCart(b.token)).items.length, 1);
    console.log(
      "Private PostgreSQL schema: final item, duplicate checkout, repeated cancellation, cancellation/shipping race and rollback passed.",
    );
  } finally {
    await pool.end();
    await control.query(`DROP SCHEMA "${schema}" CASCADE`);
  }
}
run()
  .catch((error) => {
    console.error(
      error instanceof assert.AssertionError
        ? error.message
        : "Commerce PostgreSQL check failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => control.end());
