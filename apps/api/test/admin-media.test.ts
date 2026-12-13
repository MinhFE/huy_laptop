import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { adminFixture, newProduct, editBody } from "./admin-fixture";
test("admin media validates decoded images and binds immutable assets to the owning product", async () => {
  const e = await adminFixture(),
    { call } = e;
  try {
    const bytes = await sharp({
      create: { width: 32, height: 20, channels: 3, background: "#16324f" },
    })
      .png()
      .toBuffer();
    const input = { filename: "laptop.png", base64: bytes.toString("base64") };
    assert.equal((await call("/admin/media", "POST", input, "")).status, 401);
    assert.equal(
      (await call("/admin/media", "POST", input, e.customer.token)).status,
      403,
    );
    assert.equal(
      (
        await call(
          "/admin/media",
          "POST",
          input,
          e.admin.token,
          "https://evil.example",
        )
      ).status,
      403,
    );
    for (const base64 of [
      "not-base64",
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>',
      ).toString("base64"),
      bytes.subarray(0, 40).toString("base64"),
    ]) {
      assert.equal(
        (await call("/admin/media", "POST", { ...input, base64 })).status,
        400,
      );
    }
    assert.equal(
      (
        await call("/admin/media", "POST", {
          ...input,
          base64: Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64"),
        })
      ).status,
      413,
    );
    const oversized = await sharp({
      create: { width: 7000, height: 6000, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    assert.equal(
      (
        await call("/admin/media", "POST", {
          ...input,
          base64: oversized.toString("base64"),
        })
      ).status,
      400,
    );
    const response = await call("/admin/media", "POST", input);
    assert.equal(response.status, 201);
    const media = await response.json();
    assert.match(media.url, /^\/api\/media\/[a-f0-9-]{36}$/);
    assert.equal(
      (await call("/media/" + media.id, "GET", undefined, "")).status,
      404,
    );
    await e.auth.createAdmin({
      name: "Other admin",
      email: "other@example.test",
      password: "test-password",
    });
    const other = await e.auth.login({
      email: "other@example.test",
      password: "test-password",
    });
    const image = {
      id: media.id,
      alt: "Laptop Huy",
      source: "",
      license: "Tự tạo",
      primary: true,
    };
    assert.equal(
      (
        await call(
          "/admin/products",
          "POST",
          { ...newProduct, media: [image] },
          other.token,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await call("/admin/products", "POST", {
          ...newProduct,
          media: Array(6).fill(image),
        })
      ).status,
      400,
    );
    const made = await call("/admin/products", "POST", {
      ...newProduct,
      active: true,
      media: [image],
    });
    assert.equal(made.status, 201);
    let product = await made.json();
    assert.equal(product.product.media[0].url, media.url);
    assert.equal(product.product.media[0].is_primary, true);
    const photo = await call("/media/" + media.id, "GET", undefined, "");
    assert.equal(photo.status, 200);
    assert.equal(photo.headers.get("content-type"), "image/webp");
    const decoded = await sharp(
      Buffer.from(await photo.arrayBuffer()),
    ).metadata();
    assert.equal(decoded.width, 32);
    assert.equal(decoded.height, 20);
    assert.equal(decoded.exif, undefined);
    const additional = [];
    for (const format of ["jpeg", "webp"] as const) {
      const encoded = await sharp(bytes).toFormat(format).toBuffer();
      const upload = await call("/admin/media", "POST", {
        filename: "photo." + format,
        base64: encoded.toString("base64"),
      });
      assert.equal(upload.status, 201);
      additional.push({
        ...image,
        id: (await upload.json()).id,
        primary: format === "jpeg",
      });
    }
    const selected = await call("/admin/products/ADMINTEST1", "PATCH", {
      ...editBody(product),
      media: [{ ...image, primary: false }, ...additional],
    });
    assert.equal(selected.status, 200);
    product = await selected.json();
    assert.deepEqual(
      product.product.media.map((m: any) => m.is_primary),
      [false, true, false],
    );
    assert.equal(
      (
        await call("/admin/products/ADMINTEST1", "PATCH", {
          ...editBody(product),
          media: product.form.media.map((m: any) => ({ ...m, primary: true })),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call("/admin/products", "POST", {
          ...newProduct,
          sku: "OTHERPRODUCT",
          media: [image],
        })
      ).status,
      400,
    );
    const saved = await call("/admin/products/ADMINTEST1", "PATCH", {
      ...editBody(product),
      media: [additional[0]],
    });
    assert.equal(saved.status, 200);
    product = await saved.json();
    assert.equal(
      (
        await call("/admin/products/ADMINTEST1", "PATCH", {
          ...editBody(product),
          media: [],
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await call("/admin/products/ADMINTEST1", "DELETE", {
          version: product.version,
        })
      ).status,
      200,
    );
    assert.equal(
      (await call("/media/" + media.id, "GET", undefined, "")).status,
      200,
      "Historical snapshots retain attached image bytes",
    );
  } finally {
    await e.close();
  }
});
