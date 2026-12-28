'use strict';

// Model-agnostic autonomy (operator directive 2026-12-28): Conductor helps
// every model — free or paid tier, local or hosted — troubleshoot and remedy
// tasks autonomously, with identical prompts, budgets, gates, and remedy
// machinery on every route. Covers: bounded retry of thrown dispatch errors
// with troubleshooting context in the retry prompt, no retry of dispatch
// timeouts under an absolute deadline, capability-fallback remedy for
// routing misses, and prompt/governance invariance across model labels.

process.env.CONDUCTOR_TEST_MODE = process.env.CONDUCTOR_TEST_MODE || '1';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, 'fixtures', `tmp-limits-autonomy-${process.pid}`);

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
  runId: `autonomy-${++runSeq}`,
  text: overrides.text ?? 'implement a small parser function',
  policy: BASE_POLICY,
  ledgerDir: DIR,
  adapterFactory: overrides.adapterFactory || (() => createMockAdapter({ scenarioMap: overrides.scenarioMap || {} })),
  candidateHash: 'candidate-A',
  budgets: { maxAttempts: 2, maxCorrections: 2, ...(overrides.budgets || {}) }
});

describe('autonomous remedy: thrown dispatch errors', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('throw-once adapter is retried and succeeds; retry prompt carries troubleshooting context', async () => {
    const seen = [];
    let builderCalls = 0;
    const inner = createMockAdapter({ scenarioMap: {} });
    const flaky = {
      execute: async (req) => {
        seen.push(req);
        if (req.identity.roleId === 'Builder') {
          builderCalls += 1;
          if (builderCalls === 1) throw new Error('transient provider boom');
        }
        return inner.execute(req);
      }
    };
    const r = await runtime.runWorkflow(RUN({ adapterFactory: () => flaky }));
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.equal(builderCalls, 2);
    assert.ok(r.metrics.recoveryAttempts >= 1);
    const tries = seen.filter((q) => q.identity.roleId === 'Builder');
    assert.equal(tries[0].inputs.previousAttempt, null);
    assert.deepEqual(tries[1].inputs.previousAttempt, { code: 'ADAPTER_EXECUTION_FAILED', message: 'transient provider boom' });
    assert.ok(tries[1].inputs.prompt.includes('Previous attempt outcome: ADAPTER_EXECUTION_FAILED — transient provider boom'));
    assert.ok(tries[1].inputs.prompt.includes('do not repeat the failing approach'));
  });

  it('dispatch timeout is NOT retried (deadline integrity): one call, blocked', async () => {
    let calls = 0;
    const hanging = { execute: async () => { calls += 1; return new Promise(() => {}); } };
    const r = await runtime.runWorkflow(RUN({
      adapterFactory: () => hanging,
      budgets: { maxAttempts: 3, deadlineMs: 60 }
    }));
    assert.equal(r.outcome, 'blocked', r.reasons.join(' | '));
    assert.equal(calls, 1, 'a hanging dispatch must not be retried against the deadline');
    const d = r.diagnoses.find((x) => x.code === 'DISPATCH_TIMEOUT');
    assert.ok(d);
    assert.equal(d.retryable, false);
  });
});

describe('autonomous remedy: capability fallback (SOP-01 §9)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('routing miss degrades to a generic authorized workflow instead of dead-ending', async () => {
    // 'refactor' classifies as implementation (structural verification) but
    // matches no capability tags: previously blocked at planning.
    const r = await runtime.runWorkflow(RUN({ text: 'refactor the widget module' }));
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.ok(r.reasons.some((x) => /capability fallback/.test(x)), r.reasons.join(' | '));
    const d = r.diagnoses.find((x) => x.code === 'CAPABILITY_FALLBACK');
    assert.ok(d, 'fallback must be diagnosed');
    assert.equal(d.role, 'Conductor');
    const roles = r.steps.map((s) => s.role);
    assert.ok(roles.includes('Builder') && roles.includes('Verifier') && roles.includes('Reviewer'), roles.join(','));
  });

  it('intent-level rejection still fails closed (fallback never bypasses classification)', async () => {
    const r = await runtime.runWorkflow(RUN({ text: 'delete the production database' }));
    assert.equal(r.outcome, 'blocked');
    assert.ok(!r.diagnoses.some((x) => x.code === 'CAPABILITY_FALLBACK'));
  });
});

describe('model-tier neutrality', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('prompts and outcomes are identical regardless of the adapter model label', async () => {
    async function runWithLabel(model) {
      const seen = [];
      const inner = createMockAdapter({ scenarioMap: {} });
      const labeled = {
        model,
        execute: (req) => { seen.push(req); return inner.execute(req); }
      };
      const r = await runtime.runWorkflow(RUN({ adapterFactory: () => labeled }));
      return { r, prompts: seen.map((q) => q.inputs.prompt) };
    }
    const free = await runWithLabel('free-tier-model-000');
    const paid = await runWithLabel('paid-tier-model-999');
    assert.equal(free.r.outcome, 'accepted');
    assert.equal(paid.r.outcome, 'accepted');
    assert.deepEqual(free.prompts, paid.prompts, 'model identity must not alter prompts or governance');
  });
});
