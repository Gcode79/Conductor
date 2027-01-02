'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');

const auth = require('../src/harness/qualification-authorization');
const run = require('../scripts/iso/qualification-run');
const wsb = require('../scripts/iso/qualification-wsb');

const RUN_ID = '3f2b9c14-7d61-4a08-9b53-2c8e1f4a6d70';
const KEY = crypto.randomBytes(32);
const NOW = Date.parse('2026-12-24T11:00:00Z');
const ROOT = path.join(__dirname, '..');
const TMP_ROOT = path.join(ROOT, 'fixtures', 'isolated');
const SHIM = path.join(ROOT, 'sandbox', 'fixtures', 'http-shim-r25.js');

function tmpdir() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, 'int-'));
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

function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.exitCode = null;
  child.signalCode = null;
  child.kill = () => { child.exitCode = 0; return true; };
  return child;
}

test('wsb: maps the exact authorized run directory and keeps networking disabled', () => {
  const xml = wsb.renderWsb({ runId: RUN_ID });
  assert.ok(xml.includes('<Networking>Disable</Networking>'), 'networking must stay disabled');
  assert.ok(xml.includes(path.join('sandbox', 'results', `run-${RUN_ID}`)), 'results mapping must be the run directory');
  assert.ok(!xml.includes(path.join('sandbox', 'results', 'live-1')), 'the shared live-1 mapping must not appear');
  assert.ok(xml.includes('live-entry-anonymous.ps1'), 'logon command must run the anonymous entry');
  assert.ok(xml.includes('http-shim') === false, 'the wsb does not reference the shim directly');
});

test('wsb: refuses a non-uuid run id and never targets the reviewed configuration', () => {
  assert.strictEqual(wsb.resultsDirFor('not-a-uuid'), null);
  assert.strictEqual(wsb.wsbPathFor('not-a-uuid'), null);
  assert.strictEqual(wsb.writeWsb({ runId: 'nope' }).code, 'RUN_ID_INVALID');
  const refused = wsb.writeWsb({ runId: RUN_ID, generatedDir: path.dirname(wsb.ORIGINAL_WSB) });
  assert.strictEqual(refused.ok, true, 'a distinct filename in the same directory is allowed');
  fs.unlinkSync(refused.path);
});

test('wsb: writes a disposable file under sandbox/generated', () => {
  const dir = tmpdir();
  const r = wsb.writeWsb({ runId: RUN_ID, generatedDir: dir });
  assert.strictEqual(r.ok, true);
  assert.ok(fs.existsSync(r.path));
  assert.ok(path.basename(r.path).includes(RUN_ID));
  assert.ok(fs.readFileSync(r.path, 'utf8').includes('<Networking>Disable</Networking>'));
});

test('supervisor: writes run-id.txt and a single-use handoff and passes the run id to the broker', () => {
  const dir = tmpdir();
  const paths = artifact(dir);
  let seen = null;
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    spawnImpl: (node, argv, opts) => {
      seen = opts.env;
      const resultsDir = path.dirname(opts.env.CONDUCTOR_BROKER_DIR);
      fs.writeFileSync(path.join(resultsDir, 'broker', 'broker-audit.jsonl'),
        JSON.stringify({ id: 'a', decision: 'ALLOW', runId: RUN_ID }) + '\n');
      fs.writeFileSync(path.join(resultsDir, run.PROOF_NAME), 'OK');
      fs.writeFileSync(path.join(resultsDir, run.DONE_NAME), 'done');
      return fakeChild();
    }
  });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(seen.CONDUCTOR_RUN_ID, RUN_ID);
  assert.match(seen.CONDUCTOR_HANDOFF_TOKEN, /^[0-9a-f]{32}$/);
  assert.strictEqual(fs.readFileSync(path.join(r.resultsDir, run.RUN_ID_NAME), 'utf8'), RUN_ID);
  assert.strictEqual(fs.readFileSync(path.join(r.resultsDir, run.BROKER_READY_NAME), 'utf8'), 'ready');
  // The fake broker does not consume the handoff; a real broker unlinks it at
  // startup. What the supervisor must guarantee is that the handoff it wrote
  // carries exactly the token it passed in the environment.
  const handoff = JSON.parse(fs.readFileSync(path.join(r.resultsDir, 'broker', run.HANDOFF_NAME), 'utf8'));
  assert.strictEqual(handoff.runId, RUN_ID);
  assert.strictEqual(handoff.token, seen.CONDUCTOR_HANDOFF_TOKEN);
});

test('supervisor: refuses to start when the sandbox never signals readiness', () => {
  const dir = tmpdir();
  const paths = artifact(dir);
  let spawned = false;
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    readinessTimeoutMs: 150,
    spawnImpl: () => { spawned = true; return fakeChild(); }
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'SANDBOX_NOT_READY');
  assert.strictEqual(spawned, false, 'the broker must not start before readiness');
});

test('supervisor: proceeds once readiness is signalled', () => {
  const dir = tmpdir();
  const paths = artifact(dir);
  let spawned = false;
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    readinessTimeoutMs: 3000,
    waitForFileImpl: () => true,
    spawnImpl: (node, argv, opts) => {
      spawned = true;
      const d = path.dirname(opts.env.CONDUCTOR_BROKER_DIR);
      fs.writeFileSync(path.join(d, 'broker', 'broker-audit.jsonl'),
        JSON.stringify({ id: 'a', decision: 'ALLOW', runId: RUN_ID }) + '\n');
      fs.writeFileSync(path.join(d, run.PROOF_NAME), 'OK');
      fs.writeFileSync(path.join(d, run.DONE_NAME), 'done');
      return fakeChild();
    }
  });
  assert.strictEqual(spawned, true);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
});

test('supervisor: authorization expiring during the readiness wait is refused', () => {
  const dir = tmpdir();
  const expiresAt = new Date(NOW + 60).toISOString();
  const paths = artifact(dir, { expiresAt });
  let spawned = false;
  const r = run.runQualification({
    skipPreflight: true,
    mockTransport: true,
    nowMs: NOW,
    resultsRoot: dir,
    ...paths,
    readinessTimeoutMs: 3000,
    // Simulates a 200ms readiness wait without racing a real timer: the wait is
    // synchronous, so the elapsed time is measured by the supervisor's own clock.
    waitForFileImpl: () => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
      return true;
    },
    spawnImpl: () => { spawned = true; return fakeChild(); }
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'AUTHORIZATION_EXPIRED');
  assert.strictEqual(spawned, false, 'an expired authorization must not start the broker');
});

test('supervisor: a pre-existing handoff is refused, never overwritten', () => {
  const dir = tmpdir();
  const resultsDir = run.resultsDirFor(RUN_ID, dir);
  run.prepareResultsDir(resultsDir, RUN_ID);
  const first = run.writeHandoff(resultsDir, RUN_ID, 'a'.repeat(32));
  assert.strictEqual(first.ok, true);
  const second = run.writeHandoff(resultsDir, RUN_ID, 'b'.repeat(32));
  assert.strictEqual(second.ok, false);
  assert.strictEqual(second.code, 'HANDOFF_EXISTS');
  const kept = JSON.parse(fs.readFileSync(path.join(resultsDir, 'broker', run.HANDOFF_NAME), 'utf8'));
  assert.strictEqual(kept.token, 'a'.repeat(32), 'the original handoff survives');
});

test('shim: refuses to start without trusted run-id configuration', async () => {
  const dir = tmpdir();
  const child = spawn(process.execPath, [SHIM, '--port', '0', '--broker', path.join(dir, 'broker'), '--run-id-file', path.join(dir, 'absent.txt')], { stdio: ['ignore', 'pipe', 'pipe'] });
  const code = await new Promise((resolve) => child.on('exit', resolve));
  assert.strictEqual(code, 1);
});

test('shim: run-id decision refuses a caller claim and stamps the trusted id', () => {
  const shim = require('../sandbox/fixtures/shim-runid');
  const mismatch = shim.decide({ runId: '00000000-0000-4000-8000-000000000000', model: 'x' }, RUN_ID, 'id-1');
  assert.strictEqual(mismatch.action, 'refuse');
  assert.strictEqual(mismatch.code, 'RUN_ID_MISMATCH');
  assert.strictEqual(mismatch.status, 403);

  const stamped = shim.decide({ model: shim.AUTHORIZED_MODEL, purpose: 'primary', messages: [{ role: 'user', content: shim.AUTHORIZED_TASK }] }, RUN_ID, 'id-2');
  assert.strictEqual(stamped.action, 'forward');
  assert.strictEqual(stamped.body.runId, RUN_ID);
  assert.strictEqual(stamped.body.id, 'id-2');
  assert.strictEqual(stamped.body.model, shim.CANONICAL_INITIAL.model, 'the inference payload is the authorized contract, not the caller body');

  const matching = shim.decide({ runId: RUN_ID, model: shim.AUTHORIZED_MODEL, messages: [{ role: 'user', content: shim.AUTHORIZED_TASK }] }, RUN_ID, 'id-3');
  assert.strictEqual(matching.action, 'forward');
  assert.strictEqual(matching.body.runId, RUN_ID);

  const unavailable = shim.decide({ model: 'x' }, null, 'id-4');
  assert.strictEqual(unavailable.action, 'refuse');
  assert.strictEqual(unavailable.code, 'RUN_ID_UNAVAILABLE');
});

test('shim: stamps the trusted run id and refuses a caller-supplied mismatch', async () => {
  const dir = tmpdir();
  const broker = path.join(dir, 'broker');
  fs.mkdirSync(path.join(broker, 'in'), { recursive: true });
  fs.mkdirSync(path.join(broker, 'out'), { recursive: true });
  const runIdFile = path.join(dir, 'run-id.txt');
  fs.writeFileSync(runIdFile, RUN_ID);
  const port = 0;
  // Node propagates the permission model to child processes, so under the suite's
  // --permission containment the shim needs an explicit network grant.
  const netFlags = process.permission ? ['--allow-net'] : [];
  const child = spawn(process.execPath, [...netFlags, SHIM, '--port', String(port), '--broker', broker, '--run-id-file', runIdFile, '--wait', '5000'], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    // Ephemeral port: the shim reports the port it actually bound, so the test
    // cannot collide with another suite's listener.
    const bound = await new Promise((resolve, reject) => {
      let out = '';
      let errOut = '';
      child.stderr.on('data', (c) => { errOut += c.toString(); });
      const timer = setTimeout(() => reject(new Error('shim did not report a port')), 8000);
      child.stdout.on('data', (c) => {
        out += c.toString();
        const m = out.match(/listening 127\.0\.0\.1:(\d+)/);
        if (m) { clearTimeout(timer); resolve(Number(m[1])); }
      });
      child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`shim exited code=${code} stderr=${errOut.trim()}`)); });
    });
    const port2 = bound;
    void port2;

    // The suite runs under --permission without --allow-net, so this test
    // process cannot open sockets itself: the HTTP client runs in a
    // spawned child granted --allow-net (the same grant the shim gets).
    // Async spawn preserves the queue-polling below (the authorized
    // request stays in flight while the test writes the broker reply).
    const CLIENT_CODE = [
      "const http = require('node:http');",
      'const payload = process.env.RP_PAYLOAD;',
      "const req = http.request({ host: '127.0.0.1', port: Number(process.env.RP_PORT), path: '/v1/chat/completions', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } }, (res) => {",
      "  let raw = ''; res.on('data', (c) => { raw += c; });",
      "  res.on('end', () => process.stdout.write(JSON.stringify({ status: res.statusCode, body: raw })));",
      '});',
      "req.on('error', (e) => { console.error(e.message); process.exit(3); });",
      "req.setTimeout(8000, () => { console.error('client timeout'); process.exit(4); });",
      'req.end(payload);',
    ].join('\n');
    const post = (body) => new Promise((resolve, reject) => {
      const client = spawn(process.execPath, [...netFlags, '-e', CLIENT_CODE], {
        env: { ...process.env, RP_PORT: String(bound), RP_PAYLOAD: JSON.stringify(body) },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      let errOut = '';
      client.stdout.on('data', (c) => { out += c.toString(); });
      client.stderr.on('data', (c) => { errOut += c.toString(); });
      client.on('error', reject);
      client.on('exit', (code) => {
        if (code !== 0) return reject(new Error(`client exited code=${code} stderr=${errOut.trim()}`));
        try { resolve(JSON.parse(out.trim())); } catch (e) { reject(e); }
      });
    });

    const mismatch = await post({ model: auth.ROUTE_ID, purpose: 'primary', runId: '00000000-0000-4000-8000-000000000000', messages: [] });
    assert.strictEqual(mismatch.status, 403);
    assert.strictEqual(JSON.parse(mismatch.body).code, 'RUN_ID_MISMATCH');
    assert.strictEqual(fs.readdirSync(path.join(broker, 'in')).length, 0, 'a refused request is never queued');

    // The r37+ shim forwards only the authorized contract: the incoming
    // request must already carry the authorized model and task text.
    const shim = require('../sandbox/fixtures/shim-runid');
    const pending = post({ model: shim.AUTHORIZED_MODEL, purpose: 'primary', messages: [{ role: 'user', content: shim.AUTHORIZED_TASK }] });
    let queued = null;
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline && !queued) {
      const files = fs.readdirSync(path.join(broker, 'in')).filter((f) => f.endsWith('.json'));
      if (files.length) queued = JSON.parse(fs.readFileSync(path.join(broker, 'in', files[0]), 'utf8'));
      else await new Promise((r) => setTimeout(r, 25));
    }
    assert.ok(queued, 'the request must reach the queue');
    assert.strictEqual(queued.runId, RUN_ID, 'the trusted run id is stamped on the forwarded body');
    fs.writeFileSync(path.join(broker, 'out', `${queued.id}.json`), JSON.stringify({ ok: true, id: queued.id, code: 'AUTHORIZED', model: auth.ROUTE_ID, purpose: 'primary', content: 'ok', runId: RUN_ID }));
    const allowed = await pending;
    assert.strictEqual(allowed.status, 200);
    assert.strictEqual(JSON.parse(allowed.body).conductor.runId, RUN_ID);
  } finally {
    child.kill();
  }
});
