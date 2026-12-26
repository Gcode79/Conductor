'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createOpenCodeAdapter } = require('../src/adapters/opencode-adapter');
const { createFixtureTransport } = require('../src/adapters/fixture-transport');
const { evaluateBudget, canDispatch } = require('../src/harness/budget-enforcement');
const runtime = require('../src/core/runtime');
const executionContract = require('../src/core/execution-contract');
const { basePolicy } = require('../src/harness/benchmark');

const FX = path.join(__dirname, '..', 'fixtures', 'opencode-runs');
const EVENTS_FROM = (name) => fs.readFileSync(path.join(FX, `${name}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const MODEL = 'openrouter/nvidia/nemotron-3.5-super-vl:free';
const WORKSPACE = path.join(__dirname, '..', 'fixtures', 'repo-template');
const PROVENANCE = { source: 'test-snapshot', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 };
// Trust is injected explicitly for this isolated fixture; the production
// allowlist is never widened for tests.
const TRUST = ['test-snapshot'];

const REQ = (over = {}) => {
  const roleId = over.roleId || 'Builder';
  const assembled = executionContract.assembleContract({
    runId: 'bench-1',
    stepId: over.stepId || 's1',
    attempt: 1,
    baseRole: roleId,
    policy: basePolicy(),
    text: 'implement a small parser function',
    capabilityId: 'implementation'
  });
  return {
    invocationId: 'inv-1',
    identity: { runId: 'bench-1', stepId: over.stepId || 's1', roleId, attempt: 1 },
    capabilityId: 'implementation',
    contract: assembled.contract,
    inputs: { candidateHash: 'candidate-A', text: 'implement a small parser function', workspace: WORKSPACE }
  };
};

const adapterFor = (fixture, over = {}) => createOpenCodeAdapter({
  transport: createFixtureTransport({ file: path.join(FX, `${fixture}.jsonl`), ...(over.transportOpts || {}) }),
  model: MODEL,
  zeroCostModels: [MODEL],
  zeroCostProvenance: PROVENANCE,
  trustedSources: TRUST,
  ...over
});

describe('budget enforcement module', () => {
  it('detects each exceeded dimension and fails closed on unavailable consumption', async () => {
    assert.equal(evaluateBudget({ limits: { calls: 3 }, consumed: { calls: 3 } }).ok, true);
    assert.equal(evaluateBudget({ limits: { calls: 3 }, consumed: { calls: 4 } }).ok, false);
    assert.equal(evaluateBudget({ limits: { tokens: 100 }, consumed: { tokens: 101 } }).ok, false);
    assert.equal(evaluateBudget({ limits: { durationMs: 10 }, consumed: { durationMs: 11 } }).ok, false);
    assert.equal(evaluateBudget({ limits: { tokens: 100 }, consumed: { tokens: NaN } }).ok, false);
  });
  it('pre-dispatch check refuses an exhausted call budget', async () => {
    assert.equal(canDispatch({ limits: { calls: 2 }, consumed: { calls: 1 } }).ok, true);
    assert.equal(canDispatch({ limits: { calls: 2 }, consumed: { calls: 2 } }).ok, false);
  });
});

describe('OpenCode execution adapter - async contract', () => {
  it('awaits asynchronous success and records measured consumption', async () => {
    const r = await adapterFor('success').execute(REQ());
    assert.equal(r.status, 'completed');
    assert.equal(r.consumption.tokens, 150);
    assert.equal(r.consumption.dispatches, 1);
    assert.equal(r.consumption.modelRequests, 1);
    assert.equal(r.consumption.toolCalls, 1);
    assert.ok(r.artifacts.some((a) => a.claimType === 'artifact_produced'));
  });

  it('awaits delayed completion (no premature result)', async () => {
    const r = await adapterFor('success', { transportOpts: { delayMs: 15 } }).execute(REQ());
    assert.equal(r.status, 'completed');
    assert.ok(r.artifacts.length > 0);
  });

  it('asynchronous failure is classified with the transport status preserved as fact', async () => {
    const r = await adapterFor('rate-limit').execute(REQ());
    assert.equal(r.status, 'failed');
    assert.equal(r.recoverable, true);
    assert.match(r.error, /provider\.rate-limit/);
    assert.equal(r.httpStatus, 200);
  });

  it('reviewer rejection verdict is read from the output', async () => {
    const r = await adapterFor('reviewer-reject').execute(REQ({ roleId: 'Reviewer', stepId: 'r1' }));
    assert.equal(r.reviewVerdict, 'reject');
  });

  it('interruption and cancellation are reported as interrupted', async () => {
    assert.equal((await adapterFor('interrupted').execute(REQ())).status, 'interrupted');
    assert.equal((await adapterFor('cancelled').execute(REQ())).status, 'interrupted');
  });

  it('empty output produces NO evidence (no claim from role naming)', async () => {
    const asBuilder = await adapterFor('empty-output').execute(REQ());
    assert.equal(asBuilder.artifacts.length, 0);
    assert.equal(asBuilder.claims.length, 0);
    const asVerifier = await adapterFor('empty-output').execute(REQ({ roleId: 'Verifier', stepId: 'v1' }));
    assert.equal(asVerifier.claims.length, 0, 'Verifier role alone must not create a test_executed claim');
  });

  it('test_executed requires an actual test command with non-empty output', async () => {
    const r = await adapterFor('success-with-tests').execute(REQ({ roleId: 'Verifier', stepId: 'v1' }));
    const testClaim = r.claims.find((c) => c.claimType === 'test_executed');
    assert.ok(testClaim, JSON.stringify(r.claims));
    const art = r.artifacts.find((a) => a.id === testClaim.evidenceIds[0]);
    assert.match(art.content, /pass 3/);
  });

  it('missing cost accounting fails closed', async () => {
    const r = await adapterFor('no-cost-field').execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /cost accounting unavailable/);
  });

  it('paid fallback is refused even when the run succeeds', async () => {
    const r = await adapterFor('paid-fallback').execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /paid fallback refused|non-zero cost/);
  });

  it('token budget exceeded during execution is enforced', async () => {
    const r = await adapterFor('over-budget', { limits: { tokens: 1000 } }).execute(REQ());
    assert.equal(r.status, 'budget_exceeded');
  });

  it('call budget is enforced at the dispatch boundary before the transport runs', async () => {
    let called = 0;
    const adapter = createOpenCodeAdapter({ transport: { run: () => { called += 1; return Promise.resolve({ exitCode: 0, events: [] }); } }, model: MODEL, zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, trustedSources: TRUST, limits: { calls: 0 } });
    const r = await adapter.execute(REQ());
    assert.equal(r.status, 'budget_exceeded');
    assert.equal(called, 0);
  });

  it('unverified zero-cost model or stale provenance is denied before dispatch', async () => {
    const bad = createOpenCodeAdapter({ transport: { run: () => { throw new Error('must not run'); } }, model: 'openrouter/unknown-model', zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, trustedSources: TRUST });
    assert.equal((await bad.execute(REQ())).status, 'denied');
    const stale = createOpenCodeAdapter({ transport: { run: () => { throw new Error('must not run'); } }, model: MODEL, zeroCostModels: [MODEL], zeroCostProvenance: { source: 'test-snapshot', verifiedAt: '2020-01-01T00:00:00Z', maxAgeMs: 1000 }, trustedSources: TRUST });
    assert.equal((await stale.execute(REQ())).status, 'denied');
    const missing = createOpenCodeAdapter({ transport: { run: () => { throw new Error('must not run'); } }, model: MODEL, zeroCostModels: [MODEL] });
    assert.equal((await missing.execute(REQ())).status, 'denied');
  });

  it('trial-wide deadline in the past blocks before dispatch', async () => {
    const r = await adapterFor('success', { deadlineAt: Date.now() - 1 }).execute(REQ());
    assert.equal(r.status, 'budget_exceeded');
    assert.match(r.error, /trial-wide absolute deadline/);
  });

  it('passes the isolated trial workspace and role-specific instructions to the transport', async () => {
    const transport = createFixtureTransport({ file: path.join(FX, 'success.jsonl') });
    const adapter = createOpenCodeAdapter({ transport, model: MODEL, zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, trustedSources: TRUST });
    await adapter.execute(REQ({ roleId: 'Builder' }));
    const builderTask = transport.lastRequest.task;
    assert.equal(transport.lastRequest.workspace, WORKSPACE);
    assert.notEqual(transport.lastRequest.workspace, process.cwd(), 'must not target the development workspace');
    await adapter.execute(REQ({ roleId: 'Verifier', stepId: 'v1' }));
    const verifierTask = transport.lastRequest.task;
    await adapter.execute(REQ({ roleId: 'Reviewer', stepId: 'r1' }));
    const reviewerTask = transport.lastRequest.task;
    assert.notEqual(builderTask, verifierTask);
    assert.notEqual(verifierTask, reviewerTask);
    assert.match(builderTask, /sop-id: SOP-BACKEND-001/);
    assert.match(verifierTask, /sop-id: SOP-QA-001/);
    assert.match(reviewerTask, /sop-id: SOP-REVIEW-001/);
    assert.match(verifierTask, /## ACTIVATED ECC SKILL INSTRUCTIONS/);
    assert.match(reviewerTask, /## ACCEPTANCE|accept:/i);
  });

  it('process exit status is enforced symmetrically with A/B', async () => {
    for (const exitCode of [1, null]) {
      const adapter = createOpenCodeAdapter({
        transport: { run: () => Promise.resolve({ exitCode, events: EVENTS_FROM('success-with-tests') }) },
        model: MODEL, zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, trustedSources: TRUST
      });
      const r = await adapter.execute(REQ());
      assert.equal(r.status, 'failed', `exitCode ${exitCode} must not be completed`);
      assert.match(r.error, /transport exited/);
    }
  });

  it('integrates with the async runtime as the Conductor-controlled execution path', async () => {
    const roleTransport = {
      run: ({ role }) => createFixtureTransport({
        file: path.join(FX, role === 'Reviewer' ? 'reviewer-accept.jsonl' : 'success-with-tests.jsonl')
      }).run()
    };
    const ledgerDir = path.join(__dirname, '..', 'evidence', 'adapter-test');
    fs.rmSync(ledgerDir, { recursive: true, force: true });
    const r = await runtime.runWorkflow({
      runId: 'bench-integration',
      text: 'implement a small parser function',
      policy: basePolicy(),
      ledgerDir,
      workspace: WORKSPACE,
      adapterFactory: () => createOpenCodeAdapter({ transport: roleTransport, model: MODEL, zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, trustedSources: TRUST, limits: { calls: 10, tokens: 10000 } }),
      budgets: { calls: 10, tokens: 10000 }
    });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
  });
});
