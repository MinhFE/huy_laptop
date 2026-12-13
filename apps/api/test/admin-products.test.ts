import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { adminFixture, editBody, withProductImage } from "./admin-fixture";
test("admin product HTTP enforces roles, input, version conflicts and soft deletion", async () => {
  const e = await adminFixture(),
    { call } = e;
  try {
    const newProduct = await withProductImage(call);
    assert.equal(
      (await call("/admin/products", "GET", undefined, "")).status,
      401,
    );
    assert.equal(
      (await call("/admin/products", "GET", undefined, e.customer.token))
        .status,
      403,
    );
    assert.equal(
      (
        await call(
          "/admin/products",
          "POST",
          newProduct,
          e.admin.token,
          "https://evil.example",
        )
      ).status,
      403,
    );
    for (const change of [
      { price: 0 },
      { stock: -1 },
      { ram: 0 },
      { sku: "bad-sku" },
      { role: "admin" },
      { cpuScore: 0 },
    ]) {
      assert.equal(
        (await call("/admin/products", "POST", { ...newProduct, ...change }))
          .status,
        400,
      );
    }
    const made = await call("/admin/products", "POST", newProduct);
    assert.equal(made.status, 201);
    let detail = await made.json();
    assert.equal(detail.product.commercial.is_active, false);
    assert.equal(detail.product.benchmarks.cpu.score, null);
    assert.equal((await call("/products/ADMINTEST1")).status, 404);
    assert.equal(
      (await call("/admin/products", "POST", newProduct)).status,
      409,
    );
    let found = await (
      await call(
        "/admin/products?search=laptop%20thu&status=inactive&data=missing",
      )
    ).json();
    assert.equal(found.total, 1);
    assert.equal(found.items[0].sku, "ADMINTEST1");
    assert.equal((await call("/admin/products?status=bogus")).status, 400);
    const old = editBody(detail);
    assert.equal(
      (
        await call("/admin/products/ADMINTEST1", "PATCH", {
          ...old,
          sku: "NEW",
        })
      ).status,
      400,
    );
    const updated = await call("/admin/products/ADMINTEST1", "PATCH", {
      ...old,
      price: 16000000,
      active: true,
    });
    assert.equal(updated.status, 200);
    detail = await updated.json();
    assert.equal(detail.version, 2);
    assert.equal(
      (await (await call("/products/ADMINTEST1")).json()).commercial.price_vnd,
      16000000,
    );
    const stale = await call("/admin/products/ADMINTEST1", "PATCH", {
      ...old,
      stock: 50,
    });
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).code, "PRODUCT_CHANGED");
    assert.equal(
      (
        await call("/admin/products/ADMINTEST1/status", "PATCH", {
          version: 1,
          active: false,
        })
      ).status,
      409,
    );
    assert.equal(
      (await call("/admin/products/ADMINTEST1", "DELETE", { version: 1 }))
        .status,
      409,
    );
    const page1 = await (await call("/admin/products?limit=10&page=1")).json(),
      page2 = await (await call("/admin/products?limit=10&page=2")).json();
    assert.equal(page1.total, 31);
    assert.equal(page1.items.length, 10);
    assert.equal(page2.items.length, 10);
    assert.equal(
      page1.items.some((x: any) =>
        page2.items.some((y: any) => y.sku === x.sku),
      ),
      false,
    );
    assert.equal(
      (await call("/admin/products/ADMINTEST1", "DELETE", { version: 2 }))
        .status,
      200,
    );
    assert.equal((await call("/products/ADMINTEST1")).status, 404);
    assert.equal((await call("/admin/products/ADMINTEST1")).status, 404);
    assert.equal(
      (await (await call("/admin/products?search=ADMINTEST1")).json()).total,
      0,
    );
    assert.equal(
      (
        await e.db.query<any>(
          "SELECT deleted FROM products WHERE sku='ADMINTEST1'",
        )
      ).rows[0].deleted,
      true,
    );
  } finally {
    await e.close();
  }
});
test("component identity changes invalidate only unchanged measurements for that component", async () => {
  const e = await adminFixture(),
    { call } = e;
  try {
    for (const key of ["cpu", "gpu"] as const) {
      const before = await (await call("/admin/products/M1L001")).json();
      const saved = await call("/admin/products/M1L001", "PATCH", {
        ...editBody(before),
        [key]: "Replacement " + key,
      });
      assert.equal(saved.status, 200);
      const after = await saved.json(),
        other = key === "cpu" ? "gpu" : "cpu";
      assert.equal(
        after.product.benchmarks[key].score,
        null,
        "Old " + key + " measurement cannot describe a replacement component",
      );
      for (const field of ["metric", "compatibility_group", "source_id"])
        assert.equal(after.product.benchmarks[key][field], undefined);
      assert.equal(after.form[key + "Source"], "");
      assert.equal(after.form[key + "Accessed"], "");
      assert.deepEqual(
        after.product.benchmarks[other],
        before.product.benchmarks[other],
      );
      assert.deepEqual(after.product.provenance, before.product.provenance);
      assert.equal(after.product.quality.m1_data_acceptance, "pending");
    }
    const before = await (await call("/admin/products/M1L002")).json();
    const fresh = await call("/admin/products/M1L002", "PATCH", {
      ...editBody(before),
      cpu: "Replacement CPU",
      cpuBenchmark: "New measurement",
      cpuScore: 123,
      cpuSource: "https://example.test/new-cpu",
    });
    assert.equal(fresh.status, 200);
    const saved = await fresh.json();
    assert.equal(saved.product.benchmarks.cpu.score, 123);
    assert.equal(saved.product.benchmarks.cpu.source_id, undefined);
  } finally {
    await e.close();
  }
});
test("admin edits preserve provenance and snapshots; checkout invalidates stale stock edits", async () => {
  const e = await adminFixture(),
    { call } = e;
  try {
    let before = await (await call("/admin/products/M1L001")).json();
    assert.equal(
      before.form.cpuSource,
      "https://www.ultrabookreview.com/66513-asus-zenbook-14-ux3405-review/",
    );
    assert.equal(before.form.gpuVersion, "");
    assert.equal(before.form.gpuResolution, "");
    let changed = await call("/admin/products/M1L001", "PATCH", {
      ...editBody(before),
      price: 20000000,
    });
    assert.equal(changed.status, 200);
    const edited = await changed.json();
    assert.deepEqual(edited.product.provenance, before.product.provenance);
    assert.deepEqual(edited.product.benchmarks, before.product.benchmarks);
    assert.deepEqual(edited.product.quality, before.product.quality);
    const cart = await (
      await call(
        "/cart/items",
        "POST",
        { sku: "M1L001", quantity: 1 },
        e.customer.token,
      )
    ).json();
    const placed = await call(
      "/orders",
      "POST",
      {
        requestId: randomUUID(),
        cartVersion: cart.version,
        recipient: {
          name: "Khách",
          phone: "0901234567",
          address: "Địa chỉ thử",
        },
        items: [{ sku: "M1L001", quantity: 1, unitPrice: 20000000 }],
      },
      e.customer.token,
    );
    assert.equal(placed.status, 201);
    const order = await placed.json();
    assert.equal(
      (
        await call("/admin/products/M1L001", "PATCH", {
          ...editBody(edited),
          stock: 99,
        })
      ).status,
      409,
    );
    before = await (await call("/admin/products/M1L001")).json();
    assert.equal(before.form.stock, 7);
    changed = await call("/admin/products/M1L001", "PATCH", {
      ...editBody(before),
      model: "Đã sửa",
      cpuBenchmark: "Bài đo khác",
      cpuScore: 123,
      cpuSource: "https://example.test/review",
    });
    assert.equal(changed.status, 200);
    const technical = await changed.json();
    assert.equal(technical.product.quality.m1_data_acceptance, "pending");
    assert.notEqual(
      technical.product.benchmarks.cpu.compatibility_group,
      "geekbench_6_1_to_6_3_without_SME",
    );
    assert.equal(
      (
        await call("/admin/products/M1L001", "DELETE", {
          version: technical.version,
        })
      ).status,
      200,
    );
    const snapshot = await (
      await call("/orders/" + order.id, "GET", undefined, e.customer.token)
    ).json();
    assert.equal(snapshot.items[0].product.model, "Zenbook 14 OLED UX3405MA");
    assert.equal(snapshot.total, 20000000);
    assert.equal(
      (
        await call("/admin/orders/" + order.id + "/status", "PATCH", {
          status: "cancelled",
          reason: "Khách yêu cầu",
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await e.db.query<any>(
          "SELECT stock_quantity FROM products WHERE sku='M1L001'",
        )
      ).rows[0].stock_quantity,
      8,
    );
  } finally {
    await e.close();
  }
});
