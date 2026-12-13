import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { adminFixture, editBody, withProductImage } from "./admin-fixture";
const fields = {
  evidenceMethod: "review_crosscheck",
  timeSpyTotal: 8247,
  timeSpyCpu: 10000,
  evidenceLocator: "Performance table, same run",
  evidenceBasisUrl: "https://example.test/ul-rules",
  evidenceNote:
    "Time Spy standard 1.x and standard settings inferred from review, no original result.",
  issueResolutions: [],
};
const evidence = {
  cpu: "AMD Ryzen 7",
  gpu: "Test GPU",
  weight: 1.4,
  cpuBenchmark: "Geekbench 6",
  cpuVersion: "6.2.2",
  cpuScore: 12000,
  cpuSource: "https://example.test/review",
  cpuAccessed: "2026-11-01",
  gpuBenchmark: "Time Spy",
  gpuScore: 8000,
  gpuSource: "https://example.test/review",
  gpuAccessed: "2026-11-01",
  conditions:
    "32GB RAM, 1TB SSD, performance mode, same run; weight 1.4kg excluding charger.",
  ...fields,
};
const payload = (d: any) => ({
  version: d.version,
  fingerprint: d.review.fingerprint,
  checklist: { configuration: true, cpu: true, gpu: true, conflicts: true },
  note: "Read review configuration and same run; uncertainty understood. Synthetic fixture.",
});
async function fixture() {
  const f = await adminFixture();
  try {
    const response = await f.call("/admin/products", "POST", {
      ...(await withProductImage(f.call)),
      ...evidence,
    });
    assert.equal(response.status, 201, await response.clone().text());
    return {
      ...f,
      d: await response.json(),
      path: "/admin/products/ADMINTEST1",
    };
  } catch (e) {
    await f.close();
    throw e;
  }
}

test("review API saves unknown facts separately and records human method, inference and evidence in history", async () => {
  const f = await fixture();
  try {
    let d = f.d;
    assert.equal(d.review.eligible, true);
    assert.equal(d.form.gpuVersion, "");
    assert.equal(d.form.gpuResolution, "");
    assert.equal(d.product.benchmarks.gpu.version, null);
    for (const bad of [
      { ...payload(d), checklist: { ...payload(d).checklist, gpu: false } },
      { ...payload(d), note: " " },
    ])
      assert.equal(
        (await f.call(f.path + "/source-review", "POST", bad)).status,
        400,
      );
    assert.equal(
      (
        await f.call(
          f.path + "/source-review",
          "POST",
          payload(d),
          f.customer.token,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await f.call(
          f.path + "/source-review",
          "POST",
          payload(d),
          f.admin.token,
          "https://attacker.test",
        )
      ).status,
      403,
    );
    let r = await f.call(f.path + "/source-review", "POST", payload(d));
    assert.equal(r.status, 201);
    d = await r.json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.current.evidence.method, "review_crosscheck");
    assert.equal(d.review.current.evidence.gpuVersion, null);
    assert.ok(d.review.current.evidence.policy.version);
    assert.equal(d.review.history[0].evidence.total, 8247);
    assert.equal(d.review.history[0].evidence.locator, fields.evidenceLocator);
    assert.equal(d.review.history[0].evidence.cpuScore, 12000);
    assert.equal(d.review.history[0].evidence.cpuVersion, "6.2.2");
    assert.equal(d.review.history[0].evidence.sources.gpu, evidence.gpuSource);
    assert.match(d.review.history[0].evidence.policy.summaryVi, /suy luận/);
    const originalFingerprint = d.review.fingerprint,
      oldBody: any = editBody(d);
    for (const k of Object.keys(fields)) delete oldBody[k];
    r = await f.call(f.path, "PATCH", { ...oldBody, price: 16000000 });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.equal(d.dataStatus, "verified");
    assert.equal(d.review.fingerprint, originalFingerprint);
    assert.equal(d.form.evidenceMethod, "review_crosscheck");
    const stale = payload(d);
    r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      evidenceLocator: "New evidence table",
    });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.equal(d.dataStatus, "pending");
    assert.equal(d.review.history[0].action, "invalidate");
    assert.equal(d.review.history[1].evidence.locator, fields.evidenceLocator);
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", stale)).status,
      409,
    );
    r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      evidenceMethod: "direct_result",
    });
    d = await r.json();
    assert.equal(d.review.eligible, false);
    assert.equal(d.form.timeSpyTotal, 8247);
    r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      evidenceMethod: "review_crosscheck",
    });
    d = await r.json();
    assert.equal(d.review.eligible, true);
    d = await (
      await f.call(f.path + "/source-review", "POST", payload(d))
    ).json();
    assert.equal(d.dataStatus, "verified");
    d = await (
      await f.call(f.path + "/source-review/reopen", "POST", {
        version: d.version,
        fingerprint: d.review.fingerprint,
      })
    ).json();
    assert.equal(d.dataStatus, "pending");
    assert.equal(d.review.history[0].action, "reopen");
  } finally {
    await f.close();
  }
});
test("issue evidence is validated per preserved issue and cannot be replaced by a generic note or forged IDs", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    p.quality.issues = ["confirm_tested_ssd_capacity"];
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    assert.equal(d.review.eligible, false);
    assert.equal(d.review.issues.length, 1);
    for (const issueResolutions of [
      [{ id: "invented", note: "ignored", url: "https://example.test" }],
      [
        {
          id: "confirm_tested_ssd_capacity",
          note: "a",
          url: "javascript:alert(1)",
        },
      ],
      [
        {
          id: "confirm_tested_ssd_capacity",
          note: "a",
          url: "https://example.test",
        },
        {
          id: "confirm_tested_ssd_capacity",
          note: "b",
          url: "https://example.test",
        },
      ],
    ])
      assert.equal(
        (await f.call(f.path, "PATCH", { ...editBody(d), issueResolutions }))
          .status,
        400,
      );
    let r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      ram: 64,
      evidenceNote: "Generic claim: all issues resolved",
    });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.ok(d.product.quality.issues.includes("confirm_tested_ssd_capacity"));
    assert.equal(d.review.eligible, false);
    assert.equal(
      (await f.call(f.path + "/source-review", "POST", payload(d))).status,
      400,
    );
    const resolution = {
      id: "confirm_tested_ssd_capacity",
      note: "1TB tested variant, 512GB belongs to another configuration",
      url: "https://example.test/review#config",
    };
    r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      issueResolutions: [resolution],
    });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.equal(d.review.eligible, true);
    assert.equal(d.dataStatus, "pending");
    d = await (
      await f.call(f.path + "/source-review", "POST", payload(d))
    ).json();
    assert.equal(d.dataStatus, "verified");
    assert.deepEqual(
      d.review.history[0].evidence.issues[0].resolution,
      resolution,
    );
    r = await f.call(f.path, "PATCH", { ...editBody(d), issueResolutions: [] });
    d = await r.json();
    assert.equal(d.dataStatus, "pending");
    assert.equal(d.review.eligible, false);
    assert.equal(d.review.issues.length, 1);
    assert.deepEqual(
      d.review.history[1].evidence.issues[0].resolution,
      resolution,
    );
  } finally {
    await f.close();
  }
});
test("review fields reject malformed inputs and source facts stay null while a draft is incomplete", async () => {
  const f = await fixture();
  try {
    for (const invalid of [
      { evidenceMethod: "auto_approve" },
      { timeSpyTotal: 0 },
      { timeSpyCpu: -1 },
      { timeSpyCpu: 1.5 },
      { timeSpyTotal: 1e30 },
      { evidenceBasisUrl: "https://user:pass@example.test" },
      { evidenceLocator: "x".repeat(1001) },
    ])
      assert.equal(
        (await f.call(f.path, "PATCH", { ...editBody(f.d), ...invalid }))
          .status,
        400,
      );
    const r = await f.call(f.path, "PATCH", {
      ...editBody(f.d),
      timeSpyTotal: null,
      evidenceBasisUrl: "",
      evidenceNote: "",
    });
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.equal(d.review.eligible, false);
    assert.equal(d.form.timeSpyTotal, null);
    assert.equal(d.product.benchmarks.gpu.version, null);
    assert.equal(d.product.benchmarks.gpu.render_resolution_px, null);
  } finally {
    await f.close();
  }
});

test("editing CPU benchmark values preserves explicit imported compatibility restrictions", async () => {
  const f = await fixture();
  try {
    const p = f.d.product;
    p.benchmarks.cpu.sme_enabled = true;
    p.benchmarks.cpu.compatibility_group = "incompatible_fixture";
    await f.pool.query("UPDATE products SET document=$1 WHERE sku=$2", [
      JSON.stringify(p),
      "ADMINTEST1",
    ]);
    let d = await (await f.call(f.path)).json();
    assert.equal(d.review.eligible, false);
    const r = await f.call(f.path, "PATCH", {
      ...editBody(d),
      cpuScore: 12001,
    });
    assert.equal(r.status, 200);
    d = await r.json();
    assert.equal(d.product.benchmarks.cpu.sme_enabled, true);
    assert.equal(
      d.product.benchmarks.cpu.compatibility_group,
      "incompatible_fixture",
    );
    assert.equal(d.review.eligible, false);
  } finally {
    await f.close();
  }
});
