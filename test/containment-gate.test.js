'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const { resolveContainment, wrapAdapter } = require('../src/core/containment-gate');
const { createBroker } = require('../src/harness/inference-broker');
const { runWorkflow } = require('../src/core/runtime');

const ROOT = path.join(__dirname, '..');
const FREE = 'kilo/nvidia/nemotron-3.5-super-vl:free';
// Unique per process so a re-run never collides with a prior ledger entry.
const RUN_TAG = `${process.pid}-${Date.now()}`;

// Same immutable policy shape the runtime tests use; the runtime refuses a
// mutable policy outright.
const BASE_POLICY = {
  version: 'beta-0.2a-v1',
  denyByDefault: true,
  roleAuthority: {
    Conductor: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
    Scout: ['discover', 'read_synthetic'],
    Architect: ['plan', 'define_criteria'],
    Builder: ['implement_synthetic'],
    Verifier: ['verify', 'negative_control'],
    Reviewer: ['review', 'reject'],
    Security: ['evaluate_policy', 'protect_boundary']
  },
  allowedResources: ['beta-0.2a/synthetic/**'],
  prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification'],
  immutable: true
};

function fakeLauncher(ready = true) {
  return { isReady: () => ready, launch: () => ({ ok: true, code: 'SPAWNED', pid: 1 }) };
}

function countingAdapter() {
  const calls = [];
  return {
    calls,
    async execute(req) {
      calls.push(req);
      return { status: 'completed', output: 'ok', consumption: { calls: 1, tokens: 1, bytes: 1, durationMs: 1 } };
    }
  };
}

test('omitted containment is allowed only when it was never required', () => {
  const g = resolveContainment(undefined, false);
  assert.strictEqual(g.ok, true);
  assert.strictEqual(g.required, false);
});

test('required containment without a launcher fails closed', () => {
  const g = resolveContainment({ required: true }, false);
  assert.strictEqual(g.ok, false);
  assert.strictEqual(g.code, 'CONTAINMENT_REQUIRED');
});

test('required containment with an unverified launcher fails closed', () => {
  const g = resolveContainment({ required: true, launcher: fakeLauncher(), broker: createBroker({ allowedModels: [FREE] }) }, false);
  assert.strictEqual(g.ok, false);
  assert.strictEqual(g.code, 'CONTAINMENT_UNVERIFIED');
});

test('required containment without a broker fails closed', () => {
  const g = resolveContainment({ required: true, launcher: fakeLauncher(), verified: true }, false);
  assert.strictEqual(g.ok, false);
  assert.strictEqual(g.code, 'BROKER_FAILURE');
});

test('a verified launcher and broker resolve', () => {
  const g = resolveContainment({ required: true, launcher: fakeLauncher(), verified: true, broker: createBroker({ allowedModels: [FREE] }) }, false);
  assert.strictEqual(g.ok, true);
  assert.strictEqual(g.required, true);
});

test('broker denial prevents adapter execution', async () => {
  const adapter = countingAdapter();
  const gate = resolveContainment({
    required: true, launcher: fakeLauncher(), verified: true,
    broker: createBroker({ allowedModels: [FREE] })
  }, false);
  const wrapped = wrapAdapter(adapter, gate);
  const r = await wrapped.execute({ purpose: 'primary', model: 'omniroute/gemini/gemini-3.1-flash-lite' });
  assert.strictEqual(r.status, 'denied');
  assert.match(r.error, /MODEL_NOT_ALLOWED/);
  assert.strictEqual(adapter.calls.length, 0, 'adapter must not run on denial');
});

test('unknown purpose prevents adapter execution', async () => {
  const adapter = countingAdapter();
  const gate = resolveContainment({
    required: true, launcher: fakeLauncher(), verified: true,
    broker: createBroker({ allowedModels: [FREE] })
  }, false);
  const wrapped = wrapAdapter(adapter, gate);
  const r = await wrapped.execute({ purpose: 'telemetry', model: FREE });
  assert.strictEqual(r.status, 'denied');
  assert.match(r.error, /UNKNOWN_PURPOSE/);
  assert.strictEqual(adapter.calls.length, 0);
});

test('a throwing broker prevents adapter execution', async () => {
  const adapter = countingAdapter();
  const gate = resolveContainment({
    required: true, launcher: fakeLauncher(), verified: true,
    broker: { authorize() { throw new Error('broker exploded'); } }
  }, false);
  const wrapped = wrapAdapter(adapter, gate);
  const r = await wrapped.execute({ purpose: 'primary', model: FREE });
  assert.strictEqual(r.status, 'denied');
  assert.match(r.error, /BROKER_FAILURE/);
  assert.strictEqual(adapter.calls.length, 0);
});

test('a launcher that is not ready at dispatch prevents execution', async () => {
  const adapter = countingAdapter();
  const gate = resolveContainment({
    required: true, launcher: fakeLauncher(false), verified: true,
    broker: createBroker({ allowedModels: [FREE] })
  }, false);
  const wrapped = wrapAdapter(adapter, gate);
  const r = await wrapped.execute({ purpose: 'primary', model: FREE });
  assert.strictEqual(r.status, 'denied');
  assert.match(r.error, /CONTAINMENT_REQUIRED/);
  assert.strictEqual(adapter.calls.length, 0);
});

test('an allowed request reaches the adapter', async () => {
  const adapter = countingAdapter();
  const gate = resolveContainment({
    required: true, launcher: fakeLauncher(), verified: true,
    broker: createBroker({ allowedModels: [FREE] })
  }, false);
  const wrapped = wrapAdapter(adapter, gate);
  const r = await wrapped.execute({ purpose: 'primary', model: FREE });
  assert.strictEqual(r.status, 'completed');
  assert.strictEqual(adapter.calls.length, 1);
});

test('runtime blocks the whole run when required containment is missing', async () => {
  const adapter = countingAdapter();
  const r = await runWorkflow({
    runId: `gate-missing-containment-${RUN_TAG}`,
    text: 'synthetic qualification task',
    policy: BASE_POLICY,
    ledgerDir: path.join(ROOT, 'session-state', 'iso', 'gate-tests'),
    adapterFactory: () => adapter,
    containment: { required: true },
    budgets: { maxAttempts: 1 }
  });
  assert.strictEqual(r.outcome, 'blocked');
  assert.ok(r.reasons.some((x) => /CONTAINMENT_REQUIRED/.test(x)), r.reasons.join('; '));
  assert.strictEqual(adapter.calls.length, 0, 'no dispatch may occur');
});

test('runtime blocks the run when the broker denies', async () => {
  const adapter = countingAdapter();
  const r = await runWorkflow({
    runId: `gate-broker-denies-${RUN_TAG}`,
    text: 'synthetic qualification task',
    policy: BASE_POLICY,
    ledgerDir: path.join(ROOT, 'session-state', 'iso', 'gate-tests'),
    adapterFactory: () => adapter,
    containment: {
      required: true, launcher: fakeLauncher(), verified: true,
      broker: createBroker({ allowedModels: ['some-other-model'] })
    },
    budgets: { maxAttempts: 1 }
  });
  assert.notStrictEqual(r.outcome, 'accepted');
  assert.ok(r.reasons.some((x) => /MODEL_NOT_ALLOWED|denied/.test(x)), r.reasons.join('; '));
});

test('a contained child has no network capability without --allow-net', () => {
  // The e2e harness parent needs --allow-net for its loopback mock listener.
  // The child must not: this proves the child itself has no network.
  const probe = `
    const http = require('node:http');
    try {
      const s = http.createServer(() => {});
      s.listen(0, '127.0.0.1', () => { console.log('LISTEN_OK'); process.exit(0); });
      s.on('error', (e) => { console.log('LISTEN_DENIED:' + e.code); process.exit(0); });
    } catch (e) { console.log('LISTEN_DENIED:' + (e.code || e.message)); process.exit(0); }
  `;
  const r = spawnSync(process.execPath, [
    '--permission',
    `--allow-fs-read=${ROOT}/*`,
    '-e', probe
  ], { encoding: 'utf8', timeout: 60000 });
  const out = (r.stdout || '') + (r.stderr || '');
  assert.match(out, /LISTEN_DENIED|ERR_ACCESS_DENIED|restricted/, `expected denial, got: ${out.slice(0, 200)}`);
  assert.doesNotMatch(out, /LISTEN_OK/);
});

test('the e2e child reports no network of its own', () => {
  const out = execFileSync(process.execPath, [
    '--permission',
    `--allow-fs-read=${ROOT}/*`,
    `--allow-fs-write=${ROOT}/*`,
    '--allow-net',
    '--allow-child-process',
    path.join(ROOT, 'scripts', 'iso', 'e2e-mock-execution.js')
  ], { encoding: 'utf8', timeout: 120000 });
  const d = JSON.parse(out);
  // Only the broker reached the provider; the child never held a socket.
  assert.strictEqual(d.providerRequests, 6);
  assert.deepStrictEqual(d.providerAuthHeaders, [null]);
});
