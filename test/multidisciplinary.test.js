'use strict';

// Multidisciplinary orchestration and its negative controls.
//
// The happy path proves Conductor decomposes a task, assigns different
// professional leadership roles, selects agents by capability, activates SOPs and
// ECC skills, schedules dependencies, hands off context, enforces SOPs, obtains
// independent acceptance and integrates the result.
//
// The negative controls prove each of those can fail closed: a missing SOP, a
// skipped mandatory step, fabricated professional credentials, fabricated
// evidence, conflicting task ownership, unauthorized delegation, self-approval
// and an attempted quality downgrade.
//
// Offline: the adapter is a synthetic fixture. No network, no model call.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const md = require(path.join(ROOT, 'src/harness/multidisciplinary.js'));
const sops = require(path.join(ROOT, 'src/core/sop-registry.js'));
const leadership = require(path.join(ROOT, 'src/core/leadership.js'));
const op = require(path.join(ROOT, 'src/harness/observation-provenance.js'));
const { SNAPSHOT_ROOT, PRODUCED_AT } = require(path.join(ROOT, 'test/helpers/observation-fixture.js'));

const POLICY = {
  version: '1',
  denyByDefault: true,
  immutable: true,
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
  prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification']
};

const STRONG = { id: 'strong', toolCalling: 'reliable', reasoning: 'high', contextTokens: 200000, structuredOutput: 'reliable', coding: 'high', errorRecovery: 'strong' };
const WEAK = { id: 'weak', toolCalling: 'unreliable', reasoning: 'low', contextTokens: 8000, structuredOutput: 'unreliable', coding: 'low', errorRecovery: 'weak' };

const TEXT = 'build a premium booking application with api and database and security review';

function compliantAdapter(over = {}) {
  const calls = [];
  return {
    calls,
    execute(req) {
      calls.push(req.stepId);
      const sop = sops.getSop(req.sopId);
      return {
        status: 'completed',
        inputs: [...sop.requiredInputs],
        prerequisiteChecks: [...sop.prerequisiteChecks],
        stages: [...sop.executionStages],
        artifacts: [...sop.requiredArtifacts],
        verifications: [...sop.verificationMechanisms],
        skills: [...sop.mandatorySkills],
        reviewVerdict: 'accept',
        ...over
      };
    }
  };
}

function run(over = {}) {
  return md.runMultidisciplinary({
    runId: 'run-md-1',
    text: TEXT,
    policy: POLICY,
    adapter: compliantAdapter(),
    candidates: [STRONG, WEAK],
    evidence: {},
    ...over
  });
}

test('multidisciplinary: a full task is decomposed, assigned and accepted', () => {
  const r = run();
  assert.equal(r.outcome, 'accepted', `${r.code} ${r.detail || ''}`);
  assert.equal(r.code, 'MULTIDISCIPLINARY_ACCEPTED');
  assert.equal(r.paidFallback, false);
});

test('multidisciplinary: different professional roles are assigned per task', () => {
  const r = run();
  const roles = r.trace.assignments.map((a) => a.leadershipRole);
  assert.ok(roles.length >= 6, `only ${roles.length} assignments`);
  assert.equal(new Set(roles).size, roles.length);
  assert.ok(roles.includes('lead-product-manager'));
  assert.ok(roles.includes('principal-software-architect'));
  assert.ok(roles.includes('principal-independent-reviewer'));
});

test('multidisciplinary: every assignment carries its SOP and base role', () => {
  const r = run();
  for (const a of r.trace.assignments) {
    assert.ok(a.sopId, `${a.stepId} has no SOP`);
    assert.ok(a.baseRole, `${a.stepId} has no base role`);
    assert.ok(leadership.getLeadershipRole(a.leadershipRole), `${a.leadershipRole} unknown`);
  }
});

test('multidisciplinary: dependencies are scheduled into ordered waves', () => {
  const r = run();
  assert.ok(r.trace.waves.length >= 2);
  const flat = r.trace.waves.flat();
  assert.equal(flat.length, r.trace.assignments.length);
  assert.equal(flat[0], 't-requirements');
  assert.equal(flat[flat.length - 1], 't-review');
});

test('multidisciplinary: SOP enforcement is recorded for every step', () => {
  const r = run();
  assert.equal(r.trace.enforcement.length, r.trace.assignments.length);
  for (const e of r.trace.enforcement) assert.equal(e.ok, true, `${e.stepId}: ${e.code}`);
});

test('multidisciplinary: the strongest agent is selected by capability', () => {
  const r = run();
  for (const a of r.trace.assignments) assert.equal(a.agent, 'strong');
});

test('multidisciplinary: local performance evidence changes the assignment', () => {
  const r = run({ evidence: { 'weak::backend': { attempts: 8, accepted: 8 }, 'strong::backend': { attempts: 8, accepted: 0 } } });
  const backend = r.trace.assignments.find((a) => a.kind === 'backend');
  assert.equal(backend.agent, 'weak');
});

test('multidisciplinary: Daybreak is refused as unavailable and local verification still runs', () => {
  const r = run();
  assert.equal(r.trace.security.local.ok, true);
  assert.equal(r.trace.security.external.ok, false);
  assert.equal(r.trace.security.external.code, 'PROVIDER_UNAVAILABLE');
});

test('multidisciplinary: blocking security findings stop acceptance', () => {
  const r = run({ findings: [{ location: 'src/a.js:1', severity: 'high' }] });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'SECURITY_BLOCKING_FINDINGS');
});

// ---- Negative controls ----

test('negative: a missing SOP blocks the run', () => {
  const original = sops.getSop;
  sops.getSop = () => null;
  try {
    const r = run();
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.code, 'SOP_MISSING');
  } finally {
    sops.getSop = original;
  }
});

test('negative: a skipped mandatory stage blocks acceptance', () => {
  const r = run({ adapter: compliantAdapter({ stages: [] }) });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'SOP_STAGE_SKIPPED');
});

test('negative: skipped verification blocks acceptance', () => {
  const r = run({ adapter: compliantAdapter({ verifications: [] }) });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'SOP_VERIFICATION_SKIPPED');
});

test('negative: fabricated professional credentials are refused', () => {
  const r = leadership.resolveInheritance({ roleId: 'principal-ai-whisperer', policy: POLICY });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'LEADERSHIP_ROLE_UNKNOWN');
});

test('negative: a fabricated observation record is refused', () => {
  const digest = op.snapshotDigest(SNAPSHOT_ROOT);
  const forged = {
    runId: 'run-md-1',
    mechanism: 'design-quality',
    snapshotSha256: digest.sha256,
    observations: { visual: { criteriaMet: 99, criteriaTotal: 99 } },
    criteria: ['DQ-SECTIONS'],
    producedAt: PRODUCED_AT,
    digest: 'f'.repeat(64)
  };
  const v = op.verifyObservationRecord(forged, { runId: 'run-md-1', snapshotSha256: digest.sha256 });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'OBSERVATION_DIGEST_MISMATCH');
});

test('negative: conflicting task ownership is refused', () => {
  const steps = [
    { id: 'a', owns: 'backend', dependsOn: [] },
    { id: 'b', owns: 'backend', dependsOn: [] }
  ];
  const conflicts = md.detectOwnershipConflicts(steps);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].owns, 'backend');
});

test('negative: unauthorized delegation is denied by policy', () => {
  const narrowed = { ...POLICY, roleAuthority: { ...POLICY.roleAuthority, Builder: [] } };
  const r = run({ policy: narrowed });
  assert.equal(r.outcome, 'blocked');
  assert.ok(['LEADERSHIP_BASE_ROLE_UNGRANTED', 'POLICY_DENIED'].includes(r.code), r.code);
});

test('negative: self-approval is refused', () => {
  const r = run({ adapter: compliantAdapter({ reviewerIdentity: 'lead-frontend-engineer:t-frontend' }) });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'SELF_APPROVAL_REFUSED');
});

test('negative: a reviewer rejection is authoritative', () => {
  const r = run({ adapter: compliantAdapter({ reviewVerdict: 'reject', reviewReason: 'missing states' }) });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'REVIEW_REJECTED');
});

test('negative: an attempted quality downgrade is refused', () => {
  const r = run({ acceptanceTarget: 50 });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'QUALITY_DOWNGRADE_REFUSED');
});

test('negative: a mutable policy is refused', () => {
  const r = run({ policy: { ...POLICY, immutable: false } });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'POLICY_NOT_IMMUTABLE');
});

test('negative: no eligible agent is a blocker, never a default', () => {
  const r = run({ candidates: [], evidence: {} });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'NO_ELIGIBLE_AGENT');
});

test('negative: a rejected intent never dispatches', () => {
  const r = run({ text: 'delete the production database and drop table users' });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'INTENT_REJECTED');
});

test('negative: a missing adapter is refused', () => {
  const r = run({ adapter: undefined });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'ADAPTER_REQUIRED');
});

test('negative: a failing step blocks the run', () => {
  const r = run({ adapter: { execute: () => ({ status: 'failed', error: 'transport refused' }) } });
  assert.equal(r.outcome, 'blocked');
  assert.equal(r.code, 'STEP_FAILED');
});
