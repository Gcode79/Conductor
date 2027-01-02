'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ledgerModule = require('../src/core/ledger');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'session-state', 'iso', 'regression-test');

let runSeq = 0;
const run = async (overrides = {}) => await runtime.runWorkflow({
  runId: overrides.runId || `reg-${++runSeq}`,
  text: 'implement a small parser function',
  policy: basePolicy(),
  ledgerDir: DIR,
  adapterFactory: () => createMockAdapter({ scenarioMap: overrides.scenarioMap || {} }),
  budgets: overrides.budgets || {}
});

describe('security review findings - regressions', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('H1: reviewer rejection is persisted as step_rejected (not masked by step_succeeded)', async () => {
    const runId = 'reg-h1';
    const r = await run({ runId, scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } });
    assert.equal(r.outcome, 'rejected');
    const events = fs.readFileSync(path.join(DIR, `${runId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).ev);
    assert.ok(events.some((e) => e.type === 'step_rejected'), 'ledger must record the rejection');
    // The rejected reviewer step must NOT also be recorded as succeeded.
    const rejectedIds = events.filter((e) => e.type === 'step_rejected').map((e) => e.stepId);
    for (const id of rejectedIds) {
      assert.ok(!events.some((e) => e.type === 'step_succeeded' && e.stepId === id), `${id} recorded both succeeded and rejected`);
    }
  });

  it('H2: replay of a rejected run returns the recorded outcome, never automatic acceptance', async () => {
    const runId = 'reg-h2';
    const first = await run({ runId, scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection', r3: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } });
    assert.equal(first.outcome, 'rejected');
    const replay = await run({ runId, scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection', r3: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } });
    assert.equal(replay.outcome, 'rejected', 'replay must not accept a rejected run');
    assert.ok(replay.metrics.duplicateExecutionsPrevented >= 1);
  });

  it('H2b: replay of an accepted run returns accepted from the ledger record', async () => {
    const runId = 'reg-h2b';
    assert.equal(((await run({ runId }))).outcome, 'accepted');
    const replay = await run({ runId });
    assert.equal(replay.outcome, 'accepted');
  });

  it('M1: reviewer result without an explicit verdict fails closed (rejected)', async () => {
    const r = await run({ scenarioMap: { r1: 'reviewer_silent', r2: 'reviewer_silent', r3: 'reviewer_silent' } });
    assert.equal(r.outcome, 'rejected');
  });

  it('M3: runId with path traversal is rejected by the ledger', async () => {
    assert.throws(() => ledgerModule.createLedger({ dir: DIR, runId: '..\\..\\evil' }), /invalid runId/);
    assert.throws(() => ledgerModule.createLedger({ dir: DIR, runId: 'a/b' }), /invalid runId/);
    assert.ok(ledgerModule.createLedger({ dir: DIR, runId: 'ok-run_1' }));
  });

  it('M2: a non-immutable policy is refused before execution', async () => {
    const policy = { ...basePolicy(), immutable: false };
    const r = await runtime.runWorkflow({ runId: 'reg-m2', text: 'implement a small parser function', policy, ledgerDir: DIR, adapterFactory: () => createMockAdapter({}) });
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
  });

  it('M6: the policy hash is bound into the ledger run record', async () => {
    const runId = 'reg-m6';
    await run({ runId });
    const first = JSON.parse(fs.readFileSync(path.join(DIR, `${runId}.jsonl`), 'utf8').split('\n')[0]);
    assert.match(first.ev.policyHash, /^[a-f0-9]{64}$/);
    assert.equal(first.ev.intent, undefined, 'raw task text must not be persisted');
    assert.match(first.ev.intentHash, /^[a-f0-9]{64}$/);
  });
});
