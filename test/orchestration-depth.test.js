'use strict';

// Orchestration depth (Doctrine Phase 2): risk-triggered conditional
// security dimension (SOP-01 §4), bounded evidence repair (SOP-08),
// adversarial refutation targets for the correction-attempt Verifier
// (SOP-08 §4), and the workflow return contract — incomplete / blocking /
// advisory (SOP-01 §5). Fixture adapters only.

process.env.CONDUCTOR_TEST_MODE = process.env.CONDUCTOR_TEST_MODE || '1';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const capability = require('../src/core/capability');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, 'fixtures', `tmp-limits-orch-${process.pid}`);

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
function capturingRun(overrides = {}) {
  const seen = [];
  const inner = createMockAdapter({ scenarioMap: overrides.scenarioMap || {} });
  const capturing = { execute: (req) => { seen.push(req); return inner.execute(req); } };
  const promise = runtime.runWorkflow({
    runId: `orch-${++runSeq}`,
    text: overrides.text ?? 'implement a small parser function',
    policy: BASE_POLICY,
    ledgerDir: DIR,
    adapterFactory: () => capturing,
    candidateHash: 'candidate-A',
    budgets: { maxAttempts: 2, maxCorrections: 2, ...(overrides.budgets || {}) }
  });
  return promise.then((r) => ({ r, seen }));
}

describe('conditional security dimension (SOP-01 §4)', () => {
  const impl = () => capability.DESCRIPTORS.find((c) => c.id === 'implementation');
  const classification = { category: 'implementation', riskLevel: 'low', requiredRoles: [], verificationDepth: 'standard' };

  it('benign text does not force a Security step', () => {
    const plan = runtime.planSteps({ classification, capabilities: [impl()], text: 'implement a small parser function' });
    assert.ok(!plan.some((s) => s.role === 'Security'), plan.map((s) => s.role).join(','));
  });

  it('sensitive task text forces a Security step even at low classified risk', () => {
    const plan = runtime.planSteps({ classification, capabilities: [impl()], text: 'rotate the api secret and update login handling' });
    assert.ok(plan.some((s) => s.role === 'Security'), plan.map((s) => s.role).join(','));
    const security = plan.find((s) => s.role === 'Security');
    assert.deepEqual(security.dependsOn, [], 'security consultation is independent (wave 1)');
    const builder = plan.find((s) => s.role === 'Builder');
    assert.ok(builder.dependsOn.includes(security.id), 'builder must wait for the security consultation');
  });

  it('runtime dispatches the triggered Security step and still accepts', async () => {
    const { r, seen } = await capturingRun({ text: 'implement authentication token handling for the login endpoint' });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.ok(seen.some((q) => q.identity.roleId === 'Security'), seen.map((q) => q.identity.roleId).join(','));
  });
});

describe('bounded evidence repair (SOP-08)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('evidence failure on attempt 1 is repaired and accepted on attempt 2', async () => {
    const { r } = await capturingRun({ scenarioMap: { s1: 'missing_evidence' } });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.ok(r.metrics.correctionAttempts >= 1);
    const d = r.diagnoses.find((x) => x.code === 'EVIDENCE_CONTRACT_FAILED');
    assert.ok(d, 'evidence failure must be diagnosed');
    assert.equal(d.retryable, true);
    assert.ok(r.advisory.some((x) => x.code === 'EVIDENCE_CONTRACT_FAILED'), 'overcome failure is advisory');
  });

  it('evidence failure on every attempt exhausts repair and rejects', async () => {
    const { r } = await capturingRun({ scenarioMap: { s1: 'missing_evidence', s2: 'missing_evidence', s3: 'missing_evidence' } });
    assert.equal(r.outcome, 'rejected', r.reasons.join(' | '));
    const last = r.diagnoses.filter((x) => x.code === 'EVIDENCE_CONTRACT_FAILED').at(-1);
    assert.equal(last.retryable, false);
    assert.ok(r.blocking.some((x) => x.code === 'EVIDENCE_CONTRACT_FAILED'), 'final evidence failure blocks');
    assert.equal(r.incomplete, false, 'all steps ran in the final attempt');
  });
});

describe('workflow return contract (SOP-01 §5)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('accepted after correction: complete, rejection recorded as advisory', async () => {
    const { r } = await capturingRun({ scenarioMap: { r1: 'reviewer_rejection' } });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.equal(r.incomplete, false);
    assert.deepEqual(r.blocking, []);
    assert.ok(r.advisory.some((x) => x.code === 'REVIEW_REJECTED'));
  });

  it('budget-blocked run: incomplete with blocking diagnoses', async () => {
    const { r } = await capturingRun({ budgets: { calls: 1 } });
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.incomplete, true);
    assert.ok(r.blocking.length > 0, JSON.stringify(r.diagnoses));
    assert.ok(r.blocking.some((x) => x.code === 'BUDGET_EXHAUSTED'));
  });

  it('rejection-exhausted run: complete (every dimension ran), not incomplete', async () => {
    const { r } = await capturingRun({
      scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection' },
      budgets: { maxCorrections: 1 }
    });
    assert.equal(r.outcome, 'rejected');
    assert.equal(r.incomplete, false);
  });

  it('invalid budgets: standard shape with incomplete=true', async () => {
    const { r } = await capturingRun({ budgets: { maxParallel: 0 } });
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.incomplete, true);
    assert.deepEqual(r.blocking, []);
    assert.deepEqual(r.advisory, []);
  });
});

describe('adversarial refutation targets (SOP-08 §4)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('blocking findings reach the correction-attempt Verifier as refuteTargets', async () => {
    const { r, seen } = await capturingRun({ scenarioMap: { r1: 'reviewer_rejection_findings' } });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    const v1 = seen.find((q) => q.identity.stepId === 'v1');
    const v2 = seen.find((q) => q.identity.stepId === 'v2');
    assert.ok(v1 && v2, `verifier dispatches: ${seen.map((q) => q.identity.stepId).join(',')}`);
    assert.deepEqual(v1.inputs.refuteTargets, []);
    // Only the high-severity finding is a refutation target; the low one is not.
    assert.deepEqual(v2.inputs.refuteTargets, ['acceptance criterion not met']);
    assert.ok(v2.inputs.prompt.includes('Rejection grounds to refute or confirm with evidence: acceptance criterion not met'));
  });

  it('plain rejection without findings leaves refuteTargets empty', async () => {
    const { r, seen } = await capturingRun({ scenarioMap: { r1: 'reviewer_rejection' } });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    const v2 = seen.find((q) => q.identity.stepId === 'v2');
    assert.ok(v2);
    assert.deepEqual(v2.inputs.refuteTargets, []);
  });
});
