'use strict';

// Host-shape and real-runtime tests. No installed host, no provider use.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { rehearseObjective } = require('../src/integrations/plugin-rehearsal');
const { previewObjective } = require('../src/integrations/plugin-preview');
const { createLedger } = require('../src/core/ledger');

const ROOT = path.resolve(__dirname, '..');
const evidence = path.join(ROOT, 'evidence');
function snapshot() { return fs.readdirSync(evidence).filter(n => n.startsWith('plugin-rehearsal-')).sort(); }
async function withMode(value, fn) {
  const old = process.env.CONDUCTOR_TEST_MODE;
  try {
    if (value === undefined) delete process.env.CONDUCTOR_TEST_MODE;
    else process.env.CONDUCTOR_TEST_MODE = value;
    return await fn();
  } finally {
    if (old === undefined) delete process.env.CONDUCTOR_TEST_MODE;
    else process.env.CONDUCTOR_TEST_MODE = old;
  }
}
async function withSkills(value, fn) {
  const old = process.env.CONDUCTOR_SKILL_ROOTS;
  try { process.env.CONDUCTOR_SKILL_ROOTS = value; return await fn(); }
  finally {
    if (old === undefined) delete process.env.CONDUCTOR_SKILL_ROOTS;
    else process.env.CONDUCTOR_SKILL_ROOTS = old;
  }
}

test('rehearsal is refused in normal host mode without allocating evidence', async () => {
  const before = snapshot();
  const result = await withMode(undefined, () => rehearseObjective({ objective: 'implement parser' }));
  assert.equal(result.code, 'REHEARSAL_MODE_REQUIRED');
  assert.equal(result.dispatches, 0);
  assert.deepEqual(snapshot(), before);
});

test('explicit isolated rehearsal reaches the actual engine and verified ledger', async () => {
  const objective = 'implement a small parser function unique-rehearsal-objective';
  const result = await withMode('1', () => rehearseObjective({ objective }));
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.code, 'REHEARSAL_ACCEPTED');
  assert.equal(result.executionClass, 'OFFLINE_REHEARSAL');
  assert.equal(result.acceptance, 'SYNTHETIC_ONLY');
  assert.equal(result.operationalReady, false);
  assert.equal(result.dispatches, 0);
  assert.ok(result.simulatedDispatches > 0 && result.simulatedDispatches <= 12);
  assert.equal(result.providerContact, 'NO');
  assert.equal(result.costUsd, 0);
  assert.equal(result.independentAcceptance, 'NOT_EVALUATED');
  const file = path.join(ROOT, result.evidence.ledger);
  const bytes = fs.readFileSync(file);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), result.evidence.sha256);
  assert.equal(bytes.includes(Buffer.from('unique-rehearsal-objective')), false);
  const ledger = createLedger({ dir: path.dirname(file), runId: result.runId }).load();
  assert.equal(ledger.ok, true);
  assert.equal(ledger.state.runOutcome, 'accepted');
  const preview = previewObjective({ objective });
  assert.equal(result.candidateIdentity, 'SYNTHETIC_PLAN_DIGEST');
  assert.equal(result.planDigest, preview.planDigest);
  assert.notEqual(result.planDigest, result.objectiveDigest);
  assert.equal(ledger.state.runMeta.candidateHash, preview.planDigest);
  assert.equal(ledger.state.runMeta.intentHash, preview.objectiveDigest);
  assert.equal(ledger.state.runMeta.runId, result.runId);
  assert.ok(ledger.events.some(x => x.ev.type === 'step_contract_assembled'));
  assert.ok(result.contracts.some(x => x.roleId === 'principal-backend-engineer' && x.sopId === 'SOP-BACKEND-001'));
  assert.ok(result.contracts.every(x => /^[a-f0-9]{64}$/.test(x.digest)));
  assert.ok(result.contracts.some(x => x.roleId === 'principal-independent-reviewer'));
});

test('missing skills block the workflow with zero successful simulated dispatches', async () => {
  const result = await withMode('1', () => withSkills(path.join(evidence, 'nonexistent-skill-root'), () =>
    rehearseObjective({ objective: 'implement parser' })));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'REHEARSAL_BLOCKED');
  assert.equal(result.simulatedDispatches, 0);
  assert.equal(result.providerContact, 'NO');
  assert.equal(result.independentAcceptance, 'NOT_EVALUATED');
  assert.ok(result.evidence.sha256);
});

test('caller cannot choose a model, transport, workspace, budget, or scenario', async () => {
  const before = snapshot();
  await withMode('1', async () => {
    for (const k of ['transport','model','workspace','budgets','scenarioMap','authorization','ledgerDir','testMode','provider']) {
      const result = await rehearseObjective({ objective: 'implement parser', [k]: 'forged' });
      assert.equal(result.code, 'PLUGIN_REQUEST_FIELD_REFUSED');
      assert.equal(result.dispatches, 0);
    }
  });
  assert.deepEqual(snapshot(), before);
});

test('concurrent rehearsal is bounded to one active invocation', async () => {
  await withMode('1', async () => {
    const first = rehearseObjective({ objective: 'implement parser' });
    const second = await rehearseObjective({ objective: 'implement another parser' });
    assert.equal(second.code, 'REHEARSAL_BUSY');
    assert.equal(second.dispatches, 0);
    assert.equal((await first).ok, true);
  });
});

test('pre-aborted requests refuse without an evidence directory', async () => {
  const before = snapshot();
  const abort = new AbortController(); abort.abort();
  const result = await withMode('1', () => rehearseObjective({ objective: 'implement parser' }, { signal: abort.signal }));
  assert.equal(result.code, 'REHEARSAL_ABORTED');
  assert.deepEqual(snapshot(), before);
});

test('native-shaped rehearsal tool calls the real engine only on explicit opt-in', async () => {
  const { default: entry } = await import('../plugins/kilo/conductor.js');
  const hooks = await entry.server();
  const execute = hooks.tool.conductor_rehearse.execute;
  const denied = JSON.parse(await withMode(undefined, () => execute({ objective: 'implement parser' }, {})));
  assert.equal(denied.code, 'REHEARSAL_MODE_REQUIRED');
  const result = JSON.parse(await withMode('1', () => execute({ objective: 'implement parser' }, {})));
  assert.equal(result.code, 'REHEARSAL_ACCEPTED');
  assert.equal(result.providerContact, 'NO');
  await hooks.dispose();
});

test('native-shaped disposal cancels active mock work and refuses new calls', async () => {
  const { createHooks } = await import('../plugins/kilo/hooks.js');
  const hooks = createHooks();
  await withMode('1', async () => {
    const running = hooks.tool.conductor_rehearse.execute({ objective: 'implement parser' }, {});
    await hooks.dispose();
    const result = JSON.parse(await running);
    assert.equal(result.ok, false);
    assert.equal(result.code, 'REHEARSAL_ABORTED');
    assert.equal(result.providerContact, 'NO');
    const before = snapshot();
    const refused = JSON.parse(await hooks.tool.conductor_rehearse.execute({ objective: 'implement parser' }, {}));
    assert.equal(refused.code, 'PLUGIN_DISPOSED');
    assert.deepEqual(snapshot(), before);
  });
});

test('native-shaped tool honours host cancellation and refuses malformed abort input', async () => {
  const { createHooks } = await import('../plugins/kilo/hooks.js');
  const hooks = createHooks();
  await withMode('1', async () => {
    const before = snapshot();
    const abort = new AbortController();
    abort.abort();
    const execute = hooks.tool.conductor_rehearse.execute;
    const refused = JSON.parse(await execute({ objective: 'implement parser' }, { abort: {} }));
    assert.equal(refused.code, 'PLUGIN_ABORT_SIGNAL_INVALID');
    const cancelled = JSON.parse(await execute({ objective: 'implement parser' }, { abort: abort.signal }));
    assert.equal(cancelled.code, 'REHEARSAL_ABORTED');
    assert.deepEqual(snapshot(), before);
    await hooks.dispose();
  });
});

test('instance ceiling tightens runtime and adapter call bounds and is bound in ledger', async () => {
  const { default: entry } = await import('../plugins/kilo/conductor.js');
  const { canonical, sha256 } = require('../src/core/canonical');
  const hooks = await entry.server(undefined, { maxDispatches: 1 });
  const result = JSON.parse(await withMode('1', () =>
    hooks.tool.conductor_rehearse.execute({ objective: 'implement parser' })));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'REHEARSAL_BLOCKED');
  assert.equal(result.simulatedDispatchCeiling, 1);
  assert.ok(result.simulatedDispatches <= 1);
  assert.equal(result.dispatches, 0);
  assert.equal(result.providerContact, 'NO');
  const ledger = createLedger({ dir: path.dirname(path.join(ROOT, result.evidence.ledger)), runId: result.runId }).load();
  assert.equal(ledger.ok, true);
  assert.equal(ledger.state.runMeta.budgetsHash, sha256(canonical({
    maxAttempts: 2, maxCorrections: 1, calls: 1, steps: 12, tokens: 1200, deadlineMs: 10000
  })));
  const before = snapshot();
  await withMode('1', async () => {
    const forged = JSON.parse(await hooks.tool.conductor_rehearse.execute({ objective: 'implement parser', maxDispatches: 12 }));
    assert.equal(forged.code, 'PLUGIN_REQUEST_FIELD_REFUSED');
  });
  assert.deepEqual(snapshot(), before);
  await hooks.dispose();
});

test('direct rehearsal cannot bypass the fixed maximum or allocate on invalid ceilings', async () => {
  const before = snapshot();
  await withMode('1', async () => {
    for (const maxSimulatedDispatches of [0, -1, 1.2, 13, NaN, Infinity, '12', null]) {
      const r = await rehearseObjective({ objective: 'implement parser' }, { maxSimulatedDispatches });
      assert.equal(r.code, 'REHEARSAL_CALL_CEILING_REFUSED');
      assert.equal(r.simulatedDispatches, 0);
      assert.equal(r.dispatches, 0);
    }
  });
  assert.deepEqual(snapshot(), before);
});
