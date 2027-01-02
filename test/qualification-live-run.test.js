'use strict';

// Orchestrator for the supervised anonymous qualification run: refuses
// before consuming anything, launches the sandbox the moment the
// supervisor prepares the run dir, and passes the verdict through.
// Process spawning is injected — no real supervisor, sandbox or broker.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { spawnSync } = require('node:child_process');

const { orchestrate, waitForPreparedDir } = require('../scripts/iso/qualification-live-run');

const RUN_ID = '3f2b9c14-7d61-4a08-9b53-2c8e1f4a6d70';
const ROOT = path.join(__dirname, '..');
const TMP_ROOT = path.join(ROOT, 'fixtures', 'isolated');

function tmpdir() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, 'live-run-'));
}

function fakeChild() {
  const c = new EventEmitter();
  c.exitCode = null;
  c.killed = false;
  c.kill = () => { c.killed = true; };
  c.unref = () => {};
  return c;
}

test('live-run: refuses without --authorize-run and spawns nothing', () => {
  const script = path.join(__dirname, '..', 'scripts', 'iso', 'qualification-live-run.js');
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /OPERATOR_AUTHORIZATION_REQUIRED/);
});

test('live-run: busy sandbox refuses before spawning or consuming', async () => {
  let spawned = 0;
  const r = await orchestrate({
    loadImpl: () => ({ ok: true, code: 'AUTHORIZED', runId: RUN_ID }),
    consumeDir: tmpdir(),
    sandboxBusyImpl: () => true,
    spawnImpl: () => { spawned++; return fakeChild(); },
    writeWsbImpl: () => ({ ok: true, path: 'unused.wsb' }),
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'SANDBOX_BUSY');
  assert.strictEqual(spawned, 0);
});

test('live-run: already-consumed authorization refuses before spawning', async () => {
  const consumeDir = tmpdir();
  fs.writeFileSync(path.join(consumeDir, `${RUN_ID}.json`), '{}');
  let spawned = 0;
  const r = await orchestrate({
    loadImpl: () => ({ ok: true, code: 'AUTHORIZED', runId: RUN_ID }),
    consumeDir,
    sandboxBusyImpl: () => false,
    spawnImpl: () => { spawned++; return fakeChild(); },
    writeWsbImpl: () => ({ ok: true, path: 'unused.wsb' }),
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'AUTHORIZATION_ALREADY_CONSUMED');
  assert.strictEqual(spawned, 0);
});

test('live-run: launches sandbox when the supervisor prepares the dir, passes verdict through', async () => {
  const dir = tmpdir();
  const resultsDir = path.join(dir, `run-${RUN_ID}`);
  fs.mkdirSync(resultsDir, { recursive: true });
  const calls = [];
  const spawnImpl = (cmd, args) => {
    calls.push({ cmd, args });
    const child = fakeChild();
    if (String(args[0]).includes('qualification-run-r23')) {
      setTimeout(() => fs.writeFileSync(path.join(resultsDir, 'run-id.txt'), RUN_ID), 20);
      setTimeout(() => { child.exitCode = 0; child.emit('exit', 0); }, 80);
    }
    return child;
  };
  const r = await orchestrate({
    loadImpl: () => ({ ok: true, code: 'AUTHORIZED', runId: RUN_ID }),
    consumeDir: path.join(dir, 'consumption'),
    sandboxBusyImpl: () => false,
    spawnImpl,
    writeWsbImpl: (runId) => ({ ok: true, path: `/fake/${runId}.wsb` }),
    resultsDirForImpl: () => resultsDir,
    preparedTimeoutMs: 5000,
  });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.exitCode, 0);
  assert.strictEqual(calls.length, 2, 'supervisor spawn + sandbox spawn');
  assert.ok(String(calls[1].cmd).includes('WindowsSandbox'), `second spawn launches the sandbox: ${calls[1].cmd}`);
  assert.deepStrictEqual(calls[1].args, [`/fake/${RUN_ID}.wsb`]);
});

test('live-run: supervisor exiting before prepare surfaces its code without launching', async () => {
  const dir = tmpdir();
  const resultsDir = path.join(dir, `run-${RUN_ID}`);
  fs.mkdirSync(resultsDir, { recursive: true });
  const calls = [];
  const spawnImpl = (cmd, args) => {
    calls.push({ cmd, args });
    const child = fakeChild();
    setTimeout(() => { child.exitCode = 7; child.emit('exit', 7); }, 20);
    return child;
  };
  const r = await orchestrate({
    loadImpl: () => ({ ok: true, code: 'AUTHORIZED', runId: RUN_ID }),
    consumeDir: path.join(dir, 'consumption'),
    sandboxBusyImpl: () => false,
    spawnImpl,
    writeWsbImpl: () => ({ ok: true, path: '/fake/x.wsb' }),
    resultsDirForImpl: () => resultsDir,
    preparedTimeoutMs: 5000,
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'SUPERVISOR_EXITED_BEFORE_PREPARE');
  assert.strictEqual(r.exitCode, 7);
  assert.strictEqual(calls.length, 1, 'sandbox never launched');
});

test('waitForPreparedDir: true on marker, false when the owner dies first', async () => {
  let n = 0;
  const seen = await waitForPreparedDir('/x', {
    timeoutMs: 5000, pollMs: 1,
    existsImpl: () => ++n >= 3,
    sleepImpl: async () => {},
  });
  assert.strictEqual(seen, true);
  const died = await waitForPreparedDir('/x', {
    timeoutMs: 5000, pollMs: 1,
    existsImpl: () => false,
    sleepImpl: async () => {},
    isAlive: () => false,
  });
  assert.strictEqual(died, false);
});

test('live-run: stage logs trace spawn, launch, verdict wait and exit (trace A11)', async () => {
  const dir = tmpdir();
  const resultsDir = path.join(dir, `run-${RUN_ID}`);
  fs.mkdirSync(resultsDir, { recursive: true });
  const logs = [];
  const spawnImpl = (cmd, args) => {
    const child = fakeChild();
    if (String(args[0]).includes('qualification-run-r23')) {
      setTimeout(() => fs.writeFileSync(path.join(resultsDir, 'run-id.txt'), RUN_ID), 20);
      setTimeout(() => { child.exitCode = 0; child.emit('exit', 0); }, 80);
    }
    return child;
  };
  const r = await orchestrate({
    loadImpl: () => ({ ok: true, code: 'AUTHORIZED', runId: RUN_ID }),
    consumeDir: path.join(dir, 'consumption'),
    sandboxBusyImpl: () => false,
    spawnImpl,
    writeWsbImpl: (runId) => ({ ok: true, path: `/fake/${runId}.wsb` }),
    resultsDirForImpl: () => resultsDir,
    preparedTimeoutMs: 5000,
    logImpl: (m) => logs.push(m),
  });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(logs.some((m) => /supervisor spawned/.test(m)), logs.join(' | '));
  assert.ok(logs.some((m) => /launching sandbox/.test(m)), logs.join(' | '));
  assert.ok(logs.some((m) => /awaiting supervisor verdict/.test(m)), logs.join(' | '));
  assert.ok(logs.some((m) => /supervisor exited code=0/.test(m)), logs.join(' | '));
  // Stages are emitted in conduction order.
  const order = ['supervisor spawned', 'launching sandbox', 'awaiting supervisor verdict', 'supervisor exited']
    .map((needle) => logs.findIndex((m) => m.includes(needle)));
  assert.ok(order.every((i) => i >= 0));
  assert.deepEqual(order, [...order].sort((x, y) => x - y));
});
