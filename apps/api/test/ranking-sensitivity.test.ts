import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import {
  compareOrders,
  perturbTargets,
  runSensitivity,
} from "./helpers/ranking-sensitivity";

test("sensitivity comparisons use actual denominators and do not call empty rankings stable", () => {
  const r = compareOrders(["A", "B", "C"], ["B", "A", "D"]);
  assert.equal(r.top1Same, false);
  assert.deepEqual(r.top5Retention, { overlap: 2, baseline: 3, ratio: 2 / 3 });
  assert.equal(r.inversions, 1);
  assert.equal(r.maxRankShift, 1);
  assert.equal(compareOrders([], []).top1Same, null);
  assert.equal(compareOrders([], []).top5Retention.ratio, null);
  assert.equal(compareOrders([], []).sameOrder, null);
  assert.equal(compareOrders(["A"], []).top5Retention.ratio, 0);
  assert.throws(() => compareOrders(["A", "A"], ["A"]));
  assert.equal(compareOrders(["A"], ["A", "B"]).top5SameMembers, false);
  assert.equal(compareOrders([], []).top5SameMembers, null);
});

test("target perturbations preserve weights and inputs and change only the named criterion", () => {
  const targets = { cpu: 9747, gpu: 1565, ram: 16, ssd: 1000, weight: 1.2 };
  const original = structuredClone(targets);
  assert.deepEqual(perturbTargets(targets, "cpu", 90), {
    ...targets,
    cpu: 8772.3,
  });
  assert.deepEqual(targets, original);
  assert.deepEqual(perturbTargets(targets, "all", 110), {
    cpu: 10721.7,
    gpu: 1721.5,
    ram: 17.6,
    ssd: 1100,
    weight: 1.32,
  });
  assert.throws(() => perturbTargets({ ...targets, cpu: 0 }, "cpu", 90));
  assert.throws(() => perturbTargets(targets, "price" as any, 90));
  const { weight, ...missing } = targets;
  assert.throws(() => perturbTargets(missing as any, "cpu", 90));
});

function changedInputs(change: (dataset: any) => void) {
  const d = JSON.parse(fs.readFileSync("../../data/m1/laptops.json", "utf8")),
    e = JSON.parse(
      fs.readFileSync(
        "../../docs/data-audit/2026-11-08/ranking-inputs/evidence.json",
        "utf8",
      ),
    ),
    p = JSON.parse(
      fs.readFileSync(
        "../../data/m1/reference-profiles/m1-v1.candidate.json",
        "utf8",
      ),
    );
  change(d);
  const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex"),
    db = Buffer.from(JSON.stringify(d));
  e.dataset_sha256 = hash(db);
  const eb = Buffer.from(JSON.stringify(e));
  p.dataset_sha256 = hash(db);
  p.evidence_sha256 = hash(eb);
  return [db, eb, Buffer.from(JSON.stringify(p))];
}
test("research rejects malformed non-anchor values even when artifact hashes consistently match", () => {
  for (const change of [
    (p: any) => {
      p.benchmarks.cpu.score = 0;
    },
    (p: any) => {
      p.commercial.stock_quantity = null;
    },
    (p: any) => {
      p.commercial.is_active = "true";
    },
    (p: any) => {
      p.hardware.weight_kg = null;
    },
  ]) {
    const bytes = changedInputs((d) =>
      change(d.products.find((p: any) => p.sku === "M1L001")),
    );
    assert.throws(() => runSensitivity(...bytes), /candidate/i);
  }
});
test("all-unaffordable scenarios report no applicable rankings instead of stable recommendations", () => {
  const bytes = changedInputs((d) =>
    d.products.forEach((p: any) => {
      p.commercial.price_vnd = 200000000;
    }),
  );
  const r = runSensitivity(...bytes);
  assert.equal(r.summary.top1Applicable, 0);
  assert.equal(r.summary.top5Applicable, 0);
  assert.equal(r.summary.top1UnchangedRatio, null);
  assert.equal(r.summary.exclusionTop1Applicable, 0);
  assert.equal(r.summary.exclusionTop5Applicable, 0);
  assert.ok(
    r.cases.every(
      (c) =>
        c.variationSummary.top1Applicable === 0 &&
        c.variationSummary.top5Applicable === 0,
    ),
  );
});

test("research retains the real inactive gate and pending evidence without mutating or activating source artifacts", () => {
  const paths = [
    "../../data/m1/laptops.json",
    "../../docs/data-audit/2026-11-08/ranking-inputs/evidence.json",
    "../../data/m1/reference-profiles/m1-v1.candidate.json",
  ];
  const bytes = paths.map((path) => fs.readFileSync(path));
  const before = bytes.map((b) => Buffer.from(b));
  const report = runSensitivity(...bytes);
  const products = new Map(
    JSON.parse(bytes[0].toString()).products.map((p: any) => [p.sku, p]),
  );
  assert.equal(report.status, "hypothetical_research_only");
  assert.equal(report.realGate.status, "parameters_unavailable");
  assert.equal(report.realGate.returned, 0);
  assert.equal(report.originalState.active, false);
  assert.equal(report.originalState.pendingProducts, 30);
  assert.equal(report.cases.length, 24);
  assert.equal(report.cases.flatMap((c) => c.variations).length, 288);
  assert.deepEqual(report.contradictorySkus, ["M1L012", "M1L029"]);
  for (const c of report.cases) {
    assert.equal(c.variations.length, 12);
    assert.ok(c.baseline.top.length <= 5);
    assert.ok(
      c.withoutContradictions.top.every(
        (p) => !report.contradictorySkus.includes(p.sku),
      ),
    );
    for (const top of [
      c.baseline.top,
      c.withoutContradictions.top,
      ...c.variations.map((v) => v.top),
    ])
      for (const item of top) {
        const p: any = products.get(item.sku),
          n = c.needs;
        assert.ok(item.priceVnd <= n.budgetVnd);
        assert.ok(
          p.commercial.is_active &&
            !p.commercial.is_deleted &&
            p.commercial.stock_quantity > 0,
        );
        if (n.minPriceVnd) assert.ok(item.priceVnd >= n.minPriceVnd);
        if (n.minRamGb) assert.ok(p.hardware.ram_gb >= n.minRamGb);
        if (n.minSsdGb) assert.ok(p.hardware.ssd_gb >= n.minSsdGb);
        if (n.weight)
          assert.ok(
            n.weight.operator === "lt"
              ? p.hardware.weight_kg < n.weight.kg
              : p.hardware.weight_kg <= n.weight.kg,
          );
        if (n.brands)
          assert.ok(
            n.brands
              .map((b: string) => b.toLowerCase())
              .includes(p.brand.toLowerCase()),
          );
      }
  }
  assert.deepEqual(bytes, before);
  assert.deepEqual(
    paths.map((path) => fs.readFileSync(path)),
    before,
  );
  assert.ok(report.assumptions.length);
  assert.ok(!JSON.stringify(report).includes("reviewId"));
  const again = runSensitivity(...bytes);
  assert.deepEqual(report, again);
});
