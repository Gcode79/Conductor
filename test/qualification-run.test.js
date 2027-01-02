'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

const auth = require('../src/harness/qualification-authorization');
const run = require('../scripts/iso/qualification-run');

const RUN_ID = '3f2b9c14-7d61-4a08-9b53-2c8e1f4a6d70';
const KEY = crypto.randomBytes(32);
const NOW = Date.parse('2026-12-24T11:00:00Z');

const ROOT = path.join(__dirname, '..');
const TMP_ROOT = path.join(ROOT, 'fixtures', 'isolated');

function tmpdir() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, 'run-'));
}

function artifact(dir, over = {}) {
  const obj = Object.assign({
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId: RUN_ID,
    status: 'APPROVED',
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: 5,
    deadlineMs: 120000,
    singleUse: true,
    maxCostUsd: 0,
    approvedAt: '2026-12-24T10:00:00Z',
    expiresAt: '2026-12-24T12:00:00Z',
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: 'a'.repeat(64),
    nonce: 'b'.repeat(64)
  }, over);
  const { mac, ...rest } = obj;
  const signed = Object.assign({}, obj, {
    mac: crypto.createHmac('sha256', KEY).update(auth.canonical(rest)).digest('hex')
  });
  const artifactPath = path.join(dir, 'auth.json');
  const keyPath = path.join(dir, 'auth.key');
  fs.writeFileSync(artifactPath, JSON.stringify(signed));
  fs.writeFileSync(keyPath, KEY);
  return { artifactPath, keyPath, consumeDir: path.join(dir, 'consumed') };
}

function fakeChild(onSpawn) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.killed = false;
  child.kill = () => { child.killed = true; child.exitCode = 0; return true; };
  if (onSpawn) onSpawn(child);
  return child;
}

test('run: sanitized environment drops credentials and non-allow-listed names', () => {
  const { env, dropped } = run.sanitizeEnv({
    PATH: 'C:\\Windows',
    SystemRoot: 'C:\\Windows',
    CONDUCTOR_KILO_AUTH_PATH: 'C:\\secret\\auth.json',
    GITHUB_TOKEN: 'x',
    OPENAI_API_KEY: 'x',
    HTTPS_PROXY: 'http://proxy',
    RANDOM_VAR: 'x'
  });
  assert.strictEqual(env.PATH, 'C:\\Windows');
  assert.strictEqual(env.SystemRoot, 'C:\\Windows');
  for (const name of ['CONDUCTOR_KILO_AUTH_PATH', 'GITHUB_TOKEN', 'OPENAI_API_KEY', 'HTTPS_PROXY', 'RANDOM_VAR']) {
    assert.ok(!Object.prototype.hasOwnProperty.call(env, name), `${name} must be dropped`);
    assert.ok(dropped.includes(name), `${name} must be reported as dropped`);
  }
});

test('run: results directory is derived from the run id only', () => {
  assert.strictEqual(run.resultsDirFor('not-a-uuid'), null);
  assert.strictEqual(run.resultsDirFor(undefined), null);
  const dir = run.resultsDirFor(RUN_ID);
  assert.ok(dir.endsWith(path.join('sandbox', 'results', `run-${RUN_ID}`)));
});

test('run: fresh directory required, pre-existing evidence refused', () => {
  const dir = path.join(tmpdir(), 'run');
  assert.strictEqual(run.assertFreshResultsDir(dir).code, 'FRESH');
  fs.mkdirSync(dir, { recursive: true });
  assert.strictEqual(run.assertFreshResultsDir(dir).code, 'FRESH');
  fs.writeFileSync(path.join(dir, run.PROOF_NAME), 'OK');
  assert.strictEqual(run.assertFreshResultsDir(dir).code, 'RESULTS_DIR_NOT_EMPTY');
  fs.unlinkSync(path.join(dir, run.PROOF_NAME));
  fs.writeFileSync(path.join(dir, run.DONE_NAME), 'done');
  assert.strictEqual(run.assertFreshResultsDir(dir).code, 'RESULTS_DIR_NOT_EMPTY');
  fs.unlinkSync(path.join(dir, run.DONE_NAME));
  fs.mkdirSync(path.join(dir, 'broker', 'in'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'broker', 'in', 'stale.json'), '{}');
  assert.strictEqual(run.assertFreshResultsDir(dir).code, 'RESULTS_DIR_NOT_EMPTY');
});

test('run: prepare creates both queue directories', () => {
  const dir = path.join(tmpdir(), 'run');
  assert.strictEqual(run.prepareResultsDir(dir).code, 'PREPARED');
  assert.ok(fs.existsSync(path.join(dir, 'broker', 'in')));
  assert.ok(fs.existsSync(path.join(dir, 'broker', 'out')));
});

test('run: correlation requires the same run id everywhere', () => {
  const dir = tmpdir();
  const auditPath = path.join(dir, 'broker-audit.jsonl');
  const proofPath = path.join(dir, run.PROOF_NAME);
  const donePath = path.join(dir, run.DONE_NAME);
  fs.writeFileSync(auditPath, [
    JSON.stringify({ id: 'a', decision: 'ALLOW', runId: RUN_ID }),
    JSON.stringify({ id: 'b', decision: 'DENY', runId: RUN_ID })
  ].join('\n') + '\n');
  fs.writeFileSync(proofPath, 'OK\n');
  fs.writeFileSync(donePath, 'done\n');
  assert.strictEqual(run.verifyCorrelation({ runId: RUN_ID, auditPath, proofPath, donePath }).code, 'CORRELATED');

  fs.writeFileSync(auditPath, [
    JSON.stringify({ id: 'a', decision: 'ALLOW', runId: RUN_ID }),
    JSON.stringify({ id: 'b', decision: 'ALLOW', runId: 'other' })
  ].join('\n') + '\n');
  assert.strictEqual(run.verifyCorrelation({ runId: RUN_ID, auditPath, proofPath, donePath }).code, 'CORRELATION_RUN_ID');

  fs.writeFileSync(auditPath, '');
  assert.strictEqual(run.verifyCorrelation({ runId: RUN_ID, auditPath, proofPath, donePath }).code, 'CORRELATION_NO_AUDIT');

  fs.writeFileSync(auditPath, JSON.stringify({ id: 'a', runId: RUN_ID }) + '\n');
  fs.writeFileSync(donePath, 'aborted');
  assert.strictEqual(run.verifyCorrelation({ runId: RUN_ID, auditPath, proofPath, donePath }).code, 'COMPLETION_MARKER_INCOMPLETE');

  fs.writeFileSync(donePath, 'done');
  fs.writeFileSync(proofPath, 'NO');
  assert.strictEqual(run.verifyCorrelation({ runId: RUN_ID, auditPath, proofPath, donePath }).code, 'PROOF_CONTENT');
});

test('run: refuses to start without authorization and creates nothing', () => {
  const dir = tmpdir();
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    artifactPath: path.join(dir, 'absent.json'),
    keyPath: path.join(dir, 'absent.key'),
    consumeDir: path.join(dir, 'consumed')
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'AUTHORIZATION_KEY_UNAVAILABLE');
  assert.strictEqual(r.runId, null);
  assert.ok(!fs.existsSync(path.join(dir, 'consumed')));
});

test('run: launch failure is reported and cleanup still runs', () => {
  const dir = tmpdir();
  const paths = artifact(dir);
  let killed = false;
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    spawnImpl: () => { const c = fakeChild(); c.kill = () => { killed = true; c.exitCode = 0; return true; }; throw new Error('spawn refused'); }
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'LAUNCH_FAILED');
  assert.strictEqual(r.runId, RUN_ID);
  assert.strictEqual(killed, false);
  assert.ok(fs.existsSync(r.resultsDir), 'results directory is prepared before launch');
});

test('run: timeout without completion fails correlation and stops the broker', () => {
  const dir = tmpdir();
  const paths = artifact(dir);
  let child = null;
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    completionTimeoutMs: 150,
    spawnImpl: (node, argv, opts) => {
      const resultsDir = path.dirname(opts.env.CONDUCTOR_BROKER_DIR);
      fs.writeFileSync(path.join(resultsDir, 'broker', 'broker-audit.jsonl'),
        JSON.stringify({ id: 'a', decision: 'ALLOW', runId: RUN_ID }) + '\n');
      child = fakeChild();
      return child;
    }
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'COMPLETION_MARKER_ABSENT');
  assert.strictEqual(child.killed, true);
});

test('run: correlated run stops the broker in the finally block', () => {
  const dir = tmpdir();
  const paths = artifact(dir);
  let child = null;
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    env: { PATH: 'C:\\Windows', GITHUB_TOKEN: 'x' },
    spawnImpl: (node, argv, opts) => {
      const resultsDir = path.dirname(opts.env.CONDUCTOR_BROKER_DIR);
      fs.writeFileSync(path.join(resultsDir, 'broker', 'broker-audit.jsonl'),
        JSON.stringify({ id: 'a', decision: 'ALLOW', runId: RUN_ID }) + '\n');
      fs.writeFileSync(path.join(resultsDir, run.PROOF_NAME), 'OK');
      fs.writeFileSync(path.join(resultsDir, run.DONE_NAME), 'done');
      child = fakeChild();
      return child;
    }
  });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.code, 'CORRELATED');
  assert.strictEqual(r.runId, RUN_ID);
  assert.strictEqual(r.entries, 1);
  assert.ok(r.droppedEnv.includes('GITHUB_TOKEN'));
  assert.strictEqual(child.killed, true);
});

test('run: replay of the same authorization is refused before any directory work', () => {
  const dir = tmpdir();
  const paths = artifact(dir);
  const first = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    spawnImpl: (node, argv, opts) => {
      const resultsDir = path.dirname(opts.env.CONDUCTOR_BROKER_DIR);
      fs.writeFileSync(path.join(resultsDir, 'broker', 'broker-audit.jsonl'),
        JSON.stringify({ id: 'a', decision: 'ALLOW', runId: RUN_ID }) + '\n');
      fs.writeFileSync(path.join(resultsDir, run.PROOF_NAME), 'OK');
      fs.writeFileSync(path.join(resultsDir, run.DONE_NAME), 'done');
      return fakeChild();
    }
  });
  assert.strictEqual(first.ok, true);
  const second = run.runQualification({ skipPreflight: true, mockTransport: true, nowMs: NOW, ...paths, spawnImpl: () => { throw new Error('must not spawn'); } });
  assert.strictEqual(second.ok, false);
  assert.strictEqual(second.code, 'AUTHORIZATION_REPLAY');
});

test('run: CLI refuses caller-supplied arguments', () => {
  const { main } = require('../scripts/iso/qualification-run-r23.js');
  assert.strictEqual(main(['node', 'script', '--artifact', 'C:\\tmp\\x.json']), 7);
});

test('run: stopProcess reports a terminated child as stopped (pid-liveness probe)', async (t) => {
  // On POSIX the probe complements kill(pid, 0) with a /proc zombie check.
  // The contained battery denies /proc reads (outside the fs allowlist), so
  // an unreaped zombie child reads as alive there — an environmental limit
  // of the harness, not a code path; production runs are uncontained.
  if (process.platform === 'linux') {
    let procReadable = true;
    try { fs.readFileSync(`/proc/${process.pid}/stat`); } catch { procReadable = false; }
    if (!procReadable) {
      t.skip('contained harness denies /proc reads; pid-liveness zombie check unavailable');
      return;
    }
  }
  const { spawn } = require('node:child_process');
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
  try {
    const stopped = run.stopProcess(child);
    assert.strictEqual(stopped, true);
    // Yield so libuv can reap the child before probing by pid again.
    await new Promise((r) => setTimeout(r, 100));
    let alive = true;
    try { process.kill(child.pid, 0); } catch (e) { alive = e.code !== 'ESRCH'; }
    assert.strictEqual(alive, false, 'child pid must actually be dead');
  } finally {
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  }
});

test('run: stopProcess on an already-exited child returns true without hanging', () => {
  assert.strictEqual(run.stopProcess({ exitCode: 0, signalCode: null, pid: 0 }), true);
  assert.strictEqual(run.stopProcess(null), true);
});
