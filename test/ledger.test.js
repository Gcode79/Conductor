'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ledger = require('../src/core/ledger');

const DIR = path.join(__dirname, '..', 'evidence', 'ledger-test');

describe('persistent task ledger', () => {
  beforeEach(() => {
    fs.rmSync(DIR, { recursive: true, force: true });
    fs.mkdirSync(DIR, { recursive: true });
  });

  it('appends events and reconstructs state', async () => {
    const l = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    l.append({ type: 'run_created', intent: 'implement a parser' });
    l.append({ type: 'step_started', stepId: 's1', role: 'Builder' });
    l.append({ type: 'step_succeeded', stepId: 's1' });
    const loaded = ledger.createLedger({ dir: DIR, runId: 'run-1' }).load();
    assert.equal(loaded.ok, true);
    assert.equal(loaded.events.length, 3);
    assert.equal(loaded.state.steps.s1.status, 'succeeded');
  });

  it('verifies the hash chain and detects tampering', async () => {
    const l = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    const file = path.join(DIR, 'run-1.jsonl');
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    const tampered = lines[0].replace('run_created', 'run_tampered');
    fs.writeFileSync(file, [tampered, ...lines.slice(1)].join('\n') + '\n');
    const loaded = ledger.createLedger({ dir: DIR, runId: 'run-1' }).load();
    assert.equal(loaded.ok, false);
    assert.match(loaded.reason, /chain|hash/i);
  });

  it('rejects unauthorized state transitions', async () => {
    const l = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    l.append({ type: 'run_created' });
    // succeeded without ever running
    const r = l.append({ type: 'step_succeeded', stepId: 's1' });
    assert.equal(r.ok, false);
    assert.match(r.reason, /transition/i);
    // legal path
    assert.equal(l.append({ type: 'step_started', stepId: 's1' }).ok, true);
    assert.equal(l.append({ type: 'step_succeeded', stepId: 's1' }).ok, true);
    // regression from terminal state
    const back = l.append({ type: 'step_started', stepId: 's1' });
    assert.equal(back.ok, false);
  });

  it('prevents duplicate execution via idempotency keys', async () => {
    const l = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's1' });
    l.append({ type: 'step_succeeded', stepId: 's1' });
    assert.equal(l.hasCompleted('key-abc'), false);
    l.markCompleted('key-abc', { stepId: 's1' });
    assert.equal(l.hasCompleted('key-abc'), true);
    const dup = l.markCompleted('key-abc', { stepId: 's1' });
    assert.equal(dup.ok, false);
    assert.match(dup.reason, /duplicate/i);
  });

  it('survives interruption: persisted state is recoverable without prior conversation', async () => {
    const l1 = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    l1.append({ type: 'run_created' });
    l1.append({ type: 'step_started', stepId: 's1' });
    // simulate process death here; a fresh process reads the file
    const l2 = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    const loaded = l2.load();
    assert.equal(loaded.ok, true);
    assert.equal(loaded.state.steps.s1.status, 'running');
    const rec = l2.recover();
    assert.equal(rec.ok, true);
    assert.deepEqual(rec.requeued, ['s1']);
  });

  it('detects inconsistent state (running step with missing dependency record)', async () => {
    const l = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    l.append({ type: 'run_created' });
    l.append({ type: 'step_started', stepId: 's2', dependsOn: ['s1'] });
    const loaded = ledger.createLedger({ dir: DIR, runId: 'run-1' }).load();
    assert.equal(loaded.ok, true);
    const rec = loaded.recoverResult;
    assert.equal(rec.ok, false);
    assert.match(rec.reason, /inconsistent|missing dependency/i);
  });

  it('atomic write leaves either old or new content, never a partial file', async () => {
    const l = ledger.createLedger({ dir: DIR, runId: 'run-1' });
    l.append({ type: 'run_created' });
    const file = path.join(DIR, 'run-1.jsonl');
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(content.trim().endsWith('}'), 'file ends with a complete JSON object');
    for (const line of content.split('\n').filter(Boolean)) assert.doesNotThrow(() => JSON.parse(line));
  });
});
