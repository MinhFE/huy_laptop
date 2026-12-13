import test from "node:test";
import assert from "node:assert/strict";
import {
  initialProductForm,
  productFormFromDetail,
  productPayload,
  productChanges,
  referenceHref,
} from "../src/lib/admin-product-form.js";

const legacy = () => ({
  sku: "TEST001",
  brand: "Example",
  model: "Laptop",
  cpu: "Intel Core i7",
  gpu: "RTX 4050",
  price: 25000000,
  stock: 4,
  ram: 16,
  ssd: 512,
  weight: 1.8,
  cpuScore: 12000,
  cpuVersion: "6.2",
  cpuBenchmark: "Geekbench 6 (Multi-Core)",
  gpuBenchmark: "Time Spy Graphics",
  gpuScore: 7500,
  cpuSource: "https://review.test/cpu",
  gpuSource: "https://review.test/gpu",
  cpuAccessed: "2026-11-19",
  gpuAccessed: "2026-11-19",
  cpuSourceType: "review",
  cpuSourceName: "Review CPU",
  cpuSourceReference: "https://review.test/cpu",
  gpuSourceType: "review",
  gpuSourceName: "Review GPU",
  gpuSourceReference: "https://review.test/gpu",
  evidenceMethod: "review_crosscheck",
  evidenceNote: "Saved explanation",
  timeSpyCpu: 9000,
  timeSpyTotal: 7600,
  issueResolutions: [
    { id: "ssd", note: "Stored resolution", url: "https://review.test/spec" },
  ],
  media: [
    { legacyIndex: 0, alt: "Laptop", source: "", license: "", primary: true },
  ],
  referenceSources: { cpu: { type: "review", name: "Review CPU" } },
});

test("hydration preserves unknown source metadata and leaves new benchmarks optional", () => {
  const initial = initialProductForm();
  assert.equal(initial?.cpuSourceType, "");
  assert.equal(initial.cpuVersion, "");
  assert.equal(initial.cpuScore, "");
  assert.equal(initial.cpuSourceName, "");
  assert.equal(initial.gpuSourceReference, "");
  assert.equal(initial.evidenceMethod, "reference_sources");
  const draft = productFormFromDetail({
    form: { ...legacy(), cpuSourceType: "", cpuSourceName: "" },
    product: { media: [{ url: "/image.webp", filename: "image.webp" }] },
  });
  assert.equal(draft.cpuSourceType, "");
  assert.equal(draft.cpuSourceName, "");
  assert.equal(draft.media[0].url, "/image.webp");
});

test("fresh legacy detail does not become dirty from method intent, number strings, hidden objects or media display metadata", () => {
  const saved = legacy(),
    draft = structuredClone(saved);
  draft.evidenceMethod = "reference_sources";
  draft.price = "25000000";
  draft.cpuScore = "12000";
  draft.referenceSources.cpu.name = "Read-only view";
  draft.issueResolutions[0].note = "Hidden draft";
  draft.media[0].url = "/image.webp";
  draft.media[0].filename = "image.webp";
  assert.deepEqual(productChanges(draft, saved), {
    dirty: false,
    technicalChanged: false,
  });
});

test("commercial and media edits require a save without invalidating technical verification", () => {
  const saved = legacy();
  for (const edits of [
    { price: "26000000" },
    { stock: "5" },
    { active: true },
    { media: [{ ...saved.media[0], alt: "Updated alt" }] },
  ]) {
    assert.deepEqual(productChanges({ ...saved, ...edits }, saved), {
      dirty: true,
      technicalChanged: false,
    });
  }
});

test("each editable source field, benchmark value and chip identity marks technical changes", () => {
  const saved = legacy();
  for (const edits of [
    { cpu: "AMD Ryzen 7" },
    { gpu: "RTX 4060" },
    { cpuScore: "13000" },
    { cpuVersion: "6.3" },
    { gpuScore: "7600" },
    { cpuSourceType: "supplier" },
    { cpuSourceName: "Supplier" },
    { cpuSourceReference: "DOC-001" },
    { cpuAccessed: "2026-11-18" },
    { gpuSourceType: "supplier" },
    { gpuSourceName: "Supplier" },
    { gpuSourceReference: "DOC-002" },
    { gpuAccessed: "2026-11-18" },
    { evidenceNote: "New explanation" },
  ]) {
    assert.deepEqual(productChanges({ ...saved, ...edits }, saved), {
      dirty: true,
      technicalChanged: true,
    });
  }
});

test("save preserves legacy facts, sends explicit reference intent and supplier codes, and excludes view-only data", () => {
  const draft = {
    ...legacy(),
    cpuScore: "12000",
    gpuScore: "",
    cpuSourceType: "supplier",
    cpuSourceReference: "BG-LAPTOP-191126",
  };
  draft.media[0] = {
    ...draft.media[0],
    url: "/image.webp",
    filename: "image.webp",
  };
  const payload = productPayload(draft);
  assert.equal(payload?.evidenceMethod, "reference_sources");
  assert.equal(payload.cpuSourceReference, "BG-LAPTOP-191126");
  assert.equal(payload.cpuBenchmark, "Geekbench 6 (Multi-Core)");
  assert.equal(payload.cpuScore, 12000);
  assert.equal(payload.gpuScore, null);
  assert.equal(payload.timeSpyTotal, 7600);
  assert.equal(payload.issueResolutions[0].note, "Stored resolution");
  assert.equal("referenceSources" in payload, false);
  assert.deepEqual(payload.media, [
    { legacyIndex: 0, alt: "Laptop", source: "", license: "", primary: true },
  ]);
});

test("missing and empty numeric values compare equally without turning a draft score into zero", () => {
  const saved = { ...legacy(), gpuScore: null, weight: null },
    draft = { ...saved, gpuScore: "", weight: "" };
  assert.deepEqual(productChanges(draft, saved), {
    dirty: false,
    technicalChanged: false,
  });
  assert.equal(productPayload(draft).gpuScore, null);
});

test("source references become links only for credential-free HTTP URLs; supplier codes remain text", () => {
  for (const value of [
    "BG-LAPTOP-191126",
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///test",
    "https://user:pass@review.test",
  ])
    assert.equal(referenceHref(value), null);
  assert.equal(
    referenceHref("https://review.test/result?id=123"),
    "https://review.test/result?id=123",
  );
  assert.equal(
    referenceHref("http://review.test/result"),
    "http://review.test/result",
  );
});
