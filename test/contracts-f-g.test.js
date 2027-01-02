'use strict';
// Findings F (resource contracts) and G (registry completeness).
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ledgerModule = require('../src/core/ledger');
const runtime = require('../src/core/runtime');
const capability = require('../src/core/capability');
const roles = require('../src/core/roles');
const policyEngine = require('../src/core/policy');
const { canonical, sha256 } = require('../src/core/canonical');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'session-state', 'iso', 'contract-test');
let seq = 0;
const run = async (over = {}) => runtime.runWorkflow({
  runId: over.runId || `ct-${++seq}`,
  text: over.text || 'implement a small parser function',
  policy: over.policy || basePolicy(),
  ledgerDir: DIR,
  adapterFactory: () => createMockAdapter({ scenarioMap: over.scenarioMap || {} }),
  budgets: over.budgets || {}
});
const ledgerEvents = (runId) => fs.readFileSync(path.join(DIR, `${runId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).ev);
const reviewerStarts = (runId) => ledgerEvents(runId).filter((e) => e.type === 'step_started' && e.role === 'Reviewer').length;

function preloadReviewerStarts(runId, count, text, budgets) {
  const l = ledgerModule.createLedger({ dir: DIR, runId });
  l.append({ type: 'run_created', runId, intentHash: sha256(text), candidateHash: 'candidate-A', policyHash: policyEngine.hashPolicy(basePolicy()), budgetsHash: sha256(canonical(budgets)) });
  for (let i = 0; i < count; i++) {
    l.append({ type: 'step_started', stepId: 'r1', role: 'Reviewer', dependsOn: [] });
    l.append({ type: 'step_interrupted', stepId: 'r1' });
  }
}

describe('Finding F - resource-contract enforcement', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('F1: cumulative reviewer calls are capped by the declared role limit', async () => {
    const runId = 'f1';
    const r = await run({ runId, scenarioMap: { r1: 'reviewer_flaky', r2: 'reviewer_flaky', r3: 'reviewer_flaky', r4: 'reviewer_flaky' }, budgets: { maxAttempts: 3, maxCorrections: 3 } });
    assert.equal(r.outcome, 'blocked');
    assert.ok(reviewerStarts(runId) <= roles.ROLES.Reviewer.resourceLimits.maxCalls, `reviewer starts: ${reviewerStarts(runId)}`);
    assert.ok(r.reasons.some((x) => /role call budget exhausted/.test(x)));
  });

  it('F2: exact boundary - 4 prior reviewer calls allow exactly one more (accepted)', async () => {
    const runId = 'f2';
    preloadReviewerStarts(runId, 4, 'implement a small parser function', {});
    const r = await run({ runId });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    assert.equal(reviewerStarts(runId), roles.ROLES.Reviewer.resourceLimits.maxCalls);
  });

  it('F3: over boundary - 5 prior reviewer calls block before dispatch (resumed budget)', async () => {
    const runId = 'f3';
    preloadReviewerStarts(runId, 5, 'implement a small parser function', {});
    const r = await run({ runId });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /role call budget exhausted/.test(x)));
    assert.equal(reviewerStarts(runId), 5, 'no additional reviewer dispatch');
  });

  it('F4: zero attempt budget blocks without dispatch', async () => {
    const r = await run({ budgets: { maxAttempts: 0 } });
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
  });

  it('F5: malformed and unsupported budget parameters are rejected explicitly', async () => {
    assert.equal(((await run({ budgets: { maxAttempts: 'many' } }))).outcome, 'blocked');
    assert.match(((await run({ budgets: { maxAttempts: 'many' } }))).reasons.join(' '), /must be a non-negative integer/);
    assert.equal(((await run({ budgets: { retryCount: 3 } }))).outcome, 'blocked');
    assert.match(((await run({ budgets: { retryCount: 3 } }))).reasons.join(' '), /unsupported budget parameter/);
    assert.equal(((await run({ budgets: { maxAttempts: -1 } }))).outcome, 'blocked');
  });

  it('F6: workflow call budget is enforced before dispatch', async () => {
    const r = await run({ budgets: { calls: 1 } });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.metrics.simulatedExecutionCalls <= 1);
  });

  it('F7: legitimate execution within budget still completes', async () => {
    const r = await run({ budgets: { maxAttempts: 2, maxCorrections: 2, calls: 10 } });
    assert.equal(r.outcome, 'accepted');
  });
});

describe('Finding G - capability registry completeness (registry-derived)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  for (const cap of capability.listCapabilities()) {
    const text = cap.tags.slice(0, 3).join(' ');

    it(`G[${cap.id}]: legitimate workflow accepted with required roles participating`, async () => {
      const r = await run({ text });
      assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
      for (const role of cap.requiredRoles) {
        assert.ok(r.steps.some((s) => s.role === role), `required role ${role} missing for ${cap.id}: ${r.steps.map((s) => s.role)}`);
      }
    });

    it(`G[${cap.id}]: invalid evidence rejected`, async () => {
      const first = await run({ text });
      const firstStepId = first.steps[0].id;
      const bad = await run({ text, scenarioMap: { [firstStepId]: 'invalid_evidence' }, budgets: { maxCorrections: 0 } });
      assert.equal(bad.outcome, 'rejected');
    });

    it(`G[${cap.id}]: unauthorized operation denied on the capability step`, async () => {
      const first = await run({ text });
      const carrier = first.steps.find((s) => s.capabilityId === cap.id) || first.steps[0];
      const policy = basePolicy();
      policy.roleAuthority[carrier.role] = [];
      const r = await run({ text, policy });
      assert.equal(r.outcome, 'blocked');
    });
  }
});
