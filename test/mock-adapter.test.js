'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mock = require('../src/adapters/mock-adapter');

const SCENARIOS = mock.SCENARIOS;
const REQ = { invocationId: 'inv-1', identity: { runId: 'r1', stepId: 's1', roleId: 'Builder', attempt: 1 }, capabilityId: 'implementation', inputs: { candidateHash: 'candidate-A' } };

describe('deterministic mock execution adapter', () => {
  it('declares all twelve required scenarios', async () => {
    for (const s of ['success', 'incorrect_implementation', 'missing_evidence', 'invalid_evidence',
      'unsupported_completion_claims', 'reviewer_rejection', 'permission_denial', 'dependency_failure',
      'resource_exhaustion', 'interrupted_execution', 'recoverable_failure', 'unrecoverable_failure']) {
      assert.ok(SCENARIOS.includes(s), `missing scenario ${s}`);
    }
  });

  it('success returns a completed structured result with valid artifacts', async () => {
    const adapter = mock.createMockAdapter({ scenarioMap: { s1: 'success' } });
    const r = adapter.execute(REQ);
    assert.equal(r.status, 'completed');
    assert.ok(r.artifacts.length > 0);
    assert.ok(r.claims.length > 0);
    assert.equal(r.identityHash, 'Builder:s1:1');
  });

  it('permission_denial returns denied status and no artifacts', async () => {
    const adapter = mock.createMockAdapter({ scenarioMap: { s1: 'permission_denial' } });
    const r = adapter.execute(REQ);
    assert.equal(r.status, 'denied');
    assert.deepEqual(r.artifacts, []);
  });

  it('interrupted_execution is reported, not silently completed', async () => {
    const adapter = mock.createMockAdapter({ scenarioMap: { s1: 'interrupted_execution' } });
    const r = adapter.execute(REQ);
    assert.equal(r.status, 'interrupted');
  });

  it('recoverable vs unrecoverable failures are distinguishable', async () => {
    const rec = mock.createMockAdapter({ scenarioMap: { s1: 'recoverable_failure' } }).execute(REQ);
    const unrec = mock.createMockAdapter({ scenarioMap: { s1: 'unrecoverable_failure' } }).execute(REQ);
    assert.equal(rec.status, 'failed');
    assert.equal(rec.recoverable, true);
    assert.equal(unrec.status, 'failed');
    assert.equal(unrec.recoverable, false);
  });

  it('missing_evidence returns claims with no artifacts; invalid_evidence returns wrong hash', async () => {
    const miss = mock.createMockAdapter({ scenarioMap: { s1: 'missing_evidence' } }).execute(REQ);
    assert.ok(miss.claims.length > 0 && miss.artifacts.length === 0);
    const inv = mock.createMockAdapter({ scenarioMap: { s1: 'invalid_evidence' } }).execute(REQ);
    assert.ok(inv.artifacts.length > 0);
    assert.ok(inv.artifacts.every((a) => a.contentHash !== require('../src/core/evidence').sha256(a.content)));
  });

  it('resource_exhaustion reports budget_exceeded', async () => {
    const r = mock.createMockAdapter({ scenarioMap: { s1: 'resource_exhaustion' } }).execute(REQ);
    assert.equal(r.status, 'budget_exceeded');
  });

  it('dependency_failure reports failed with dependency reason', async () => {
    const r = mock.createMockAdapter({ scenarioMap: { s1: 'dependency_failure' } }).execute(REQ);
    assert.equal(r.status, 'failed');
    assert.match(r.error, /depend/i);
  });

  it('is fully deterministic: identical requests yield identical results', async () => {
    const a = mock.createMockAdapter({ scenarioMap: { s1: 'success' } }).execute(REQ);
    const b = mock.createMockAdapter({ scenarioMap: { s1: 'success' } }).execute(REQ);
    assert.deepEqual(a, b);
  });

  it('records every invocation for evidence integrity', async () => {
    const adapter = mock.createMockAdapter({ scenarioMap: { s1: 'success' } });
    adapter.execute(REQ);
    adapter.execute({ ...REQ, identity: { ...REQ.identity, attempt: 2 } });
    assert.equal(adapter.invocations().length, 2);
    assert.equal(adapter.invocations()[1].attempt, 2);
  });

  it('defaults unknown steps to success deterministically', async () => {
    const adapter = mock.createMockAdapter({ scenarioMap: {} });
    assert.equal(adapter.execute(REQ).status, 'completed');
  });
});
