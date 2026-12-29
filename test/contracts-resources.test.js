'use strict';
// Cumulative workflow-budget enforcement (independent reproduction, 2026-12-22).
// Prior consumption recorded in the ledger must count against the budget on resume.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ledgerModule = require('../src/core/ledger');
const runtime = require('../src/core/runtime');
const policyEngine = require('../src/core/policy');
const { canonical, sha256 } = require('../src/core/canonical');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'session-state', 'iso', 'resource-test');
const TEXT = 'implement a small parser function';

function preload(runId, events, budgets) {
  const l = ledgerModule.createLedger({ dir: DIR, runId });
  assert.equal(l.append({ type: 'run_created', runId, intentHash: sha256(TEXT), candidateHash: 'candidate-A', policyHash: policyEngine.hashPolicy(basePolicy()), budgetsHash: sha256(canonical(budgets)) }).ok, true);
  for (const ev of events) {
    const r = l.append(ev);
    assert.equal(r.ok, true, `${ev.type}: ${r.reason}`);
  }
}

function interruptedStarts(n) {
  const events = [];
  for (let i = 0; i < n; i++) {
    events.push({ type: 'step_started', stepId: 's1', role: 'Builder', dependsOn: [] });
    events.push({ type: 'step_interrupted', stepId: 's1' });
  }
  return events;
}

describe('cumulative workflow budgets', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('R1: independent reproduction - 3 prior calls against {calls:3} blocks with zero new dispatch', async () => {
    const runId = 'r1-repro';
    const budgets = { calls: 3 };
    preload(runId, interruptedStarts(3), budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked', JSON.stringify(r.reasons));
    assert.equal(adapter.invocations().length, 0, 'no additional execution calls');
  });

  it('R2: partially consumed - 2 prior calls against {calls:3} dispatch exactly one more', async () => {
    const runId = 'r2-partial';
    const budgets = { calls: 3 };
    preload(runId, interruptedStarts(2), budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked');
    assert.equal(adapter.invocations().length, 1);
  });

  it('R3: exact boundary - {calls:1} dispatches exactly one call then stops', async () => {
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId: 'r3-boundary', text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets: { calls: 1 } });
    assert.equal(adapter.invocations().length, 1);
    assert.equal(r.outcome, 'blocked');
  });

  it('R4: step budget is cumulative across resume', async () => {
    const runId = 'r4-steps';
    const budgets = { steps: 3 };
    preload(runId, [
      { type: 'step_started', stepId: 's0' }, { type: 'step_succeeded', stepId: 's0' },
      { type: 'step_started', stepId: 'v0' }, { type: 'step_succeeded', stepId: 'v0' }
    ], budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked');
    assert.equal(adapter.invocations().length, 1, 'only the remaining step may execute');
  });

  it('R5: legitimate execution with sufficient budget still completes', async () => {
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId: 'r5-legit', text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets: { calls: 10, steps: 10 } });
    assert.equal(r.outcome, 'accepted');
  });

  it('R6: deadline is cumulative and fails closed when prior consumption is unrecorded', async () => {
    const runId = 'r6-deadline';
    const budgets = { deadlineMs: 1000 };
    preload(runId, [{ type: 'step_started', stepId: 's1', role: 'Builder', dependsOn: [] }, { type: 'step_interrupted', stepId: 's1' }], budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /cannot establish/.test(x)), JSON.stringify(r.reasons));
    assert.equal(adapter.invocations().length, 0);
  });

  it('R7: recorded prior consumption counts against the deadline', async () => {
    const runId = 'r7-deadline-recorded';
    const budgets = { deadlineMs: 500 };
    preload(runId, [{ type: 'step_started', stepId: 's1', role: 'Builder', dependsOn: [] }, { type: 'step_interrupted', stepId: 's1', consumptionMs: 500 }], budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked');
    assert.equal(adapter.invocations().length, 0);
  });

  it('R8: a dangling step_started (crashed dispatch) fails closed on deadline', async () => {
    const runId = 'r8-dangling';
    const budgets = { deadlineMs: 1000 };
    preload(runId, [{ type: 'step_started', stepId: 'aux1', role: 'Builder', dependsOn: [] }], budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /cannot establish/.test(x)), JSON.stringify(r.reasons));
    assert.equal(adapter.invocations().length, 0);
  });

  it('R9: invalid recorded consumption (negative) fails closed instead of crediting budget', async () => {
    const runId = 'r9-negative';
    const budgets = { deadlineMs: 1000 };
    preload(runId, [{ type: 'step_started', stepId: 'aux1', role: 'Builder', dependsOn: [] }, { type: 'step_interrupted', stepId: 'aux1', consumptionMs: -100000 }], budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked');
    assert.equal(adapter.invocations().length, 0);
  });

  it('R10: multiple terminal events for one step fail closed (cross-session segments not distinguishable)', async () => {
    const runId = 'r10-doublecount';
    const budgets = { deadlineMs: 1000 };
    preload(runId, [
      { type: 'step_started', stepId: 'aux1', role: 'Builder', dependsOn: [] },
      { type: 'step_interrupted', stepId: 'aux1', consumptionMs: 400 },
      { type: 'step_started', stepId: 'aux1', role: 'Builder', dependsOn: [] },
      { type: 'step_succeeded', stepId: 'aux1', consumptionMs: 800 }
    ], budgets);
    const adapter = createMockAdapter({});
    const r = await runtime.runWorkflow({ runId, text: TEXT, policy: basePolicy(), ledgerDir: DIR, adapterFactory: () => adapter, budgets });
    assert.equal(r.outcome, 'blocked', JSON.stringify(r.reasons));
  });
});
