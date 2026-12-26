'use strict';

// Adversarial and positive-control coverage for pre-execution professional
// activation (R-01), task-derived leadership (R-02) and complete SOP
// enforcement (R-03). These exercise the primary runtime and the adapter
// boundary, not isolated helpers.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const runtime = require('../src/core/runtime');
const leadership = require('../src/core/leadership');
const sopRegistry = require('../src/core/sop-registry');
const executionContract = require('../src/core/execution-contract');
const skillActivation = require('../src/core/skill-activation');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'evidence', 'professional-execution-test');
const TEXT = 'implement a small parser function';

function run(runId, opts = {}) {
  return runtime.runWorkflow({
    runId,
    text: opts.text || TEXT,
    policy: opts.policy || basePolicy(),
    ledgerDir: DIR,
    adapterFactory: opts.adapterFactory || (() => createMockAdapter({})),
    budgets: opts.budgets || { maxAttempts: 2, maxCorrections: 2 },
    ...(opts.accountability ? { accountability: opts.accountability } : {})
  });
}

describe('R-01 pre-execution professional activation', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('the adapter receives the professional contract before it executes', async () => {
    const seen = [];
    const base = createMockAdapter({});
    const spy = {
      execute: (req) => {
        seen.push(req);
        return base.execute(req);
      }
    };
    const r = await run('pe-contract', { adapterFactory: () => spy });
    assert.equal(r.outcome, 'accepted');
    assert.ok(seen.length > 0, 'at least one dispatch');
    for (const req of seen) {
      assert.ok(req.contract, 'contract delivered with the invocation');
      assert.ok(req.contract.leadershipRole.id, 'professional role present');
      assert.ok(req.contract.sop.id, 'SOP present');
      assert.ok(req.contract.skills.length > 0, 'activated skills present');
      assert.ok(req.contract.context.length > 0, 'optimized context present');
      assert.equal(req.contract.runId, 'pe-contract');
      assert.equal(req.contract.stepId, req.identity.stepId);
    }
  });

  it('a step that cannot be prepared is never dispatched', async () => {
    const previous = process.env.CONDUCTOR_SKILL_ROOTS;
    process.env.CONDUCTOR_SKILL_ROOTS = path.join(DIR, 'no-skills-here');
    try {
      const adapter = createMockAdapter({});
      const r = await run('pe-unprepared', { adapterFactory: () => adapter });
      assert.equal(r.outcome, 'blocked');
      assert.equal(adapter.invocations().length, 0, 'no dispatch without activation');
      assert.match(r.reasons.join(' '), /SKILL_UNRESOLVED/);
    } finally {
      if (previous === undefined) delete process.env.CONDUCTOR_SKILL_ROOTS;
      else process.env.CONDUCTOR_SKILL_ROOTS = previous;
    }
  });

  it('a tampered contract fails verification', () => {
    const assembled = executionContract.assembleContract({
      runId: 'pe-tamper',
      stepId: 's1',
      attempt: 1,
      baseRole: 'Builder',
      policy: basePolicy(),
      text: TEXT,
      capabilityId: 'implementation'
    });
    assert.equal(assembled.ok, true);
    const tampered = { ...assembled.contract, sop: { ...assembled.contract.sop, id: 'SOP-FORGED-001' } };
    const verdict = executionContract.verifyContract({ contract: tampered, runId: 'pe-tamper', stepId: 's1', attempt: 1 });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'CONTRACT_DIGEST_MISMATCH');
  });

  it('a contract from another run cannot be substituted', () => {
    const a = executionContract.assembleContract({
      runId: 'pe-run-a', stepId: 's1', attempt: 1, baseRole: 'Builder', policy: basePolicy(), text: TEXT, capabilityId: 'implementation'
    });
    const verdict = executionContract.verifyContract({ contract: a.contract, runId: 'pe-run-b', stepId: 's1', attempt: 1 });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'CONTRACT_RUN_MISMATCH');
  });
});

describe('R-02 task-derived professional leadership', () => {
  const cases = [
    ['frontend', 'build a react dashboard with responsive css', 'lead-frontend-engineer', 'SOP-FRONTEND-001'],
    ['backend', 'build a rest backend service with api validation', 'principal-backend-engineer', 'SOP-BACKEND-001'],
    ['data', 'design a normalized postgres schema with migrations', 'lead-database-architect', 'SOP-DATA-001'],
    ['devops', 'set up a ci pipeline and docker deployment', 'principal-devops-engineer', 'SOP-DEVOPS-001']
  ];

  for (const [label, text, roleId, sopId] of cases) {
    it(`${label} assignment inherits ${roleId} and ${sopId}`, () => {
      const assembled = executionContract.assembleContract({
        runId: 'pe-kind', stepId: 's1', attempt: 1, baseRole: 'Builder', policy: basePolicy(), text, capabilityId: 'implementation'
      });
      assert.equal(assembled.ok, true, assembled.code);
      assert.equal(assembled.contract.leadershipRole.id, roleId);
      assert.equal(assembled.contract.sop.id, sopId);
    });
  }

  it('every one of the twelve professional roles resolves through a task kind', () => {
    const kinds = Object.keys(leadership.TASK_LEADERSHIP);
    assert.equal(kinds.length, 12);
    const resolved = new Set();
    for (const kind of kinds) {
      const roleId = leadership.leadershipForTask(kind);
      const role = leadership.getLeadershipRole(roleId);
      assert.ok(role, `role for ${kind}`);
      assert.ok(sopRegistry.getSop(role.sopId), `SOP for ${roleId}`);
      resolved.add(roleId);
    }
    assert.equal(resolved.size, 12);
  });

  it('an ambiguous multidisciplinary assignment requests decomposition', () => {
    const classified = executionContract.classifyTaskKind({
      capabilityId: 'implementation',
      text: 'build a react frontend with a postgres schema'
    });
    assert.equal(classified.ok, false);
    assert.equal(classified.code, 'TASK_DECOMPOSITION_REQUIRED');
  });

  it('leadership may not claim a prohibited operation', () => {
    const policy = { ...basePolicy(), prohibitedOperations: [...basePolicy().prohibitedOperations, 'implement_synthetic'] };
    const assembled = executionContract.assembleContract({
      runId: 'pe-expand', stepId: 's1', attempt: 1, baseRole: 'Builder', policy, text: TEXT, capabilityId: 'implementation'
    });
    assert.equal(assembled.ok, false);
    assert.equal(assembled.code, 'LEADERSHIP_PERMISSION_EXPANSION');
  });
});

describe('R-03 complete SOP enforcement', () => {
  const sop = sopRegistry.getSop('SOP-BACKEND-001');

  function facts(overrides = {}) {
    return {
      outcome: 'succeeded',
      inputs: [...sop.requiredInputs],
      prerequisiteChecks: [...sop.prerequisiteChecks],
      skills: sop.mandatorySkills.map((name) => ({ name })),
      stages: [...sop.executionStages],
      artifacts: [...sop.requiredArtifacts],
      verifications: [...sop.verificationMechanisms],
      quality: [...sop.qualityRequirements],
      acceptance: [...sop.acceptanceCriteria],
      handoffs: [...sop.handoffRequirements],
      failures: [],
      corrections: [],
      escalations: [],
      ...overrides
    };
  }

  it('a fully evidenced step is enforced with nothing deferred', () => {
    const verdict = sopRegistry.enforceFullSop({ sop, facts: facts() });
    assert.equal(verdict.ok, true, verdict.detail);
    assert.equal(verdict.code, 'SOP_FULLY_ENFORCED');
    assert.deepEqual(verdict.deferred, []);
    assert.ok(verdict.inapplicable.includes('failureClassifications'));
  });

  it('non-empty but incorrect evidence is refused', () => {
    const verdict = sopRegistry.enforceFullSop({ sop, facts: facts({ quality: ['looks nice'] }) });
    assert.equal(verdict.ok, false);
    assert.equal(verdict.code, 'SOP_REQUIREMENT_UNVERIFIED');
  });

  it('a missing mandatory execution stage blocks acceptance', () => {
    const verdict = sopRegistry.enforceFullSop({ sop, facts: facts({ stages: sop.executionStages.slice(0, 1) }) });
    assert.equal(verdict.ok, false);
    assert.match(verdict.detail, /executionStages/);
  });

  it('missing handoff requirements block acceptance', () => {
    const verdict = sopRegistry.enforceFullSop({ sop, facts: facts({ handoffs: [] }) });
    assert.equal(verdict.ok, false);
    assert.match(verdict.detail, /handoffRequirements/);
  });

  it('a failure without its correction procedure is refused', () => {
    const verdict = sopRegistry.enforceFullSop({ sop, facts: facts({ outcome: 'failed', failures: [sop.failureClassifications[0]], corrections: [] }) });
    assert.equal(verdict.ok, false);
    assert.match(verdict.detail, /correctionProcedures/);
  });

  it('a caller-supplied SOP manifest cannot fabricate completion', async () => {
    fs.rmSync(DIR, { recursive: true, force: true });
    const r = await run('pe-fabricate', {
      adapterFactory: () => ({
        execute: (req) => ({
          invocationId: req.invocationId,
          identityHash: `${req.identity.roleId}:${req.identity.stepId}:${req.identity.attempt}`,
          status: 'completed',
          artifacts: [],
          claims: [],
          compliance: { stages: ['forged'], quality: ['forged'], acceptance: ['forged'], handoffs: ['forged'] },
          consumption: { calls: 1, tokens: 10, durationMs: 1, bytes: 1 }
        })
      })
    });
    assert.notEqual(r.outcome, 'accepted');
  });
});

describe('context optimization preserves mandatory instructions', () => {
  it('mandatory instructions survive a tight budget', () => {
    const mandatory = ['SKILL a [digest]', 'STAGE one'];
    const optional = ['REPO x'.repeat(50), 'CONSTRAINT y'.repeat(50)];
    const optimized = executionContract.optimizeContext({ mandatory, optional, budgetBytes: 40 });
    assert.deepEqual(optimized.context.slice(0, 2), mandatory);
    assert.ok(optimized.dropped.length > 0);
  });
});

describe('skill activation is real', () => {
  it('every SOP mandatory skill resolves to instructions with a digest', () => {
    const names = new Set();
    for (const s of sopRegistry.listSops()) for (const k of s.mandatorySkills) names.add(k);
    for (const name of names) {
      const res = skillActivation.resolveSkill(name);
      assert.equal(res.ok, true, `${name} unresolved`);
      assert.match(res.skill.digest, /^[0-9a-f]{64}$/);
      assert.ok(res.skill.instructions.length > 0);
    }
  });

  it('an unresolved mandatory skill blocks activation', () => {
    const res = skillActivation.activateSkills(['definitely-not-a-skill']);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'SKILL_UNRESOLVED');
  });
});
