import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { checkTimeSpy, inspectInputs } from '../lib/ranking-inputs.mjs';

const root = new URL('../../', import.meta.url);
const datasetBytes = readFileSync(new URL('data/m1/laptops.json', root));
const evidence = JSON.parse(readFileSync(new URL('docs/data-audit/2026-11-08/ranking-inputs/evidence.json', root)));
const profiles = JSON.parse(readFileSync(new URL('data/m1/reference-profiles/m1-v1.candidate.json', root)));
const encode = x => Buffer.from(JSON.stringify(x));
const digest = x => createHash('sha256').update(x).digest('hex');
function inspect(change = () => {}) {
  const e = structuredClone(evidence), p = structuredClone(profiles);
  change(e, p);
  const bytes = encode(e);
  p.evidence_sha256 = digest(bytes);
  return inspectInputs(datasetBytes, bytes, encode(p));
}

test('uses Graphics and Time Spy CPU with UL weighting, not an arithmetic mean', () => {
  const result = checkTimeSpy({ total: 11638, graphics: 11710, cpu_subscore: 11252 });
  assert.equal(result.consistent, true);
  assert.ok(Math.abs(result.calculated_total - 11638) < 1);
  assert.equal(checkTimeSpy({ total: 21695, graphics: 22742, cpu_subscore: 12210 }).consistent, false);
});

test('accounts for rounding in both subscores and total, including excluded interval boundaries', () => {
  assert.equal(checkTimeSpy({ total: 2, graphics: 1, cpu_subscore: 100 }).consistent, true);
  assert.equal(checkTimeSpy({ total: 3, graphics: 1, cpu_subscore: 100 }).consistent, false);
  for (const total of [1, 3]) assert.equal(checkTimeSpy({ total, graphics: 2, cpu_subscore: 2 }).consistent, false);
  assert.equal(checkTimeSpy({ total: 2, graphics: 2, cpu_subscore: 2 }).consistent, true);
  assert.equal(checkTimeSpy({ total: Number.MAX_SAFE_INTEGER, graphics: Number.MAX_SAFE_INTEGER, cpu_subscore: Number.MAX_SAFE_INTEGER }).consistent, true);
});

test('rejects absent, nonnumeric, fractional, nonpositive and unsafe scores', () => {
  for (const value of [null, undefined, '100', false, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    for (const field of ['total', 'graphics', 'cpu_subscore']) {
      assert.throws(() => checkTimeSpy({ total: 100, graphics: 100, cpu_subscore: 100, [field]: value }), /positive safe integer/);
    }
  }
});

test('reports all 30 observations and both source contradictions without promoting acceptance', () => {
  const report = inspect();
  assert.equal(report.observations.length, 30);
  assert.deepEqual(report.contradictions, ['M1L012', 'M1L029']);
  assert.equal(report.consistent_count, 28);
  assert.equal(report.direct_count, 20);
  assert.equal(report.indexed_count, 10);
  assert.equal(report.source_acceptance, 'pending');
  assert.equal(report.profiles_active, false);
  assert.equal(report.unverified_gpu_metadata_count, 30);
});

test('rejects stale dataset and evidence hashes', () => {
  assert.throws(() => inspect((e) => { e.dataset_sha256 = '0'.repeat(64); }), /dataset hash/);
  assert.throws(() => inspect((_e, p) => { p.dataset_sha256 = '0'.repeat(64); }), /dataset hash/);
  assert.throws(() => inspectInputs(datasetBytes, encode(evidence), encode(profiles)), /evidence hash/);
});

test('requires exactly one observation per SKU and matching original source and Graphics score', () => {
  const changes = [
    e => e.records.pop(),
    e => { e.records[1] = structuredClone(e.records[0]); },
    e => { e.records[0].sku = 'UNKNOWN'; },
    e => { e.records[0].source_url = 'https://example.com'; },
    e => { e.records[0].source_id = 'REV002'; },
    e => { e.records[0].time_spy.graphics += 1; },
    e => { e.records[0].retrieval = 'inferred'; },
  ];
  for (const change of changes) assert.throws(() => inspect(change));
});

test('requires all three distinct groups, positive exact anchor targets and documented selection', () => {
  const changes = [
    p => p.profiles.pop(),
    p => { p.profiles[1].group = p.profiles[0].group; },
    p => { p.profiles[0].anchor_sku = 'UNKNOWN'; },
    p => { p.profiles[0].targets.ssd = 1024; },
    p => { p.profiles[0].targets.cpu = 0; },
    p => { p.profiles[0].targets.price = 15000000; },
    p => { p.profiles[0].source_url = 'https://example.com'; },
    p => { p.profiles[0].selection_basis = ''; },
    p => { p.profiles[0].test_profile = 'Manual overclock'; },
  ];
  for (const change of changes) assert.throws(() => inspect((_e, p) => change(p)));
});

test('rejects changed units, weights and attempts to use research artifacts as acceptance', () => {
  const changes = [
    (_e, p) => { p.units.ssd = 'GiB'; },
    (_e, p) => { p.weighting.denominator = 5; },
    (_e, p) => { p.weighting.criteria[5] = 'cpu'; },
    (_e, p) => { p.active = true; },
    (_e, p) => { p.status = 'accepted'; },
    (_e, p) => { p.profiles[0].source_acceptance = 'accepted'; },
    (e) => { e.status = 'accepted'; },
    (e) => { e.records[0].settings_verified = true; },
    (e) => { e.records[0].exact_benchmark_version = '1.2'; },
    (e) => { e.records[0].observed_render_resolution_px = '2560x1440'; },
  ];
  for (const change of changes) assert.throws(() => inspect(change));
});
