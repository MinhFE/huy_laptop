import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { adminFixture } from "./admin-fixture";
test("admin order filters use Vietnam calendar dates; history identifies actors and transitions remain constrained", async () => {
  const e = await adminFixture(),
    { call } = e;
  try {
    const place = async (name: string) => {
      const cart = await (
        await call(
          "/cart/items",
          "POST",
          { sku: "M1L001", quantity: 1 },
          e.customer.token,
        )
      ).json();
      return (
        await call(
          "/orders",
          "POST",
          {
            requestId: randomUUID(),
            cartVersion: cart.version,
            recipient: { name, phone: "0901234567", address: "Test" },
            items: [{ sku: "M1L001", quantity: 1, unitPrice: 19900000 }],
          },
          e.customer.token,
        )
      ).json();
    };
    const first = await place("Nguyễn An"),
      second = await place("Trần Bình");
    await e.db.query("UPDATE orders SET created_at=$1 WHERE id=$2", [
      "2026-11-06T18:00:00Z",
      first.id,
    ]);
    await e.db.query("UPDATE orders SET created_at=$1 WHERE id=$2", [
      "2026-11-07T18:00:00Z",
      second.id,
    ]);
    assert.equal(
      (
        await call(
          "/admin/orders?search=nguyen",
          "GET",
          undefined,
          e.customer.token,
        )
      ).status,
      403,
    );
    const filtered = await (
      await call(
        "/admin/orders?search=nguyen&from=2026-11-07&to=2026-11-07&limit=1&page=1",
      )
    ).json();
    assert.equal(filtered.total, 1);
    assert.equal(filtered.items[0].id, first.id);
    assert.equal(filtered.items[0].recipient.name, "Nguyễn An");
    assert.equal(
      (await (await call("/admin/orders?from=2026-11-07&to=2026-11-07")).json())
        .total,
      1,
    );
    assert.equal(
      (await call("/admin/orders?from=2026-11-08&to=2026-11-07")).status,
      400,
    );
    assert.equal((await call("/admin/orders?from=2026-02-30")).status, 400);
    assert.equal(
      (
        await call("/admin/orders/" + first.id + "/status", "PATCH", {
          status: "completed",
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await call("/admin/orders/" + first.id + "/status", "PATCH", {
          status: "confirmed",
        })
      ).status,
      200,
    );
    const detail = await (await call("/admin/orders/" + first.id)).json();
    assert.deepEqual(
      detail.events.map((v: any) => v.actorRole),
      ["customer", "admin"],
    );
    assert.deepEqual(
      detail.events.map((v: any) => v.actorName),
      ["Customer", "Admin"],
    );
    assert.equal(
      (await (await call("/admin/orders?status=confirmed&payment=paid")).json())
        .total,
      1,
    );
    assert.equal(
      (
        await call("/admin/orders/" + first.id + "/status", "PATCH", {
          status: "cancelled",
          reason: " ",
        })
      ).status,
      400,
    );
    await call("/admin/orders/" + first.id + "/status", "PATCH", {
      status: "cancelled",
      reason: "Khách yêu cầu",
    });
    const cancelled = await (
      await call("/admin/orders?status=cancelled&payment=refunded")
    ).json();
    assert.equal(cancelled.total, 1);
    assert.equal(cancelled.items[0].id, first.id);
  } finally {
    await e.close();
  }
});
