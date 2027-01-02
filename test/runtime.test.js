'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const policy = require('../src/core/policy');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, '..', 'session-state', 'iso', 'runtime-test');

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
const RUN = (overrides) => ({
  runId: `run-${++runSeq}`,
  text: overrides?.text ?? 'implement a small parser function',
  policy: BASE_POLICY,
  ledgerDir: DIR,
  adapterFactory: () => createMockAdapter({ scenarioMap: overrides?.scenarioMap || {} }),
  candidateHash: 'candidate-A',
  budgets: { maxAttempts: 2, maxCorrections: 2, ...(overrides?.budgets || {}) }
});

describe('orchestration runtime', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('direct execution: simple question runs a minimal workflow and records metrics', async () => {
    const r = await runtime.runWorkflow(RUN({ text: 'what does the retry event mean?' }));
    assert.equal(r.outcome, 'accepted');
    assert.ok(r.steps.length >= 1);
    assert.ok(r.metrics.roleAssignments >= 1);
    assert.ok(r.metrics.simulatedExecutionCalls >= 1);
    assert.ok(r.metrics.durationMs >= 0);
  });

  it('sequential dependency execution: verifier step depends on builder step', async () => {
    const r = await runtime.runWorkflow(RUN());
    const verifier = r.steps.find((s) => s.role === 'Verifier');
    const builder = r.steps.find((s) => s.role === 'Builder');
    assert.ok(builder && verifier);
    assert.ok(verifier.dependsOn.includes(builder.id));
    assert.ok(r.waves.length >= 2);
  });

  it('permission denial blocks the run (policy enforcement inside adapter path)', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { s1: 'permission_denial' } }));
    assert.equal(r.outcome, 'blocked');
  });

  it('recoverable failure is retried and can succeed; attempts are recorded', async () => {
    const adapterState = { builderCalls: 0 };
    const rf = () => {
      const inner = createMockAdapter({ scenarioMap: { s1: 'recoverable_failure' } });
      return {
        id: 'mock-flaky',
        execute: (req) => {
          // Planning-first: the Architect dispatches before the Builder, so
          // the flaky failure is keyed to the first Builder dispatch, the
          // step whose retry this test exercises.
          if (req.identity.roleId === 'Builder') {
            adapterState.builderCalls += 1;
            return adapterState.builderCalls === 1 ? inner.execute(req) : createMockAdapter({ scenarioMap: {} }).execute(req);
          }
          return createMockAdapter({ scenarioMap: {} }).execute(req);
        },
        invocations: () => inner.invocations()
      };
    };
    const r = await runtime.runWorkflow({ ...RUN(), adapterFactory: rf });
    assert.equal(r.outcome, 'accepted');
    assert.ok(r.metrics.recoveryAttempts >= 1);
  });

  it('unrecoverable failure terminates the run as failed', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { s1: 'unrecoverable_failure' } }));
    assert.equal(r.outcome, 'failed');
  });

  it('reviewer rejection triggers bounded corrective execution', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { r1: 'reviewer_rejection' } }));
    assert.equal(r.outcome, 'accepted', 'correction attempt should be accepted');
    assert.equal(r.metrics.correctionAttempts, 1, 'exactly one correction');
  });

  it('reviewer rejection with corrections exhausted ends rejected', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection', r3: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } }));
    assert.equal(r.outcome, 'rejected');
  });

  it('invalid evidence prevents acceptance', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { s1: 'invalid_evidence' }, budgets: { maxCorrections: 0 } }));
    assert.notEqual(r.outcome, 'accepted');
  });

  it('missing evidence prevents acceptance', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { s1: 'missing_evidence' }, budgets: { maxCorrections: 0 } }));
    assert.notEqual(r.outcome, 'accepted');
  });

  it('duplicate execution is prevented by idempotency keys', async () => {
    const run = RUN();
    await runtime.runWorkflow(run);
    const adapter2 = createMockAdapter({ scenarioMap: {} });
    const r2 = await runtime.runWorkflow({ ...run, adapterFactory: () => adapter2 });
    assert.equal(r2.metrics.duplicateExecutionsPrevented >= 1, true);
  });

  it('destructive intent is rejected before any execution', async () => {
    const r = await runtime.runWorkflow(RUN({ text: 'rm -rf the project directory' }));
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
  });

  it('interrupted execution is recovered from the ledger', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { s1: 'interrupted_execution' } }));
    assert.equal(r.outcome, 'failed', 'persistent interruption exhausts bounded attempts');
    assert.ok(r.metrics.recoveryAttempts >= 1);
  });

  it('resource exhaustion blocks without overrun', async () => {
    const r = await runtime.runWorkflow(RUN({ scenarioMap: { s1: 'resource_exhaustion' } }));
    assert.equal(r.outcome, 'blocked');
  });

  it('ledger persists the full run and is verifiable after completion', async () => {
    const run = RUN();
    const r = await runtime.runWorkflow(run);
    const file = path.join(DIR, `${run.runId}.jsonl`);
    assert.ok(fs.existsSync(file));
    const ledger = require('../src/core/ledger').createLedger({ dir: DIR, runId: run.runId });
    const loaded = ledger.load();
    assert.equal(loaded.ok, true);
    assert.ok(loaded.events.length >= 3);
    assert.equal(r.outcome, 'accepted');
  });
});
