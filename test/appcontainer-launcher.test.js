'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { createContainedLauncher, sanitizeEnv, ENV_ALLOWLIST } = require('../src/harness/appcontainer-launcher');
const { createBroker } = require('../src/harness/inference-broker');
const { validateEffectiveRoutes } = require('../src/harness/model-route-policy');

const ROOT = path.join(__dirname, '..');
const FREE = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const BILLABLE = 'omniroute/gemini/gemini-3.1-flash-lite';

// Deterministic mock spawn: records the call and returns a fake child with a
// kill() that flips a flag, so cleanup is observable without real processes.
function mockSpawn() {
  const calls = [];
  const impl = (opts) => {
    const child = { pid: 1000 + calls.length, killed: false, kill() { this.killed = true; } };
    calls.push({ opts, child });
    return child;
  };
  return { impl, calls };
}

function launcher(overrides = {}) {
  const { impl, calls } = mockSpawn();
  const l = createContainedLauncher({
    mode: 'production',
    containment: { enabled: true, verified: true },
    allowedModels: [FREE],
    spawnImpl: impl,
    parentEnv: { PATH: 'C:\\Windows', OPENROUTER_API_KEY: 'secret', GROQ_API_KEY: 'secret2', TEMP: 'C:\\Temp' },
    ...overrides
  });
  return { l, calls };
}

test('every execution enters the containment boundary', () => {
  const { l, calls } = launcher();
  const r = l.launch({ command: 'node', purpose: 'primary', model: FREE });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.contained, true);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].opts.contained, true, 'spawn must be told it is contained');
});

test('contained child never receives provider credentials', () => {
  const { l, calls } = launcher();
  l.launch({ command: 'node', purpose: 'primary', model: FREE });
  const env = calls[0].opts.env;
  assert.strictEqual(env.OPENROUTER_API_KEY, undefined);
  assert.strictEqual(env.GROQ_API_KEY, undefined);
  assert.strictEqual(env.PATH, 'C:\\Windows', 'allowlisted vars survive');
  assert.strictEqual(env.TEMP, 'C:\\Temp');
});

test('credential-shaped vars are dropped even if allowlisted', () => {
  const { env, dropped } = sanitizeEnv({ PATH: 'x', MY_API_KEY: 'y', SESSION_TOKEN: 'z', OAUTH_SECRET: 'w' });
  assert.strictEqual(env.PATH, 'x');
  assert.deepStrictEqual(dropped.sort(), ['MY_API_KEY', 'OAUTH_SECRET', 'SESSION_TOKEN']);
});

test('auxiliary and background purposes all traverse the broker', () => {
  const { l } = launcher();
  for (const purpose of ['primary', 'title', 'summarize', 'subagent', 'compaction', 'memory']) {
    const r = l.launch({ command: 'node', purpose, model: FREE });
    assert.strictEqual(r.ok, true, `${purpose} refused: ${r.code}`);
  }
  assert.strictEqual(l.broker.audit.length, 6);
  assert.ok(l.broker.audit.every((e) => e.allowed === true));
});

test('a disallowed model fails closed before spawn', () => {
  const { l, calls } = launcher();
  const r = l.launch({ command: 'node', purpose: 'title', model: BILLABLE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'MODEL_NOT_ALLOWED');
  assert.strictEqual(calls.length, 0, 'no process may be created');
});

test('an unknown purpose fails closed before spawn', () => {
  const { l, calls } = launcher();
  const r = l.launch({ command: 'node', purpose: 'telemetry', model: FREE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'UNKNOWN_PURPOSE');
  assert.strictEqual(calls.length, 0);
});

test('missing containment fails closed in production', () => {
  const { l, calls } = launcher({ containment: undefined });
  assert.strictEqual(l.decision.ok, false);
  const r = l.launch({ command: 'node', purpose: 'primary', model: FREE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'CONTAINMENT_REQUIRED');
  assert.strictEqual(calls.length, 0);
});

test('unverified containment fails closed in production', () => {
  const { l, calls } = launcher({ containment: { enabled: true, verified: false } });
  const r = l.launch({ command: 'node', purpose: 'primary', model: FREE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'CONTAINMENT_UNVERIFIED');
  assert.strictEqual(calls.length, 0);
});

test('a broker with no allowlist blocks every launch', () => {
  const { l, calls } = launcher({ allowedModels: [] });
  const r = l.launch({ command: 'node', purpose: 'primary', model: FREE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'NO_ALLOWLIST');
  assert.strictEqual(calls.length, 0);
});

test('a throwing spawn is reported, not propagated', () => {
  const l = createContainedLauncher({
    mode: 'production',
    containment: { enabled: true, verified: true },
    allowedModels: [FREE],
    spawnImpl: () => { throw new Error('boom'); }
  });
  const r = l.launch({ command: 'node', purpose: 'primary', model: FREE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'SPAWN_FAILED');
});

test('missing spawn implementation fails closed', () => {
  const l = createContainedLauncher({
    mode: 'production',
    containment: { enabled: true, verified: true },
    allowedModels: [FREE]
  });
  const r = l.launch({ command: 'node', purpose: 'primary', model: FREE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'NO_SPAWN_IMPL');
});

test('shutdown terminates every child and reports clean', () => {
  const { l, calls } = launcher();
  l.launch({ command: 'node', purpose: 'primary', model: FREE });
  l.launch({ command: 'node', purpose: 'title', model: FREE });
  const r = l.shutdown();
  assert.strictEqual(r.clean, true);
  assert.deepStrictEqual(r.survivors, []);
  assert.strictEqual(r.signalled.length, 2);
  assert.ok(calls.every((c) => c.child.killed === true), 'every child must be killed');
});

test('a child that refuses to die is reported as a survivor', () => {
  const l = createContainedLauncher({
    mode: 'production',
    containment: { enabled: true, verified: true },
    allowedModels: [FREE],
    spawnImpl: () => ({ pid: 7, kill() { throw new Error('cannot kill'); } })
  });
  l.launch({ command: 'node', purpose: 'primary', model: FREE });
  const r = l.shutdown();
  assert.strictEqual(r.clean, false);
  assert.deepStrictEqual(r.survivors, [7]);
});

test('qualification config cannot inherit billable production models', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'kilo-qualification.jsonc'), 'utf8'));
  const r = validateEffectiveRoutes(cfg, [FREE]);
  assert.strictEqual(r.ok, true, JSON.stringify(r.violations));
  const models = r.slots.map((s) => s.model);
  assert.ok(models.every((m) => m === FREE), `non-free slot present: ${JSON.stringify(models)}`);
  assert.ok(!models.includes(BILLABLE));
});

test('launcher refuses a billable model even when containment is valid', () => {
  const { l, calls } = launcher();
  const r = l.launch({ command: 'node', purpose: 'subagent', model: BILLABLE });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'MODEL_NOT_ALLOWED');
  assert.strictEqual(calls.length, 0);
});

test('events record every decision for audit', () => {
  const { l } = launcher();
  l.launch({ command: 'node', purpose: 'primary', model: FREE });
  l.launch({ command: 'node', purpose: 'primary', model: BILLABLE });
  l.shutdown();
  const types = l.events.map((e) => e.type);
  assert.deepStrictEqual(types, ['launch', 'launch', 'shutdown']);
  assert.strictEqual(l.events[0].ok, true);
  assert.strictEqual(l.events[1].ok, false);
  assert.strictEqual(l.events[1].code, 'MODEL_NOT_ALLOWED');
});

test('env allowlist contains no credential-shaped names', () => {
  for (const name of ENV_ALLOWLIST) {
    assert.ok(!/API[_-]?KEY|TOKEN|SECRET|PASSWORD/i.test(name), `${name} looks like a credential`);
  }
});
