import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Pool } from "pg";
import sharp from "sharp";
import { createPool } from "../src/database/connection";
import { migrate } from "../src/database/migrate";
import { seed } from "../src/database/seed";
import { AuthService } from "../src/auth/service";
import { CommerceService } from "../src/commerce/service";
import { AdminProducts } from "../src/admin/products";
import { AdminMedia } from "../src/admin/media";

const schema = "admin_test_" + randomUUID().replaceAll("-", ""),
  control = createPool();
async function run() {
  if (!/^admin_test_[a-f0-9]{32}$/.test(schema))
    throw new Error("Invalid test schema");
  await control.query(`CREATE SCHEMA "${schema}"`);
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
    const db = { pool } as any,
      auth = new AuthService(db),
      products = new AdminProducts(db, auth),
      media = new AdminMedia(db, auth),
      commerce = new CommerceService(db, auth);
    await auth.createAdmin({
      name: "Admin",
      email: "admin@example.test",
      password: "test-password",
    });
    const admin = await auth.login({
        email: "admin@example.test",
        password: "test-password",
      }),
      customer = await auth.register({
        name: "Customer",
        email: "customer@example.test",
        password: "test-password",
      });
    const edit = (d: any) => {
      const { sku, ...form } = d.form;
      return { ...form, version: d.version };
    };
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
    const bytes = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#fff" },
    })
      .png()
      .toBuffer();
    const create = async (sku: string) => {
      const photo = await media.upload(admin.token, {
        filename: "fixture.png",
        base64: bytes.toString("base64"),
      });
      return products.create(admin.token, {
        sku,
        brand: "Huy",
        model: "Race " + sku,
        price: 15000000,
        stock: 10,
        active: true,
        cpu: "CPU",
        gpu: "GPU",
        ram: 16,
        ssd: 512,
        media: [
          {
            id: photo.id,
            alt: "Test",
            license: "Own",
            source: "",
            primary: true,
          },
        ],
      });
    };

    let detail = await create("RACEEDIT");
    const cart = await commerce.addItem(customer.token, {
      sku: "RACEEDIT",
      quantity: 1,
    });
    const saveCheckout = await Promise.allSettled([
      products.update(admin.token, "RACEEDIT", {
        ...edit(detail),
        model: "Updated",
      }),
      commerce.checkout(customer.token, request(cart)),
    ]);
    assert.equal(saveCheckout[1].status, "fulfilled");
    if (saveCheckout[0].status === "rejected")
      assert.equal(saveCheckout[0].reason.status, 409);
    detail = await products.get(admin.token, "RACEEDIT");
    assert.equal(detail.form.stock, 9);
    assert.equal(
      detail.version,
      saveCheckout[0].status === "fulfilled" ? 3 : 2,
    );
    const first = saveCheckout[1] as PromiseFulfilledResult<any>;
    assert.equal(first.value.items[0].quantity, 1);

    const parallel = await Promise.allSettled([
      products.update(admin.token, "RACEEDIT", {
        ...edit(detail),
        price: 16000000,
      }),
      products.update(admin.token, "RACEEDIT", {
        ...edit(detail),
        price: 17000000,
      }),
    ]);
    assert.equal(parallel.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      parallel.filter((r) => r.status === "rejected" && r.reason.status === 409)
        .length,
      1,
    );
    assert.equal((await products.get(admin.token, "RACEEDIT")).form.stock, 9);

    const removeDetail = await create("RACEDELETE"),
      removeCart = await commerce.addItem(customer.token, {
        sku: "RACEDELETE",
        quantity: 1,
      });
    const removeCheckout = await Promise.allSettled([
      products.remove(admin.token, "RACEDELETE", {
        version: removeDetail.version,
      }),
      commerce.checkout(customer.token, request(removeCart)),
    ]);
    assert.equal(
      removeCheckout.filter((r) => r.status === "fulfilled").length,
      1,
    );
    assert.equal(
      removeCheckout.filter(
        (r) => r.status === "rejected" && r.reason.status === 409,
      ).length,
      1,
    );
    const row = (
      await pool.query(
        "SELECT stock_quantity,deleted FROM products WHERE sku='RACEDELETE'",
      )
    ).rows[0];
    assert.equal(row.deleted, removeCheckout[0].status === "fulfilled");
    assert.equal(row.stock_quantity, row.deleted ? 10 : 9);
    if (removeCheckout[1].status === "fulfilled")
      assert.equal(removeCheckout[1].value.items[0].product.sku, "RACEDELETE");

    const uploaded = await media.upload(admin.token, {
      filename: "rollback.png",
      base64: bytes.toString("base64"),
    });
    await assert.rejects(
      () =>
        products.create(admin.token, {
          sku: "ROLLBACK",
          brand: "Huy",
          model: "Rollback",
          price: 1,
          stock: 1,
          cpu: "CPU",
          gpu: "GPU",
          ram: 8,
          ssd: 512,
          media: [
            {
              id: uploaded.id,
              alt: "Test",
              license: "Own",
              source: "",
              primary: true,
            },
            {
              legacyIndex: 0,
              alt: "Invalid",
              license: "Own",
              source: "",
              primary: false,
            },
          ],
        }),
      { status: 400 },
    );
    assert.equal(
      (await pool.query("SELECT sku FROM products WHERE sku='ROLLBACK'"))
        .rowCount,
      0,
    );
    assert.equal(
      (
        await pool.query("SELECT product_sku FROM product_media WHERE id=$1", [
          uploaded.id,
        ])
      ).rows[0].product_sku,
      null,
    );
    let reviewDetail = await create("RACEREVIEW");
    reviewDetail = await products.update(admin.token, "RACEREVIEW", {
      ...edit(reviewDetail),
      cpu: "Intel Core test",
      weight: 1.4,
      cpuBenchmark: "Geekbench 6",
      cpuVersion: "6.2.2",
      cpuScore: 12000,
      cpuSource: "https://example.test/review",
      cpuAccessed: "2026-11-01",
      gpuBenchmark: "3DMark Time Spy",
      gpuVersion: "1.2",
      gpuScore: 5000,
      gpuResolution: "2560x1440",
      gpuSettings: "Standard preset in source",
      gpuSource: "https://example.test/review",
      gpuAccessed: "2026-11-01",
      conditions:
        "Synthetic fixture; measured weight 1.4kg excluding charger; standard profile.",
    });
    const reviewBody = (d: any) => ({
      version: d.version,
      fingerprint: d.review.fingerprint,
      checklist: { configuration: true, cpu: true, gpu: true, conflicts: true },
      note: "Synthetic source-review concurrency fixture.",
    });
    const reviewers = await Promise.allSettled([
      products.verifySource(
        admin.token,
        "RACEREVIEW",
        reviewBody(reviewDetail),
      ),
      products.verifySource(
        admin.token,
        "RACEREVIEW",
        reviewBody(reviewDetail),
      ),
    ]);
    assert.equal(reviewers.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      reviewers.filter(
        (r) => r.status === "rejected" && r.reason.status === 409,
      ).length,
      1,
    );
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM product_source_reviews WHERE product_sku='RACEREVIEW'",
        )
      ).rows[0].n,
      1,
    );
    reviewDetail = await products.get(admin.token, "RACEREVIEW");
    reviewDetail = await products.reopenSource(admin.token, "RACEREVIEW", {
      version: reviewDetail.version,
      fingerprint: reviewDetail.review.fingerprint,
    });
    const reviewEdit = await Promise.allSettled([
      products.verifySource(
        admin.token,
        "RACEREVIEW",
        reviewBody(reviewDetail),
      ),
      products.update(admin.token, "RACEREVIEW", {
        ...edit(reviewDetail),
        ram: 32,
      }),
    ]);
    assert.equal(reviewEdit.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      reviewEdit.filter(
        (r) => r.status === "rejected" && r.reason.status === 409,
      ).length,
      1,
    );
    let reviewAfter = await products.get(admin.token, "RACEREVIEW");
    assert.equal(reviewAfter.version, reviewDetail.version + 1);
    assert.equal(
      reviewAfter.dataStatus,
      reviewEdit[0].status === "fulfilled" ? "verified" : "pending",
    );
    assert.equal(
      reviewAfter.form.ram,
      reviewEdit[0].status === "fulfilled" ? 16 : 32,
    );
    if (reviewAfter.dataStatus === "verified")
      reviewAfter = await products.reopenSource(admin.token, "RACEREVIEW", {
        version: reviewAfter.version,
        fingerprint: reviewAfter.review.fingerprint,
      });
    const beforeEvents = (
      await pool.query(
        "SELECT count(*)::int AS n FROM product_source_reviews WHERE product_sku='RACEREVIEW'",
      )
    ).rows[0].n;
    await pool.query(
      `CREATE FUNCTION reject_review_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.sku='RACEREVIEW' THEN RAISE EXCEPTION 'Intentional test failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_review_write BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION reject_review_write();`,
    );
    await assert.rejects(
      () =>
        products.verifySource(
          admin.token,
          "RACEREVIEW",
          reviewBody(reviewAfter),
        ),
      /Intentional test failure/,
    );
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM product_source_reviews WHERE product_sku='RACEREVIEW'",
        )
      ).rows[0].n,
      beforeEvents,
    );
    assert.equal(
      (await products.get(admin.token, "RACEREVIEW")).version,
      reviewAfter.version,
    );
    await pool.query(
      "DROP TRIGGER reject_review_write ON products; DROP FUNCTION reject_review_write();",
    );
    console.log(
      "Private PostgreSQL schema: commerce/admin races and rollback; competing source reviews, review/edit conflicts and atomic source-review rollback passed.",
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
        : "Admin PostgreSQL check failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => control.end());
