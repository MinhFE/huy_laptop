// Offline research only. Never import this adapter from production or seed code.
import { createHash } from "node:crypto";
import { inspectInputs } from "../../../../scripts/lib/ranking-inputs.mjs";
import {
  rankCandidates,
  type Candidate,
  type RankingResult,
} from "../../src/ranking/engine";
import { fraction, ratio, rounded, fixed } from "../../src/ranking/decimal";

const fields = ["cpu", "gpu", "ram", "ssd", "weight"] as const;
type Targets = Record<(typeof fields)[number], number>;
const hash = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");
export function compareOrders(before: string[], after: string[]) {
  if (
    new Set(before).size !== before.length ||
    new Set(after).size !== after.length
  )
    throw new Error("Duplicate ranked SKU");
  const a = before.slice(0, 5),
    b = after.slice(0, 5),
    overlap = a.filter((sku) => b.includes(sku)).length;
  const positions = new Map(after.map((sku, i) => [sku, i])),
    common = before.filter((sku) => positions.has(sku));
  let inversions = 0,
    maxRankShift = 0;
  for (let i = 0; i < common.length; i++) {
    maxRankShift = Math.max(
      maxRankShift,
      Math.abs(before.indexOf(common[i]) - positions.get(common[i])!),
    );
    for (let j = i + 1; j < common.length; j++)
      if (positions.get(common[i])! > positions.get(common[j])!) inversions++;
  }
  return {
    top1Same: a.length && b.length ? a[0] === b[0] : null,
    top5SameMembers:
      a.length || b.length
        ? a.length === b.length && overlap === a.length
        : null,
    top5Retention: {
      overlap,
      baseline: a.length,
      ratio: a.length ? overlap / a.length : null,
    },
    sameOrder:
      before.length || after.length
        ? JSON.stringify(before) === JSON.stringify(after)
        : null,
    commonCount: common.length,
    inversions,
    maxRankShift: common.length ? maxRankShift : null,
  };
}
export function perturbTargets(
  targets: Targets,
  field: (typeof fields)[number] | "all",
  percent: 90 | 110,
): Targets {
  if (
    ![...fields, "all"].includes(field) ||
    ![90, 110].includes(percent) ||
    Object.keys(targets).sort().join("|") !== [...fields].sort().join("|") ||
    fields.some(
      (key) =>
        !Number.isFinite(targets[key]) ||
        targets[key] <= 0 ||
        targets[key] > Number.MAX_SAFE_INTEGER,
    )
  )
    throw new Error("Invalid target perturbation");
  const next = { ...targets };
  for (const key of fields)
    if (field === "all" || field === key) {
      const f = fraction(targets[key]);
      next[key] = Number(
        fixed(rounded(ratio(f.n * BigInt(percent), f.d * 100n), 12), 12),
      );
    }
  return next;
}
function scenarios() {
  const cases: any[] = [];
  for (const purpose of ["office_study", "programming", "gaming"])
    for (const millions of [15, 20, 25, 35, 60, 100])
      cases.push({
        id: purpose + "-" + millions,
        needs: { confirmed: true, purpose, budgetVnd: millions * 1000000 },
      });
  for (const [id, extra] of Object.entries({
    ram32: { minRamGb: 32 },
    ssd2000: { minSsdGb: 2000 },
    weightStrict: { weight: { operator: "lt", kg: 1.6 } },
    weightInclusive: { weight: { operator: "lte", kg: 1.6 } },
    brandLenovo: { brands: ["Lenovo"] },
    priceRange: { budgetVnd: 20000000, minPriceVnd: 15000000 },
  }))
    cases.push({
      id: "filter-" + id,
      needs: {
        confirmed: true,
        purpose: "programming",
        budgetVnd: 35000000,
        ...extra,
      },
    });
  return cases;
}
function projection(r: RankingResult) {
  if (
    !["ranked", "no_match"].includes(r.status) ||
    r.summary.incomplete ||
    r.summary.notEvaluated
  )
    throw new Error("Unexpected incomplete research ranking");
  const eligible = r.decisions
    .filter((d) => d.outcome === "eligible")
    .sort((a, b) => a.rank! - b.rank!);
  return {
    status: r.status,
    eligible: r.summary.eligible,
    top: r.items.map(({ sku, priceVnd, rank, score }) => ({
      sku,
      priceVnd,
      rank,
      score,
    })),
    order: eligible.map((d) => d.sku),
    saturated: Object.fromEntries(
      fields.map((field) => [
        field,
        {
          count: eligible.filter((d) => Number(d.components?.[field]) === 1)
            .length,
          total: eligible.length,
        },
      ]),
    ),
  };
}
function comparisonSummary(comparisons: ReturnType<typeof compareOrders>[]) {
  const applicable = comparisons.filter((c) => c.top1Same !== null);
  return {
    top1Applicable: applicable.length,
    top1Unchanged: applicable.filter((c) => c.top1Same).length,
    top1Changed: applicable.filter((c) => !c.top1Same).length,
    top1UnchangedRatio: applicable.length
      ? applicable.filter((c) => c.top1Same).length / applicable.length
      : null,
    top5Applicable: comparisons.filter((c) => c.top5SameMembers !== null)
      .length,
    top5Changed: comparisons.filter((c) => c.top5SameMembers === false).length,
  };
}
function validateCandidate(c: Candidate) {
  const positive = (n: unknown): n is number =>
    typeof n === "number" &&
    Number.isFinite(n) &&
    n > 0 &&
    n <= Number.MAX_SAFE_INTEGER;
  if (
    !/^[A-Z0-9]{1,40}$/.test(c.sku) ||
    !c.brand?.trim() ||
    !c.model?.trim() ||
    !Number.isSafeInteger(c.recordVersion) ||
    c.recordVersion < 1 ||
    typeof c.datasetVersion !== "string" ||
    !c.datasetVersion.trim() ||
    typeof c.active !== "boolean" ||
    typeof c.deleted !== "boolean" ||
    typeof c.stock !== "number" ||
    !Number.isSafeInteger(c.stock) ||
    c.stock < 0 ||
    !positive(c.priceVnd) ||
    !Number.isSafeInteger(c.priceVnd) ||
    fields.some((key) => !positive(c.values[key])) ||
    !Number.isSafeInteger(c.values.ram) ||
    !Number.isSafeInteger(c.values.ssd)
  )
    throw new Error("Invalid research candidate: " + c.sku);
}
export function runSensitivity(
  datasetBytes: Uint8Array,
  evidenceBytes: Uint8Array,
  profileBytes: Uint8Array,
) {
  const inspected = inspectInputs(
    Buffer.from(datasetBytes),
    Buffer.from(evidenceBytes),
    Buffer.from(profileBytes),
  );
  const dataset = JSON.parse(Buffer.from(datasetBytes).toString()),
    evidence = JSON.parse(Buffer.from(evidenceBytes).toString()),
    references = JSON.parse(Buffer.from(profileBytes).toString());
  const contradictorySkus = inspected.observations
    .filter((r: any) => !r.consistent)
    .map((r: any) => r.sku)
    .sort();
  const candidates: Candidate[] = dataset.products.map((p: any) => ({
    sku: p.sku,
    brand: p.brand,
    model: p.model,
    recordVersion: p.record_version,
    datasetVersion: dataset.dataset_version,
    active: p.commercial.is_active,
    deleted: p.commercial.is_deleted,
    stock: p.commercial.stock_quantity,
    priceVnd: p.commercial.price_vnd,
    values: {
      cpu: p.benchmarks.cpu.score,
      gpu: p.benchmarks.gpu.score,
      ram: p.hardware.ram_gb,
      ssd: p.hardware.ssd_gb,
      weight: p.hardware.weight_kg,
    },
    source: { status: "pending" },
  }));
  candidates.forEach(validateCandidate);
  const scenariosToRun = scenarios(),
    real = rankCandidates(scenariosToRun[0].needs, references, candidates);
  // Counterfactual prerequisites only: these objects are local, not returned,
  // persisted, exported to application code, or represented as actual evidence.
  const hypothetical = candidates.map((c) => ({
    ...c,
    source: {
      status: "verified",
      fingerprint: hash("HYPOTHETICAL ONLY:" + c.sku),
      reviewId: "1",
    },
  }));
  const parameters = {
    ...references,
    version: "hypothetical-sensitivity-v1",
    active: true,
    status: "accepted_experimental_m1",
    acceptance: {
      accepted_at: "1970-01-01T00:00:00.000Z",
      basis: "COUNTERFACTUAL ONLY; not acceptance",
    },
    profiles: references.profiles.map((p: any) => ({
      ...p,
      source_acceptance: "verified",
    })),
  };
  const cases = scenariosToRun.map((entry) => {
    const baseline = projection(
      rankCandidates(entry.needs, parameters, hypothetical),
    );
    const variations = ([...fields, "all"] as const).flatMap((field) =>
      ([90, 110] as const).map((percent) => {
        const changed = {
          ...parameters,
          profiles: parameters.profiles.map((p: any) =>
            p.group === entry.needs.purpose
              ? { ...p, targets: perturbTargets(p.targets, field, percent) }
              : p,
          ),
        };
        const result = projection(
          rankCandidates(entry.needs, changed, hypothetical),
        );
        return {
          field,
          percent,
          top: result.top,
          comparison: compareOrders(baseline.order, result.order),
        };
      }),
    );
    const withoutContradictions = projection(
      rankCandidates(
        entry.needs,
        parameters,
        hypothetical.filter((c) => !contradictorySkus.includes(c.sku)),
      ),
    );
    return {
      ...entry,
      baseline,
      variations,
      variationSummary: comparisonSummary(variations.map((v) => v.comparison)),
      withoutContradictions,
      exclusionComparison: compareOrders(
        baseline.order,
        withoutContradictions.order,
      ),
    };
  });
  const comparisons = cases.flatMap((c) =>
      c.variations.map((v) => v.comparison),
    ),
    excluded = comparisonSummary(cases.map((c) => c.exclusionComparison));
  return {
    schemaVersion: 1,
    status: "hypothetical_research_only",
    algorithmVersion: real.algorithmVersion,
    inputHashes: {
      dataset: hash(datasetBytes),
      evidence: hash(evidenceBytes),
      profiles: hash(profileBytes),
    },
    assumptions: [
      "Published numeric values used provisionally, not independently measured or accepted.",
      "Every numeric candidate is assumed source-verified ONLY within the isolated calculation.",
      "Candidate reference profiles are assumed accepted ONLY within the isolated calculation.",
      "Prices and inventory are the pinned demo dataset, not live retail prices or current database inventory.",
      "No database, provider or UI integration; no input files changed.",
    ],
    originalState: {
      active: references.active,
      status: references.status,
      pendingProducts: dataset.products.filter(
        (p: any) => p.quality.m1_data_acceptance === "pending",
      ).length,
      evidenceStatus: evidence.status,
    },
    realGate: { status: real.status, returned: real.items.length },
    contradictorySkus,
    summary: {
      cases: cases.length,
      targetPerturbations: comparisons.length,
      ...comparisonSummary(comparisons),
      exclusionTop1Applicable: excluded.top1Applicable,
      exclusionTop5Applicable: excluded.top5Applicable,
      exclusionTop1Changed: excluded.top1Changed,
      exclusionTop5Changed: excluded.top5Changed,
    },
    cases,
  };
}
