'use strict';
// Pre-live prerequisites: multi-capability contracts, classification roles,
// cross-session duration accounting.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const policyEngine = require('../src/core/policy');
const { canonical, sha256 } = require('../src/core/canonical');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

// Scratch under the gitignored isolated-fixtures root: ledger output is
// test residue, never tracked evidence (HOUSEKEEPING H4 — writing here
// dirtied evidence/prereq-test/*.jsonl on every battery run).
const DIR = path.join(__dirname, '..', 'fixtures', 'isolated', 'prereq-test');
const TEXT = 'implement a small parser function';
let seq = 0;
const run = async (over = {}) => await runtime.runWorkflow({
  runId: over.runId || `pq-${++seq}`,
  text: over.text || TEXT,
  policy: over.policy || basePolicy(),
  ledgerDir: DIR,
  adapterFactory: () => createMockAdapter({ scenarioMap: over.scenarioMap || {} }),
  budgets: over.budgets || {}
});

describe('pre-live prerequisites', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('multi-capability: every matched capability contributes roles and carries its step', async () => {
    const text = 'security injection xss csrf design interface';
    const r = await run({ text });
    const roles = r.steps.map((s) => s.role);
    for (const role of ['Scout', 'Security', 'Verifier', 'Reviewer']) assert.ok(roles.includes(role), `${role}: ${roles}`);
    const carriers = r.steps.filter((s) => s.capabilityId).map((s) => s.capabilityId).sort();
    assert.deepEqual(carriers, ['design-direction', 'security-review']);
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
  });

  it('multi-capability: each capability contract is enforced (invalid evidence on one carrier rejects)', async () => {
    const text = 'security injection xss csrf design interface';
    const r = await run({ text, scenarioMap: { sc1: 'invalid_evidence' }, budgets: { maxCorrections: 0 } });
    assert.equal(r.outcome, 'rejected');
  });

  it('classification-required roles participate in the plan', async () => {
    const plan = runtime.planSteps({ classification: { category: 'question', riskLevel: 'low', verificationDepth: 'structural', requiredRoles: ['Conductor', 'Scout'] }, capabilities: [] });
    assert.ok(plan.some((s) => s.role === 'Scout'));
  });

  it('cross-session duration: a lower later terminal value fails closed instead of crediting budget', async () => {
    const runId = 'pq-cross-session';
    const budgets = { deadlineMs: 1000 };
    const l = require('../src/core/ledger').createLedger({ dir: DIR, runId });
    l.append({ type: 'run_created', runId, intentHash: sha256(TEXT), candidateHash: 'candidate-A', policyHash: policyEngine.hashPolicy(basePolicy()), budgetsHash: sha256(canonical(budgets)) });
    l.append({ type: 'step_started', stepId: 'aux1', role: 'Builder', dependsOn: [] });
    l.append({ type: 'step_interrupted', stepId: 'aux1', consumptionMs: 400 });
    l.append({ type: 'step_started', stepId: 'aux1', role: 'Builder', dependsOn: [] });
    l.append({ type: 'step_interrupted', stepId: 'aux1', consumptionMs: 800 });
    l.append({ type: 'step_started', stepId: 'aux1', role: 'Builder', dependsOn: [] });
    l.append({ type: 'step_interrupted', stepId: 'aux1', consumptionMs: 300 });
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /cannot establish/.test(x)), JSON.stringify(r.reasons));
    assert.equal(adapter.invocations().length, 0);
  });
});
