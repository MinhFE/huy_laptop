import {
  add,
  cap,
  divide,
  fixed,
  fraction,
  ratio,
  rounded,
  type Fraction,
} from "./decimal";
import {
  criteria,
  needsSchema,
  normalizeBrand,
  parametersSchema,
  type Needs,
  type Parameters,
} from "./validation";

export const ALGORITHM_VERSION = "m1-equal-six-decimal-v1";
type Benefit = "cpu" | "gpu" | "ram" | "ssd" | "weight";
export type Candidate = {
  sku: string;
  brand: string;
  model: string;
  recordVersion: number;
  datasetVersion: string;
  active: boolean | null;
  deleted: boolean | null;
  stock: number | null;
  priceVnd: number | null;
  values: Record<Benefit, number | null>;
  source: { status: string; fingerprint?: string; reviewId?: string | null };
};
export type RankedItem = {
  sku: string;
  brand: string;
  model: string;
  priceVnd: number;
  values: Candidate["values"];
  rank: number;
  score: string;
  scoreMicros: number;
  displayScore: string;
  components: Record<(typeof criteria)[number], string>;
};
type Decision = {
  sku: string;
  outcome: "excluded" | "incomplete" | "eligible" | "not_evaluated";
  reasons: string[];
  rank?: number;
  score?: string;
  components?: RankedItem["components"];
};
export type RankingResult = {
  status:
    | "ranked"
    | "no_match"
    | "insufficient_data"
    | "parameters_unavailable"
    | "invalid_parameters";
  algorithmVersion: string;
  parameterVersion: string | null;
  needs: Needs;
  items: RankedItem[];
  decisions: Decision[];
  summary: {
    total: number;
    eligible: number;
    excluded: number;
    incomplete: number;
    notEvaluated: number;
    returned: number;
  };
};
const positive = (v: unknown): v is number =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  v > 0 &&
  v <= Number.MAX_SAFE_INTEGER;
const priceValid = (v: unknown): v is number =>
  positive(v) && Number.isSafeInteger(v);
const stockValid = (v: unknown): v is number =>
  typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

function classify(p: Candidate, n: Needs): Decision {
  const reasons: string[] = [];
  if (p.active === false) reasons.push("not_active");
  if (p.deleted === true) reasons.push("deleted");
  if (p.stock === 0) reasons.push("out_of_stock");
  if (priceValid(p.priceVnd) && p.priceVnd > n.budgetVnd)
    reasons.push("over_budget");
  if (
    priceValid(p.priceVnd) &&
    n.minPriceVnd !== undefined &&
    p.priceVnd < n.minPriceVnd
  )
    reasons.push("below_min_price");
  if (n.brands.length && !n.brands.includes(normalizeBrand(p.brand)))
    reasons.push("brand_not_allowed");
  if (
    positive(p.values.ram) &&
    n.minRamGb !== undefined &&
    p.values.ram < n.minRamGb
  )
    reasons.push("ram_below_min");
  if (
    positive(p.values.ssd) &&
    n.minSsdGb !== undefined &&
    p.values.ssd < n.minSsdGb
  )
    reasons.push("ssd_below_min");
  if (
    positive(p.values.weight) &&
    n.weight &&
    (n.weight.operator === "lt"
      ? p.values.weight >= n.weight.kg
      : p.values.weight > n.weight.kg)
  )
    reasons.push("weight_limit");
  // A known hard failure already proves this product cannot match, even if other fields are unknown.
  if (reasons.length) return { sku: p.sku, outcome: "excluded", reasons };
  if (
    typeof p.active !== "boolean" ||
    typeof p.deleted !== "boolean" ||
    !stockValid(p.stock)
  )
    reasons.push("invalid_availability");
  if (!priceValid(p.priceVnd)) reasons.push("invalid_price");
  for (const key of ["cpu", "gpu", "ram", "ssd", "weight"] as const)
    if (!positive(p.values[key])) reasons.push("invalid_" + key);
  if (
    p.source.status !== "verified" ||
    !/^[a-f0-9]{64}$/.test(p.source.fingerprint ?? "") ||
    !/^[1-9]\d*$/.test(p.source.reviewId ?? "")
  )
    reasons.push("unverified_source");
  return {
    sku: p.sku,
    outcome: reasons.length ? "incomplete" : "eligible",
    reasons,
  };
}

function score(
  p: Candidate,
  n: Needs,
  t: Parameters["profiles"][number]["targets"],
): RankedItem {
  const q = {} as Record<(typeof criteria)[number], Fraction>;
  for (const key of ["cpu", "gpu", "ram", "ssd"] as const)
    q[key] = cap(divide(fraction(p.values[key]!), fraction(t[key])));
  q.weight = cap(divide(fraction(t.weight), fraction(p.values.weight!)));
  // Integers avoid binary subtraction. Products exceeding budget have already been excluded.
  q.price = ratio(
    BigInt(n.budgetVnd) - BigInt(p.priceVnd!),
    BigInt(n.budgetVnd),
  );
  const sum = criteria.reduce(
    (total, key) => add(total, q[key]),
    ratio(0n, 1n),
  );
  const total = ratio(sum.n * 100n, sum.d * 6n),
    micros = rounded(total, 6);
  const components = Object.fromEntries(
    criteria.map((key) => [key, fixed(rounded(q[key], 12), 12)]),
  ) as RankedItem["components"];
  return {
    sku: p.sku,
    brand: p.brand,
    model: p.model,
    priceVnd: p.priceVnd!,
    values: { ...p.values },
    rank: 0,
    score: fixed(micros, 6),
    scoreMicros: Number(micros),
    displayScore: fixed(rounded(ratio(micros, 1000000n), 2), 2),
    components,
  };
}

/** Internal pure engine. Callers must derive source state from the trusted review adapter. */
export function rankCandidates(
  input: unknown,
  parameters: unknown,
  candidates: Candidate[],
): RankingResult {
  const needs = needsSchema.parse(input),
    seen = new Set<string>();
  for (const p of candidates) {
    if (!/^[A-Z0-9]{1,40}$/.test(p.sku) || seen.has(p.sku))
      throw new Error("Invalid or duplicate candidate SKU");
    seen.add(p.sku);
  }
  const base = {
    algorithmVersion: ALGORITHM_VERSION,
    needs,
    items: [] as RankedItem[],
    parameterVersion: null as string | null,
  };
  const raw = parameters as Record<string, unknown> | null;
  const unavailable =
    !raw || raw.active === false || raw.status === "experimental_candidate";
  const parsed = parametersSchema.safeParse(parameters);
  if (unavailable || !parsed.success) {
    const status = unavailable
      ? "parameters_unavailable"
      : "invalid_parameters";
    return {
      ...base,
      status,
      decisions: candidates.map((p) => ({
        sku: p.sku,
        outcome: "not_evaluated",
        reasons: [status],
      })),
      summary: {
        total: candidates.length,
        eligible: 0,
        excluded: 0,
        incomplete: 0,
        notEvaluated: candidates.length,
        returned: 0,
      },
    };
  }
  const targets = parsed.data.profiles.find(
    (p) => p.group === needs.purpose,
  )!.targets;
  const decisions = candidates.map((p) => classify(p, needs));
  const ranked = candidates
    .flatMap((p, i) =>
      decisions[i].outcome === "eligible" ? [score(p, needs, targets)] : [],
    )
    .sort(
      (a, b) =>
        b.scoreMicros - a.scoreMicros ||
        a.priceVnd - b.priceVnd ||
        (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0),
    );
  const bySku = new Map(decisions.map((d) => [d.sku, d]));
  ranked.forEach((item, i) => {
    item.rank = i + 1;
    const d = bySku.get(item.sku)!;
    d.rank = item.rank;
    d.score = item.score;
    d.components = { ...item.components };
    if (i >= 5) d.reasons.push("outside_top_five");
  });
  const items = ranked.slice(0, 5),
    incomplete = decisions.filter((d) => d.outcome === "incomplete").length;
  return {
    ...base,
    status: items.length
      ? "ranked"
      : incomplete
        ? "insufficient_data"
        : "no_match",
    parameterVersion: parsed.data.version,
    items,
    decisions,
    summary: {
      total: candidates.length,
      eligible: ranked.length,
      excluded: decisions.filter((d) => d.outcome === "excluded").length,
      incomplete,
      notEvaluated: 0,
      returned: items.length,
    },
  };
}
