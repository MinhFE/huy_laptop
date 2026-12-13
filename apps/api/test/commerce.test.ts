import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { authDatabase } from "./auth-database";
import { seed } from "../src/database/seed";
import { CommerceService } from "../src/commerce/service";
const recipient = {
  name: "Khách mua",
  phone: "0901234567",
  address: "Địa chỉ kiểm thử",
};
export const checkoutBody = (cart: any) => ({
  requestId: randomUUID(),
  cartVersion: cart.version,
  recipient,
  items: cart.items.map((i: any) => ({
    sku: i.product.sku,
    quantity: i.quantity,
    unitPrice: i.product.commercial.price_vnd,
  })),
});
async function setup() {
  const env = await authDatabase();
  await seed(
    env.pool as any,
    JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8")),
  );
  const customer = await env.auth.register({
    name: "Khách",
    email: "customer@example.test",
    password: "test-password",
  });
  const other = await env.auth.register({
    name: "Khách khác",
    email: "other@example.test",
    password: "test-password",
  });
  return {
    ...env,
    service: new CommerceService({ pool: env.pool } as any, env.auth),
    customer,
    other,
  };
}

test("cart persists by customer; validates quantities and never reserves inventory", async () => {
  const { db, service, customer, other } = await setup();
  try {
    await assert.rejects(() => service.getCart(undefined), { status: 401 });
    const before = (
      await db.query<any>(
        "SELECT stock_quantity FROM products WHERE sku='M1L001'",
      )
    ).rows[0].stock_quantity;
    assert.deepEqual((await service.getCart(customer.token)).items, []);
    const cart = await service.addItem(customer.token, {
      sku: "M1L001",
      quantity: 1,
    });
    assert.equal(cart.items[0].quantity, 1);
    assert.equal(
      (await service.addItem(customer.token, { sku: "M1L001", quantity: 1 }))
        .items[0].quantity,
      2,
    );
    assert.equal((await service.getCart(other.token)).items.length, 0);
    for (const quantity of [0, -1, 1.5, 100, "2"])
      await assert.rejects(
        () => service.setQuantity(customer.token, "M1L001", { quantity }),
        { status: 400 },
      );
    await assert.rejects(
      () =>
        service.addItem(customer.token, {
          sku: "M1L001",
          quantity: 1,
          userId: other.account.id,
        }),
      { status: 400 },
    );
    await assert.rejects(
      () => service.setQuantity(customer.token, "M1L001", { quantity: 99 }),
      { status: 409 },
    );
    assert.equal(
      (
        await db.query<any>(
          "SELECT stock_quantity FROM products WHERE sku='M1L001'",
        )
      ).rows[0].stock_quantity,
      before,
    );
    await service.setQuantity(customer.token, "M1L001", { quantity: 1 });
    await service.removeItem(customer.token, "M1L001");
    assert.equal((await service.getCart(customer.token)).items.length, 0);
    assert.equal(
      (await service.removeItem(customer.token, "M1L001")).items.length,
      0,
    );
  } finally {
    await db.close();
  }
});

test("checkout revalidates prices/cart/stock, replays outcomes and stores immutable snapshots", async () => {
  const { db, service, customer, other } = await setup();
  try {
    let cart = await service.addItem(customer.token, {
      sku: "M1L001",
      quantity: 1,
    });
    const old = checkoutBody(cart),
      price = old.items[0].unitPrice;
    await db.query(
      "UPDATE products SET price_vnd=price_vnd+1000 WHERE sku='M1L001'",
    );
    const priceError = await service
      .checkout(customer.token, old)
      .catch((e) => e);
    assert.equal(priceError.status, 409);
    assert.equal(priceError.getResponse().code, "PRICE_CHANGED");
    await db.query(
      "UPDATE products SET price_vnd=price_vnd+1000 WHERE sku='M1L001'",
    );
    const replayError = await service
      .checkout(customer.token, old)
      .catch((e) => e);
    assert.deepEqual(replayError.getResponse(), priceError.getResponse());
    cart = await service.getCart(customer.token);
    const changedCart = checkoutBody(cart);
    await service.setQuantity(customer.token, "M1L001", { quantity: 2 });
    await assert.rejects(
      () => service.checkout(customer.token, changedCart),
      (e) => (e as any).getResponse().code === "CART_CHANGED",
    );
    cart = await service.getCart(customer.token);
    const insufficient = checkoutBody(cart);
    await db.query("UPDATE products SET stock_quantity=0 WHERE sku='M1L001'");
    await assert.rejects(
      () => service.checkout(customer.token, insufficient),
      (e) => (e as any).getResponse().code === "STOCK_CHANGED",
    );
    assert.equal((await db.query("SELECT * FROM orders")).rows.length, 0);
    await db.query("UPDATE products SET stock_quantity=3 WHERE sku='M1L001'");
    const body = checkoutBody(await service.getCart(customer.token));
    const order = await service.checkout(customer.token, body);
    assert.equal(order.status, "pending");
    assert.equal(order.payment, "paid");
    assert.equal(order.total, (price + 2000) * 2);
    assert.equal((await service.getCart(customer.token)).items.length, 0);
    await service.addItem(customer.token, { sku: "M1L002", quantity: 1 });
    const replay = await service.checkout(customer.token, body);
    assert.equal(replay.id, order.id);
    assert.equal(replay.cart.items[0].product.sku, "M1L002");
    assert.equal(
      (await service.getCart(customer.token)).items[0].product.sku,
      "M1L002",
    );
    await assert.rejects(
      () =>
        service.checkout(customer.token, {
          ...body,
          recipient: { ...recipient, name: "Khác" },
        }),
      (e) => (e as any).getResponse().code === "REQUEST_MISMATCH",
    );
    assert.equal(
      (
        await db.query<any>(
          "SELECT stock_quantity FROM products WHERE sku='M1L001'",
        )
      ).rows[0].stock_quantity,
      1,
    );
    await db.query(
      "UPDATE products SET model='Changed later',price_vnd=1 WHERE sku='M1L001'",
    );
    await db.query(
      "UPDATE users SET name='Different person',address='Different address' WHERE id=$1",
      [customer.account.id],
    );
    const saved = await service.getOrder(customer.token, order.id);
    assert.deepEqual(saved.items, order.items);
    assert.deepEqual(saved.recipient, recipient);
    await assert.rejects(() => service.getOrder(other.token, order.id), {
      status: 404,
    });
    await assert.rejects(() => service.cancel(other.token, order.id), {
      status: 404,
    });
    assert.equal((await service.listOrders(other.token)).length, 0);
  } finally {
    await db.close();
  }
});

test("checkout database failure rolls back stock/order/cart; cancellation and transitions are atomic", async () => {
  const { db, service, auth, customer } = await setup();
  try {
    const before = (
      await db.query<any>(
        "SELECT stock_quantity FROM products WHERE sku='M1L001'",
      )
    ).rows[0].stock_quantity;
    const body = checkoutBody(
      await service.addItem(customer.token, { sku: "M1L001", quantity: 1 }),
    );
    await db.exec(
      "CREATE FUNCTION fail_payment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$; CREATE TRIGGER fail_payment BEFORE INSERT ON payments FOR EACH ROW EXECUTE FUNCTION fail_payment();",
    );
    await assert.rejects(() => service.checkout(customer.token, body));
    assert.equal((await db.query("SELECT * FROM orders")).rows.length, 0);
    assert.equal(
      (await db.query("SELECT * FROM checkout_requests")).rows.length,
      0,
    );
    assert.equal(
      (
        await db.query<any>(
          "SELECT stock_quantity FROM products WHERE sku='M1L001'",
        )
      ).rows[0].stock_quantity,
      before,
    );
    assert.equal((await service.getCart(customer.token)).items.length, 1);
    await db.exec(
      "DROP TRIGGER fail_payment ON payments; DROP FUNCTION fail_payment();",
    );
    const order = await service.checkout(customer.token, body);
    const cancelled = await service.cancel(customer.token, order.id);
    assert.equal(cancelled.status, "cancelled");
    assert.equal(cancelled.payment, "refunded");
    await service.cancel(customer.token, order.id);
    assert.equal(
      (
        await db.query<any>(
          "SELECT stock_quantity FROM products WHERE sku='M1L001'",
        )
      ).rows[0].stock_quantity,
      before,
    );
    assert.equal(
      (await db.query("SELECT * FROM stock_movements WHERE kind='restock'"))
        .rows.length,
      1,
    );
    assert.equal(cancelled.events.length, 2);
    const admin = await auth.createAdmin({
      name: "Admin",
      email: "admin@example.test",
      password: "test-password",
    });
    const adminLogin = await auth.login({
      email: admin.email,
      password: "test-password",
    });
    await assert.rejects(
      () => service.addItem(adminLogin.token, { sku: "M1L001", quantity: 1 }),
      { status: 403 },
    );
    const next = await service.checkout(
      customer.token,
      checkoutBody(
        await service.addItem(customer.token, { sku: "M1L001", quantity: 1 }),
      ),
    );
    await assert.rejects(
      () =>
        service.adminTransition(customer.token, next.id, {
          status: "confirmed",
        }),
      { status: 403 },
    );
    await assert.rejects(
      () =>
        service.adminTransition(adminLogin.token, next.id, {
          status: "shipping",
        }),
      { status: 409 },
    );
    await assert.rejects(
      () =>
        service.adminTransition(adminLogin.token, next.id, {
          status: "cancelled",
        }),
      { status: 400 },
    );
    await service.adminTransition(adminLogin.token, next.id, {
      status: "confirmed",
    });
    await service.adminTransition(adminLogin.token, next.id, {
      status: "shipping",
    });
    await assert.rejects(() => service.cancel(customer.token, next.id), {
      status: 409,
    });
    assert.equal(
      (
        await service.adminTransition(adminLogin.token, next.id, {
          status: "completed",
        })
      ).status,
      "completed",
    );
    await assert.rejects(
      () =>
        service.adminTransition(adminLogin.token, next.id, {
          status: "confirmed",
        }),
      { status: 409 },
    );
    const third = await service.checkout(
      customer.token,
      checkoutBody(
        await service.addItem(customer.token, { sku: "M1L002", quantity: 1 }),
      ),
    );
    const adminCancelled = await service.adminTransition(
      adminLogin.token,
      third.id,
      { status: "cancelled", reason: "Khách yêu cầu" },
    );
    assert.equal(adminCancelled.events.at(-1)?.reason, "Khách yêu cầu");
    assert.equal(adminCancelled.events.at(-1)?.actorId, admin.id);
  } finally {
    await db.close();
  }
});
