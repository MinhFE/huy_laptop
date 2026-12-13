import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createApplication } from "../src/app";
import { authDatabase } from "./auth-database";
import { seed } from "../src/database/seed";

test("commerce HTTP checks role/ownership, CSRF, input and structured price conflicts", async () => {
  const { db, pool, auth } = await authDatabase();
  await seed(
    pool as any,
    JSON.parse(readFileSync("../../data/m1/laptops.json", "utf8")),
  );
  const customer = await auth.register({
    name: "Customer",
    email: "commerce-http@example.test",
    password: "test-password",
  });
  const other = await auth.register({
    name: "Other",
    email: "other-http@example.test",
    password: "test-password",
  });
  await auth.createAdmin({
    name: "Admin",
    email: "admin-http@example.test",
    password: "test-password",
  });
  const admin = await auth.login({
    email: "admin-http@example.test",
    password: "test-password",
  });
  const app = await createApplication({
    pool,
    onApplicationShutdown: async () => {},
  } as any);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const call = (
    path: string,
    method = "GET",
    body?: unknown,
    token = customer.token,
    origin = "http://127.0.0.1:5173",
  ) =>
    fetch(base + "/api" + path, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Requested-With": "HuyLaptop",
        Cookie: "huy_session=" + token,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    assert.equal((await call("/cart", "GET", undefined, "")).status, 401);
    assert.equal(
      (
        await call(
          "/cart/items",
          "POST",
          { sku: "M1L001", quantity: 1 },
          customer.token,
          "https://evil.example",
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await call(
          "/cart/items",
          "POST",
          { sku: "M1L001", quantity: 1 },
          admin.token,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await call("/cart/items", "POST", {
          sku: "M1L001",
          quantity: 1,
          userId: other.account.id,
        })
      ).status,
      400,
    );
    const added = await call("/cart/items", "POST", {
      sku: "M1L001",
      quantity: 1,
    });
    assert.equal(added.status, 200);
    assert.equal(added.headers.get("cache-control"), "no-store");
    const cart = await added.json(),
      recipient = {
        name: "Customer",
        phone: "0901234567",
        address: "Test address",
      };
    const body = {
      requestId: randomUUID(),
      cartVersion: cart.version,
      recipient,
      items: cart.items.map((i: any) => ({
        sku: i.product.sku,
        quantity: i.quantity,
        unitPrice: i.product.commercial.price_vnd,
      })),
    };
    assert.equal(
      (await call("/orders", "POST", { ...body, total: 1 })).status,
      400,
    );
    await db.query(
      "UPDATE products SET price_vnd=price_vnd+1000 WHERE sku='M1L001'",
    );
    const changed = await call("/orders", "POST", body);
    assert.equal(changed.status, 409);
    const error = await changed.json();
    assert.equal(error.code, "PRICE_CHANGED");
    assert.equal(
      error.cart.items[0].product.commercial.price_vnd,
      body.items[0].unitPrice + 1000,
    );
    const valid = {
      ...body,
      requestId: randomUUID(),
      items: body.items.map((i: any) => ({
        ...i,
        unitPrice: i.unitPrice + 1000,
      })),
    };
    const placed = await call("/orders", "POST", valid);
    assert.equal(placed.status, 201);
    const order = await placed.json();
    assert.equal(
      (await call("/orders/" + order.id, "GET", undefined, other.token)).status,
      404,
    );
    assert.equal(
      (await call("/orders/" + order.id + "/cancel", "POST", {}, other.token))
        .status,
      404,
    );
    assert.equal((await call("/admin/orders")).status, 403);
    assert.equal(
      (await call("/admin/orders", "GET", undefined, admin.token)).status,
      200,
    );
    assert.equal(
      (
        await call(
          "/admin/orders/" + order.id + "/status",
          "PATCH",
          { status: "cancelled" },
          admin.token,
        )
      ).status,
      400,
    );
    assert.equal(
      (await call("/orders/" + order.id + "/cancel", "POST", {})).status,
      200,
    );
    assert.equal(
      (await (await call("/orders/" + order.id)).json()).payment,
      "refunded",
    );
    await auth.logout(customer.token);
    assert.equal((await call("/cart/items/M1L001", "DELETE", {})).status, 401);
    assert.equal((await call("/orders", "POST", valid)).status, 401);
  } finally {
    await app.close();
    await db.close();
  }
});
