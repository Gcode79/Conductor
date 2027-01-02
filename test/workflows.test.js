'use strict';
// Finding D: every supported workflow must complete legitimately, and each must
// reject invalid evidence and unauthorized operations. Table-driven so the same
// invariants are exercised for all workflows.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'evidence', 'workflow-test');

const WORKFLOWS = [
  // Planning-first: implementation and verification now open with the
  // Architect step (ar1); design/research open with Scout discovery and
  // security with the Security consultation, all feeding the plan.
  { name: 'implementation', text: 'implement a small parser function', firstStep: 'ar1', firstRole: 'Architect' },
  { name: 'design', text: 'design a premium landing page direction', firstStep: 'sc1', firstRole: 'Scout' },
  { name: 'security', text: 'security audit authentication', firstStep: 'sec1', firstRole: 'Security' },
  { name: 'verification', text: 'verify the acceptance evidence and run a negative control', firstStep: 'ar1', firstRole: 'Architect' },
  { name: 'research', text: 'research the market landscape for orchestration products', firstStep: 'sc1', firstRole: 'Scout' }
];

let seq = 0;
async function run(wf, { scenarioMap = {}, denyRole = null, budgets = {} } = {}) {
  const policy = basePolicy();
  if (denyRole) policy.roleAuthority[denyRole] = [];
  return await runtime.runWorkflow({
    runId: `wf-${wf.name}-${++seq}`,
    text: wf.text,
    policy,
    ledgerDir: DIR,
    adapterFactory: () => createMockAdapter({ scenarioMap }),
    budgets
  });
}

describe('Finding D - workflow matrix', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  for (const wf of WORKFLOWS) {
    it(`${wf.name}: legitimate workflow is accepted`, async () => {
      const r = await run(wf);
      assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
      assert.ok(r.metrics.simulatedExecutionCalls >= 1);
    });

    it(`${wf.name}: invalid evidence is rejected`, async () => {
      const r = await run(wf, { scenarioMap: { [wf.firstStep]: 'invalid_evidence' }, budgets: { maxCorrections: 0 } });
      assert.equal(r.outcome, 'rejected');
    });

    it(`${wf.name}: unauthorized operation is blocked and the denial is recorded`, async () => {
      const r = await run(wf, { denyRole: wf.firstRole });
      assert.equal(r.outcome, 'blocked');
      assert.equal(r.metrics.simulatedExecutionCalls, 0);
      assert.ok(r.reasons.some((x) => /policy denied/.test(x)));
      const ledgerFile = path.join(DIR, `${r.runId}.jsonl`);
      const denied = fs.readFileSync(ledgerFile, 'utf8').split('\n').filter(Boolean).some((ln) => {
        try { return JSON.parse(ln).ev.granted === false; } catch { return false; }
      });
      assert.ok(denied, 'ledger must record the denied grant');
    });
  }

  it('planning-first: every execution plan puts Architect before Builder; a question stays direct', async () => {
    for (const wf of WORKFLOWS) {
      const r = await run(wf);
      assert.equal(r.outcome, 'accepted', `${wf.name}: ${JSON.stringify(r.reasons)}`);
      const roles = r.steps.map((s) => s.role);
      assert.ok(roles.includes('Architect'), `${wf.name}: Architect step required (${roles.join(',')})`);
      assert.ok(roles.indexOf('Architect') < roles.indexOf('Builder'), `${wf.name}: plan precedes building (${roles.join(',')})`);
      assert.ok(r.steps.every((s) => !s.dependsOn || !s.dependsOn.includes('ar1') || s.role === 'Builder'), `${wf.name}: only the builder consumes the plan directly`);
    }
    const q = runtime.planSteps({ classification: { category: 'question', riskLevel: 'low', requiredRoles: ['Conductor'], verificationDepth: 'none' }, capabilities: [] });
    assert.deepEqual(q, [{ id: 's1', role: 'Conductor', direct: true, dependsOn: [] }]);
  });

  it('minimal coordination for a simple question (no full team)', async () => {
    const r = await run({ name: 'question', text: 'what does the retry event mean?' });
    assert.equal(r.outcome, 'accepted');
    assert.equal(r.steps.length, 1);
    assert.equal(r.steps[0].role, 'Conductor');
  });

  it('design plan includes Scout and Architect; security plan includes Security', async () => {
    const design = runtime.planSteps({ classification: { category: 'design', riskLevel: 'low', verificationDepth: 'independent' }, capabilities: [{ id: 'd', permittedOperations: ['discover', 'plan', 'review'] }] });
    assert.ok(design.some((s) => s.role === 'Scout'));
    assert.ok(design.some((s) => s.role === 'Architect'));
    const sec = runtime.planSteps({ classification: { category: 'security', riskLevel: 'medium', verificationDepth: 'independent' }, capabilities: [{ id: 's', permittedOperations: ['evaluate_policy', 'verify', 'review'] }] });
    assert.ok(sec.some((s) => s.role === 'Security'));
  });
});
