import { test } from "node:test";
import assert from "node:assert/strict";
import { adminFixture, editBody, newProduct } from "./admin-fixture";

test("products require at least one image on creation and cannot lose their final image", async () => {
  const e = await adminFixture(),
    { call } = e;
  try {
    for (const body of [
      newProduct,
      { ...newProduct, media: [] },
      { ...newProduct, media: null },
    ]) {
      assert.equal((await call("/admin/products", "POST", body)).status, 400);
    }
    assert.equal(
      (await e.db.query("SELECT sku FROM products WHERE sku='ADMINTEST1'")).rows
        .length,
      0,
    );
    const before = await (await call("/admin/products/M1L001")).json();
    assert.equal(before.form.media.length, 1);
    const { media, ...withoutMedia } = editBody(before);
    for (const body of [{ ...editBody(before), media: [] }, withoutMedia])
      assert.equal(
        (await call("/admin/products/M1L001", "PATCH", body)).status,
        400,
      );
    const unchanged = await (await call("/admin/products/M1L001")).json();
    assert.equal(unchanged.version, before.version);
    assert.deepEqual(unchanged.product.media, before.product.media);
    assert.equal(
      (
        await call("/admin/products/M1L001", "PATCH", {
          ...editBody(before),
          price: before.form.price + 1,
        })
      ).status,
      200,
      "An existing placeholder satisfies the one-image minimum",
    );
  } finally {
    await e.close();
  }
});
