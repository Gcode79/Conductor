'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const scheduler = require('../src/core/scheduler');

describe('dependency scheduler', () => {
  it('produces deterministic topological waves', async () => {
    const steps = [
      { id: 'c', dependsOn: ['b'] },
      { id: 'a', dependsOn: [] },
      { id: 'b', dependsOn: ['a'] }
    ];
    const r = scheduler.buildDag(steps);
    assert.equal(r.ok, true);
    assert.deepEqual(r.waves, [['a'], ['b'], ['c']]);
  });

  it('groups independent steps into the same wave', async () => {
    const r = scheduler.buildDag([
      { id: 'a', dependsOn: [] },
      { id: 'b', dependsOn: [] },
      { id: 'c', dependsOn: ['a', 'b'] }
    ]);
    assert.deepEqual(r.waves, [['a', 'b'], ['c']]);
  });

  it('rejects circular dependencies with the concrete cycle path', async () => {
    const r = scheduler.buildDag([
      { id: 'a', dependsOn: ['c'] },
      { id: 'b', dependsOn: ['a'] },
      { id: 'c', dependsOn: ['b'] }
    ]);
    assert.equal(r.ok, false);
    assert.match(r.reason, /cycle/i);
    assert.ok(r.cyclePath.length >= 3);
    assert.equal(r.waves.length, 0, 'no dispatch on cycle');
  });

  it('rejects unknown dependency ids', async () => {
    const r = scheduler.buildDag([{ id: 'a', dependsOn: ['ghost'] }]);
    assert.equal(r.ok, false);
    assert.match(r.reason, /unknown dependency/i);
  });

  it('rejects duplicate step ids', async () => {
    const r = scheduler.buildDag([{ id: 'a', dependsOn: [] }, { id: 'a', dependsOn: [] }]);
    assert.equal(r.ok, false);
    assert.match(r.reason, /duplicate/i);
  });

  it('self-dependency is a cycle', async () => {
    const r = scheduler.buildDag([{ id: 'a', dependsOn: ['a'] }]);
    assert.equal(r.ok, false);
  });

  it('idempotency key is stable per identity and changes per attempt', async () => {
    const base = { runId: 'r1', stepId: 's1', inputHash: 'h1', attempt: 1 };
    const k1 = scheduler.idempotencyKey(base);
    const k2 = scheduler.idempotencyKey({ ...base });
    const k3 = scheduler.idempotencyKey({ ...base, attempt: 2 });
    assert.equal(k1, k2);
    assert.notEqual(k1, k3);
    assert.match(k1, /^[a-f0-9]{64}$/);
  });
});

describe('dependency scheduler: degenerate depth (audit pass 2027-01-01)', () => {
  it('handles a 50k acyclic chain', () => {
    const N = 50000;
    const steps = [];
    for (let i = 0; i < N; i++) steps.push({ id: `s${i}`, dependsOn: i > 0 ? [`s${i - 1}`] : [] });
    const r = scheduler.buildDag(steps);
    assert.equal(r.ok, true);
    assert.equal(r.waves.flat().length, N);
  });

  it('reports the cycle in a 50k cyclic chain instead of overflowing the stack', () => {
    const N = 50000;
    const steps = [];
    for (let i = 0; i < N; i++) steps.push({ id: `s${i}`, dependsOn: [i > 0 ? `s${i - 1}` : `s${N - 1}`] });
    const r = scheduler.buildDag(steps);
    assert.equal(r.ok, false);
    assert.match(r.reason, /cycle/i);
    assert.equal(r.cyclePath.length, N + 1);
    assert.equal(r.cyclePath[0], r.cyclePath[N]);
  });
});
