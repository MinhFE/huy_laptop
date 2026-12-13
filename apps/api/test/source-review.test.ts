import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { adminFixture, editBody, withProductImage } from "./admin-fixture";

// Synthetic evidence only; these numbers never approve a live catalogue record.
export const evidence = {
  weight: 1.4,
  cpu: "Intel Core test",
  cpuBenchmark: "Geekbench 6",
  cpuVersion: "6.2.2",
  cpuScore: 12000,
  cpuSource: "https://example.test/review",
  cpuAccessed: "2026-11-01",
  gpuBenchmark: "3DMark Time Spy",
  gpuVersion: "1.2",
  gpuScore: 5000,
  gpuResolution: "2560x1440",
  gpuSettings: "Standard preset, confirmed in source result",
  gpuSource: "https://example.test/review",
  gpuAccessed: "2026-11-01",
  conditions:
    "Test configuration 16GB/512GB; measured weight 1.4kg excluding charger; standard profile. Synthetic fixture.",
};
const checks = { configuration: true, cpu: true, gpu: true, conflicts: true };
const payload = (d: any) => ({
  version: d.version,
  fingerprint: d.review?.fingerprint ?? "0".repeat(64),
  checklist: checks,
  note: "Synthetic fixture: specifications and benchmark tables, weight excludes charger. No unresolved conflicts.",
});
async function fixture() {
  const f = await adminFixture();
  const r = await f.call("/admin/products", "POST", {
    ...(await withProductImage(f.call)),
    ...evidence,
  });
  assert.equal(r.status, 201);
  return { ...f, detail: await r.json(), path: "/admin/products/ADMINTEST1" };
}

test("only an admin with complete evidence, four attestations and a note can verify a saved product", async () => {
  const f = await fixture();
  try {
    const { call, path, detail } = f,
      body = payload(detail);
    assert.equal(
      (await call(path + "/source-review", "POST", body, "")).status,
      401,
    );
    assert.equal(
      (await call(path + "/source-review", "POST", body, f.customer.token))
        .status,
      403,
    );
    assert.equal(
      (
        await call(
          path + "/source-review",
          "POST",
          body,
          f.admin.token,
          "https://attacker.test",
        )
      ).status,
      403,
    );
    for (const invalid of [
      { ...body, note: "   " },
      { ...body, checklist: { ...checks, cpu: false } },
      { ...body, actor_name: "Spoof" },
      { ...body, fingerprint: "invalid" },
    ])
      assert.equal(
        (await call(path + "/source-review", "POST", invalid)).status,
        400,
      );
    const r = await call(path + "/source-review", "POST", body);
    assert.equal(r.status, 201);
    const d = await r.json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.version, detail.version + 1);
    assert.equal(d.review.current.actorName, "Admin");
    assert.equal(d.review.history.length, 1);
    assert.equal(d.review.history[0].action, "verify");
    assert.equal(d.review.current.note, body.note);
    assert.ok(Date.parse(d.review.current.createdAt));
    const event = (await f.pool.query("SELECT * FROM product_source_reviews"))
      .rows[0];
    assert.equal(event.actor_id, f.admin.account.id);
    assert.equal(event.snapshot.hardware.weight_kg, 1.4);
    assert.equal(event.product_version, detail.version);
    assert.deepEqual(event.checklist, checks);
    assert.equal(
      (await call(path + "/source-review", "POST", body)).status,
      409,
    );
    assert.equal(
      (
        await f.pool.query(
          "SELECT count(*)::int AS n FROM product_source_reviews",
        )
      ).rows[0].n,
      1,
    );
    const list = await (
      await call("/admin/products?data=verified&limit=1")
    ).json();
    assert.equal(list.total, 1);
    assert.equal(list.items[0].sku, "ADMINTEST1");
  } finally {
    await f.close();
  }
});

test("missing or incompatible evidence and a forged legacy accepted flag never enable verification", async () => {
  const f = await fixture();
  try {
    const original = f.detail.product;
    const cases = [
      [
        "weight",
        (p: any) => {
          p.hardware.weight_kg = null;
        },
      ],
      [
        "cpuScore",
        (p: any) => {
          p.benchmarks.cpu.score = 0;
        },
      ],
      [
        "cpuBenchmark",
        (p: any) => {
          p.benchmarks.cpu.metric = "single_core";
        },
      ],
      [
        "cpuVersion",
        (p: any) => {
          p.benchmarks.cpu.version = "6.4.0";
        },
      ],
      [
        "cpuVersion",
        (p: any) => {
          p.hardware.cpu = "Apple M4 (10-core CPU)";
          p.benchmarks.cpu.version = "6.3.0";
        },
      ],
      [
        "cpuVersion",
        (p: any) => {
          p.hardware.cpu = "Qualcomm Snapdragon (12-core ARM CPU)";
          p.benchmarks.cpu.version = "6.3.0";
        },
      ],
      [
        "gpuBenchmark",
        (p: any) => {
          p.benchmarks.gpu.name = "3DMark Time Spy Extreme";
        },
      ],
      [
        "gpuBenchmark",
        (p: any) => {
          p.benchmarks.gpu.metric = "overall";
        },
      ],
      [
        "gpuVersion",
        (p: any) => {
          p.benchmarks.gpu.version = "unknown";
        },
      ],
      [
        "gpuResolution",
        (p: any) => {
          p.benchmarks.gpu.render_resolution_px = "1920x1080";
        },
      ],
      [
        "gpuSettings",
        (p: any) => {
          p.benchmarks.gpu.settings_verification = "not_independently_verified";
        },
      ],
      [
        "gpuSettings",
        (p: any) => {
          p.benchmarks.gpu.settings_verification = "Custom preset";
        },
      ],
      [
        "cpuSource",
        (p: any) => {
          p.benchmarks.cpu.source_url = "javascript:alert(1)";
        },
      ],
      [
        "gpuAccessed",
        (p: any) => {
          p.benchmarks.gpu.accessed_at = "2026-02-30";
        },
      ],
      [
        "conditions",
        (p: any) => {
          p.benchmarks.conditions = "";
        },
      ],
    ] as const;
    for (const [field, damage] of cases) {
      const p = structuredClone(original);
      damage(p);
      p.quality = { m1_data_acceptance: "accepted" };
      await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
        JSON.stringify(p),
        "ADMINTEST1",
      ]);
      const d = await (await f.call(f.path)).json();
      assert.notEqual(d.dataStatus, "verified", field);
      assert.equal(d.review?.eligible, false, field);
      assert.ok(
        d.review.blockers.some((b: any) => b.field === field),
        field,
      );
      assert.equal(
        (await f.call(f.path + "/source-review", "POST", payload(d))).status,
        400,
        field,
      );
    }
    assert.equal(
      (
        await f.pool.query(
          "SELECT count(*)::int AS n FROM product_source_reviews",
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (await f.call(f.path, "PATCH", { ...editBody(f.detail), accepted: true }))
        .status,
      400,
    );
  } finally {
    await f.close();
  }
});

test("technical edits invalidate a review while commercial/media edits preserve it, and reopening keeps history", async () => {
  const f = await fixture();
  try {
    let d = await (
      await f.call(f.path + "/source-review", "POST", payload(f.detail))
    ).json();
    assert.equal(d.dataStatus, "verified");
    let r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      price: 16000000,
      stock: 8,
      media: d.form.media.map((m: any) => ({
        ...m,
        alt: "Changed photo description",
      })),
    });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.history.length, 1);
    const stale = payload(d);
    r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      model: "Changed identity",
    });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.equal(d.dataStatus, "pending");
    assert.equal(d.review.current, null);
    assert.equal(d.review.history[0].action, "invalidate");
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", stale)).status,
      409,
    );
    d = await (
      await f.call(f.path + "/source-review", "POST", payload(d))
    ).json();
    assert.equal(d.dataStatus, "verified");
    r = await f.call(f.path + "/source-review/reopen", "POST", {
      version: d.version,
      fingerprint: d.review.fingerprint,
    });
    assert.equal(r.status, 201);
    d = await r.json();
    assert.equal(d.dataStatus, "pending");
    assert.deepEqual(
      d.review.history.map((v: any) => v.action),
      ["reopen", "verify", "invalidate", "verify"],
    );
    assert.equal(
      (
        await f.call(f.path + "/source-review/reopen", "POST", {
          version: d.version,
          fingerprint: d.review.fingerprint,
        })
      ).status,
      400,
    );
    assert.equal(
      (await f.call(f.path, "DELETE", { version: d.version })).status,
      200,
    );
    assert.equal(
      (
        await f.pool.query(
          "SELECT count(*)::int AS n FROM product_source_reviews",
        )
      ).rows[0].n,
      4,
    );
  } finally {
    await f.close();
  }
});

test("changing a referenced shared source invalidates status and rejects confirmation of an unseen snapshot", async () => {
  const f = await fixture();
  try {
    const document = structuredClone(f.detail.product);
    delete document.benchmarks.cpu.source_url;
    delete document.benchmarks.cpu.accessed_at;
    document.benchmarks.cpu.source_id = "TESTSOURCE";
    await f.pool.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
      "admin",
      "TESTSOURCE",
      JSON.stringify({
        url: "https://example.test/shared",
        accessed_at: "2026-11-01",
        evidence_locator: "Table one",
      }),
    ]);
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(document),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    const unseen = payload(d);
    await f.pool.query(
      "UPDATE dataset_sources SET document=jsonb_set(document,'{evidence_locator}','\"Table two\"'::jsonb) WHERE id='TESTSOURCE'",
    );
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", unseen)).status,
      409,
    );
    d = await (await f.call(f.path)).json();
    d = await (
      await f.call(f.path + "/source-review", "POST", payload(d))
    ).json();
    assert.equal(d.dataStatus, "verified");
    await f.pool.query(
      "UPDATE dataset_sources SET document=jsonb_set(document,'{evidence_locator}','\"Table three\"'::jsonb) WHERE id='TESTSOURCE'",
    );
    d = await (await f.call(f.path)).json();
    assert.equal(d.dataStatus, "pending");
    assert.equal(d.review.current, null);
    assert.equal(d.review.history.length, 1);
    assert.match(d.review.reason, /thay đổi/i);
    assert.equal(
      (await (await f.call("/admin/products?data=verified")).json()).total,
      0,
    );
    assert.equal(
      (
        await (
          await f.call("/admin/products?search=ADMINTEST1&data=pending")
        ).json()
      ).total,
      1,
    );
  } finally {
    await f.close();
  }
});

test("price-only edits preserve a verified imported record with absent optional display fields", async () => {
  const f = await fixture();
  try {
    const document = structuredClone(f.detail.product);
    delete document.hardware.display;
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(document),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    assert.equal(d.review.eligible, true);
    d = await (
      await f.call(f.path + "/source-review", "POST", payload(d))
    ).json();
    assert.equal(d.dataStatus, "verified");
    const fingerprint = d.review.fingerprint;
    const r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      price: 19000000,
    });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.fingerprint, fingerprint);
    assert.equal(d.review.history.length, 1);
    assert.equal(d.product.hardware.display, undefined);
    assert.equal(d.product.quality.m1_data_acceptance, "accepted");
  } finally {
    await f.close();
  }
});
