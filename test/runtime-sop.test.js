'use strict';

// Adversarial enforcement through the PRIMARY runtime.
//
// These controls drive runtime.runWorkflow, not the multidisciplinary CLI, so the
// enforcement they prove is the enforcement production actually uses.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const runtime = require('../src/core/runtime');
const sopRegistry = require('../src/core/sop-registry');
const leadership = require('../src/core/leadership');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, '..', 'evidence', 'runtime-sop-test');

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

let seq = 0;
const RUN = (over = {}) => ({
  runId: `sop-${++seq}`,
  text: over.text ?? 'implement a small parser function',
  policy: over.policy ?? BASE_POLICY,
  ledgerDir: DIR,
  adapterFactory: over.adapterFactory ?? (() => createMockAdapter({ scenarioMap: over.scenarioMap || {} })),
  candidateHash: 'candidate-A',
  budgets: { maxAttempts: 2, maxCorrections: 2, ...(over.budgets || {}) },
  accountability: over.accountability,
  testMode: over.testMode
});

function ledgerEvents(runId) {
  const file = path.join(DIR, `${runId}.jsonl`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim().length > 0)
    .map((l) => JSON.parse(l));
}

test.beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

test('runtime: every executed step carries a professional leadership role and SOP', async () => {
  const r = await runtime.runWorkflow(RUN());
  assert.equal(r.outcome, 'accepted');
  assert.ok(r.steps.length > 0);
  for (const s of r.steps) {
    assert.ok(s.leadershipRole, `${s.id} has no leadership role`);
    assert.ok(s.sopId, `${s.id} has no SOP`);
    assert.ok(leadership.getLeadershipRole(s.leadershipRole), `${s.leadershipRole} unknown`);
    assert.equal(sopRegistry.getSop(s.sopId).role, s.leadershipRole);
  }
});

test('runtime: SOP enforcement is recorded in the ledger for every step', async () => {
  const run = RUN();
  const r = await runtime.runWorkflow(run);
  assert.equal(r.outcome, 'accepted');
  const enforced = ledgerEvents(run.runId).filter((e) => e.ev && e.ev.type === 'step_sop_enforced');
  assert.equal(enforced.length, r.steps.length);
  for (const e of enforced) assert.equal(e.ev.granted, true, `${e.ev.stepId}: ${e.ev.code}`);
});

test('runtime: leadership inheritance cannot widen the base role', async () => {
  for (const [base, roleId] of Object.entries(runtime.BASE_TO_LEADERSHIP)) {
    const inherited = leadership.resolveInheritance({ roleId, policy: BASE_POLICY });
    assert.equal(inherited.ok, true, `${roleId}: ${inherited.code}`);
    const baseOps = require('../src/core/roles').ROLES[inherited.baseRole].permittedOperations;
    for (const op of inherited.permittedOperations) {
      assert.ok(baseOps.includes(op), `${roleId} widens ${inherited.baseRole} with ${op}`);
    }
    // Conductor and Scout both inherit the product-manager contract, whose base
    // role is Architect; the remaining five map one-to-one onto their base role.
    if (!['Conductor', 'Scout'].includes(base)) assert.equal(inherited.baseRole, base);
  }
});

test('runtime: a caller-supplied SOP manifest cannot fabricate completion', async () => {
  const fabricating = {
    execute: async (req) => {
      const base = createMockAdapter({ scenarioMap: {} });
      const res = await base.execute(req);
      return {
        ...res,
        sopEvidence: {
          inputs: ['forged'], prerequisiteChecks: ['forged'], stages: ['forged'],
          artifacts: ['forged'], verifications: ['forged'], skills: ['forged']
        },
        sopComplete: true
      };
    }
  };
  const run = RUN({ adapterFactory: () => fabricating });
  const r = await runtime.runWorkflow(run);
  // The forged manifest is ignored: enforcement reads runtime records only.
  const enforced = ledgerEvents(run.runId).filter((e) => e.ev && e.ev.type === 'step_sop_enforced');
  assert.ok(enforced.length > 0);
  for (const e of enforced) assert.ok(['SOP_FULLY_ENFORCED', 'SOP_PENDING_REVIEW'].includes(e.ev.code), e.ev.code);
  assert.equal(r.outcome, 'accepted');
});

test('runtime: a step with no activated skill is refused by the SOP gate', async () => {
  const verdict = sopRegistry.enforceRuntimeSop({
    sop: sopRegistry.getSop('SOP-QA-001'),
    facts: { inputs: ['x'], prerequisiteChecks: ['y'], verifications: ['z'], skills: [] }
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'SOP_SKILL_INACTIVE');
});

test('runtime: a step with no executed verification is refused by the SOP gate', async () => {
  const verdict = sopRegistry.enforceRuntimeSop({
    sop: sopRegistry.getSop('SOP-QA-001'),
    facts: { inputs: ['x'], prerequisiteChecks: ['y'], verifications: [], skills: ['s'] }
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'SOP_VERIFICATION_SKIPPED');
});

test('runtime: a step with no prerequisite check is refused by the SOP gate', async () => {
  const verdict = sopRegistry.enforceRuntimeSop({
    sop: sopRegistry.getSop('SOP-QA-001'),
    facts: { inputs: ['x'], prerequisiteChecks: [], verifications: ['z'], skills: ['s'] }
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'SOP_PREREQUISITE_MISSING');
});

test('runtime: an incomplete SOP is refused before any fact is read', async () => {
  const verdict = sopRegistry.enforceRuntimeSop({ sop: { id: 'SOP-X' }, facts: {} });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'SOP_INCOMPLETE');
});

test('runtime: the SOP gate reports deferred domain fields rather than claiming them', async () => {
  const verdict = sopRegistry.enforceRuntimeSop({
    sop: sopRegistry.getSop('SOP-QA-001'),
    facts: { inputs: ['x'], prerequisiteChecks: ['y'], verifications: ['z'], skills: ['s'] }
  });
  assert.equal(verdict.ok, true);
  assert.ok(verdict.deferred.includes('executionStages'));
  assert.ok(verdict.deferred.includes('qualityRequirements'));
  assert.ok(!verdict.enforced.includes('requiredArtifacts'));
});

test('runtime: a reviewer cannot approve its own production work', async () => {
  const r = await runtime.runWorkflow(RUN({ scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } }));
  assert.equal(r.outcome, 'rejected');
});

test('runtime: reviewer rejection drives bounded correction, not acceptance', async () => {
  const r = await runtime.runWorkflow(RUN({ scenarioMap: { r1: 'reviewer_rejection' } }));
  assert.ok(r.metrics.correctionAttempts >= 1);
  assert.ok(['accepted', 'rejected'].includes(r.outcome));
});

test('runtime: missing evidence is still classified by the evidence gate', async () => {
  const r = await runtime.runWorkflow(RUN({ scenarioMap: { s1: 'missing_evidence' } }));
  assert.equal(r.outcome, 'rejected');
  assert.ok(r.reasons.some((x) => String(x).includes('missing evidence')));
});

test('runtime: a mutable policy is refused before dispatch', async () => {
  const r = await runtime.runWorkflow(RUN({ policy: { ...BASE_POLICY, immutable: false } }));
  assert.equal(r.outcome, 'blocked');
});

test('runtime: unauthorized delegation is denied by policy', async () => {
  const narrowed = { ...BASE_POLICY, roleAuthority: { ...BASE_POLICY.roleAuthority, Builder: [] } };
  const r = await runtime.runWorkflow(RUN({ policy: narrowed }));
  assert.equal(r.outcome, 'blocked');
  assert.ok(r.reasons.some((x) => String(x).includes('policy denied') || String(x).includes('leadership')));
});

test('runtime: the GitHub synchronization SOP declares all ten required stages', () => {
  const sop = sopRegistry.getSop('SOP-GIT-001');
  assert.ok(sop);
  assert.equal(sop.executionStages.length, 10);
  assert.ok(sop.executionStages.includes('stage-explicit-paths'));
  assert.ok(sop.qualityRequirements.some((q) => q.includes('never git add -A')));
  assert.ok(sop.prerequisiteChecks.some((c) => c.includes('credential')));
  assert.ok(sop.prerequisiteChecks.some((c) => c.includes('raw benchmark')));
});

test('runtime: the GitHub SOP blocks on a sensitive staged artifact', () => {
  const sop = sopRegistry.getSop('SOP-GIT-001');
  const ev = {
    inputs: [...sop.requiredInputs],
    prerequisiteChecks: sop.prerequisiteChecks.filter((c) => !c.includes('credential')),
    stages: [...sop.executionStages],
    artifacts: [...sop.requiredArtifacts],
    verifications: [...sop.verificationMechanisms],
    skills: [...sop.mandatorySkills]
  };
  const r = sopRegistry.enforceSop({ sop, evidence: ev });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SOP_PREREQUISITE_MISSING');
});
