'use strict';

// Model-driven executor (Priority 1), exercised offline through transport
// fixtures. No live inference, no network, no paid service.
//
// Authorization is a verified verdict, not a callback result. The exact bypass
// that delivered a real adapter call from `authorize: () => ({ granted: true })`
// is reproduced here and refused before any adapter invocation.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ex = require(path.join(ROOT, 'src/harness/engineering-executor.js'));
const { buildObservations } = require(path.join(ROOT, 'test/helpers/observation-fixture.js'));

const RUN_ID = '11111111-1111-4111-8111-111111111111';
const OBJECTIVE = 'build a booking interface with api and database and tests';
const ROUTE = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const MODEL_ID = 'nvidia/nemotron-3.5-super-vl:free';

const REGISTRY = [
  { id: 'frontend-design', triggers: ['booking', 'interface', 'responsive'] },
  { id: 'backend-api', triggers: ['booking', 'api', 'database'] },
  { id: 'testing', triggers: ['tests', 'verification'] },
  { id: 'unrelated-skill', triggers: ['kubernetes'] }
];

const MODEL = Object.freeze({
  id: 'fixture-model',
  toolCalling: 'reliable',
  reasoning: 'high',
  contextTokens: 200000,
  structuredOutput: 'reliable',
  coding: 'high',
  errorRecovery: 'strong'
});

function adapter(over = {}) {
  const calls = [];
  return {
    calls,
    synthetic: true,
    routeId: ROUTE,
    providerModelId: MODEL_ID,
    invoke(req) {
      calls.push(req.skill);
      return { ok: true, code: 'FIXTURE_OK' };
    },
    ...over
  };
}

function verifyOk() {
  return {
    ok: true,
    code: 'VERIFIED',
    dimensions: {
      visual: { criteriaMet: 18, criteriaTotal: 18 },
      backend: { criteriaMet: 21, criteriaTotal: 21 },
      functional: { criteriaMet: 5, criteriaTotal: 5 }
    }
  };
}

function verdict(over = {}) {
  return {
    ok: true,
    code: 'AUTHORIZED',
    consumed: true,
    synthetic: true,
    runId: RUN_ID,
    routeId: ROUTE,
    providerModelId: MODEL_ID,
    maxCalls: 5,
    expiresAt: Date.now() + 60000,
    maxCostUsd: 0,
    objectiveSha256: ex.objectiveDigest(OBJECTIVE),
    ...over
  };
}

function verifier(over = {}) {
  return () => verdict(over);
}

function observed() {
  return buildObservations({ runId: RUN_ID, requirements: ['RQ-1', 'RQ-2', 'RQ-3', 'RQ-4', 'RQ-5'] });
}

function run(over = {}) {
  const obs = observed();
  return ex.execute({
    objective: OBJECTIVE,
    runId: RUN_ID,
    adapter: adapter(),
    authorizationVerifier: verifier(),
    verify: verifyOk,
    registry: REGISTRY,
    snapshot: obs.snapshot,
    observations: obs.observations,
    ...over
  });
}

test('executor: a verified authorization delivers and records every adapter call', () => {
  const a = adapter();
  const r = run({ adapter: a });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'EXECUTOR_DELIVERED');
  assert.ok(r.adapterCalls > 0);
  assert.deepEqual(a.calls, r.skills);
});

test('executor: skills are selected by objective, not by registry order', () => {
  const skills = ex.selectSkills({ registry: REGISTRY, objective: 'build a booking api' });
  assert.deepEqual(skills, ['backend-api', 'frontend-design']);
});

test('executor: an unrelated skill is not selected', () => {
  const skills = ex.selectSkills({ registry: REGISTRY, objective: 'build a booking api' });
  assert.equal(skills.includes('unrelated-skill'), false);
});

// The exact bypass demonstrated before remediation.
test('F-02: a hardcoded granted callback no longer delivers an adapter call', () => {
  const a = adapter();
  const r = ex.execute({
    objective: OBJECTIVE,
    runId: RUN_ID,
    adapter: a,
    authorize: () => ({ granted: true, maxCalls: 5 }),
    verify: verifyOk,
    registry: REGISTRY
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EXECUTOR_AUTHORIZATION_REQUIRED');
  assert.equal(a.calls.length, 0);
  assert.equal(r.adapterCalls, 0);
});

test('F-02: a synthetic verdict cannot reach a live adapter', () => {
  const a = adapter({ synthetic: false });
  const r = run({ adapter: a });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EXECUTOR_SYNTHETIC_AUTHORIZATION_REFUSED');
  assert.equal(a.calls.length, 0);
});

test('F-02: a verdict for another run is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ runId: '22222222-2222-4222-8222-222222222222' }) });
  assert.equal(r.code, 'EXECUTOR_RUN_MISMATCH');
  assert.equal(a.calls.length, 0);
});

test('F-02: a verdict for another route is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ routeId: 'kilo/other:free' }) });
  assert.equal(r.code, 'EXECUTOR_ROUTE_MISMATCH');
  assert.equal(a.calls.length, 0);
});

test('F-02: a verdict for another model is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ providerModelId: 'other/model:free' }) });
  assert.equal(r.code, 'EXECUTOR_MODEL_MISMATCH');
  assert.equal(a.calls.length, 0);
});

test('F-02: a verdict bound to another objective is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ objectiveSha256: 'd'.repeat(64) }) });
  assert.equal(r.code, 'EXECUTOR_OBJECTIVE_MISMATCH');
  assert.equal(a.calls.length, 0);
});

test('F-02: an expired verdict is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ expiresAt: Date.now() - 1000 }) });
  assert.equal(r.code, 'EXECUTOR_AUTHORIZATION_EXPIRED');
  assert.equal(a.calls.length, 0);
});

test('F-02: a non-zero cost ceiling is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ maxCostUsd: 1 }) });
  assert.equal(r.code, 'EXECUTOR_COST_LIMIT');
  assert.equal(a.calls.length, 0);
});

test('F-02: a budget above the aggregate ceiling is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ maxCalls: 11 }) });
  assert.equal(r.code, 'EXECUTOR_AGGREGATE_LIMIT');
  assert.equal(a.calls.length, 0);
});

test('F-02: an unconsumed authorization is refused', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ consumed: false }) });
  assert.equal(r.code, 'EXECUTOR_NOT_CONSUMED');
  assert.equal(a.calls.length, 0);
});

test('F-02: the governed verifier refuses when no authorization artifact exists', () => {
  const v = ex.governedAuthorizationVerifier({ runId: RUN_ID });
  assert.equal(v.ok, false);
  assert.equal(v.consumed, false);
  assert.match(v.code, /^AUTHORIZATION_/);
});

test('executor: a missing authorization verifier is refused, never defaulted open', () => {
  const a = adapter();
  const r = ex.execute({ objective: OBJECTIVE, runId: RUN_ID, adapter: a, verify: verifyOk, registry: REGISTRY });
  assert.equal(r.code, 'EXECUTOR_AUTHORIZATION_REQUIRED');
  assert.equal(a.calls.length, 0);
});

test('executor: a missing governed run identity is refused', () => {
  const a = adapter();
  const r = ex.execute({ objective: OBJECTIVE, adapter: a, authorizationVerifier: verifier(), verify: verifyOk });
  assert.equal(r.code, 'EXECUTOR_RUN_ID_REQUIRED');
  assert.equal(a.calls.length, 0);
});

test('executor: the call budget is enforced and never exceeded', () => {
  const a = adapter();
  const r = run({ adapter: a, authorizationVerifier: verifier({ maxCalls: 2 }) });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EXECUTOR_BUDGET_EXHAUSTED');
  assert.equal(a.calls.length, 2);
});

test('executor: an adapter failure stops the run and reports the code', () => {
  const a = adapter({ invoke: () => ({ ok: false, code: 'TRANSPORT_REFUSED' }) });
  const r = run({ adapter: a });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EXECUTOR_ADAPTER_FAILED');
  assert.equal(r.detail, 'TRANSPORT_REFUSED');
});

test('executor: a failing verification routes into bounded remediation', () => {
  let n = 0;
  const verify = () => {
    n += 1;
    return n < 2 ? { ok: false, code: 'GATE_FAILED' } : verifyOk();
  };
  const r = run({ verify });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.corrections, 1);
});

test('executor: remediation is bounded and then escalates', () => {
  const r = run({ verify: () => ({ ok: false, code: 'GATE_FAILED' }), maxCorrections: 2 });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EXECUTOR_REMEDIATION_REQUIRED');
  assert.equal(r.corrections, 2);
});

test('executor: unverified observations block delivery', () => {
  const r = run({ observations: [] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EXECUTOR_OBSERVATIONS_UNVERIFIED');
});

test('executor: a missing snapshot blocks delivery', () => {
  const r = run({ snapshot: undefined });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SNAPSHOT_REQUIRED');
});

test('executor: a model with insufficient context is refused before any call', () => {
  const a = adapter();
  const r = run({
    adapter: a,
    model: { ...MODEL, contextTokens: 100 },
    task: { estimatedContextTokens: 50000 }
  });
  assert.equal(r.code, 'MODEL_CONTEXT_INSUFFICIENT');
  assert.equal(a.calls.length, 0);
});

test('executor: a weak model narrows the strategy but not the acceptance bar', () => {
  const weak = { ...MODEL, id: 'weak', toolCalling: 'unreliable', reasoning: 'low', coding: 'low', errorRecovery: 'weak', structuredOutput: 'unreliable' };
  const r = run({ model: weak });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.strategy.scope, 'NARROW');
  assert.equal(r.strategy.paidFallback, false);
});

test('executor: a missing adapter is refused', () => {
  assert.equal(ex.execute({ objective: 'x', runId: RUN_ID, authorizationVerifier: verifier(), verify: verifyOk }).code, 'EXECUTOR_ADAPTER_REQUIRED');
});

test('executor: a missing verification is refused rather than assumed passing', () => {
  const r = run({ verify: undefined });
  assert.equal(r.code, 'EXECUTOR_VERIFICATION_REQUIRED');
});

test('executor: the run is deterministic across repeated execution', () => {
  const a = JSON.stringify(run());
  const b = JSON.stringify(run());
  assert.equal(a, b);
});
