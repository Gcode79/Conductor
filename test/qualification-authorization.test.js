'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const auth = require('../src/harness/qualification-authorization');
const { mintAuthorization } = require('../scripts/iso/qualification-authorize');
const { refreshPricing } = require('../scripts/iso/qualification-pricing-refresh');
const { evaluateAnonymousPricingEvidence } = require('../src/harness/kilo-provider-pricing');
const exc = require('../src/harness/qualification-exception');

const RUN_ID = '3f2b9c14-7d61-4a08-9b53-2c8e1f4a6d70';
const KEY = crypto.randomBytes(32);

const ROOT = path.join(__dirname, '..');
const TMP_ROOT = path.join(ROOT, 'fixtures', 'isolated');

function tmpdir() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, 'authz-'));
}

function baseArtifact(over = {}) {
  return Object.assign({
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
}

function sign(obj, key = KEY) {
  const { mac, ...rest } = obj;
  return crypto.createHmac('sha256', key).update(auth.canonical(rest)).digest('hex');
}

function writeArtifact(dir, obj, key = KEY) {
  const artifactPath = path.join(dir, 'auth.json');
  const keyPath = path.join(dir, 'auth.key');
  const signed = Object.assign({}, obj, { mac: sign(obj, key) });
  fs.writeFileSync(artifactPath, JSON.stringify(signed));
  fs.writeFileSync(keyPath, key);
  return { artifactPath, keyPath };
}

const NOW = Date.parse('2026-12-24T11:00:00Z');

test('authorization: valid artifact loads and authorizes', () => {
  const dir = tmpdir();
  const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact());
  const r = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.code, 'AUTHORIZED');
  assert.strictEqual(r.runId, RUN_ID);
});

test('authorization: peekAuthorizationRunId adopts only UUID-shaped runIds and never throws', () => {
  const dir = tmpdir();
  const { artifactPath } = writeArtifact(dir, baseArtifact());
  assert.strictEqual(auth.peekAuthorizationRunId(artifactPath), RUN_ID);
  const badPath = path.join(dir, 'bad.json');
  fs.writeFileSync(badPath, JSON.stringify({ runId: 'not-a-uuid' }));
  assert.strictEqual(auth.peekAuthorizationRunId(badPath), null);
  assert.strictEqual(auth.peekAuthorizationRunId(path.join(dir, 'missing.json')), null);
});

test('authorization: missing key fails closed', () => {
  const dir = tmpdir();
  const { artifactPath } = writeArtifact(dir, baseArtifact());
  const r = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath: path.join(dir, 'nope.key') });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'AUTHORIZATION_KEY_UNAVAILABLE');
});

test('authorization: weak key rejected', () => {
  const dir = tmpdir();
  const weak = crypto.randomBytes(16);
  const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact(), weak);
  const r = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
  assert.strictEqual(r.code, 'AUTHORIZATION_KEY_WEAK');
});

test('authorization: tampered field breaks the MAC', () => {
  const dir = tmpdir();
  const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact());
  const obj = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
  obj.maxCalls = 5;
  obj.nonce = 'c'.repeat(64);
  fs.writeFileSync(artifactPath, JSON.stringify(obj));
  const r = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
  assert.strictEqual(r.code, 'AUTHORIZATION_MAC');
});

test('authorization: wrong key breaks the MAC', () => {
  const dir = tmpdir();
  const { artifactPath } = writeArtifact(dir, baseArtifact());
  const keyPath = path.join(dir, 'other.key');
  fs.writeFileSync(keyPath, crypto.randomBytes(32));
  const r = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
  assert.strictEqual(r.code, 'AUTHORIZATION_MAC');
});

test('authorization: unknown extra key rejected by strict schema', () => {
  const dir = tmpdir();
  const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact({ extra: 1 }));
  const r = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
  assert.strictEqual(r.code, 'AUTHORIZATION_SCHEMA');
});

test('authorization: malformed dates rejected', () => {
  for (const bad of ['2026-12-24', '2026-12-24T10:00:00', 'not-a-date', '2026-13-45T99:99:99Z']) {
    const dir = tmpdir();
    const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact({ expiresAt: bad }));
    const r = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
    assert.strictEqual(r.code, 'AUTHORIZATION_DATE', `expected DATE for ${bad}`);
  }
});

test('authorization: expired and not-yet-valid rejected', () => {
  const dir = tmpdir();
  const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact());
  assert.strictEqual(auth.loadAuthorization({ nowMs: Date.parse('2026-12-24T12:00:00Z'), artifactPath, keyPath }).code, 'AUTHORIZATION_EXPIRED');
  assert.strictEqual(auth.loadAuthorization({ nowMs: Date.parse('2026-12-24T09:00:00Z'), artifactPath, keyPath }).code, 'AUTHORIZATION_NOT_YET_VALID');
});

test('authorization: route, model, endpoint and limit bindings enforced', () => {
  const cases = [
    [{ routeId: 'kilo/other:free' }, 'AUTHORIZATION_ROUTE'],
    [{ providerModelId: 'nvidia/other:free' }, 'AUTHORIZATION_MODEL'],
    [{ endpoint: 'https://evil.example/api/v1' }, 'AUTHORIZATION_ENDPOINT'],
    [{ maxCalls: 6 }, 'AUTHORIZATION_LIMITS'],
    [{ deadlineMs: 120001 }, 'AUTHORIZATION_LIMITS'],
    [{ singleUse: false }, 'AUTHORIZATION_LIMITS'],
    [{ maxCostUsd: 1 }, 'AUTHORIZATION_LIMITS'],
    [{ pricingArtifact: 'C:\\tmp\\x.json' }, 'AUTHORIZATION_PRICING_PATH'],
    [{ runId: 'not-a-uuid' }, 'AUTHORIZATION_RUN_ID'],
    [{ status: 'PENDING' }, 'AUTHORIZATION_STATUS']
  ];
  for (const [over, code] of cases) {
    const dir = tmpdir();
    const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact(over));
    assert.strictEqual(auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath }).code, code, JSON.stringify(over));
  }
});

test('authorization: single-use consumption and replay rejection', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumed');
  const first = auth.consume(RUN_ID, { consumeDir, nowMs: NOW });
  assert.strictEqual(first.ok, true);
  assert.strictEqual(first.code, 'CONSUMED');
  const second = auth.consume(RUN_ID, { consumeDir, nowMs: NOW });
  assert.strictEqual(second.ok, false);
  assert.strictEqual(second.code, 'AUTHORIZATION_REPLAY');
  assert.ok(fs.existsSync(path.join(consumeDir, `${RUN_ID}.json`)));
});

test('authorization: authorizeOnce consumes exactly once', () => {
  const dir = tmpdir();
  const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact());
  const consumeDir = path.join(dir, 'consumed');
  const a = auth.authorizeOnce({ nowMs: NOW, artifactPath, keyPath, consumeDir });
  assert.strictEqual(a.ok, true);
  assert.strictEqual(a.consumed, true);
  const b = auth.authorizeOnce({ nowMs: NOW, artifactPath, keyPath, consumeDir });
  assert.strictEqual(b.ok, false);
  assert.strictEqual(b.code, 'AUTHORIZATION_REPLAY');
});

test('authorization: canonical form is order independent', () => {
  const a = { b: 1, a: [2, { d: 3, c: 4 }] };
  const b = { a: [2, { c: 4, d: 3 }], b: 1 };
  assert.strictEqual(auth.canonical(a), auth.canonical(b));
});

function pricing(over = {}) {
  return Object.assign({
    source: 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',
    retrievedAt: '2026-12-24T10:09:58Z',
    maxAgeMs: 21600000,
    models: [{
      routeId: auth.ROUTE_ID,
      providerModelId: auth.PROVIDER_MODEL,
      inputPricePerMillion: 0,
      outputPricePerMillion: 0
    }]
  }, over);
}

function registry(over = {}) {
  return [Object.assign({
    model: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    baseURL: auth.ENDPOINT,
    providerSidePreventiveControl: 'anonymous-free-model-only-gateway',
    boundedAnonymous: true
  }, over)];
}

function granted(over = {}) {
  const dir = tmpdir();
  const { artifactPath, keyPath } = writeArtifact(dir, baseArtifact());
  const authorization = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
  return exc.evaluateQualificationException(Object.assign({
    model: auth.ROUTE_ID,
    registry: registry(),
    authorization,
    pricing: pricing(),
    pricingArtifactSha256: 'a'.repeat(64),
    nowMs: NOW
  }, over));
}

test('exception: grants with unknown quota and fallback left unknown', () => {
  const r = granted();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.code, 'EXEMPTION_GRANTED');
  assert.strictEqual(r.quotaState, 'UNKNOWN');
  assert.strictEqual(r.paidFallback, 'UNKNOWN');
  assert.strictEqual(r.assurance.providerDocumentedNonbilling, 'DOCUMENTED');
  assert.strictEqual(r.assurance.runtimeEnforcement, 'UNVERIFIED');
  assert.strictEqual(r.assurance.quotaHealth, 'UNKNOWN');
  assert.strictEqual(r.assurance.paidFallbackGuarantee, 'UNKNOWN');
});

test('exception: refuses any other route', () => {
  const r = granted({ model: 'kilo/nvidia/nemotron-3.5-lightning:free' });
  assert.strictEqual(r.code, 'ROUTE_NOT_EXEMPT');
});

test('exception: refuses unregistered route and wrong bindings', () => {
  assert.strictEqual(granted({ registry: [] }).code, 'ROUTE_NOT_REGISTERED');
  assert.strictEqual(granted({ registry: registry({ providerSidePreventiveControl: 'account-zero-spend-lock' }) }).code, 'CONTROL_BINDING');
  assert.strictEqual(granted({ registry: registry({ providerModelId: 'x' }) }).code, 'MODEL_BINDING');
  assert.strictEqual(granted({ registry: registry({ baseURL: 'https://evil.example/api/v1' }) }).code, 'ENDPOINT_BINDING');
  assert.strictEqual(granted({ registry: registry({ boundedAnonymous: false }) }).code, 'EXCEPTION_NOT_BOUNDED');
});

test('exception: refuses limit escalation', () => {
  assert.strictEqual(granted({ requestedCalls: 6 }).code, 'LIMIT_ESCALATION');
  assert.strictEqual(granted({ requestedCalls: 0 }).code, 'LIMIT_ESCALATION');
  assert.strictEqual(granted({ requestedDeadlineMs: 120001 }).code, 'LIMIT_ESCALATION');
});

test('exception: refuses absent or failed authorization', () => {
  assert.strictEqual(granted({ authorization: null }).code, 'AUTHORIZATION_ABSENT');
  assert.strictEqual(granted({ authorization: { ok: false, code: 'AUTHORIZATION_REPLAY' } }).code, 'AUTHORIZATION_REPLAY');
});

test('exception: refuses stale, untrusted and mismatched pricing', () => {
  assert.strictEqual(granted({ pricing: null }).code, 'PRICING_EVIDENCE_UNAVAILABLE');
  assert.strictEqual(granted({ pricing: pricing({ source: 'ad-hoc' }) }).code, 'PRICING_EVIDENCE_UNTRUSTED');
  assert.strictEqual(granted({ pricing: pricing({ models: [] }) }).code, 'PRICING_EVIDENCE_UNAVAILABLE');
  assert.strictEqual(granted({ pricing: pricing({ models: undefined }) }).code, 'PRICING_EVIDENCE_AMBIGUOUS');
  assert.strictEqual(granted({ pricing: pricing({ retrievedAt: 'not-a-date' }) }).code, 'PRICING_EVIDENCE_STALE');
  assert.strictEqual(granted({ pricing: pricing({ retrievedAt: '2026-12-24T00:00:00Z' }) }).code, 'PRICING_EVIDENCE_STALE');
  const paid = pricing();
  paid.models[0].outputPricePerMillion = 0.1;
  assert.strictEqual(granted({ pricing: paid }).code, 'PRICING_EVIDENCE_NONZERO');
  const wrongModel = pricing();
  wrongModel.models[0].providerModelId = 'nvidia/other:free';
  assert.strictEqual(granted({ pricing: wrongModel }).code, 'PRICING_EVIDENCE_AMBIGUOUS');
  assert.strictEqual(granted({ pricingArtifactSha256: 'c'.repeat(64) }).code, 'AUTHORIZATION_PRICING_BINDING');
  assert.strictEqual(granted({ pricingArtifactSha256: null }).code, 'PRICING_ARTIFACT_HASH');
});

test('exception: pricing expiry rejects the boundary', () => {
  const retrieved = Date.parse('2026-12-24T10:09:58Z');
  const expires = retrieved + 21600000;
  assert.strictEqual(granted({ nowMs: expires }).ok, true);
  assert.strictEqual(granted({ nowMs: expires + 1 }).code, 'PRICING_EVIDENCE_STALE');
});

test('exception: production eligibility module is not imported or modified', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'harness', 'qualification-exception.js'), 'utf8');
  assert.ok(!src.includes("require('./route-eligibility')"), 'exception must not import production eligibility');
  const prod = fs.readFileSync(path.join(__dirname, '..', 'src', 'harness', 'route-eligibility.js'), 'utf8');
  assert.ok(!prod.includes('anonymous-free-model-only-gateway'), 'production must not accept the anonymous control');
  assert.ok(!prod.includes('boundedAnonymous'), 'production must not carry the exception allowance');
});

test('mint: minted artifact loads, authorizes once, and replay is refused', () => {
  const dir = tmpdir();
  const keyPath = path.join(dir, 'auth.key');
  const artifactPath = path.join(dir, 'auth.json');
  const pricingPath = path.join(dir, 'pricing.json');
  const consumeDir = path.join(dir, 'consumption');
  fs.writeFileSync(keyPath, KEY);
  fs.writeFileSync(pricingPath, '{"fixture":true}');
  const opts = { runId: RUN_ID, nowMs: NOW, keyPath, artifactPath, pricingPath, consumeDir };
  const minted = mintAuthorization(opts);
  assert.strictEqual(minted.ok, true, JSON.stringify(minted));
  assert.strictEqual(minted.maxCalls, 5);
  assert.strictEqual(minted.deadlineMs, 120000);
  // A second mint while the first is still valid is refused, not overwritten.
  const again = mintAuthorization({ ...opts, runId: crypto.randomUUID() });
  assert.strictEqual(again.ok, false);
  assert.strictEqual(again.code, 'AUTHORIZATION_ACTIVE_EXISTS');
  // The minted artifact passes the real loader and consumes exactly once.
  const loaded = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
  assert.strictEqual(loaded.ok, true);
  assert.strictEqual(loaded.auth.pricingArtifactSha256, crypto.createHash('sha256').update('{"fixture":true}').digest('hex'));
  assert.strictEqual(loaded.auth.singleUse, true); // runner-verifier fields are schema-required (C-010 fix)
  assert.strictEqual(loaded.auth.maxCostUsd, 0);
  assert.strictEqual(auth.authorizeOnce({ nowMs: NOW, artifactPath, keyPath, consumeDir }).ok, true);
  assert.strictEqual(auth.authorizeOnce({ nowMs: NOW, artifactPath, keyPath, consumeDir }).code, 'AUTHORIZATION_REPLAY');
  // The consumed runId can never be re-minted, even after expiry.
  const late = mintAuthorization({ ...opts, nowMs: NOW + 7200000 });
  assert.strictEqual(late.ok, false);
  assert.strictEqual(late.code, 'AUTHORIZATION_REPLAY');
});

test('mint: missing key fails closed and names the fixed path', () => {
  const dir = tmpdir();
  const r = mintAuthorization({
    runId: RUN_ID, nowMs: NOW,
    keyPath: path.join(dir, 'absent.key'),
    artifactPath: path.join(dir, 'auth.json'),
    pricingPath: path.join(dir, 'pricing.json'),
    consumeDir: path.join(dir, 'consumption'),
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'AUTHORIZATION_KEY_UNAVAILABLE');
  assert.ok(!fs.existsSync(path.join(dir, 'auth.json')), 'nothing written without a key');
});

test('mint CLI: refuses without --authorize and writes nothing', () => {
  const { spawnSync } = require('node:child_process');
  const script = path.join(__dirname, '..', 'scripts', 'iso', 'qualification-authorize.js');
  const before = fs.existsSync(auth.ARTIFACT_PATH) ? fs.readFileSync(auth.ARTIFACT_PATH, 'utf8') : null;
  const r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /OPERATOR_AUTHORIZATION_REQUIRED/);
  const after = fs.existsSync(auth.ARTIFACT_PATH) ? fs.readFileSync(auth.ARTIFACT_PATH, 'utf8') : null;
  assert.strictEqual(after, before, 'refusal must not touch the live artifact');
});

test('pricing refresh: zero-priced catalog entry derives fresh evidence the evaluator accepts', async () => {
  const dir = tmpdir();
  const evidenceDir = path.join(dir, 'ev');
  const pricingPath = path.join(evidenceDir, 'kilo-anonymous-pricing.json');
  fs.mkdirSync(evidenceDir, { recursive: true });
  const catalog = { data: [{ id: auth.PROVIDER_MODEL, isFree: true, mayTrainOnYourPrompts: true, pricing: { prompt: '0', completion: '0' } }] };
  const fakeFetch = async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from(JSON.stringify(catalog)) });
  const r = await refreshPricing({ fetchImpl: fakeFetch, nowMs: NOW, evidenceDir, pricingPath });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  const pricing = JSON.parse(fs.readFileSync(pricingPath, 'utf8'));
  assert.strictEqual(evaluateAnonymousPricingEvidence(pricing, { nowMs: NOW }).ok, true);
  assert.strictEqual(pricing.catalogSha256, crypto.createHash('sha256').update(JSON.stringify(catalog)).digest('hex'));
  assert.ok(fs.existsSync(path.join(evidenceDir, path.basename(r.catalogArtifact))), 'raw catalog artifact saved under evidence/');
});

test('pricing refresh: nonzero or missing entry leaves existing pricing untouched', async () => {
  const dir = tmpdir();
  const evidenceDir = path.join(dir, 'ev');
  const pricingPath = path.join(evidenceDir, 'kilo-anonymous-pricing.json');
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.writeFileSync(pricingPath, 'SENTINEL');
  const nonzero = async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from(JSON.stringify({ data: [{ id: auth.PROVIDER_MODEL, pricing: { prompt: '0.5', completion: '0' } }] })) });
  const r1 = await refreshPricing({ fetchImpl: nonzero, nowMs: NOW, evidenceDir, pricingPath });
  assert.strictEqual(r1.ok, false);
  assert.strictEqual(r1.code, 'PRICING_EVIDENCE_NONZERO');
  const missing = async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from(JSON.stringify({ data: [] })) });
  const r2 = await refreshPricing({ fetchImpl: missing, nowMs: NOW, evidenceDir, pricingPath });
  assert.strictEqual(r2.code, 'PRICING_EVIDENCE_UNAVAILABLE');
  const down = async () => ({ ok: false, status: 503, arrayBuffer: async () => Buffer.alloc(0) });
  const r3 = await refreshPricing({ fetchImpl: down, nowMs: NOW, evidenceDir, pricingPath });
  assert.strictEqual(r3.code, 'CATALOG_FETCH_FAILED');
  assert.strictEqual(fs.readFileSync(pricingPath, 'utf8'), 'SENTINEL');
});
