'use strict';

// Transport isolation, benchmark-scoped authorization and measurement controls
// (IR-04, IR-05, IR-06).
//
// These are offline controls. None of them contacts a provider, mints an
// authorization or launches a sandbox.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const iso = require(path.join(ROOT, 'src/harness/transport-isolation.js'));
const bench = require(path.join(ROOT, 'src/harness/benchmark-authorization.js'));
const measure = require(path.join(ROOT, 'src/harness/benchmark-measurement.js'));
const auth = require(path.join(ROOT, 'src/harness/qualification-authorization.js'));

const RUN_A = '11111111-2222-4333-8444-555555555555';
const RUN_B = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const ASSIGNMENT = path.join(ROOT, 'benchmark-workspace/implementation-assignment.json');

function authorization(overrides = {}) {
  return {
    contract: bench.CONTRACT,
    status: 'APPROVED',
    singleUse: true,
    arm: 'A',
    runId: RUN_A,
    assignmentSha256: bench.ASSIGNMENT_SHA256,
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    maxCostUsd: 0,
    paidFallback: false,
    attempts: 1,
    workspace: path.join(ROOT, 'sandbox/results/session-a'),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    ...overrides
  };
}

test('transport isolation: mode is derived mechanically from live and fixture flags', () => {
  assert.strictEqual(iso.modeFor({}), iso.MODES.OFFLINE);
  assert.strictEqual(iso.modeFor({ fixture: 'x.js' }), iso.MODES.SIMULATED);
  assert.strictEqual(iso.modeFor({ live: true }), iso.MODES.LIVE);
  assert.strictEqual(iso.modeFor({ live: true, fixture: 'x.js' }), iso.MODES.LIVE);
});

test('transport isolation: live child env refuses an inherited rehearsal seam', () => {
  const parent = { PATH: 'C:\\Windows', CONDUCTOR_TRANSPORT_FIXTURE: 'C:\\fixture.js' };
  const built = iso.buildChildEnv({ mode: iso.MODES.LIVE, parent });
  assert.strictEqual(built.ok, false);
  assert.strictEqual(built.code, 'LIVE_SEAM_PRESENT');
  assert.deepStrictEqual(built.seams, ['CONDUCTOR_TRANSPORT_FIXTURE']);
  assert.strictEqual(built.env, null);
});

test('transport isolation: live child env refuses a preload hook and a rehearsal flag', () => {
  assert.strictEqual(iso.buildChildEnv({ mode: iso.MODES.LIVE, parent: { NODE_OPTIONS: '--require x' } }).code,
    'LIVE_SEAM_PRESENT');
  assert.strictEqual(iso.buildChildEnv({ mode: iso.MODES.LIVE, parent: { CONDUCTOR_REHEARSAL: '1' } }).code,
    'LIVE_SEAM_PRESENT');
});

test('transport isolation: live child env cannot be handed a fixture through extra', () => {
  const built = iso.buildChildEnv({
    mode: iso.MODES.LIVE,
    parent: { PATH: 'C:\\Windows' },
    extra: { CONDUCTOR_TRANSPORT_FIXTURE: 'C:\\fixture.js' }
  });
  assert.strictEqual(built.ok, false);
  assert.strictEqual(built.code, 'ENV_KEY_NOT_ALLOWED');
  assert.deepStrictEqual(built.rejected, ['CONDUCTOR_TRANSPORT_FIXTURE']);
});

test('transport isolation: allowlisted env carries only permitted keys', () => {
  const parent = {
    PATH: 'C:\\Windows',
    SystemRoot: 'C:\\Windows',
    SECRET_TOKEN: 'do-not-inherit',
    CONDUCTOR_RUN_ID: RUN_A,
    CONDUCTOR_TRANSPORT_FIXTURE: 'C:\\fixture.js'
  };
  const built = iso.buildChildEnv({
    mode: iso.MODES.SIMULATED,
    parent,
    extra: { CONDUCTOR_BROKER_DIR: 'C:\\broker', CONDUCTOR_TRANSPORT_FIXTURE: 'C:\\fixture.js' }
  });
  assert.strictEqual(built.ok, true);
  assert.strictEqual(built.env.SECRET_TOKEN, undefined);
  assert.strictEqual(built.env.CONDUCTOR_RUN_ID, RUN_A);
  assert.strictEqual(built.env.CONDUCTOR_TRANSPORT_FIXTURE, 'C:\\fixture.js');
  assert.strictEqual(built.env.CONDUCTOR_BROKER_DIR, 'C:\\broker');
});

test('transport isolation: offline runs require simulated evidence and live runs require provider evidence', () => {
  const simulated = [{ decision: 'ALLOW', transportBoundary: 'SIMULATED', providerContacted: false }];
  const live = [{ decision: 'ALLOW', transportBoundary: 'LIVE', providerContacted: true }];
  assert.strictEqual(iso.boundaryHolds(iso.MODES.OFFLINE, simulated).code, 'OFFLINE_BOUNDARY_HOLDS');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.OFFLINE, live).code, 'OFFLINE_LIVE_EVIDENCE');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE, live).code, 'LIVE_BOUNDARY_HOLDS');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE, simulated).code, 'LIVE_SIMULATED_EVIDENCE');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE, []).code, 'LIVE_NO_ALLOW');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE,
    [{ decision: 'ALLOW', transportBoundary: 'LIVE', providerContacted: false }]).code,
  'LIVE_PROVIDER_EVIDENCE_MISSING');
});

test('benchmark authorization: the approved assignment binds by hash and the r46 task is refused', () => {
  const task = JSON.parse(fs.readFileSync(ASSIGNMENT, 'utf8')).task;
  const bound = bench.authorizeAssignment(task);
  assert.strictEqual(bound.ok, true);
  assert.strictEqual(bound.sha256, bench.ASSIGNMENT_SHA256);
  assert.strictEqual(bench.authorizeAssignment('Create proof.txt with the content OK').code,
    'BENCHMARK_ASSIGNMENT_MISMATCH');
  assert.strictEqual(bench.authorizeAssignment('').code, 'BENCHMARK_ASSIGNMENT_MISSING');
});

test('benchmark authorization: a fully bound artifact is authorized once per arm', () => {
  const v = bench.validateBenchmarkAuthorization(authorization(), {
    runId: RUN_A, arm: 'A', assignmentSha256: bench.ASSIGNMENT_SHA256
  });
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.code, 'BENCHMARK_AUTHORIZED');
});

test('benchmark authorization: arm, run identity and assignment mismatches are refused', () => {
  const base = authorization();
  assert.strictEqual(bench.validateBenchmarkAuthorization(base, { arm: 'B' }).code, 'BENCHMARK_AUTH_ARM_MISMATCH');
  assert.strictEqual(bench.validateBenchmarkAuthorization(base, { runId: RUN_B }).code, 'BENCHMARK_AUTH_RUN_MISMATCH');
  assert.strictEqual(bench.validateBenchmarkAuthorization(base, { assignmentSha256: 'f'.repeat(64) }).code,
    'BENCHMARK_AUTH_ASSIGNMENT_MISMATCH');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ arm: 'C' })).code, 'BENCHMARK_AUTH_ARM');
});

test('benchmark authorization: limits, cost, fallback, attempts and expiry are strict', () => {
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ maxCalls: 0 })).code, 'BENCHMARK_AUTH_CALLS');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ maxCalls: 6 })).code, 'BENCHMARK_AUTH_CALLS');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ maxCalls: 2.5 })).code, 'BENCHMARK_AUTH_CALLS');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ deadlineMs: 0 })).code, 'BENCHMARK_AUTH_DEADLINE');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ deadlineMs: 120001 })).code,
    'BENCHMARK_AUTH_DEADLINE');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ maxCostUsd: 1 })).code, 'BENCHMARK_AUTH_COST');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ paidFallback: true })).code,
    'BENCHMARK_AUTH_FALLBACK');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ attempts: 2 })).code,
    'BENCHMARK_AUTH_ATTEMPTS');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ expiresAt: '2026-12-24 12:00:00' })).code,
    'BENCHMARK_AUTH_EXPIRY');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ expiresAt: '2020-01-01T00:00:00.000Z' })).code,
    'BENCHMARK_AUTH_EXPIRED');
});

test('benchmark authorization: workspace is confined and production is refused', () => {
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ workspace: ROOT })).code,
    'BENCHMARK_AUTH_WORKSPACE_SCOPE');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ workspace: 'C:\\Windows' })).code,
    'BENCHMARK_AUTH_WORKSPACE_SCOPE');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ production: true })).code,
    'BENCHMARK_AUTH_PRODUCTION');
  assert.strictEqual(bench.insideWorkspace(path.join(ROOT, 'sandbox/results/session-b')), true);
});

test('benchmark authorization: the two arms cannot share a run identity', () => {
  const a = { arm: 'A', runId: RUN_A };
  const b = { arm: 'B', runId: RUN_B };
  assert.strictEqual(bench.distinctArms(a, b).code, 'BENCHMARK_ARMS_DISTINCT');
  assert.strictEqual(bench.distinctArms(a, { arm: 'B', runId: RUN_A }).code, 'BENCHMARK_RUN_REPLAY');
  assert.strictEqual(bench.distinctArms(a, { arm: 'A', runId: RUN_B }).code, 'BENCHMARK_ARM_DUPLICATE');
});

test('measurement: absent usage is UNKNOWN, never zero', () => {
  const absent = measure.normalizeUsage(null);
  assert.strictEqual(absent.inputTokens, measure.UNKNOWN);
  assert.strictEqual(absent.outputTokens, measure.UNKNOWN);
  assert.strictEqual(absent.totalTokens, measure.UNKNOWN);
  assert.strictEqual(absent.source, 'ABSENT');
  const zero = measure.normalizeUsage({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
  assert.strictEqual(zero.inputTokens, 0);
  assert.strictEqual(zero.source, 'PROVIDER_REPORTED');
  const derived = measure.normalizeUsage({ prompt_tokens: 12, completion_tokens: 8 });
  assert.strictEqual(derived.totalTokens, 20);
  assert.strictEqual(measure.normalizeUsage({ prompt_tokens: -1 }).inputTokens, measure.UNKNOWN);
});

test('measurement: a partially known aggregate stays UNKNOWN', () => {
  const records = [
    { decision: 'ALLOW', usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 }, providerContacted: true },
    { decision: 'ALLOW', usage: null, providerContacted: true }
  ];
  const summary = measure.summarizeRun(records);
  assert.strictEqual(summary.allows, 2);
  assert.strictEqual(summary.inputTokens, measure.UNKNOWN);
  assert.strictEqual(summary.totalTokens, measure.UNKNOWN);
  assert.strictEqual(summary.usageAvailable, false);
  assert.strictEqual(summary.unknownUsageCalls, 1);
  const complete = measure.summarizeRun([records[0]]);
  assert.strictEqual(complete.inputTokens, 10);
  assert.strictEqual(complete.usageAvailable, true);
  assert.strictEqual(measure.summarizeRun([]).totalTokens, measure.UNKNOWN);
});

test('measurement: pricing evidence is checked for freshness and route binding only', () => {
  const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'), 'utf8'));
  const fresh = measure.validatePricingEvidence(pricing, {
    nowMs: Date.parse(pricing.retrievedAt) + 1000,
    routeId: auth.ROUTE_ID,
    model: auth.PROVIDER_MODEL
  });
  assert.strictEqual(fresh.ok, true);
  assert.strictEqual(fresh.zeroPriceClaim, true);
  assert.strictEqual(fresh.independentNonbillingEvidence, false);
  assert.strictEqual(fresh.mayTrainOnYourPrompts, true);
  assert.strictEqual(measure.validatePricingEvidence(pricing, {
    nowMs: Date.parse(pricing.retrievedAt) + 86400001
  }).code, 'PRICING_STALE');
  assert.strictEqual(measure.validatePricingEvidence(pricing, { routeId: 'kilo/other' }).code, 'PRICING_ROUTE');
  assert.strictEqual(measure.validatePricingEvidence(null).code, 'PRICING_ABSENT');
});

test('measurement: pricing artifact digest matches the committed catalog reference', () => {
  const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'), 'utf8'));
  const catalog = path.join(ROOT, pricing.catalogArtifact);
  if (!fs.existsSync(catalog)) return;
  const digest = crypto.createHash('sha256').update(fs.readFileSync(catalog)).digest('hex');
  assert.strictEqual(digest, pricing.catalogSha256);
});
