'use strict';
// Finding H - run lifecycle validation (append and replay consistency).
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ledgerModule = require('../src/core/ledger');
const { canonical, sha256 } = require('../src/core/canonical');

const DIR = path.join(__dirname, '..', 'evidence', 'lifecycle-test');
let seq = 0;
const fresh = () => {
  fs.mkdirSync(DIR, { recursive: true });
  return ledgerModule.createLedger({ dir: DIR, runId: `life-${++seq}` });
};

describe('Finding H - run lifecycle contract', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('H1: invalid outcome enumeration is refused', async () => {
    const l = fresh();
    l.append({ type: 'run_created' });
    const r = l.append({ type: 'run_finished', outcome: 'banana' });
    assert.equal(r.ok, false);
    assert.match(r.reason, /invalid run outcome/);
  });

  it('H2: completion before creation is refused', async () => {
    const l = fresh();
    assert.equal(l.append({ type: 'run_finished', outcome: 'accepted' }).ok, false);
  });

  it('H3: completion while a step is running is refused', async () => {
    const l = fresh();
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    const r = l.append({ type: 'run_finished', outcome: 'accepted' });
    assert.equal(r.ok, false);
    assert.match(r.reason, /still running/);
  });

  it('H4: every legal outcome is accepted', async () => {
    for (const outcome of ['accepted', 'rejected', 'blocked', 'failed']) {
      const l = fresh();
      l.append({ type: 'run_created' });
      assert.equal(l.append({ type: 'run_finished', outcome }).ok, true, outcome);
      assert.equal(l.load().state.runOutcome, outcome);
    }
  });

  it('H5: malformed payloads are refused', async () => {
    const l = fresh();
    l.append({ type: 'run_created' });
    assert.equal(l.append({ type: 'run_finished' }).ok, false);
    assert.equal(l.append({ type: 'run_finished', outcome: 42 }).ok, false);
    assert.equal(l.append({ type: 'step_started' }).ok, false, 'step_started without stepId');
  });

  it('H8: adapter_bound records the executing adapter and validates transitions', async () => {
    const early = fresh();
    assert.equal(early.append({ type: 'adapter_bound', adapterId: 'mock', adapterKind: 'synthetic' }).ok, false, 'before run_created');
    const l = fresh();
    l.append({ type: 'run_created' });
    assert.equal(l.append({ type: 'adapter_bound', adapterId: 'mock', adapterKind: 'weird' }).ok, false, 'bad kind');
    assert.equal(l.append({ type: 'adapter_bound', adapterKind: 'synthetic' }).ok, false, 'missing adapterId');
    assert.equal(l.append({ type: 'adapter_bound', adapterId: 'mock', adapterKind: 'synthetic' }).ok, true);
    assert.deepEqual(l.load().state.adapter, { adapterId: 'mock', adapterKind: 'synthetic' });
    l.append({ type: 'run_finished', outcome: 'accepted' });
    assert.equal(l.append({ type: 'adapter_bound', adapterId: 'kilo', adapterKind: 'live' }).ok, false, 'after finish');
  });

  it('H6: post-completion events are refused', async () => {
    const l = fresh();
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    l.append({ type: 'step_succeeded', stepId: 's1' });
    l.append({ type: 'run_finished', outcome: 'accepted' });
    assert.equal(l.append({ type: 'step_started', stepId: 's2' }).ok, false);
    assert.equal(l.append({ type: 'run_finished', outcome: 'rejected' }).ok, false);
    assert.equal(l.markCompleted('k1', { stepId: 's1' }).ok, false);
  });

  it('H7: replay validates the event sequence, not just the hash chain', async () => {
    fs.mkdirSync(DIR, { recursive: true });
    // Build a hash-valid but sequence-invalid ledger: succeeded without started.
    const events = [
      { type: 'run_created' },
      { type: 'step_succeeded', stepId: 's1' }
    ];
    let prev = 'GENESIS';
    const lines = events.map((ev, i) => {
      const seqNo = i + 1;
      const rec = { seq: seqNo, ev, prevHash: prev, eventHash: sha256(canonical({ seq: seqNo, ev, prevHash: prev })) };
      prev = rec.eventHash;
      return JSON.stringify(rec);
    });
    fs.writeFileSync(path.join(DIR, 'crafted.jsonl'), lines.join('\n') + '\n');
    const loaded = ledgerModule.createLedger({ dir: DIR, runId: 'crafted' }).load();
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /invalid event sequence/);
  });

  it('H8: legitimate interrupted-execution recovery remains valid through replay', async () => {
    const l = fresh();
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    l.append({ type: 'step_interrupted', stepId: 's1' });
    assert.equal(l.append({ type: 'step_started', stepId: 's1' }).ok, true);
    assert.equal(l.append({ type: 'step_succeeded', stepId: 's1' }).ok, true);
    assert.equal(l.append({ type: 'run_finished', outcome: 'accepted' }).ok, true);
    const reloaded = ledgerModule.createLedger({ dir: DIR, runId: `life-${seq}` }).load();
    assert.equal(reloaded.ok, true);
  });
});
