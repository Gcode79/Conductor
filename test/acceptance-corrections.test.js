'use strict';
// Independent-acceptance corrections (2026-12-22): Findings A and B.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ledgerModule = require('../src/core/ledger');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const DIR = path.join(__dirname, '..', 'session-state', 'iso', 'acceptance-test');

describe('Finding A - stale candidate acceptance', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  const cfg = (over = {}) => ({
    runId: 'ident-run',
    text: over.text || 'implement a small parser function',
    policy: over.policy || basePolicy(),
    ledgerDir: DIR,
    adapterFactory: () => createMockAdapter({}),
    candidateHash: over.candidateHash || 'candidate-A',
    budgets: over.budgets || {}
  });

  it('baseline: accepted with candidate-A', async () => {
    assert.equal((await runtime.runWorkflow(cfg())).outcome, 'accepted');
  });

  it('V10: ledger stamps the adapter binding (mock adapter = synthetic kind)', async () => {
    assert.equal((await runtime.runWorkflow(cfg())).outcome, 'accepted');
    const loaded = ledgerModule.createLedger({ dir: DIR, runId: 'ident-run' }).load();
    const bound = loaded.events.map((r) => r.ev).filter((e) => e.type === 'adapter_bound');
    assert.equal(bound.length, 1);
    assert.equal(bound[0].adapterId, 'mock');
    assert.equal(bound[0].adapterKind, 'synthetic');
    assert.deepEqual(loaded.state.adapter, { adapterId: 'mock', adapterKind: 'synthetic' });
  });

  it('A1: same runId with candidate-B is blocked with zero execution calls', async () => {
    await runtime.runWorkflow(cfg());
    const r = await runtime.runWorkflow(cfg({ candidateHash: 'candidate-B' }));
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
    assert.ok(r.reasons.some((x) => /identity mismatch/.test(x)));
  });

  it('A2: same runId with a different policy is blocked', async () => {
    await runtime.runWorkflow(cfg());
    const widened = basePolicy();
    widened.roleAuthority.Builder = [...widened.roleAuthority.Builder, 'accept'];
    const r = await runtime.runWorkflow(cfg({ policy: widened }));
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
  });

  it('A3: same runId with a different intent is blocked', async () => {
    await runtime.runWorkflow(cfg());
    const r = await runtime.runWorkflow(cfg({ text: 'design a premium landing page direction' }));
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
  });

  it('A4: same runId with different budgets is blocked', async () => {
    await runtime.runWorkflow(cfg());
    const r = await runtime.runWorkflow(cfg({ budgets: { maxCorrections: 5 } }));
    assert.equal(r.outcome, 'blocked');
    assert.equal(r.metrics.simulatedExecutionCalls, 0);
  });

  it('A5: identical-input replay remains legitimate', async () => {
    await runtime.runWorkflow(cfg());
    const r = await runtime.runWorkflow(cfg());
    assert.equal(r.outcome, 'accepted');
    assert.ok(r.metrics.duplicateExecutionsPrevented >= 1);
  });
});

describe('Finding B - terminal-state transition bypass', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  const fresh = (runId) => ledgerModule.createLedger({ dir: DIR, runId });
  const TERMINALS = ['succeeded', 'rejected', 'blocked', 'failed', 'budget_exceeded'];
  const REVERSALS = ['step_requeued', 'step_started', 'step_succeeded', 'step_rejected', 'step_failed', 'step_interrupted', 'step_budget_exceeded'];

  it('B1: no terminal state can be reversed by any event (exhaustive matrix)', async () => {
    for (const terminal of TERMINALS) {
      for (const reversal of REVERSALS) {
        const l = fresh(`mx-${terminal}-${reversal}`);
        l.append({ type: 'run_created' });
        assert.equal(l.append({ type: 'step_started', stepId: 's1' }).ok, true);
        assert.equal(l.append({ type: `step_${terminal}`, stepId: 's1' }).ok, true, terminal);
        const r = l.append({ type: reversal, stepId: 's1' });
        assert.equal(r.ok, false, `${terminal} reversed by ${reversal}`);
      }
    }
  });

  it('B2: the exact reported bypass sequence is refused at requeue', async () => {
    const l = fresh('bypass');
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    l.append({ type: 'step_rejected', stepId: 's1' });
    assert.equal(l.append({ type: 'step_requeued', stepId: 's1' }).ok, false);
    assert.equal(l.append({ type: 'step_started', stepId: 's1' }).ok, false);
    assert.equal(l.append({ type: 'step_succeeded', stepId: 's1' }).ok, false);
    assert.equal(l.stepStatus('s1'), 'rejected');
  });

  it('B3: legitimate interrupted-execution recovery still works', async () => {
    const l = fresh('recovery');
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    l.append({ type: 'step_interrupted', stepId: 's1' });
    assert.equal(l.append({ type: 'step_started', stepId: 's1' }).ok, true);
    assert.equal(l.append({ type: 'step_succeeded', stepId: 's1' }).ok, true);
    assert.equal(l.stepStatus('s1'), 'succeeded');
  });

  it('B3b: running step can be requeued then restarted', async () => {
    const l = fresh('requeue');
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    assert.equal(l.append({ type: 'step_requeued', stepId: 's1' }).ok, true);
    assert.equal(l.stepStatus('s1'), 'pending');
    assert.equal(l.append({ type: 'step_started', stepId: 's1' }).ok, true);
  });

  it('B4: duplicate step_started while running is refused', async () => {
    const l = fresh('dup-start');
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    assert.equal(l.append({ type: 'step_started', stepId: 's1' }).ok, false);
  });

  it('B5: unknown events are refused', async () => {
    const l = fresh('unknown');
    assert.equal(l.append({ type: 'step_teleported', stepId: 's1' }).ok, false);
    assert.equal(l.append({ type: 'not_an_event' }).ok, false);
  });

  it('B6: duplicate run_finished is refused', async () => {
    const l = fresh('finish-twice');
    l.append({ type: 'run_created' });
    assert.equal(l.append({ type: 'run_finished', outcome: 'accepted' }).ok, true);
    assert.equal(l.append({ type: 'run_finished', outcome: 'rejected' }).ok, false);
    assert.equal(l.load().state.runOutcome, 'accepted');
  });

  it('B7: completion markers require a succeeded step', async () => {
    const l = fresh('marker-guard');
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    assert.equal(l.markCompleted('k1', { stepId: 's1' }).ok, false, 'running step cannot be marked complete');
    l.append({ type: 'step_rejected', stepId: 's1' });
    assert.equal(l.markCompleted('k1', { stepId: 's1' }).ok, false, 'rejected step cannot be marked complete');
    const l2 = fresh('marker-ok');
    l2.append({ type: 'run_created' });
    l2.append({ type: 'step_started', stepId: 's1' });
    l2.append({ type: 'step_succeeded', stepId: 's1' });
    assert.equal(l2.markCompleted('k1', { stepId: 's1' }).ok, true);
  });
});

describe('Final-review NEW findings', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  const baseRun = (over = {}) => ({
    runId: over.runId || 'new-run',
    text: over.text || 'implement a small parser function',
    policy: over.policy || basePolicy(),
    ledgerDir: DIR,
    adapterFactory: over.adapterFactory || (() => createMockAdapter({})),
    candidateHash: over.candidateHash || 'candidate-A',
    budgets: over.budgets || {}
  });

  it('NEW-2: replay after a recorded terminal outcome never dispatches', async () => {
    const first = { ...baseRun({ runId: 'new2' }), adapterFactory: () => createMockAdapter({ scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection', r3: 'reviewer_rejection' } }), budgets: { maxCorrections: 1 } };
    assert.equal((await runtime.runWorkflow(first)).outcome, 'rejected');
    const adapter = createMockAdapter({});
    const replay = await runtime.runWorkflow({ ...first, adapterFactory: () => adapter });
    assert.equal(replay.outcome, 'rejected');
    assert.equal(adapter.invocations().length, 0, 'no dispatch after recorded outcome');
  });

  it('NEW-4: orphan ledger without run_created is refused', async () => {
    fs.mkdirSync(DIR, { recursive: true });
    const { canonical, sha256 } = require('../src/core/canonical');
    const ev = { type: 'run_finished', outcome: 'accepted' };
    const rec = { seq: 1, ev, prevHash: 'GENESIS' };
    rec.eventHash = sha256(canonical({ seq: rec.seq, ev: rec.ev, prevHash: rec.prevHash }));
    fs.writeFileSync(path.join(DIR, 'orphan.jsonl'), JSON.stringify(rec) + '\n');
    const r = await runtime.runWorkflow(baseRun({ runId: 'orphan' }));
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /orphan ledger/.test(x)));
  });

  it('NEW-4b: a copied ledger under another runId is refused (runId is bound)', async () => {
    await runtime.runWorkflow(baseRun({ runId: 'original' }));
    fs.copyFileSync(path.join(DIR, 'original.jsonl'), path.join(DIR, 'copy.jsonl'));
    fs.copyFileSync(path.join(DIR, 'original.jsonl.head'), path.join(DIR, 'copy.jsonl.head'));
    const r = await runtime.runWorkflow(baseRun({ runId: 'copy' }));
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /runId/.test(x)));
  });

  it('NEW-6: a step left running by a dead process is recovered and the run resumes', async () => {
    const { canonical, sha256 } = require('../src/core/canonical');
    const policyEngine = require('../src/core/policy');
    const text = 'implement a small parser function';
    const l = ledgerModule.createLedger({ dir: DIR, runId: 'crash-resume' });
    l.append({ type: 'run_created', runId: 'crash-resume', intentHash: sha256(text), candidateHash: 'candidate-A', policyHash: policyEngine.hashPolicy(basePolicy()), budgetsHash: sha256(canonical({})) });
    l.append({ type: 'step_started', stepId: 's1', role: 'Builder', dependsOn: [] });
    const r = await runtime.runWorkflow(baseRun({ runId: 'crash-resume' }));
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
    assert.equal(ledgerModule.createLedger({ dir: DIR, runId: 'crash-resume' }).stepStatus('s1'), 'succeeded');
  });

  it('NEW-9: a legitimate run with a non-default candidate is accepted', async () => {
    const r = await runtime.runWorkflow(baseRun({ runId: 'new9', candidateHash: 'candidate-Z' }));
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
  });

  it('NEW-5: a claim whose artifact has a different claimType is rejected', async () => {
    const evidenceEngine = require('../src/core/evidence');
    const v = evidenceEngine.validateEvidence({
      candidateHash: 'candidate-A',
      contract: { requiredClaims: [{ claimType: 'artifact_produced', minEvidence: 1 }] },
      claims: [{ id: 'c1', claimType: 'artifact_produced', claimKey: 'key-x', evidenceIds: ['a1'] }],
      artifacts: [{ id: 'a1', claimType: 'test_executed', claimKey: 'key-x', kind: 'content', content: 'x', contentHash: evidenceEngine.sha256('x'), producedByIdentityHash: 'builder-identity-1', candidateHash: 'candidate-A' }],
      trustedIdentities: ['builder-identity-1']
    });
    assert.equal(v.accepted, false);
    assert.ok(v.reasons.some((x) => /claim type mismatch/.test(x.reason)));
  });
});
