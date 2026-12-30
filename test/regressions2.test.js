'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ledgerModule = require('../src/core/ledger');
const policy = require('../src/core/policy');
const intent = require('../src/core/intent');
const capability = require('../src/core/capability');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'evidence', 'regression2-test');
let seq = 0;
const nextRunId = () => `reg2-${++seq}`;

const run = async (overrides = {}) => await runtime.runWorkflow({
  runId: overrides.runId || nextRunId(),
  text: overrides.text || 'implement a small parser function',
  policy: overrides.policy || basePolicy(),
  ledgerDir: DIR,
  adapterFactory: () => createMockAdapter({ scenarioMap: overrides.scenarioMap || {} }),
  budgets: overrides.budgets || {}
});

describe('code review findings - regressions (round 2)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('H1: policies differing only in nested authority hash differently', async () => {
    const a = basePolicy();
    const b = JSON.parse(JSON.stringify(basePolicy()));
    b.roleAuthority.Builder = [...b.roleAuthority.Builder, 'accept'];
    assert.notEqual(policy.hashPolicy(a), policy.hashPolicy(b));
  });

  it('step_authorized never clobbers a terminal step status (guard-bypass bug)', async () => {
    const l = ledgerModule.createLedger({ dir: DIR, runId: 'clobber' });
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 'r1' });
    l.append({ type: 'step_rejected', stepId: 'r1' });
    l.append({ type: 'step_authorized', stepId: 'r1', granted: true });
    const fresh = ledgerModule.createLedger({ dir: DIR, runId: 'clobber' });
    assert.equal(fresh.stepStatus('r1'), 'rejected');
    assert.equal(fresh.append({ type: 'step_started', stepId: 'r1' }).ok, false);
  });

  it('M2: a ledger whose primary file vanished (crash window) is recovered from .bak', async () => {
    const l = ledgerModule.createLedger({ dir: DIR, runId: 'crash' });
    l.append({ type: 'run_created' });
    const file = path.join(DIR, 'crash.jsonl');
    fs.renameSync(file, file + '.bak');
    const reloaded = ledgerModule.createLedger({ dir: DIR, runId: 'crash' }).load();
    assert.equal(reloaded.ok, true);
    assert.equal(reloaded.events.length, 1);
  });

  it('M3: truncation of the ledger is detected via the head checkpoint', async () => {
    const l = ledgerModule.createLedger({ dir: DIR, runId: 'trunc' });
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    const file = path.join(DIR, 'trunc.jsonl');
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    fs.writeFileSync(file, lines[0] + '\n');
    const loaded = ledgerModule.createLedger({ dir: DIR, runId: 'trunc' }).load();
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /truncat/i);
  });

  it('M4: whole-word risk matching has no substring false positives', async () => {
    assert.equal(intent.classifyIntent({ text: 'implement a parser and commit the change' }).rejectReason, undefined);
    assert.ok(!intent.classifyIntent({ text: 'improve delivery speed' }).riskSignals.includes('production'));
    assert.ok(intent.classifyIntent({ text: 'hit production with credentials' }).riskSignals.includes('production'));
  });

  it('M5: the capability registry cannot be mutated through returned copies', async () => {
    const copy = capability.listCapabilities();
    copy[0].requiredRoles.push('MUTATED');
    const after = capability.listCapabilities().find((c) => c.id === copy[0].id);
    assert.ok(!after.requiredRoles.includes('MUTATED'));
  });

  it('M6: incorrect_implementation is a real negative control (rejected)', async () => {
    const r = await run({ scenarioMap: { s1: 'incorrect_implementation', s2: 'incorrect_implementation', s3: 'incorrect_implementation' } });
    assert.equal(r.outcome, 'rejected');
  });

  it('M7: high-risk intent adds a Security step to the plan', async () => {
    const plan = runtime.planSteps({ classification: { category: 'implementation', riskLevel: 'high', verificationDepth: 'structural' }, capabilities: [] });
    assert.ok(plan.some((s) => s.role === 'Security'));
    const low = runtime.planSteps({ classification: { category: 'implementation', riskLevel: 'low', verificationDepth: 'structural' }, capabilities: [] });
    assert.ok(!low.some((s) => s.role === 'Security'));
  });

  it('ORC-020: the absolute deadline bounds retries as well as the first call', async () => {
    // Planning-first: the Architect dispatch (10ms) precedes the builder.
    // deadlineMs 25 admits the plan + first builder attempt (recoverable,
    // retry counted), then the retry crosses the deadline and blocks:
    // 3 calls total, exactly 1 recovery attempt.
    const r = await run({ scenarioMap: { s1: 'recoverable_failure' }, budgets: { maxAttempts: 3, deadlineMs: 25 } });
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 3);
    assert.equal(r.metrics.recoveryAttempts, 1);
  });

  it('M1: partial replay keeps the recorded outcome and rehydrates evidence', async () => {
    const runId = 'reg2-m1';
    const first = await run({ runId, scenarioMap: { v1: 'interrupted_execution' } });
    assert.equal(first.outcome, 'failed');
    const replay = await run({ runId, scenarioMap: { v1: 'interrupted_execution' } });
    assert.equal(replay.outcome, 'failed');
    assert.ok(replay.metrics.duplicateExecutionsPrevented >= 1);
  });

  it('evidence identity check rejects artifacts from identities that never ran', async () => {
    const r = await run({ scenarioMap: { s1: 'spoofed_identity', s2: 'spoofed_identity', s3: 'spoofed_identity' } });
    assert.equal(r.outcome, 'rejected');
  });

  it('N1: design intent completes legitimately (capability contract enforced, not bypassed)', async () => {
    const r = await run({ text: 'design a premium landing page direction' });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    assert.ok(r.metrics.simulatedExecutionCalls >= 3);
    assert.ok(!r.reasons.some((x) => /capability contract violation/.test(x)));
  });

  it('N2: a lagging head checkpoint is tolerated; truncation below it is not', async () => {
    const l = ledgerModule.createLedger({ dir: DIR, runId: 'lag' });
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    const file = path.join(DIR, 'lag.jsonl');
    const first = JSON.parse(fs.readFileSync(file, 'utf8').split('\n')[0]);
    fs.writeFileSync(path.join(DIR, 'lag.jsonl.head'), JSON.stringify({ seq: first.seq, eventHash: first.eventHash }));
    assert.equal(ledgerModule.createLedger({ dir: DIR, runId: 'lag' }).load().ok, true, 'lagging head tolerated');
    fs.writeFileSync(file, JSON.stringify(first) + '\n');
    fs.writeFileSync(path.join(DIR, 'lag.jsonl.head'), JSON.stringify({ seq: 2, eventHash: first.eventHash }));
    assert.equal(ledgerModule.createLedger({ dir: DIR, runId: 'lag' }).load().ok, false, 'truncation below checkpoint rejected');
  });

  it('N4: a stranded head backup is recovered', async () => {
    const l = ledgerModule.createLedger({ dir: DIR, runId: 'headbak' });
    l.append({ type: 'run_created' });
    const hp = path.join(DIR, 'headbak.jsonl.head');
    fs.renameSync(hp, hp + '.bak');
    assert.equal(ledgerModule.createLedger({ dir: DIR, runId: 'headbak' }).load().ok, true);
  });
});
