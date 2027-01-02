'use strict';

// Wave-parallel execution, budget reservation and failure-diagnosis coverage
// for the runtime's specialist-parallelism upgrade. Deterministic mock
// adapters only; no provider is contacted.

process.env.CONDUCTOR_TEST_MODE = process.env.CONDUCTOR_TEST_MODE || '1';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const capability = require('../src/core/capability');
const scheduler = require('../src/core/scheduler');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, 'fixtures', `tmp-limits-parallel-${process.pid}`);

const BASE_POLICY = {
  version: 'beta-0.2a-v1',
  denyByDefault: true,
  roleAuthority: {
    Conductor: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
    Scout: ['discover', 'read_synthetic'],
    Architect: ['plan', 'define_criteria'],
    Builder: ['implement_synthetic'],
    Verifier: ['verify', 'negative_control'],
    Reviewer: ['review', 'reject'],
    Security: ['evaluate_policy', 'protect_boundary']
  },
  allowedResources: ['beta-0.2a/synthetic/**'],
  prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification'],
  immutable: true
};

let runSeq = 0;
const RUN = (overrides = {}) => ({
  runId: `parallel-${++runSeq}`,
  text: overrides.text ?? 'implement a small parser function',
  policy: BASE_POLICY,
  ledgerDir: DIR,
  adapterFactory: overrides.adapterFactory || (() => createMockAdapter({ scenarioMap: overrides.scenarioMap || {} })),
  candidateHash: 'candidate-A',
  budgets: { maxAttempts: 2, maxCorrections: 2, ...(overrides.budgets || {}) },
  ...(overrides.lanes ? { lanes: overrides.lanes } : {})
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Adapter wrapper that records dispatch overlap. Steps in `gatedSteps` wait
// until every gated step has started (or a timeout fires, which is how the
// serialized maxParallel=1 case proceeds), so overlap is proven by
// construction rather than by wall-clock luck.
function gatedAdapter(state, gatedSteps) {
  return {
    execute: async (req) => {
      const stepId = req.identity.stepId;
      state.calls.push(stepId);
      state.inflight += 1;
      state.peak = Math.max(state.peak, state.inflight);
      try {
        if (gatedSteps.includes(stepId)) {
          state.started.add(stepId);
          if (gatedSteps.every((s) => state.started.has(s))) state.release();
          await Promise.race([state.gate, sleep(1500)]);
        }
        return await createMockAdapter({ scenarioMap: state.scenarioMap || {} }).execute(req);
      } finally {
        state.inflight -= 1;
      }
    }
  };
}

function newGateState(scenarioMap) {
  const state = {
    calls: [],
    started: new Set(),
    inflight: 0,
    peak: 0,
    scenarioMap: scenarioMap || {},
    release: null,
    gate: null
  };
  state.gate = new Promise((r) => { state.release = r; });
  return state;
}

describe('parallel wave execution', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('dispatches independent verifier and reviewer steps concurrently', async () => {
    const state = newGateState();
    const r = await runtime.runWorkflow(RUN({
      adapterFactory: () => gatedAdapter(state, ['v1', 'r1'])
    }));
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.ok(state.peak >= 2, `expected overlapping dispatch, peak=${state.peak}`);
    assert.ok(r.metrics.maxConcurrentDispatches >= 2, `peak=${r.metrics.maxConcurrentDispatches}`);
    const lastWave = r.waves[r.waves.length - 1];
    assert.deepEqual(new Set(lastWave), new Set(['v1', 'r1']));
    // Evidence collection remains in plan order despite completion order:
    // within-wave dispatch and step records follow ROLE_ORDER (Verifier
    // before Reviewer), exactly as in the pre-parallel serial runtime.
    assert.deepEqual(r.steps.map((s) => s.role), ['Architect', 'Builder', 'Verifier', 'Reviewer']);
  });

  it('maxParallel=1 serializes wave dispatch and still accepts', async () => {
    const state = newGateState();
    const r = await runtime.runWorkflow(RUN({
      adapterFactory: () => gatedAdapter(state, ['v1', 'r1']),
      budgets: { maxParallel: 1 }
    }));
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.equal(state.peak, 1);
    assert.equal(r.metrics.maxConcurrentDispatches, 1);
  });

  it('call budget is never overshot under parallel dispatch', async () => {
    const state = newGateState();
    const r = await runtime.runWorkflow(RUN({
      adapterFactory: () => gatedAdapter(state, []),
      budgets: { calls: 2 }
    }));
    assert.equal(r.outcome, 'blocked');
    assert.ok(state.calls.length <= 2, `dispatched ${state.calls.length} calls against a budget of 2`);
    assert.ok(r.metrics.simulatedExecutionCalls <= 2, `counted ${r.metrics.simulatedExecutionCalls} calls against a budget of 2`);
    assert.ok(r.diagnoses.some((d) => d.code === 'BUDGET_EXHAUSTED'), JSON.stringify(r.diagnoses));
  });

  it('a failed builder step prevents dependent verifier/reviewer dispatch', async () => {
    const state = newGateState({ s1: 'unrecoverable_failure' });
    const r = await runtime.runWorkflow(RUN({
      adapterFactory: () => gatedAdapter(state, [])
    }));
    assert.equal(r.outcome, 'failed');
    assert.ok(!state.calls.includes('v1') && !state.calls.includes('r1'),
      `dependents must not dispatch after a wave failure: ${state.calls.join(',')}`);
    assert.ok(r.diagnoses.some((d) => d.code === 'STEP_FAILED' && d.stepId === 's1'), JSON.stringify(r.diagnoses));
  });

  it('a throwing adapter exhausts bounded retries, then fails closed with diagnoses', async () => {
    let calls = 0;
    const ok = createMockAdapter({});
    const r = await runtime.runWorkflow(RUN({
      // Only the Builder dispatch throws: planning (Architect) succeeds,
      // then the builder exhausts its bounded retries and fails closed.
      adapterFactory: () => ({
        execute: async (req) => {
          if (req.identity.roleId === 'Builder') { calls += 1; throw new Error('boom'); }
          return ok.execute(req);
        }
      })
    }));
    assert.equal(r.outcome, 'failed');
    assert.equal(calls, 2, 'RUN budgets cap maxAttempts at 2');
    const ds = r.diagnoses.filter((x) => x.stepId === 's1' && x.code === 'ADAPTER_EXECUTION_FAILED');
    assert.equal(ds.length, 2);
    assert.equal(ds[0].retryable, true, 'first throw is retryable within budget');
    assert.equal(ds[1].retryable, false, 'final throw is terminal');
    assert.equal(ds[1].role, 'Builder');
  });

  it('reviewer rejection records a retryable diagnosis and correction can accept', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { r1: 'reviewer_rejection' } }));
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.ok(r.metrics.correctionAttempts >= 1);
    const d = r.diagnoses.find((x) => x.code === 'REVIEW_REJECTED');
    assert.ok(d, 'reviewer rejection must produce a diagnosis');
    assert.equal(d.retryable, true);
  });

  it('plan shape: discovery and security are independent; verifier and reviewer share the final wave', () => {
    const caps = capability.DESCRIPTORS.filter((c) => ['design-direction', 'security-review'].includes(c.id));
    const steps = runtime.planSteps({
      classification: { category: 'design', riskLevel: 'high', requiredRoles: [], verificationDepth: 'standard' },
      capabilities: caps
    });
    const dag = scheduler.buildDag(steps);
    assert.equal(dag.ok, true, dag.reason);
    assert.deepEqual(new Set(dag.waves[0]), new Set(['sc1', 'sec1']));
    const byRole = Object.fromEntries(steps.map((s) => [s.role, s]));
    assert.ok(byRole.Builder.dependsOn.includes('ar1'));
    assert.ok(byRole.Builder.dependsOn.includes('sec1'));
    const waveOf = (id) => dag.waves.findIndex((w) => w.includes(id));
    assert.equal(waveOf('v1'), waveOf('r1'), 'verifier and reviewer must share a wave');
    assert.ok(byRole.Verifier.dependsOn.includes('s1'));
    assert.ok(byRole.Reviewer.dependsOn.includes('s1'));
  });

  it('step budget is enforced at the wave barrier under parallelism', async () => {
    // executed.length is stale within a wave, so without barrier enforcement
    // the final [r1, v1] wave could overshoot a 2-step budget and accept.
    const r = await runtime.runWorkflow(RUN({ budgets: { steps: 2 } }));
    assert.equal(r.outcome, 'blocked', r.reasons.join(' | '));
    assert.ok(r.diagnoses.some((d) => d.code === 'BUDGET_EXHAUSTED'), JSON.stringify(r.diagnoses));
  });

  it('invalid budgets return the standard result shape including diagnoses', async () => {
    const r = await runtime.runWorkflow(RUN({ budgets: { maxParallel: 0 } }));
    assert.equal(r.outcome, 'blocked');
    assert.match(r.reasons.join(' '), /invalid budgets.*maxParallel/);
    assert.ok(Array.isArray(r.diagnoses));
  });
});

describe('task-set lanes (parallel builder fan-out, quality gates unchanged)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  const LANES = [
    { id: 'auth', scope: 'src/auth/**' },
    { id: 'api', scope: 'src/api/**' }
  ];

  it('plan shape: builder lanes share a wave; verifier/reviewer depend on every lane', () => {
    const { classifyIntent } = require('../src/core/intent');
    const classification = classifyIntent({ text: 'implement a small parser function' });
    const caps = capability.listCapabilities().filter((c) => c.id === 'implementation');
    const steps = runtime.planSteps({ classification, capabilities: caps, text: 'implement a small parser function', lanes: LANES });
    const builders = steps.filter((s) => s.role === 'Builder');
    assert.deepEqual(builders.map((s) => s.id), ['s1-auth', 's1-api']);
    assert.deepEqual(builders.map((s) => s.scope), ['src/auth/**', 'src/api/**']);
    for (const role of ['Verifier', 'Reviewer']) {
      const step = steps.find((s) => s.role === role);
      assert.deepEqual(new Set(step.dependsOn), new Set(['s1-auth', 's1-api']), role);
    }
    const dag = scheduler.buildDag(steps);
    assert.equal(dag.ok, true, dag.reason);
    const laneWave = dag.waves.find((w) => w.includes('s1-auth'));
    assert.ok(laneWave.includes('s1-api'), 'lanes scheduled in the same wave');
    assert.throws(
      () => runtime.planSteps({ classification, capabilities: caps, text: 'x', lanes: [{ id: 'a', scope: 'src/**' }, { id: 'b', scope: 'src/auth/**' }] }),
      /scopes overlap/
    );
  });

  it('validateLanes rejects overlap, duplicates, bad ids, and missing scopes', () => {
    assert.deepEqual(runtime.validateLanes(LANES), []);
    assert.ok(runtime.validateLanes([{ id: 'a', scope: 'src/**' }, { id: 'b', scope: 'src/auth/**' }]).some((i) => /scopes overlap/.test(i)));
    assert.ok(runtime.validateLanes([{ id: 'a', scope: 'src/a/**' }, { id: 'a', scope: 'src/b/**' }]).some((i) => /duplicate lane id/.test(i)));
    assert.ok(runtime.validateLanes([{ id: 'Bad Id', scope: 'src/a/**' }]).some((i) => /kebab-case/.test(i)));
    assert.ok(runtime.validateLanes([{ id: 'a' }]).some((i) => /scope is required/.test(i)));
    // Sibling scopes with a shared string prefix are NOT overlaps.
    assert.deepEqual(runtime.validateLanes([{ id: 'a', scope: 'src/auth/**' }, { id: 'b', scope: 'src/authz/**' }]), []);
  });

  it('lanes dispatch concurrently, carry lane scope in prompt+inputs, and still accept through the gates', async () => {
    const state = newGateState();
    const seen = [];
    const inner = gatedAdapter(state, ['s1-auth', 's1-api']);
    const capturing = { execute: async (req) => { seen.push(req); return inner.execute(req); } };
    const r = await runtime.runWorkflow(RUN({ adapterFactory: () => capturing, lanes: LANES }));
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.ok(state.peak >= 2, `builder lanes overlapped, peak=${state.peak}`);
    assert.ok(r.metrics.maxConcurrentDispatches >= 2);
    assert.equal(r.metrics.workflowSteps, 5, 'architect + 2 builder lanes + verifier + reviewer');
    const laneReqs = seen.filter((q) => q.identity.roleId === 'Builder');
    assert.equal(laneReqs.length, 2);
    for (const q of laneReqs) {
      assert.ok(q.inputs.lane && q.inputs.lane.id && q.inputs.lane.scope, 'lane forwarded to adapter');
      assert.ok(q.inputs.prompt.includes(`write scope: ${q.inputs.lane.scope}`), 'lane scope in prompt');
      assert.ok(q.inputs.prompt.includes('verified as a whole at the barrier'), 'barrier discipline in prompt');
    }
    const verifier = seen.find((q) => q.identity.roleId === 'Verifier');
    assert.equal(verifier.inputs.lane, null, 'non-lane steps carry no lane');
  });

  it('planning resource evaluation scopes lane provisioning; skill evaluation rides dispatch inputs', async () => {
    const policy = Object.assign({}, BASE_POLICY, { allowedResources: ['beta-0.2a/synthetic/**', 'src/auth/**', 'src/api/**', 'shared/**'] });
    const seen = [];
    const inner = createMockAdapter({ scenarioMap: {} });
    const capturing = { execute: async (req) => { seen.push(req); return inner.execute(req); } };
    const r = await runtime.runWorkflow({
      runId: `parallel-eval-${++runSeq}`,
      text: 'implement a small parser function',
      policy,
      ledgerDir: DIR,
      adapterFactory: () => capturing,
      candidateHash: 'candidate-A',
      budgets: { maxAttempts: 2, maxCorrections: 2 },
      lanes: LANES
    });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    const byStep = Object.fromEntries(seen.map((q) => [q.identity.stepId, q]));
    assert.deepEqual(byStep['s1-auth'].inputs.provisioned.resources, ['src/auth/**'], 'auth lane provisioned only its in-scope policy resources');
    assert.deepEqual(byStep['s1-api'].inputs.provisioned.resources, ['src/api/**'], 'api lane provisioned only its in-scope policy resources');
    assert.deepEqual(byStep['ar1'].inputs.provisioned.resources, ['beta-0.2a/synthetic/**', 'src/auth/**', 'src/api/**', 'shared/**'], 'non-lane steps keep full policy scope');
    assert.equal(byStep['s1-auth'].inputs.skillEvaluation.selected, 'implementation');
    assert.equal(byStep['s1-api'].inputs.skillEvaluation.selected, null);
    assert.equal(byStep['s1-api'].inputs.skillEvaluation.candidates[0].disposition, 'bound-elsewhere');
    assert.ok(byStep['s1-auth'].inputs.prompt.includes('Skill evaluation (planning): implementation selected for Builder'), 'evaluation threaded into the execution prompt');
  });

  it('a failed lane fails the run closed: verifier/reviewer never dispatch', async () => {
    const inner = createMockAdapter({ scenarioMap: {} });
    const seen = [];
    const failing = {
      execute: async (req) => {
        seen.push(req.identity.stepId);
        if (req.identity.stepId === 's1-api') {
          return { status: 'failed', recoverable: false, artifacts: [], claims: [], consumption: { calls: 1, tokens: 10, bytes: 0, durationMs: 1 } };
        }
        return inner.execute(req);
      }
    };
    const r = await runtime.runWorkflow(RUN({ adapterFactory: () => failing, lanes: LANES }));
    assert.equal(r.outcome, 'failed', r.reasons.join(' | '));
    assert.ok(!seen.includes('v1') && !seen.includes('r1'), `dependents must not dispatch, saw ${seen.join(',')}`);
  });

  it('overlapping lane scopes block before any dispatch', async () => {
    const state = newGateState();
    const r = await runtime.runWorkflow(RUN({
      adapterFactory: () => gatedAdapter(state, []),
      lanes: [{ id: 'a', scope: 'src/**' }, { id: 'b', scope: 'src/auth/**' }]
    }));
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => x.includes('invalid task-set lanes') && x.includes('scopes overlap')), r.reasons.join(' | '));
    assert.equal(state.calls.length, 0, 'no dispatch on invalid lanes');
  });

  it('call budget still bounds lane fan-out (no overspend under parallelism)', async () => {
    const r = await runtime.runWorkflow(RUN({ lanes: LANES, budgets: { calls: 2 } }));
    assert.notEqual(r.outcome, 'accepted', 'two lanes + verifier + reviewer cannot fit a 2-call budget');
    assert.ok(r.metrics.simulatedExecutionCalls <= 2, `calls=${r.metrics.simulatedExecutionCalls}`);
  });
});
