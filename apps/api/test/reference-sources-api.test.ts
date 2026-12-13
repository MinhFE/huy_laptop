import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { adminFixture, editBody, withProductImage } from "./admin-fixture";

// Entirely synthetic, in-memory database. Never accepts real catalogue records.
const references = {
  evidenceMethod: "reference_sources",
  cpu: "AMD Ryzen 7",
  gpu: "Fixture GPU",
  weight: 1.4,
  cpuBenchmark: "Geekbench 6",
  cpuVersion: "6.2.2",
  cpuScore: 12000,
  cpuSourceType: "supplier",
  cpuSourceName: "Fixture supplier",
  cpuSourceReference: "SUP-2026-CPU-01",
  cpuAccessed: "2026-11-01",
  gpuBenchmark: "Time Spy Graphics",
  gpuScore: 8000,
  gpuSourceType: "review",
  gpuSourceName: "Fixture review",
  gpuSourceReference: "https://example.test/review#graphics",
  gpuAccessed: "2026-11-02",
  evidenceNote: "",
};
const payload = (d: any) => ({
  version: d.version,
  fingerprint: d.review.fingerprint,
  policy: "reference_sources_v1",
  checklist: { reference: true },
});
async function fixture(overrides: any = {}) {
  const f = await adminFixture();
  try {
    const r = await f.call("/admin/products", "POST", {
      ...(await withProductImage(f.call)),
      ...references,
      ...overrides,
    });
    assert.equal(r.status, 201, await r.clone().text());
    return { ...f, d: await r.json(), path: "/admin/products/ADMINTEST1" };
  } catch (e) {
    await f.close();
    throw e;
  }
}

test("supplier document codes and independent review URLs verify with one explicit attestation, retaining unknown metadata", async () => {
  const f = await fixture();
  try {
    let d = f.d;
    assert.equal(d.dataStatus, "pending");
    assert.equal(d.review.reference.eligible, true);
    assert.equal(d.review.current, null);
    assert.equal(d.form.cpuSourceReference, "SUP-2026-CPU-01");
    assert.equal(d.form.cpuSource, "");
    assert.equal(d.form.cpuSourceType, "supplier");
    assert.equal(d.product.benchmarks.gpu.version, null);
    assert.equal(d.product.benchmarks.gpu.render_resolution_px, null);
    const body = payload(d);
    for (const invalid of [
      { ...body, checklist: { reference: false } },
      { ...body, checklist: {} },
      { ...body, note: "extra" },
      { ...body, policy: "unsupported" },
    ])
      assert.equal(
        (await f.call(f.path + "/source-review", "POST", invalid)).status,
        400,
      );
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", body, "")).status,
      401,
    );
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", body, f.customer.token))
        .status,
      403,
    );
    assert.equal(
      (
        await f.call(
          f.path + "/source-review",
          "POST",
          body,
          f.admin.token,
          "https://evil.test",
        )
      ).status,
      403,
    );
    const r = await f.call(f.path + "/source-review", "POST", body);
    assert.equal(r.status, 201, await r.clone().text());
    d = await r.json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.current.evidence.method, "reference_sources");
    assert.equal(
      d.review.current.evidence.policy.version,
      "reference_sources_v1",
    );
    assert.equal(d.review.current.evidence.note, "");
    assert.deepEqual(d.review.current.evidence.referenceSources.cpu, {
      type: "supplier",
      name: "Fixture supplier",
      reference: "SUP-2026-CPU-01",
      accessedAt: "2026-11-01",
    });
    assert.equal(
      d.review.current.evidence.referenceSources.gpu.reference,
      "https://example.test/review#graphics",
    );
    assert.equal(d.review.current.evidence.total, null);
    assert.equal(d.review.current.evidence.gpuVersion, null);
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", body)).status,
      409,
    );
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", payload(d))).status,
      400,
    );
    const events = (
      await f.pool.query(
        "SELECT checklist,snapshot FROM product_source_reviews",
      )
    ).rows;
    assert.equal(events.length, 1);
    assert.deepEqual(events[0].checklist, { reference: true });
    const fp = d.review.fingerprint;
    d = await (
      await f.call(f.path, "PATCH", { ...editBody(d), price: 16000000 })
    ).json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.fingerprint, fp);
  } finally {
    await f.close();
  }
});

test("drafts may omit benchmarks and reference fields, while invalid references, names and dates never become eligible", async () => {
  const f = await fixture({
    cpuScore: null,
    gpuScore: null,
    cpuSourceType: "",
    cpuSourceName: "",
    cpuSourceReference: "",
    gpuSourceType: "",
    gpuSourceName: "",
    gpuSourceReference: "",
  });
  try {
    assert.equal(f.d.dataStatus, "missing");
    assert.equal(f.d.review.reference.eligible, false);
    assert.equal(f.d.form.cpuScore, null);
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", payload(f.d))).status,
      400,
    );
    for (const change of [
      { cpuSourceType: "website" },
      { cpuSourceReference: "javascript:alert(1)" },
      { gpuSourceReference: "SUP-CODE" },
      { gpuSourceReference: "https://user:pass@example.test" },
      { cpuSourceName: "x".repeat(301) },
      { cpuAccessed: "2026-02-30" },
    ]) {
      const r = await f.call(f.path, "PATCH", {
        ...editBody(f.d),
        ...references,
        ...change,
      });
      assert.equal(r.status, 400, JSON.stringify(change));
    }
    for (const [change, field] of [
      [{ cpuSourceName: "" }, "cpuSourceName"],
      [{ cpuSourceType: "" }, "cpuSourceType"],
      [{ gpuSourceReference: "" }, "gpuSourceReference"],
      [{ gpuAccessed: "2099-01-01" }, "gpuAccessed"],
    ] as const) {
      const r = await f.call(f.path, "PATCH", {
        ...editBody(f.d),
        ...references,
        ...change,
      });
      assert.equal(r.status, 200);
      f.d = await r.json();
      assert.equal(f.d.review.reference.eligible, false);
      assert.ok(
        f.d.review.reference.blockers.some((b: any) => b.field === field),
        field,
      );
    }
  } finally {
    await f.close();
  }
});

test("known conflicts require one saved explanation; missing GPU metadata and nominal weight alone do not", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    p.quality.issues = [
      "gpu_benchmark_version_not_reported",
      "gpu_render_settings_not_independently_verified",
      "weight_uses_manufacturer_nominal",
    ];
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    assert.equal(d.review.reference.eligible, true);
    p.quality.issues.push(
      "source_model_code_conflict",
      "time_spy_triplet_conflict",
    );
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    d = await (await f.call(f.path)).json();
    assert.equal(d.review.reference.eligible, false);
    assert.ok(
      d.review.reference.blockers.some((b: any) => b.field === "evidenceNote"),
    );
    assert.ok(
      d.review.reference.issues.some(
        (i: any) => i.id === "source_model_code_conflict",
      ),
    );
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", payload(d))).status,
      400,
    );
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceNote:
          "Model code identified from tested configuration table; conflicting total excluded, Graphics score crosschecked with supplier.",
      })
    ).json();
    assert.equal(d.review.reference.eligible, true);
    assert.equal(d.dataStatus, "pending");
    d = await (
      await f.call(f.path + "/source-review", "POST", payload(d))
    ).json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.current.evidence.issues.length, 5);
    assert.equal(
      d.product.quality.issues.includes("time_spy_triplet_conflict"),
      true,
    );
  } finally {
    await f.close();
  }
});

test("reference policy rejects incompatible CPU and wrong metrics without requiring missing Time Spy metadata", async () => {
  const f = await fixture();
  try {
    const original = f.d.product;
    const cases = [
      ["cpuVersion", (p: any) => (p.benchmarks.cpu.version = "6.4.0")],
      ["cpuVersion", (p: any) => (p.benchmarks.cpu.sme_enabled = true)],
      [
        "cpuVersion",
        (p: any) => (p.benchmarks.cpu.compatibility_group = "incompatible"),
      ],
      [
        "cpuVersion",
        (p: any) => {
          p.hardware.cpu = "Apple M4";
          p.benchmarks.cpu.version = "6.3.0";
        },
      ],
      ["cpuBenchmark", (p: any) => (p.benchmarks.cpu.metric = "single_core")],
      [
        "gpuBenchmark",
        (p: any) => (p.benchmarks.gpu.name = "Time Spy Extreme"),
      ],
      ["gpuBenchmark", (p: any) => (p.benchmarks.gpu.metric = "overall")],
      [
        "gpuSettings",
        (p: any) => (p.benchmarks.gpu.settings_verification = "Custom preset"),
      ],
    ] as const;
    for (const [field, damage] of cases) {
      const p = structuredClone(original);
      damage(p);
      await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
        JSON.stringify(p),
        "ADMINTEST1",
      ]);
      const d = await (await f.call(f.path)).json();
      assert.equal(d.review.reference.eligible, false, field);
      assert.ok(
        d.review.reference.blockers.some((b: any) => b.field === field),
        field,
      );
    }
    const p = structuredClone(original);
    p.hardware.cpu = "Apple M4";
    p.benchmarks.cpu.version = "6.3.0";
    p.provenance.review_evidence.note =
      "Source explicitly confirms no SME for this run.";
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    assert.equal(d.review.reference.eligible, true);
    p.benchmarks.cpu.sme_enabled = true;
    p.benchmarks.cpu.compatibility_group = "incompatible";
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    d = await (await f.call(f.path)).json();
    d = await (
      await f.call(f.path, "PATCH", { ...editBody(d), cpuScore: 12001 })
    ).json();
    assert.equal(d.product.benchmarks.cpu.sme_enabled, true);
    assert.equal(d.review.reference.eligible, false);
  } finally {
    await f.close();
  }
});

test("component replacement cannot reuse scores when only reference metadata also changes, and source edits invalidate verification", async () => {
  const f = await fixture();
  try {
    let d = await (
        await f.call(f.path + "/source-review", "POST", payload(f.d))
      ).json(),
      stale = payload(d);
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        cpuSourceName: "Corrected supplier",
      })
    ).json();
    assert.equal(d.dataStatus, "pending");
    assert.equal(d.review.history[0].action, "invalidate");
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", stale)).status,
      409,
    );
    d = await (
      await f.call(f.path + "/source-review", "POST", payload(d))
    ).json();
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        cpu: "Different CPU",
        cpuSourceReference: "SUP-NEW-CPU",
        gpu: "Different GPU",
        gpuSourceName: "Renamed review",
      })
    ).json();
    assert.equal(d.form.cpuScore, null);
    assert.equal(d.form.gpuScore, null);
    assert.equal(d.dataStatus, "missing");
    assert.equal(d.review.reference.eligible, false);
    assert.equal(d.review.history.at(-1).evidence.cpuScore, 12000);
    assert.equal(d.review.history.at(-1).evidence.graphics, 8000);
  } finally {
    await f.close();
  }
});

test("deliberate benchmark correction replaces incompatible hidden GPU facts; a source-name edit cannot relabel an incompatible metric", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    Object.assign(p.benchmarks.gpu, {
      name: "Time Spy Extreme",
      metric: "overall",
      version: "2.0",
      render_resolution_px: "3840x2160",
      settings_verification: "Custom preset",
    });
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    assert.equal(d.review.reference.eligible, false);
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        gpuSourceName: "Corrected source name",
      })
    ).json();
    assert.equal(d.review.reference.eligible, false);
    assert.equal(d.product.benchmarks.gpu.metric, "overall");
    d = await (
      await f.call(f.path, "PATCH", { ...editBody(d), gpuScore: 8001 })
    ).json();
    assert.equal(d.review.reference.eligible, true);
    assert.equal(d.product.benchmarks.gpu.name, "3DMark Time Spy Graphics");
    assert.equal(d.product.benchmarks.gpu.metric, "graphics");
    assert.equal(d.product.benchmarks.gpu.version, null);
    assert.equal(d.product.benchmarks.gpu.render_resolution_px, null);
    assert.equal(d.product.benchmarks.gpu.settings_verification, null);
    assert.equal(d.dataStatus, "pending");
  } finally {
    await f.close();
  }
});

test("legacy standalone URLs never invent missing source type or name, even on explicit policy projection", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    delete p.provenance.review_evidence.referenceSources;
    p.provenance.review_evidence.method = "direct_result";
    p.benchmarks.cpu.source_url = "https://example.test/unknown";
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    const d = await (await f.call(f.path)).json();
    assert.equal(d.form.cpuSourceType, "");
    assert.equal(d.form.cpuSourceName, "");
    assert.equal(d.form.cpuSourceReference, "https://example.test/unknown");
    assert.equal(d.review.reference.eligible, false);
    assert.ok(
      d.review.reference.blockers.some((b: any) => b.field === "cpuSourceName"),
    );
    assert.ok(
      d.review.reference.blockers.some((b: any) => b.field === "cpuSourceType"),
    );
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", payload(d))).status,
      400,
    );
  } finally {
    await f.close();
  }
});

test("all imported legacy snapshots survive new UI method-only, commercial and media saves without policy adoption", async () => {
  const f = await adminFixture();
  try {
    for (let n = 1; n <= 30; n++) {
      const path = "/admin/products/M1L" + String(n).padStart(3, "0"),
        before = await (await f.call(path)).json();
      assert.equal(before.form.cpuSourceType, "review");
      assert.ok(before.form.cpuSourceName);
      assert.equal(
        before.review.reference.evidence.referenceSources.cpu.reference,
        before.form.cpuSource,
      );
      const r = await f.call(path, "PATCH", {
        ...editBody(before),
        evidenceMethod: "reference_sources",
        price: before.form.price + 1,
        stock: before.form.stock + 1,
        media: before.form.media.map((m: any) => ({
          ...m,
          alt: "Revised fixture image",
        })),
      });
      assert.equal(r.status, 200);
      const after = await r.json();
      assert.equal(
        after.review.fingerprint,
        before.review.fingerprint,
        before.product.sku,
      );
      assert.deepEqual(after.product.benchmarks, before.product.benchmarks);
      assert.deepEqual(after.product.provenance, before.product.provenance);
      assert.deepEqual(after.product.quality, before.product.quality);
      assert.deepEqual(after.review.history, before.review.history);
    }
  } finally {
    await f.close();
  }
});

test("legacy verification and history survive no-op saves; explicit confirmation checks old fingerprint then adopts the new snapshot", async () => {
  const f = await fixture({
    evidenceMethod: "review_crosscheck",
    cpuSource: "https://example.test/cpu",
    gpuSource: "https://example.test/gpu",
    timeSpyTotal: 8247,
    timeSpyCpu: 10000,
    evidenceLocator: "Same run table",
    evidenceBasisUrl: "https://example.test/rules",
    evidenceNote: "Legacy explanation",
    conditions: "Same fixture configuration, weight 1.4kg",
  });
  try {
    let d = f.d;
    d = await (
      await f.call(f.path + "/source-review", "POST", {
        version: d.version,
        fingerprint: d.review.fingerprint,
        checklist: {
          configuration: true,
          cpu: true,
          gpu: true,
          conflicts: true,
        },
        note: "Legacy review",
      })
    ).json();
    assert.equal(d.dataStatus, "verified");
    const previous = d.review.history[0],
      fp = d.review.fingerprint;
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceMethod: "reference_sources",
        price: 17000000,
      })
    ).json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.fingerprint, fp);
    assert.deepEqual(d.review.history[0], previous);
    d = await (
      await f.call(f.path + "/source-review/reopen", "POST", {
        version: d.version,
        fingerprint: d.review.fingerprint,
      })
    ).json();
    assert.equal(d.review.reference.eligible, true);
    const oldFingerprint = d.review.fingerprint;
    assert.equal(
      (
        await f.call(f.path + "/source-review", "POST", {
          ...payload(d),
          fingerprint: "0".repeat(64),
        })
      ).status,
      409,
    );
    const r = await f.call(f.path + "/source-review", "POST", payload(d));
    assert.equal(r.status, 201, await r.clone().text());
    d = await r.json();
    assert.equal(d.dataStatus, "verified");
    assert.notEqual(d.review.fingerprint, oldFingerprint);
    assert.deepEqual(d.review.history.at(-1), previous);
    assert.equal(
      d.review.current.evidence.policy.version,
      "reference_sources_v1",
    );
  } finally {
    await f.close();
  }
});

test("stored JSONB resolution key ordering cannot turn no-op, price or media saves into technical edits", async () => {
  const f = await fixture({
    evidenceMethod: "review_crosscheck",
    cpuSource: "https://example.test/cpu",
    gpuSource: "https://example.test/gpu",
    timeSpyTotal: 8247,
    timeSpyCpu: 10000,
    evidenceLocator: "Same run table",
    evidenceBasisUrl: "https://example.test/rules",
    evidenceNote: "Legacy explanation",
    conditions: "Same fixture configuration, weight 1.4kg",
  });
  try {
    const p = f.d.product;
    p.quality.issues = ["source_model_typo"];
    // PostgreSQL JSONB returns this ordering; Zod parses each object in id,note,url order.
    p.provenance.review_evidence.resolutions = [
      {
        id: "source_model_typo",
        url: "https://example.test/config",
        note: "Correct tested model confirmed.",
      },
    ];
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    d = await (
      await f.call(f.path + "/source-review", "POST", {
        version: d.version,
        fingerprint: d.review.fingerprint,
        checklist: {
          configuration: true,
          cpu: true,
          gpu: true,
          conflicts: true,
        },
        note: "Legacy review",
      })
    ).json();
    assert.equal(d.dataStatus, "verified");
    const original = d;
    for (const change of [
      {},
      { price: 17000000 },
      {
        media: d.form.media.map((m: any) => ({
          ...m,
          alt: "New photo description",
        })),
      },
    ]) {
      const r = await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceMethod: "reference_sources",
        ...change,
      });
      assert.equal(r.status, 200);
      d = await r.json();
      assert.equal(d.dataStatus, "verified");
      assert.equal(d.review.fingerprint, original.review.fingerprint);
      assert.deepEqual(d.review.history, original.review.history);
      assert.deepEqual(d.product.provenance, original.product.provenance);
      assert.deepEqual(d.product.benchmarks, original.product.benchmarks);
    }
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceMethod: "reference_sources",
        issueResolutions: [
          {
            id: "source_model_typo",
            note: "A genuinely changed explanation",
            url: "https://example.test/config",
          },
        ],
      })
    ).json();
    assert.equal(d.dataStatus, "pending");
    assert.notEqual(d.review.fingerprint, original.review.fingerprint);
  } finally {
    await f.close();
  }
});

test("explicit incompatible benchmark labels on creation remain ineligible instead of silently canonicalized", async () => {
  const f = await fixture({
    cpuBenchmark: "Geekbench 6 Single-Core",
    gpuBenchmark: "Time Spy Extreme",
  });
  try {
    assert.equal(f.d.review.reference.eligible, false);
    assert.equal(f.d.product.benchmarks.cpu.name, "Geekbench 6 Single-Core");
    assert.equal(f.d.product.benchmarks.gpu.name, "Time Spy Extreme");
    assert.ok(
      f.d.review.reference.blockers.some(
        (b: any) => b.field === "cpuBenchmark",
      ),
    );
    assert.ok(
      f.d.review.reference.blockers.some(
        (b: any) => b.field === "gpuBenchmark",
      ),
    );
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", payload(f.d))).status,
      400,
    );
  } finally {
    await f.close();
  }
});

test("editing only benchmark versions cannot relabel incompatible stored metrics or certify the previous score", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    p.benchmarks.cpu.metric = "single_core";
    p.benchmarks.gpu.metric = "overall";
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        cpuVersion: "6.3.0",
        gpuVersion: "1.2",
      })
    ).json();
    assert.equal(d.product.benchmarks.cpu.version, "6.3.0");
    assert.equal(d.product.benchmarks.gpu.version, "1.2");
    assert.equal(d.product.benchmarks.cpu.metric, "single_core");
    assert.equal(d.product.benchmarks.gpu.metric, "overall");
    assert.equal(d.form.cpuScore, 12000);
    assert.equal(d.review.reference.eligible, false);
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", payload(d))).status,
      400,
    );
  } finally {
    await f.close();
  }
});

test("a new ARM Geekbench 6.3 result cannot reuse old conditions or an unchanged old shared non-SME explanation", async () => {
  const f = await fixture({
    cpu: "Intel Core test",
    conditions: "Old Intel system was tested without SME.",
  });
  try {
    let d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(f.d),
        cpu: "Apple M4",
        cpuVersion: "6.3.0",
        cpuScore: 13000,
        cpuSourceReference: "SUP-APPLE-M4",
        evidenceNote: "",
      })
    ).json();
    assert.equal(d.review.reference.eligible, false);
    assert.ok(
      d.review.reference.blockers.some((b: any) => b.field === "cpuVersion"),
    );
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceNote: "Current Apple M4 result explicitly tested without SME.",
      })
    ).json();
    assert.equal(d.review.reference.eligible, true);
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        cpuScore: 13001,
        cpuSourceReference: "SUP-APPLE-M4-NEW-RUN",
      })
    ).json();
    assert.equal(
      d.form.evidenceNote,
      "Current Apple M4 result explicitly tested without SME.",
    );
    assert.equal(d.review.reference.eligible, false);
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceNote: "New run 13001 explicitly tested without SME.",
      })
    ).json();
    assert.equal(d.review.reference.eligible, true);
  } finally {
    await f.close();
  }
});

test("shared explanations survive CPU edits while unchanged non-SME proof becomes stale only for a run that needs it", async () => {
  const note =
    "No SME. SSD capacity independently checked using assembly note #45.";
  const f = await fixture({ cpu: "Intel Core test", evidenceNote: note });
  try {
    let d = await (
      await f.call(f.path, "PATCH", { ...editBody(f.d), cpuScore: 12001 })
    ).json();
    assert.equal(d.form.evidenceNote, note);
    assert.equal(d.review.reference.eligible, true);
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        cpu: "Apple M4",
        cpuVersion: "6.3.0",
        cpuScore: 13000,
        cpuSourceReference: "SUP-M4",
      })
    ).json();
    assert.equal(d.form.evidenceNote, note);
    assert.equal(d.review.reference.eligible, false);
    assert.ok(
      d.review.reference.blockers.some((b: any) => b.field === "cpuVersion"),
    );
    d = await (
      await f.call(f.path, "PATCH", { ...editBody(d), price: 16000000 })
    ).json();
    assert.equal(d.form.evidenceNote, note);
    assert.equal(d.review.reference.eligible, false);
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceNote: note + " Current M4 run confirmed.",
      })
    ).json();
    assert.equal(d.review.reference.eligible, true);
  } finally {
    await f.close();
  }
});

test("date and version edits preserve unrelated stored benchmark facts and shared source identity", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    Object.assign(p.benchmarks.gpu, {
      reported_label: "3DMark 13 - Time Spy",
      application_build: "2.31.8385",
      source_id: "GPUARTICLE",
      capture_note: "Original capture remains available",
    });
    p.benchmarks.cpu.capture_note = "Original CPU capture";
    await f.pool.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
      "admin",
      "GPUARTICLE",
      JSON.stringify({
        kind: "first_hand_review",
        title: "Fixture review",
        url: "https://example.test/review#graphics",
        accessed_at: "2026-11-02",
      }),
    ]);
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        cpuAccessed: "2026-11-03",
        gpuAccessed: "2026-11-03",
      })
    ).json();
    assert.equal(
      d.product.benchmarks.gpu.reported_label,
      "3DMark 13 - Time Spy",
    );
    assert.equal(d.product.benchmarks.gpu.application_build, "2.31.8385");
    assert.equal(d.product.benchmarks.gpu.source_id, "GPUARTICLE");
    assert.equal(
      d.product.benchmarks.gpu.capture_note,
      "Original capture remains available",
    );
    assert.equal(d.product.benchmarks.cpu.capture_note, "Original CPU capture");
    assert.equal(d.form.gpuAccessed, "2026-11-03");
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        cpuVersion: "6.2.3",
        gpuVersion: "1.2",
      })
    ).json();
    assert.equal(d.product.benchmarks.gpu.version, "1.2");
    assert.equal(d.product.benchmarks.cpu.version, "6.2.3");
    assert.equal(d.product.benchmarks.gpu.application_build, "2.31.8385");
    assert.equal(d.product.benchmarks.gpu.source_id, "GPUARTICLE");
    assert.equal(d.product.benchmarks.cpu.capture_note, "Original CPU capture");
  } finally {
    await f.close();
  }
});

test("an explicit different article never inherits the old dataset source date, while saved reference dates survive form hydration", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    delete p.provenance.review_evidence.referenceSources;
    p.provenance.review_evidence.method = "direct_result";
    p.benchmarks.cpu.source_id = "OLDARTICLE";
    p.benchmarks.cpu.source_url = "https://example.test/different-article";
    delete p.benchmarks.cpu.accessed_at;
    await f.pool.query("INSERT INTO dataset_sources VALUES($1,$2,$3)", [
      "admin",
      "OLDARTICLE",
      JSON.stringify({
        kind: "first_hand_review",
        title: "Old article",
        url: "https://example.test/old-article",
        accessed_at: "2026-11-01",
      }),
    ]);
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    assert.equal(d.form.cpuAccessed, "");
    assert.equal(
      d.review.reference.evidence.referenceSources.cpu.accessedAt,
      "",
    );
    const before = d.review.fingerprint;
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceMethod: "reference_sources",
        price: 16000000,
      })
    ).json();
    assert.equal(d.review.fingerprint, before);
    d = await (
      await f.call(f.path, "PATCH", {
        ...editBody(d),
        evidenceMethod: "reference_sources",
        cpuSourceType: "review",
        cpuSourceName: "New article",
        cpuAccessed: "2026-11-02",
      })
    ).json();
    assert.equal(d.form.cpuAccessed, "2026-11-02");
    assert.equal(
      d.review.reference.evidence.referenceSources.cpu.accessedAt,
      "2026-11-02",
    );
  } finally {
    await f.close();
  }
});
