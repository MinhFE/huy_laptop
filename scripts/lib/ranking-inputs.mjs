import { createHash } from 'node:crypto';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function requireThat(condition, message) { if (!condition) throw new Error(message); }
const sameKeys = (object, keys) => object && Object.keys(object).sort().join('|') === [...keys].sort().join('|');
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const criteria = ['cpu', 'gpu', 'ram', 'ssd', 'weight', 'price'];
const units = {
  cpu: 'Geekbench_6_multi_core_points', gpu: 'Time_Spy_graphics_points', ram: 'GB_nominal',
  ssd: 'GB_nominal_1TB_equals_1000GB', weight: 'kg_excluding_charger', price: 'VND_integer',
};

/** UL: H = 1 / (0.85/G + 0.15/C). All three published numbers are rounded.
 * Use exact integer fractions to check overlap of [score-0.5, score+0.5).
 * This checks arithmetic only, never run settings or source acceptance.
 */
export function checkTimeSpy({ total, graphics, cpu_subscore }) {
  for (const score of [total, graphics, cpu_subscore]) {
    requireThat(Number.isSafeInteger(score) && score > 0, 'Time Spy scores must be positive safe integers');
  }
  const [t, g, c] = [total, graphics, cpu_subscore].map(BigInt);
  const bound = delta => {
    const a = 2n * g + delta, b = 2n * c + delta;
    return { numerator: 10n * a * b, denominator: 17n * b + 3n * a };
  };
  const lower = bound(-1n), upper = bound(1n);
  const consistent = 2n * upper.numerator > (2n * t - 1n) * upper.denominator
    && 2n * lower.numerator < (2n * t + 1n) * lower.denominator;
  const calculated_total = 1 / (0.85 / graphics + 0.15 / cpu_subscore);
  return { consistent, calculated_total, published_total: total, difference: total - calculated_total };
}

/** Validate this research pack, not arbitrary future accepted/activated profiles.
 * Pure/read-only: no DB, network or files. Hashes bind exact artifact bytes.
 */
export function inspectInputs(datasetBytes, evidenceBytes, profileBytes) {
  const dataset = JSON.parse(datasetBytes), evidence = JSON.parse(evidenceBytes), references = JSON.parse(profileBytes);
  requireThat(evidence.schema_version === 1 && references.schema_version === 1, 'Unsupported evidence/reference schema');
  requireThat(evidence.dataset_sha256 === hash(datasetBytes), 'Evidence dataset hash mismatch');
  requireThat(references.dataset_sha256 === hash(datasetBytes), 'Reference dataset hash mismatch');
  requireThat(references.evidence_sha256 === hash(evidenceBytes), 'Reference evidence hash mismatch');
  requireThat(evidence.status === 'research_only_not_accepted', 'Evidence is research, not acceptance');
  requireThat(references.status === 'experimental_candidate' && references.active === false, 'Reference profiles must remain inactive candidates');
  requireThat(sameKeys(references.units, criteria) && criteria.every(key => references.units[key] === units[key]), 'Reference units mismatch');
  requireThat(references.weighting?.numerator === 1 && references.weighting?.denominator === 6
    && Array.isArray(references.weighting.criteria) && references.weighting.criteria.length === 6
    && [...references.weighting.criteria].sort().join('|') === [...criteria].sort().join('|'), 'Require six distinct criteria with exact 1/6 weights');

  const products = new Map(dataset.products.map(p => [p.sku, p]));
  const sources = new Map(dataset.sources.map(s => [s.id, s]));
  requireThat(products.size === 30 && dataset.products.length === 30, 'Expected 30 distinct dataset products');
  requireThat(Array.isArray(evidence.records) && evidence.records.length === products.size, 'Evidence must cover every SKU exactly once');
  const seen = new Set();
  const observations = evidence.records.map(record => {
    const product = products.get(record.sku);
    requireThat(product && !seen.has(record.sku), `Unknown or duplicate evidence SKU: ${record.sku}`);
    seen.add(record.sku);
    const source = sources.get(product.provenance.review_source_id);
    requireThat(source && record.source_id === source.id && record.source_url === source.url, `Source mismatch: ${record.sku}`);
    requireThat(record.time_spy?.graphics === product.benchmarks.gpu.score, `Graphics score mismatch: ${record.sku}`);
    requireThat(['primary_page_text', 'indexed_primary_excerpt'].includes(record.retrieval), `Unknown retrieval method: ${record.sku}`);
    requireThat(record.exact_benchmark_version === null && record.observed_render_resolution_px === null
      && record.settings_verified === false, `Unobserved GPU metadata must remain unknown: ${record.sku}`);
    return { sku: record.sku, retrieval: record.retrieval, source_url: record.source_url,
      ...record.time_spy, ...checkTimeSpy(record.time_spy) };
  });

  const groups = ['office_study', 'programming', 'gaming'];
  requireThat(Array.isArray(references.profiles) && references.profiles.length === 3
    && references.profiles.map(p => p.group).sort().join('|') === [...groups].sort().join('|'), 'Require three distinct reference groups');
  for (const profile of references.profiles) {
    const product = products.get(profile.anchor_sku);
    requireThat(product, `Unknown reference anchor: ${profile.anchor_sku}`);
    const source = sources.get(product.provenance.review_source_id);
    requireThat(source && source.id === profile.source_id && source.url === profile.source_url, `Anchor source mismatch: ${profile.group}`);
    const expected = { cpu: product.benchmarks.cpu.score, gpu: product.benchmarks.gpu.score,
      ram: product.hardware.ram_gb, ssd: product.hardware.ssd_gb, weight: product.hardware.weight_kg };
    requireThat(sameKeys(profile.targets, Object.keys(expected)) && Object.entries(expected).every(([key, value]) =>
      Number.isFinite(profile.targets[key]) && profile.targets[key] > 0 && profile.targets[key] === value), `Reference target differs from anchor: ${profile.group}`);
    requireThat(nonempty(profile.selection_basis) && nonempty(profile.value_basis), `Missing reference basis: ${profile.group}`);
    requireThat(profile.test_profile === product.benchmarks.test_profile, `Anchor test conditions mismatch: ${profile.group}`);
    requireThat(profile.source_acceptance === 'pending', 'Reference source acceptance must remain pending');
  }

  return {
    schema_version: 1, dataset_sha256: hash(datasetBytes), evidence_sha256: hash(evidenceBytes),
    references_sha256: hash(profileBytes), artifact_integrity: 'pass', source_acceptance: 'pending', profiles_active: false,
    consistent_count: observations.filter(o => o.consistent).length,
    contradictions: observations.filter(o => !o.consistent).map(o => o.sku),
    direct_count: observations.filter(o => o.retrieval === 'primary_page_text').length,
    indexed_count: observations.filter(o => o.retrieval === 'indexed_primary_excerpt').length,
    unverified_gpu_metadata_count: evidence.records.length,
    observations, profiles: references.profiles,
  };
}
