'use strict';

// Focused regression coverage for the r14 amendment:
//   - host broker mechanical limits (5 calls, 120 s monotonic deadline,
//     atomic reservation, no caller override, fail closed)
//   - anchor path correction, target dedupe, and removal of destructive
//     production verification commands
//
// Deterministic mock inference only. No provider is contacted.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BROKER = path.join(ROOT, 'scripts', 'iso', 'file-broker.js');
const MODEL = 'kilo/nvidia/nemotron-3.5-super-vl:free';

function makeDir(tag) {
  const d = path.join(ROOT, 'test', 'fixtures', `tmp-limits-${process.pid}-${tag}`);
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(path.join(d, 'in'), { recursive: true });
  fs.mkdirSync(path.join(d, 'out'), { recursive: true });
  return d;
}

function writeReq(dir, id, body) {
  const req = Object.assign({ id, model: MODEL, purpose: 'primary', maxTokens: 256 }, body);
  fs.writeFileSync(path.join(dir, 'in', `${id}.json`), JSON.stringify(req), 'utf8');
}

// Seed the broker's own durable state file so the deadline scenarios are
// deterministic. The previous form (CONDUCTOR_DEADLINE_MS=1 against a fresh
// broker) raced process startup: whether the 1 ms deadline had already
// expired by the time drain() ran depended on host speed, so on fast hosts
// the request was legitimately dispatched. Seeding startedAtEpochMs is the
// broker's supported cross-restart mechanism, not a test hook: it exercises
// exactly the restored-elapsed-time path a restarted supervisor hits.
function seedBrokerState(dir, startedAgoMs) {
  fs.writeFileSync(path.join(dir, 'broker-state.json'), JSON.stringify({
    seen: {}, primarySeen: {}, startedAtEpochMs: Date.now() - startedAgoMs
  }), 'utf8');
}


function runBroker(dir, env) {
  const r = spawnSync(process.execPath, [BROKER, '--once'], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { CONDUCTOR_BROKER_DIR: dir, CONDUCTOR_BROKER_MODE: 'MOCK' }, env || {})
  });
  return r;
}

function readOut(dir, id) {
  const p = path.join(dir, 'out', `${id}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function auditLines(dir) {
  const p = path.join(dir, 'broker-audit.jsonl');
  if (!fs.existsSync(p)) return [];
  return fs.readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}

test('broker defaults to a five-call budget', () => {
  const dir = makeDir('default-budget');
  writeReq(dir, 'a1', {});
  const r = runBroker(dir);
  assert.strictEqual(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim());
  assert.strictEqual(out.callBudget, 5);
  assert.strictEqual(out.deadlineMs, 120000);
});

test('sixth request is refused with SCOPE_EXCEEDED', () => {
  const dir = makeDir('budget-exhaust');
  for (let i = 1; i <= 6; i++) writeReq(dir, `b${i}`, { runId: 'r1' });
  const r = runBroker(dir);
  assert.strictEqual(r.status, 0, r.stderr);
  for (let i = 1; i <= 5; i++) {
    assert.strictEqual(readOut(dir, `b${i}`).code, 'AUTHORIZED', `b${i} should be authorized`);
  }
  const sixth = readOut(dir, 'b6');
  assert.strictEqual(sixth.code, 'SCOPE_EXCEEDED');
  assert.match(sixth.detail, /5\/5/);
});

test('caller cannot override the budget or deadline', () => {
  const dir = makeDir('caller-override');
  writeReq(dir, 'c1', { budget: 999 });
  writeReq(dir, 'c2', { callBudget: 999 });
  writeReq(dir, 'c3', { remainingCalls: 999 });
  const r = runBroker(dir);
  assert.strictEqual(r.status, 0, r.stderr);
  for (const id of ['c1', 'c2', 'c3']) {
    assert.strictEqual(readOut(dir, id).code, 'SCOPE_EXCEEDED', `${id} must be refused`);
  }
});

test('an unparseable limit fails closed at startup', () => {
  const dir = makeDir('fail-closed');
  writeReq(dir, 'd1', {});
  const r = runBroker(dir, { CONDUCTOR_MAX_CALLS_PER_RUN: 'lots' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /invalid limit/);
  assert.strictEqual(readOut(dir, 'd1'), null, 'no request may be served');
});

test('an expired deadline refuses dispatch', () => {
  const dir = makeDir('deadline');
  seedBrokerState(dir, 10000); // deadline already expired before the drain begins
  writeReq(dir, 'e1', {});
  const r = runBroker(dir, { CONDUCTOR_DEADLINE_MS: '1' });
  assert.strictEqual(r.status, 0, r.stderr);
  const audit = auditLines(dir);
  const stops = audit.filter((l) => l.decision === 'STOP' && l.code === 'DEADLINE_EXCEEDED');
  const out = readOut(dir, 'e1');
  // A refusal is recorded either as a STOP audit entry (the deadline had already
  // expired when the drain began) or as a per-request DEADLINE_EXCEEDED response
  // (it expired during the drain). Both are refusals; neither dispatches.
  const refused = stops.length === 1 || (out !== null && out.code === 'DEADLINE_EXCEEDED');
  assert.strictEqual(refused, true, `no refusal recorded: ${JSON.stringify(audit)}`);
  assert.strictEqual(audit.filter((l) => l.decision === 'ALLOW').length, 0);
  if (out !== null) assert.strictEqual(out.ok, false);
});

test('reservation is taken before dispatch and audited per call', () => {
  const dir = makeDir('reservation');
  for (let i = 1; i <= 3; i++) writeReq(dir, `f${i}`, { runId: 'r2' });
  const r = runBroker(dir);
  assert.strictEqual(r.status, 0, r.stderr);
  const allows = auditLines(dir).filter((l) => l.decision === 'ALLOW');
  assert.strictEqual(allows.length, 3);
  assert.deepStrictEqual(allows.map((l) => l.callsUsed), [1, 2, 3]);
  for (const l of allows) {
    assert.strictEqual(l.callBudget, 5);
    assert.strictEqual(l.deadlineMs, 120000);
    assert.ok(Number.isInteger(l.elapsedMs));
  }
});

test('paid fallback remains forbidden', () => {
  const dir = makeDir('fallback');
  writeReq(dir, 'g1', { fallback: true });
  writeReq(dir, 'g2', { allowFallback: true });
  const r = runBroker(dir);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(readOut(dir, 'g1').code, 'FALLBACK_FORBIDDEN');
  assert.strictEqual(readOut(dir, 'g2').code, 'FALLBACK_FORBIDDEN');
});

test('anchor script uses the verified anchor path and no anchor-protected dir', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'harden-anchor-acl.ps1'), 'utf8');
  assert.ok(src.includes("$anchor   = Join-Path $root 'verifier-registry.anchor.json'"),
    'anchor must resolve directly under baseline\\accountability');
  assert.ok(!src.includes("Join-Path $root 'anchor-protected'"),
    'the nonexistent anchor-protected path must be gone');
});

test('anchor script contains no destructive production verification commands', () => {
  const wrapper = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'harden-anchor-acl.ps1'), 'utf8');
  const common = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'acl-common.ps1'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'acl-harden-core.ps1'), 'utf8');
  for (const src of [wrapper, common, core]) {
    for (const bad of ['Add-Content', 'Remove-Item']) {
      assert.ok(!src.includes(bad), `${bad} must not appear in the ACL scripts`);
    }
  }
  assert.ok(core.includes('Compare-EffectiveAccess'), 'non-destructive effective access must be used');
  assert.ok(common.includes('Get-AncestorRisk'), 'ancestor risk must be inspected');
  assert.ok(wrapper.includes('verificationDetail'), 'the wrapper must report effective access');
});

test('anchor script deduplicates canonical target paths', () => {
  const core = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'acl-harden-core.ps1'), 'utf8');
  const common = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'acl-common.ps1'), 'utf8');
  assert.ok(core.includes('duplicate canonical path'), 'duplicate detection must exist');
  assert.ok(core.includes('Test-TargetContract'), 'the contract must be validated');
  assert.ok(common.includes('function Get-CanonicalPath'), 'targets must be canonicalised');
});

test('sandbox P8 assertion targets the verified anchor path', () => {
  const src = fs.readFileSync(path.join(ROOT, 'sandbox', 'fixtures', 'sandbox-probe.ps1'), 'utf8');
  assert.ok(src.includes('baseline\\accountability\\verifier-registry.anchor.json'),
    'P8 must probe the real anchor');
  assert.ok(!src.includes('anchor-protected'), 'P8 must not probe the nonexistent directory');
});

test('a delayed upstream is cancelled at the deadline and consumes the call', () => {
  const dir = makeDir('cancel');
  writeReq(dir, 'h1', { runId: 'r3' });
  const r = runBroker(dir, { CONDUCTOR_MOCK_DELAY_MS: '500', CONDUCTOR_DEADLINE_MS: '100' });
  assert.strictEqual(r.status, 0, r.stderr);
  const out = readOut(dir, 'h1');
  assert.strictEqual(out.code, 'CANCELLED');
  assert.strictEqual(out.callConsumed, true);
  assert.strictEqual(out.providerContacted, false);
  const cancels = auditLines(dir).filter((l) => l.decision === 'CANCEL');
  assert.strictEqual(cancels.length, 1);
  assert.strictEqual(cancels[0].callsUsed, 1, 'the cancelled call must remain consumed');
});

test('no dispatch occurs after the deadline expires', () => {
  const dir = makeDir('no-dispatch');
  seedBrokerState(dir, 10000); // deadline already expired before the drain begins
  writeReq(dir, 'i1', {});
  const r = runBroker(dir, { CONDUCTOR_DEADLINE_MS: '1' });
  assert.strictEqual(r.status, 0, r.stderr);
  const audit = auditLines(dir);
  const out = readOut(dir, 'i1');
  const stops = audit.filter((l) => l.decision === 'STOP' && l.code === 'DEADLINE_EXCEEDED');
  const refused = stops.length === 1 || (out !== null && out.code === 'DEADLINE_EXCEEDED');
  assert.strictEqual(refused, true, `no refusal recorded: ${JSON.stringify(audit)}`);
  if (out !== null) assert.strictEqual(out.ok, false, 'nothing may be authorized after the deadline');
  const allows = audit.filter((l) => l.decision === 'ALLOW');
  assert.strictEqual(allows.length, 0, 'nothing may be authorized after the deadline');
});

test('a failed dispatch cannot refund a consumed call', () => {
  const src = fs.readFileSync(BROKER, 'utf8');
  assert.ok(!src.includes('function release('), 'the refund path must be gone');
  assert.ok(!/\brelease\(/.test(src), 'no call site may refund a reservation');
  assert.ok(src.includes('DISPATCH_FAILED'), 'dispatch failure must be audited');
  assert.ok(src.includes('callConsumed: true'), 'dispatch failure must record the call as consumed');
});

test('auxiliary purposes can be restricted to primary only', () => {
  const dir = makeDir('aux-restrict');
  writeReq(dir, 'j1', { purpose: 'primary', runId: 'r4' });
  writeReq(dir, 'j2', { purpose: 'title', maxTokens: 32, runId: 'r4' });
  writeReq(dir, 'j3', { purpose: 'summary', runId: 'r4' });
  const r = runBroker(dir, { CONDUCTOR_ALLOWED_PURPOSES: 'primary' });
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(readOut(dir, 'j1').code, 'AUTHORIZED');
  assert.strictEqual(readOut(dir, 'j2').code, 'PURPOSE_NOT_AUTHORIZED');
  assert.strictEqual(readOut(dir, 'j3').code, 'PURPOSE_NOT_AUTHORIZED');
});

test('live entry script exists and asserts primary-only auxiliary denial', () => {
  const p = path.join(ROOT, 'sandbox', 'fixtures', 'live-entry.ps1');
  assert.ok(fs.existsSync(p), 'live-entry.ps1 must be prepared');
  const src = fs.readFileSync(p, 'utf8');
  assert.ok(src.includes('UNEXPECTED-ALLOW'), 'auxiliary allow must be flagged');
  assert.ok(src.includes('sixth'), 'budget exhaustion must be asserted');
  assert.ok(src.includes('no retry'), 'single attempt must be documented');
});

test('acl-common cross-validates against the native Windows access check', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'acl-common.ps1'), 'utf8');
  assert.ok(src.includes('GetEffectiveRightsFromAclW'), 'native API must be used');
  assert.ok(src.includes('advapi32.dll'), 'the OS DLL must be the source');
  assert.ok(src.includes('function Compare-EffectiveAccess'), 'comparison helper must exist');
  assert.ok(src.includes('function Get-NativeEffectiveRights'), 'native helper must exist');
});

test('both deadline refusal paths produce zero transport dispatches', () => {
  // Path 1: the deadline has already expired when the drain begins, so the
  // broker records a STOP and never reaches the queue.
  const early = makeDir('deadline-early');
  seedBrokerState(early, 10000);
  writeReq(early, 'p1', {});
  const r1 = runBroker(early, { CONDUCTOR_DEADLINE_MS: '1' });
  assert.strictEqual(r1.status, 0, r1.stderr);

  const earlyAudit = auditLines(early);
  assert.strictEqual(earlyAudit.filter((l) => l.decision === 'ALLOW').length, 0,
    'early: no dispatch may be authorized');
  assert.ok(earlyAudit.some((l) => l.decision === 'STOP' && l.code === 'DEADLINE_EXCEEDED'),
    'early: the drain must record a deadline STOP');
  assert.deepStrictEqual(fs.readdirSync(path.join(early, 'out')), [],
    'early: no response may be produced for a queued request after the deadline');

  // Path 2: the deadline expires during the drain. The broker starts ~2.2 s
  // into a 3 s budget (the ~850 ms margin absorbs process startup), the mock
  // upstream delay carries the first request across the deadline (cancelled
  // in flight, slot consumed, never dispatched), and the second request is
  // then refused by authorize() with DEADLINE_EXCEEDED. File processing
  // order is not assumed; the outcome set is what matters.
  const late = makeDir('deadline-late');
  seedBrokerState(late, 2150);
  writeReq(late, 'p2a', {});
  writeReq(late, 'p2b', {});
  const r2 = runBroker(late, { CONDUCTOR_DEADLINE_MS: '3000', CONDUCTOR_MOCK_DELAY_MS: '5000' });
  assert.strictEqual(r2.status, 0, r2.stderr);

  const lateAudit = auditLines(late);
  assert.strictEqual(lateAudit.filter((l) => l.decision === 'ALLOW').length, 0,
    'late: no dispatch may be authorized');
  const outCodes = ['p2a', 'p2b'].map((id) => {
    const body = readOut(late, id);
    assert.ok(body, `late: ${id} must receive a refusal response`);
    assert.strictEqual(body.ok, false, `late: ${id} must not succeed`);
    return body.code;
  }).sort();
  assert.deepStrictEqual(outCodes, ['CANCELLED', 'DEADLINE_EXCEEDED'],
    'late: one in-flight cancellation and one authorize-time deadline refusal');
});
