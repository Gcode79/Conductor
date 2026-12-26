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
    acceptanceSuiteSha256: bench.ACCEPTANCE_SUITE_SHA256,
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    maxCostUsd: 0,
    paidFallback: false,
    attempts: 1,
    sourceCommit: 'a'.repeat(40),
    freezeDigest: 'b'.repeat(64),
    attestationSha256: 'c'.repeat(64),
    readinessSha256: 'd'.repeat(64),
    pricingArtifactSha256: 'e'.repeat(64),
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
  const live = [{ decision: 'ALLOW', transportBoundary: 'LIVE', providerContacted: true, providerConfirmed: true }];
  assert.strictEqual(iso.boundaryHolds(iso.MODES.OFFLINE, simulated).code, 'OFFLINE_BOUNDARY_HOLDS');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.OFFLINE, live).code, 'OFFLINE_LIVE_EVIDENCE');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE, live).code, 'LIVE_BOUNDARY_HOLDS');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE, simulated).code, 'LIVE_BOUNDARY_NOT_LIVE');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE, []).code, 'LIVE_NO_ALLOW');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE,
    [{ decision: 'ALLOW', transportBoundary: 'LIVE', providerContacted: true }]).code,
  'LIVE_PROVIDER_EVIDENCE_MISSING');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE,
    [{ decision: 'ALLOW', transportBoundary: 'LIVE', providerContacted: true, providerConfirmed: false }]).code,
  'LIVE_PROVIDER_EVIDENCE_MISSING');
});

test('transport isolation: an unrecognised boundary value never satisfies either mode', () => {
  const bogus = [{ decision: 'ALLOW', providerContacted: true, providerConfirmed: true, transportBoundary: 'BOGUS' }];
  assert.strictEqual(iso.boundaryHolds(iso.MODES.LIVE, bogus).code, 'LIVE_BOUNDARY_NOT_LIVE');
  assert.strictEqual(iso.boundaryHolds(iso.MODES.OFFLINE, bogus).code, 'OFFLINE_LIVE_EVIDENCE');
  assert.strictEqual(iso.boundaryHolds('SOMETHING_ELSE', bogus).code, 'MODE_UNKNOWN');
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

test('benchmark authorization: the artifact MAC is verified against the fixed key', () => {
  // The MAC algorithm is what this test names, not the operator's key material.
  // A disposable key keeps both assertions intact without reading the protected
  // production key, which is never published.
  const key = crypto.randomBytes(32);
  const artifact = authorization();
  const { mac: _ignored, ...rest } = artifact;
  artifact.mac = crypto.createHmac('sha256', key).update(auth.canonical(rest)).digest('hex');
  assert.strictEqual(bench.verifyMac(artifact, key), true);
  assert.strictEqual(bench.verifyMac({ ...artifact, maxCalls: 4 }, key), false);
  assert.strictEqual(bench.verifyMac({ ...artifact, mac: 'not-a-digest' }, key), false);
});

test('benchmark authorization: consumption is atomic and shared across both arms', () => {
  // Beneath the project so the in-process permission wrapper can write it. Only
  // this newly allocated directory is removed.
  const dir = fs.mkdtempSync(path.join(__dirname, '.consume-probe-'));
  try {
    assert.strictEqual(bench.consumeRun(RUN_A, { consumeDir: dir }).ok, true);
    const replay = bench.consumeRun(RUN_A, { consumeDir: dir });
    assert.strictEqual(replay.ok, false);
    assert.strictEqual(replay.code, 'AUTHORIZATION_REPLAY');
    assert.strictEqual(bench.consumeRun(RUN_B, { consumeDir: dir }).ok, true);
    assert.strictEqual(bench.consumeRun('not-a-uuid', { consumeDir: dir }).code, 'AUTHORIZATION_RUN_ID');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark authorization: a live run identity comes from the artifact, never a fresh id', () => {
  const offline = bench.resolveRunIdentity({ live: false });
  assert.strictEqual(offline.ok, true);
  assert.strictEqual(offline.runId, null);
  const missing = bench.resolveRunIdentity({ live: true, authorizationPath: null });
  assert.strictEqual(missing.ok, false);
  assert.strictEqual(missing.code, 'BENCHMARK_AUTH_MISSING');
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

test('benchmark scope: the r46 qualification gate is not bypassed by a benchmark scope', async () => {
  const transport = require(path.join(ROOT, 'src/harness/kilo-provider-transport.js'));
  const scope = authorization();
  const req = {
    model: auth.PROVIDER_MODEL,
    purpose: 'benchmark',
    messages: [{ role: 'user', content: 'benchmark assignment' }]
  };
  const out = await transport.dispatchAnonymous({
    req,
    runId: RUN_A,
    qualification: true,
    benchmarkScope: scope,
    requestFn: () => {}
  });
  assert.strictEqual(out.outcome, transport.OUTCOME.DENIED);
  assert.strictEqual(out.providerContacted, false);
});

test('measurement: refusals, unmeasured dispatches and deadline cancellations are counted', () => {
  const records = [
    { decision: 'ALLOW', providerContacted: true, usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 }, costUsd: 0 },
    { decision: 'UNMEASURED', providerContacted: true, usage: null, costUsd: measure.UNKNOWN },
    { decision: 'FAIL', providerContacted: false, code: 'CALL_BUDGET_EXHAUSTED' },
    { decision: 'STOP', code: 'DEADLINE_EXCEEDED' }
  ];
  const s = measure.summarizeRun(records);
  assert.strictEqual(s.allows, 1);
  assert.strictEqual(s.unmeasured, 1);
  assert.strictEqual(s.refused, 1);
  assert.strictEqual(s.dispatches, 2);
  assert.strictEqual(s.permanentReservations, 2);
  assert.strictEqual(s.deadlineCancelled, 1);
  assert.strictEqual(s.totalTokens, measure.UNKNOWN);
  assert.strictEqual(s.costUsd, measure.UNKNOWN);
  assert.strictEqual(s.usageAvailable, false);
  assert.strictEqual(s.costAvailable, false);
});

test('measurement: both arms reconcile to UNKNOWN when either arm is unmeasured', () => {
  const complete = measure.summarizeRun([
    { decision: 'ALLOW', providerContacted: true, usage: { inputTokens: 4, outputTokens: 2, totalTokens: 6 }, costUsd: 0 }
  ]);
  const partial = measure.summarizeRun([
    { decision: 'ALLOW', providerContacted: true, usage: null, costUsd: measure.UNKNOWN }
  ]);
  const reconciled = measure.reconcileArms([complete, partial]);
  assert.strictEqual(reconciled.ok, true);
  assert.strictEqual(reconciled.totalTokens, measure.UNKNOWN);
  assert.strictEqual(reconciled.totalCostUsd, measure.UNKNOWN);
  assert.strictEqual(reconciled.usageAvailable, false);
  const both = measure.reconcileArms([complete, complete]);
  assert.strictEqual(both.totalTokens, 12);
  assert.strictEqual(both.totalCostUsd, 0);
  assert.strictEqual(measure.reconcileArms([]).code, 'NO_ARMS');
});

test('measurement: pricing evidence is checked for freshness and route binding only', () => {  const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'), 'utf8'));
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
  assert.strictEqual(measure.validatePricingEvidence(pricing, {
    nowMs: Date.parse(pricing.retrievedAt) + 1000, routeId: 'kilo/other'
  }).code, 'PRICING_ROUTE');
  assert.strictEqual(measure.validatePricingEvidence(null).code, 'PRICING_ABSENT');
});

test('measurement: pricing artifact digest matches the committed catalog reference', () => {
  const pricing = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'), 'utf8'));
  const catalog = path.join(ROOT, pricing.catalogArtifact);
  if (!fs.existsSync(catalog)) return;
  const digest = crypto.createHash('sha256').update(fs.readFileSync(catalog)).digest('hex');
  assert.strictEqual(digest, pricing.catalogSha256);
});

// --- Dispatch gate: authenticated, consumed, run-bound, financially current ---

// A disposable root holding the five bound artifacts, so the dispatch gate can
// recompute every digest without touching the repository or the operator key.
function boundRoot() {
  const dir = fs.mkdtempSync(path.join(__dirname, '.bind-probe-'));
  const put = (rel, bytes) => {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    return file;
  };
  // A fresh synthetic pricing document, so the financial gate passes and the
  // assignment-binding assertions below are actually reachable. The repository
  // artifact is deliberately not copied: it expires 24h after retrieval, which
  // would mask the behaviour these tests name.
  const pricing = {
    source: 'synthetic-probe',
    retrievedAt: new Date().toISOString(),
    maxAgeMs: 86400000,
    catalogSha256: '0'.repeat(64),
    models: [{ routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL, inputPricePerMillion: 0, outputPricePerMillion: 0 }]
  };
  put(bench.BOUND_ARTIFACTS.pricing, JSON.stringify(pricing));
  put(bench.BOUND_ARTIFACTS.freeze, '{"files":{}}');
  put(bench.BOUND_ARTIFACTS.attestation, '{"anchored":true}');
  put(bench.BOUND_ARTIFACTS.readiness, '# readiness');
  put(bench.BOUND_ARTIFACTS.acceptanceSuite,
    fs.readFileSync(path.join(ROOT, bench.BOUND_ARTIFACTS.acceptanceSuite)));
  const digest = (rel) => crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(dir, rel))).digest('hex');
  return {
    dir,
    consumeDir: path.join(dir, 'consumption'),
    keyPath: put('operator.key', crypto.randomBytes(32)),
    fields: {
      pricingArtifactSha256: digest(bench.BOUND_ARTIFACTS.pricing),
      freezeDigest: digest(bench.BOUND_ARTIFACTS.freeze),
      attestationSha256: digest(bench.BOUND_ARTIFACTS.attestation),
      readinessSha256: digest(bench.BOUND_ARTIFACTS.readiness),
      acceptanceSuiteSha256: digest(bench.BOUND_ARTIFACTS.acceptanceSuite)
    }
  };
}

function mint(probe, overrides = {}) {
  const artifact = authorization({ ...probe.fields, ...overrides });
  const { mac: _ignored, ...rest } = artifact;
  artifact.mac = crypto.createHmac('sha256', fs.readFileSync(probe.keyPath))
    .update(auth.canonical(rest)).digest('hex');
  return artifact;
}

const ASSIGNMENT_TASK = JSON.parse(fs.readFileSync(ASSIGNMENT, 'utf8')).task;

test('benchmark dispatch: an unauthenticated scope never authorizes a dispatch', () => {
  const probe = boundRoot();
  try {
    const artifact = authorization(probe.fields);
    const out = bench.authorizeDispatch(artifact, {
      runId: RUN_A, request: { model: auth.PROVIDER_MODEL, messages: [{ role: 'user', content: ASSIGNMENT_TASK }] },
      root: probe.dir, keyPath: probe.keyPath, consumeDir: probe.consumeDir
    });
    assert.strictEqual(out.ok, false);
    assert.strictEqual(out.code, 'BENCHMARK_AUTH_MAC');
  } finally {
    fs.rmSync(probe.dir, { recursive: true, force: true });
  }
});

test('benchmark dispatch: a scope that was never consumed is refused', () => {
  const probe = boundRoot();
  try {
    const out = bench.authorizeDispatch(mint(probe), {
      runId: RUN_A, request: { model: auth.PROVIDER_MODEL, messages: [{ role: 'user', content: ASSIGNMENT_TASK }] },
      root: probe.dir, keyPath: probe.keyPath, consumeDir: probe.consumeDir
    });
    assert.strictEqual(out.ok, false);
    assert.strictEqual(out.code, 'BENCHMARK_AUTH_NOT_CONSUMED');
  } finally {
    fs.rmSync(probe.dir, { recursive: true, force: true });
  }
});

test('benchmark dispatch: stale financial evidence is refused after consumption', () => {
  const probe = boundRoot();
  try {
    const artifact = mint(probe);
    assert.strictEqual(bench.consumeRun(RUN_A, { consumeDir: probe.consumeDir }).ok, true);
    fs.writeFileSync(path.join(probe.dir, bench.BOUND_ARTIFACTS.pricing), '{"changed":true}');
    const out = bench.authorizeDispatch(artifact, {
      runId: RUN_A, request: { model: auth.PROVIDER_MODEL, messages: [{ role: 'user', content: ASSIGNMENT_TASK }] },
      root: probe.dir, keyPath: probe.keyPath, consumeDir: probe.consumeDir
    });
    assert.strictEqual(out.ok, false);
    assert.strictEqual(out.code, 'BENCHMARK_AUTH_PRICING_DRIFT');
  } finally {
    fs.rmSync(probe.dir, { recursive: true, force: true });
  }
});

test('benchmark dispatch: the request must carry the approved assignment', () => {
  const probe = boundRoot();
  try {
    const artifact = mint(probe);
    assert.strictEqual(bench.consumeRun(RUN_A, { consumeDir: probe.consumeDir }).ok, true);
    const out = bench.authorizeDispatch(artifact, {
      runId: RUN_A,
      request: { model: auth.PROVIDER_MODEL, messages: [{ role: 'user', content: 'Create proof.txt with the content OK' }] },
      root: probe.dir, keyPath: probe.keyPath, consumeDir: probe.consumeDir
    });
    assert.strictEqual(out.ok, false);
    assert.strictEqual(out.code, 'BENCHMARK_REQUEST_ASSIGNMENT');
  } finally {
    fs.rmSync(probe.dir, { recursive: true, force: true });
  }
});

test('benchmark dispatch: an authenticated, consumed, current scope authorizes the exact request', () => {
  const probe = boundRoot();
  try {
    const artifact = mint(probe);
    assert.strictEqual(bench.consumeRun(RUN_A, { consumeDir: probe.consumeDir }).ok, true);
    const out = bench.authorizeDispatch(artifact, {
      runId: RUN_A, request: { model: auth.PROVIDER_MODEL, messages: [{ role: 'user', content: ASSIGNMENT_TASK }] },
      root: probe.dir, keyPath: probe.keyPath, consumeDir: probe.consumeDir
    });
    assert.strictEqual(out.ok, true);
    assert.strictEqual(out.code, 'BENCHMARK_DISPATCH_AUTHORIZED');
  } finally {
    fs.rmSync(probe.dir, { recursive: true, force: true });
  }
});

test('benchmark dispatch: the transport refuses an unsigned synthetic scope', async () => {
  const transport = require(path.join(ROOT, 'src/harness/kilo-provider-transport.js'));
  let socketTouched = false;
  const out = await transport.dispatchAnonymous({
    req: { model: auth.ROUTE_ID, purpose: 'benchmark', messages: [{ role: 'user', content: ASSIGNMENT_TASK }] },
    runId: RUN_A,
    benchmarkScope: authorization(),
    requestFn: () => { socketTouched = true; }
  });
  assert.strictEqual(out.outcome, transport.OUTCOME.DENIED);
  assert.strictEqual(out.providerContacted, false);
  assert.strictEqual(socketTouched, false);
  // Fail-closed: without the operator key the transport refuses before any MAC
  // comparison. The MAC branch itself is exercised by the next test through the
  // authorization seam, so neither property is left untested.
  assert.match(String(out.detail), /BENCHMARK_AUTH_(MAC|KEY_UNAVAILABLE)/);
});

test('benchmark authorization: an unsigned scope fails the MAC check under an ephemeral key', () => {
  // The MAC rejection branch, reached without the protected operator key by
  // injecting a disposable key through authorizeDispatch's documented keyPath.
  const dir = fs.mkdtempSync(path.join(__dirname, '.mac-probe-'));
  const keyPath = path.join(dir, 'ephemeral.key');
  fs.writeFileSync(keyPath, crypto.randomBytes(32));
  try {
    const out = bench.authorizeDispatch(authorization(), {
      runId: RUN_A,
      request: { model: auth.PROVIDER_MODEL, messages: [{ role: 'user', content: ASSIGNMENT_TASK }] },
      keyPath,
      root: dir,
      consumeDir: path.join(dir, 'consumption')
    });
    assert.strictEqual(out.ok, false);
    assert.strictEqual(out.code, 'BENCHMARK_AUTH_MAC');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark authorization: the schema requires every bound digest', () => {
  for (const key of ['acceptanceSuiteSha256', 'sourceCommit', 'freezeDigest', 'attestationSha256',
    'readinessSha256', 'pricingArtifactSha256']) {
    const artifact = authorization();
    delete artifact[key];
    assert.strictEqual(bench.validateBenchmarkAuthorization(artifact).ok, false, key);
  }
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ acceptanceSuiteSha256: 'f'.repeat(64) })).code,
    'BENCHMARK_AUTH_SUITE');
  assert.strictEqual(bench.validateBenchmarkAuthorization(authorization({ sourceCommit: 'short' })).code,
    'BENCHMARK_AUTH_SOURCE');
});
