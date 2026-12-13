import test from "node:test";
import assert from "node:assert/strict";
import {
  sourceReviewState,
  technicalFingerprint,
  technicalSnapshot,
} from "../src/admin/source-review";

const sources = new Map();
function row() {
  return {
    sku: "TESTREVIEW",
    dataset_version: "admin",
    brand: "Huy",
    model: "Fixture",
    price_vnd: 15000000,
    document: {
      hardware: {
        cpu: "AMD Ryzen 7",
        gpu: "Test GPU",
        ram_gb: 32,
        ssd_gb: 1000,
        weight_kg: 1.4,
        weight_basis: "Measured without charger",
      },
      benchmarks: {
        cpu: {
          name: "Geekbench 6",
          metric: "multi_core",
          version: "6.2.2",
          score: 12000,
          source_url: "https://example.test/review",
          accessed_at: "2026-11-01",
        },
        gpu: {
          name: "3DMark Time Spy",
          metric: "graphics",
          version: null,
          render_resolution_px: null,
          settings_verification: null,
          score: 8000,
          source_url: "https://example.test/review",
          accessed_at: "2026-11-01",
        },
        conditions:
          "Same test configuration, performance mode, measured weight 1.4kg excluding charger",
      },
      provenance: {
        review_evidence: {
          method: "review_crosscheck",
          total: 8247,
          cpuSubscore: 10000,
          locator: "Performance table",
          basisUrl: "https://example.test/methodology",
          note: "Same run in review, standard Time Spy 1.x inferred under UL rules; no raw result.",
          resolutions: [],
        },
      },
      quality: { issues: [] as string[] },
    },
  };
}
const state = (r: any) => sourceReviewState(r, sources);
test("review evidence permits unknown GPU facts only with crosschecks; legacy direct conditions stay strict", () => {
  const r: any = row();
  assert.equal(state(r).review.eligible, true);
  assert.equal(state(r).dataStatus, "pending");
  assert.equal(r.document.benchmarks.gpu.version, null);
  assert.equal(r.document.benchmarks.gpu.render_resolution_px, null);
  r.document.provenance.review_evidence.method = "direct_result";
  assert.equal(state(r).review.eligible, false);
});
test("review crosscheck rejects contradictory triplets and accepts rounding intervals without percentage tolerance", () => {
  for (const [total, graphics, cpu, want] of [
    [8247, 8000, 10000, true],
    [8248, 8000, 10000, true],
    [8249, 8000, 10000, false],
    [16217, 17134, 13447, false],
    [21695, 22742, 12210, false],
    [0, 8000, 10000, false],
    [Infinity, 8000, 10000, false],
  ]) {
    const r: any = row();
    r.document.benchmarks.gpu.score = graphics;
    Object.assign(r.document.provenance.review_evidence, {
      total,
      cpuSubscore: cpu,
    });
    assert.equal(
      state(r).review.eligible,
      want,
      JSON.stringify([total, graphics, cpu]),
    );
  }
});
test("inference cannot override known conflicting metadata, wrong test, absent basis or incompatible CPU", () => {
  const mutations = [
    (r: any) => (r.document.benchmarks.gpu.version = "2.0"),
    (r: any) => (r.document.benchmarks.gpu.render_resolution_px = "1920x1080"),
    (r: any) =>
      (r.document.benchmarks.gpu.settings_verification = "Custom preset"),
    (r: any) => (r.document.benchmarks.gpu.name = "Time Spy Extreme"),
    (r: any) => (r.document.benchmarks.cpu.version = "6.4.0"),
    (r: any) => (r.document.provenance.review_evidence.basisUrl = ""),
    (r: any) => (r.document.provenance.review_evidence.locator = ""),
    (r: any) => (r.document.provenance.review_evidence.note = ""),
  ];
  for (const mutate of mutations) {
    const r: any = row();
    mutate(r);
    assert.equal(state(r).review.eligible, false);
  }
  const known: any = row();
  Object.assign(known.document.benchmarks.gpu, {
    version: "1.2",
    render_resolution_px: "2560x1440",
    settings_verification: "Standard preset",
  });
  assert.equal(state(known).review.eligible, true);
});
test("each preserved source issue needs its own evidence, and old overwritten flags cannot erase audited issues", () => {
  const r: any = row();
  r.document.quality.issues = ["confirm_tested_ssd_capacity"];
  assert.equal(state(r).review.eligible, false);
  r.document.provenance.review_evidence.resolutions = [
    {
      id: "confirm_tested_ssd_capacity",
      note: "Tested 1TB variant identified in configuration table",
      url: "https://example.test/review#config",
    },
  ];
  assert.equal(state(r).review.eligible, true);
  r.document.provenance.review_evidence.resolutions[0].url = "";
  assert.equal(state(r).review.eligible, false);
  r.sku = "M1L012";
  r.dataset_version = "m1-demo-2026-11-03-v1";
  r.document.quality.issues = ["admin_data_requires_source_review"];
  assert.equal(state(r).review.eligible, false);
  assert.ok(
    (state(r).review as any).issues.some(
      (i: any) => i.id === "confirm_tested_weight",
    ),
  );
  assert.ok(
    (state(r).review as any).issues.some(
      (i: any) => i.id === "time_spy_triplet_conflict",
    ),
  );
});
test("fingerprint includes issue requirements and evidence policy independently of commercial state", () => {
  const r: any = row(),
    before = technicalFingerprint(technicalSnapshot(r, sources));
  r.price_vnd = 18000000;
  assert.equal(technicalFingerprint(technicalSnapshot(r, sources)), before);
  r.document.quality.issues = ["confirm_tested_ssd_capacity"];
  assert.notEqual(technicalFingerprint(technicalSnapshot(r, sources)), before);
  assert.ok((technicalSnapshot(r, sources) as any).reviewPolicy);
});

test("review inference cannot treat negated standard or Extreme settings as standard evidence", () => {
  for (const settings of [
    "not standard",
    "nonstandard preset",
    "non-standard preset",
    "không mặc định",
    "không phải tiêu chuẩn",
    "Time Spy Extreme standard preset",
  ]) {
    const r: any = row();
    r.document.benchmarks.gpu.settings_verification = settings;
    assert.equal(state(r).review.eligible, false, settings);
  }
  for (const settings of [
    null,
    "not_independently_verified",
    "Standard preset",
    "Thiết lập mặc định",
  ]) {
    const r: any = row();
    r.document.benchmarks.gpu.settings_verification = settings;
    assert.equal(state(r).review.eligible, true, String(settings));
  }
});
