import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rankCandidates } from "../src/ranking/engine";
import { fraction, rounded, fixed } from "../src/ranking/decimal";
import { candidate, needs, parameters } from "./ranking-fixture";

test("M1 hand example uses all six exact weights and half-up totals", () => {
  const r = rankCandidates(needs, parameters(), [candidate()]);
  assert.equal(r.status, "ranked");
  assert.equal(r.items.length, 1);
  assert.deepEqual(Object.values(r.items[0].components), [
    "1.000000000000",
    "0.500000000000",
    "1.000000000000",
    "1.000000000000",
    "1.000000000000",
    "0.250000000000",
  ]);
  assert.equal(r.items[0].score, "79.166667");
  assert.equal(r.items[0].displayScore, "79.17");
  assert.equal(r.items[0].rank, 1);
});

test("exact decimal arithmetic handles half-up boundaries, exponents, small values and no floating sum", () => {
  assert.equal(fixed(rounded(fraction(1.2345675), 6), 6), "1.234568");
  assert.equal(fixed(rounded(fraction(1.2345674999), 6), 6), "1.234567");
  assert.equal(fixed(rounded(fraction(1e-7), 7), 7), "0.0000001");
  assert.equal(fixed(rounded(fraction(1e15), 0), 0), "1000000000000000");
  assert.equal(rounded(fraction(1e-300), 6), 0n);
  for (const n of [NaN, Infinity, -1]) assert.throws(() => fraction(n));
});

test("hard price constraints include exact endpoints and never increase the budget", () => {
  const r = rankCandidates({ ...needs, minPriceVnd: 15000000 }, parameters(), [
    candidate("LOW", { priceVnd: 14999999 }),
    candidate("MIN"),
    candidate("MAX", { priceVnd: 20000000 }),
    candidate("HIGH", { priceVnd: 20000001 }),
  ]);
  assert.deepEqual(
    r.items.map((x) => x.sku),
    ["MIN", "MAX"],
  );
  assert.equal(r.items[1].components.price, "0.000000000000");
  assert.deepEqual(r.decisions.find((x) => x.sku === "HIGH")?.reasons, [
    "over_budget",
  ]);
});

test("applies every confirmed constraint with strict/inclusive weight and normalized brand", () => {
  const n = {
    ...needs,
    brands: [" FIXTURE "],
    minRamGb: 16,
    minSsdGb: 512,
    weight: { operator: "lte", kg: 1.5 },
  };
  const rows = [
    candidate("PASS"),
    candidate("BRAND", { brand: "Other" }),
    candidate("RAM", { values: { ...candidate().values, ram: 8 } }),
    candidate("SSD", { values: { ...candidate().values, ssd: 256 } }),
    candidate("HEAVY", { values: { ...candidate().values, weight: 1.5001 } }),
  ];
  assert.deepEqual(
    rankCandidates(n, parameters(), rows).items.map((x) => x.sku),
    ["PASS"],
  );
  assert.equal(
    rankCandidates(
      { ...n, weight: { operator: "lt", kg: 1.5 } },
      parameters(),
      [candidate()],
    ).status,
    "no_match",
  );
  assert.equal(
    rankCandidates(
      { ...n, weight: { operator: "lt", kg: 1.501 } },
      parameters(),
      [candidate()],
    ).items.length,
    1,
  );
});

test("known ineligible products are excluded without pretending incomplete ones were evaluated", () => {
  const rows = [
    candidate("OFF", { active: false }),
    candidate("DELETED", { deleted: true }),
    candidate("EMPTY", { stock: 0 }),
    candidate("UNKNOWN", { values: { ...candidate().values, gpu: null } }),
    candidate("PENDING", { source: { status: "pending" } }),
    candidate("EXPENSIVEUNKNOWN", {
      priceVnd: 20000001,
      values: { ...candidate().values, gpu: null },
    }),
  ];
  const r = rankCandidates(needs, parameters(), rows);
  assert.equal(r.status, "insufficient_data");
  assert.equal(r.summary.incomplete, 2);
  assert.equal(r.summary.excluded, 4);
  assert.equal(r.items.length, 0);
  const mixed = rankCandidates(needs, parameters(), [candidate(), ...rows]);
  assert.equal(mixed.status, "ranked");
  assert.equal(mixed.summary.incomplete, 2);
  assert.equal(rankCandidates(needs, parameters(), []).status, "no_match");
});

test("invalid values and source evidence fail closed; targets are not minimum requirements", () => {
  for (const key of ["cpu", "gpu", "ram", "ssd", "weight"])
    for (const value of [
      null,
      0,
      -1,
      NaN,
      Infinity,
      "16",
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      assert.equal(
        rankCandidates(needs, parameters(), [
          candidate("A", { values: { ...candidate().values, [key]: value } }),
        ]).status,
        "insufficient_data",
      );
    }
  for (const patch of [
    { priceVnd: 1.5 },
    { priceVnd: null },
    { stock: -1 },
    { stock: 1.5 },
    { source: { status: "verified" } },
    { source: { status: "missing" } },
  ])
    assert.equal(
      rankCandidates(needs, parameters(), [candidate("A", patch)]).items.length,
      0,
    );
  assert.equal(
    rankCandidates(needs, parameters(), [
      candidate("SMALL", {
        values: { cpu: 1, gpu: 1, ram: 1, ssd: 1, weight: 10 },
      }),
    ]).items.length,
    1,
  );
});

test("top five ordering uses six decimals, price, then ASCII SKU; keeps all decisions", () => {
  const rows = ["Z", "B", "A", "D", "C", "F", "E"].map((s) => candidate(s));
  const r = rankCandidates(needs, parameters(), rows);
  assert.deepEqual(
    r.items.map((x) => x.sku),
    ["A", "B", "C", "D", "E"],
  );
  assert.equal(r.decisions.length, 7);
  assert.equal(r.summary.eligible, 7);
  assert.ok(r.decisions.every((x) => x.components?.gpu === "0.500000000000"));
  const close = [
    candidate("LOW", { values: { ...candidate().values, gpu: 2500.0001 } }),
    candidate("HIGH", { values: { ...candidate().values, gpu: 2500.001 } }),
  ];
  const c = rankCandidates(needs, parameters(), close);
  assert.equal(c.items[0].sku, "HIGH");
  assert.equal(c.items[0].displayScore, c.items[1].displayScore);
  // One VND at a large budget is below score comparison precision: cheaper wins the rounded tie.
  const tie = rankCandidates({ ...needs, budgetVnd: 1e12 }, parameters(), [
    candidate("A", { priceVnd: 15000001 }),
    candidate("Z", { priceVnd: 15000000 }),
  ]);
  assert.equal(tie.items[0].score, tie.items[1].score);
  assert.equal(tie.items[0].sku, "Z");
  assert.throws(() =>
    rankCandidates(needs, parameters(), [candidate("A"), candidate("A")]),
  );
  assert.throws(() =>
    rankCandidates(needs, parameters(), [candidate("lowercase")]),
  );
});

test("purpose chooses references but keeps six equal weights; inputs remain unchanged", () => {
  const p = parameters();
  p.profiles[1].targets.gpu = 2500;
  const row = candidate(),
    before = JSON.stringify({ p, row });
  assert.equal(rankCandidates(needs, p, [row]).items[0].score, "79.166667");
  assert.equal(
    rankCandidates({ ...needs, purpose: "programming" }, p, [row]).items[0]
      .score,
    "87.500000",
  );
  assert.equal(
    rankCandidates({ ...needs, purpose: "gaming" }, p, [row]).items[0].score,
    "79.166667",
  );
  assert.equal(JSON.stringify({ p, row }), before);
});

test("rejects unconfirmed, unresolved, unsupported, coercible and contradictory needs", () => {
  for (const n of [
    { ...needs, confirmed: false },
    { ...needs, purpose: "ai" },
    { ...needs, budgetVnd: "20000000" },
    { ...needs, budgetVnd: 0 },
    { ...needs, budgetVnd: 20.5 },
    { ...needs, minPriceVnd: 20000001 },
    { ...needs, unresolved: ["battery"] },
    { ...needs, weight: { operator: "less", kg: 1.5 } },
    { ...needs, minRamGb: 0 },
    { ...needs, weights: [1] },
    { ...needs, brands: [""] },
  ])
    assert.throws(() => rankCandidates(n, parameters(), [candidate()]));
});

test("candidate/missing/malformed parameters cannot rank or silently ignore units/groups", () => {
  assert.equal(
    rankCandidates(needs, null, [candidate()]).status,
    "parameters_unavailable",
  );
  const candidateFile = JSON.parse(
    readFileSync(
      "../../data/m1/reference-profiles/m1-v1.candidate.json",
      "utf8",
    ),
  );
  assert.equal(
    rankCandidates(needs, candidateFile, [candidate()]).status,
    "parameters_unavailable",
  );
  const changes = [
    (p: any) => p.profiles.pop(),
    (p: any) => (p.profiles[0].targets.cpu = 0),
    (p: any) => (p.profiles[0].targets.price = 10),
    (p: any) => (p.profiles[1].group = "office_study"),
    (p: any) => (p.weighting.denominator = 5),
    (p: any) => (p.units.ssd = "GiB"),
    (p: any) => (p.profiles[0].source_acceptance = "pending"),
    (p: any) => (p.profiles[0].value_basis = ""),
    (p: any) => delete p.acceptance,
  ];
  for (const change of changes) {
    const p = parameters();
    change(p);
    const r = rankCandidates(needs, p, [candidate()]);
    assert.equal(r.status, "invalid_parameters");
    assert.equal(r.items.length, 0);
  }
});
