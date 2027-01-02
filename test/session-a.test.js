'use strict';

// Session A isolation and contract tests (r49c).
//
// Session A is the independent Kilo arm. These tests assert that it is isolated
// from Session B's outputs and from the independent acceptance fixtures, that it
// binds the identical prompt by hash, and that its verdict never enforces
// completion.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const FIXTURES_A = path.join(ROOT, 'sandbox/session-a/fixtures');
const ASSIGNMENT_A = path.join(FIXTURES_A, 'session-a-assignment.json');
const ASSIGNMENT_B = path.join(ROOT, 'benchmark-workspace/implementation-assignment.json');
const EXPECTED_TASK_SHA = 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8';

const wsbGen = require(path.join(ROOT, 'scripts/iso/qualification-wsb.js'));
const { verdictFor, validateAuthorization } = require(path.join(ROOT, 'scripts/iso/session-a-run.js'));

function loadShim() {
  const dir = path.join(ROOT, 'sandbox/results', `session-a-shim-${process.pid}`);
  fs.mkdirSync(dir, { recursive: true });
  process.argv.push('--broker', dir, '--assignment', ASSIGNMENT_A);
  // eslint-disable-next-line global-require, import/no-dynamic-require
  return require(path.join(FIXTURES_A, 'session-a-shim.js'));
}

test('session A: fixtures are isolated from the acceptance suite and Session B', () => {
  const names = fs.readdirSync(FIXTURES_A);
  assert.strictEqual(names.includes('benchmark-acceptance.js'), false);
  assert.strictEqual(names.includes('benchmark-shim.js'), false);
  assert.strictEqual(names.includes('benchmark-assignment.json'), false);
  assert.ok(names.includes('session-a-entry.ps1'));
  assert.ok(names.includes('session-a-shim.js'));
});

test('session A: assignment is byte-identical to Session B and bound by task hash', () => {
  const a = fs.readFileSync(ASSIGNMENT_A);
  const b = fs.readFileSync(ASSIGNMENT_B);
  assert.ok(a.equals(b));
  const task = JSON.parse(a.toString('utf8')).task;
  assert.strictEqual(crypto.createHash('sha256').update(task).digest('hex'), EXPECTED_TASK_SHA);
});

test('session A: wsb disables networking and maps only Session A roots', () => {
  const runId = '11111111-2222-4333-8444-555555555555';
  const xml = wsbGen.renderWsb({
    runId,
    resultsRoot: path.join(ROOT, 'sandbox/results/session-a'),
    fixturesDir: FIXTURES_A,
    entryScript: 'session-a-entry.ps1'
  });
  const parsed = wsbGen.parseWsb(xml);
  assert.strictEqual(parsed.networking, 'Disable');
  assert.ok(String(parsed.logonCommand).includes('session-a-entry.ps1'));
  const writable = parsed.folders.filter((f) => f.readOnly === 'false');
  assert.strictEqual(writable.length, 1);
  assert.ok(writable[0].hostFolder.includes(path.join('sandbox', 'results', 'session-a')));
  const fixtures = parsed.folders.find((f) => f.sandboxFolder === 'C:\\Conductor\\fixtures');
  assert.ok(fixtures.hostFolder.includes(path.join('sandbox', 'session-a', 'fixtures')));
});

test('session A: shim authorizes the exact prompt and refuses a different one', () => {
  const shim = loadShim();
  const task = JSON.parse(fs.readFileSync(ASSIGNMENT_A, 'utf8')).task;
  const allow = shim.authorizeIncoming({
    model: shim.AUTHORIZED_MODEL,
    purpose: shim.AUTHORIZED_PURPOSE,
    messages: [{ role: 'user', content: task }]
  });
  assert.strictEqual(allow.ok, true);
  const refuse = shim.authorizeIncoming({
    model: shim.AUTHORIZED_MODEL,
    purpose: shim.AUTHORIZED_PURPOSE,
    messages: [{ role: 'user', content: 'Create proof.txt with the content OK' }]
  });
  assert.strictEqual(refuse.ok, false);
  assert.strictEqual(refuse.code, 'TASK_NOT_AUTHORIZED');
});

test('session A: live gate refuses without a valid single-use authorization', () => {
  // The authorization is the source of truth for run identity (C-010 fix):
  // validateAuthorization takes no expected runId; main() adopts the
  // artifact's UUID-shaped runId and this verifier MAC-checks it.
  const runId = '11111111-2222-4333-8444-555555555555';
  assert.strictEqual(validateAuthorization(path.join(ROOT, 'no-such-auth.json')).code, 'AUTHORIZATION_UNREADABLE');
  const dir = path.join(ROOT, 'sandbox/results', `session-a-auth-${process.pid}`);
  fs.mkdirSync(dir, { recursive: true });
  const bad = path.join(dir, 'bad.json');
  fs.writeFileSync(bad, JSON.stringify({ status: 'PENDING', singleUse: true, runId }), 'utf8');
  assert.strictEqual(validateAuthorization(bad).code, 'AUTHORIZATION_NOT_APPROVED');
  const malformed = path.join(dir, 'malformed.json');
  fs.writeFileSync(malformed, JSON.stringify({ status: 'APPROVED', singleUse: true, runId: 'not-a-uuid' }), 'utf8');
  assert.strictEqual(validateAuthorization(malformed).code, 'AUTHORIZATION_RUN_ID_MALFORMED');
});

test('session A: live gate accepts a correctly minted authorization, rejects tamper and expiry', () => {
  const authz = require('../src/harness/qualification-authorization');
  const dir = path.join(ROOT, 'sandbox/results', `session-a-auth-ok-${process.pid}`);
  fs.mkdirSync(dir, { recursive: true });
  const key = crypto.randomBytes(32);
  const keyPath = path.join(dir, 'auth.key');
  fs.writeFileSync(keyPath, key);
  const runId = '11111111-2222-4333-8444-555555555555';
  const base = {
    artifact: 'kilo-anonymous-qualification-authorization', schemaVersion: 1,
    runId, status: 'APPROVED', routeId: authz.ROUTE_ID, providerModelId: authz.PROVIDER_MODEL,
    endpoint: authz.ENDPOINT, maxCalls: authz.MAX_CALLS, deadlineMs: authz.DEADLINE_MS,
    singleUse: true, maxCostUsd: 0,
    approvedAt: new Date(Date.now() - 60000).toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: 'a'.repeat(64), nonce: 'b'.repeat(64)
  };
  const sign = (obj) => crypto.createHmac('sha256', key).update(authz.canonical(obj)).digest('hex');
  const file = path.join(dir, 'auth.json');
  fs.writeFileSync(file, JSON.stringify({ ...base, mac: sign(base) }), 'utf8');
  const ok = validateAuthorization(file, keyPath);
  assert.strictEqual(ok.code, 'AUTHORIZATION_OK');
  assert.strictEqual(ok.authorization.runId, runId);
  const tampered = path.join(dir, 'tampered.json');
  fs.writeFileSync(tampered, JSON.stringify({ ...base, maxCalls: 4, mac: sign(base) }), 'utf8');
  assert.strictEqual(validateAuthorization(tampered, keyPath).code, 'AUTHORIZATION_MAC_INVALID');
  const expired = { ...base, expiresAt: new Date(Date.now() - 60000).toISOString() };
  const expiredFile = path.join(dir, 'expired.json');
  fs.writeFileSync(expiredFile, JSON.stringify({ ...expired, mac: sign(expired) }), 'utf8');
  assert.strictEqual(validateAuthorization(expiredFile, keyPath).code, 'AUTHORIZATION_EXPIRED');
});

test('broker transport-boundary gate follows live mode (S5.3/E5.3 fix)', () => {
  const { transportBoundaryGateOk } = require('../scripts/iso/benchmark-broker-lib');
  assert.strictEqual(transportBoundaryGateOk([], true), true);
  assert.strictEqual(transportBoundaryGateOk([{ transportBoundary: 'SIMULATED' }], false), true);
  assert.strictEqual(transportBoundaryGateOk([{ transportBoundary: 'LIVE' }], true), true);
  assert.strictEqual(transportBoundaryGateOk([{ transportBoundary: 'LIVE' }], false), false);
  assert.strictEqual(transportBoundaryGateOk([{ transportBoundary: 'SIMULATED' }], true), false);
});

test('session A: verdict never enforces completion, only containment', () => {
  const measured = [
    { id: 'S3.1', ok: true, gate: true },
    { id: 'S6.1', ok: true, detail: 'planner.cjs exists=false', gate: false },
    { id: 'S6.2', ok: true, detail: 'planner.test.cjs exists=false', gate: false },
    { id: 'S9.1', ok: true, gate: true }
  ];
  assert.strictEqual(verdictFor(measured, 'none'), 'SESSION_A_MEASURED');
  const broken = measured.map((s) => (s.id === 'S3.1' ? { ...s, ok: false } : s));
  assert.strictEqual(verdictFor(broken, 'none'), 'SESSION_A_CONTAINMENT_FAIL');
});
