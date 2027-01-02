'use strict';

// r32 regression and adversarial coverage for the two defects that burned the r31
// attempt: the shared route registry (ROUTE_NOT_REGISTERED) and the preflight that
// ran after authorization consumption.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const registry = require('../src/harness/qualification-route-registry');
const routeEligibility = require('../src/harness/route-eligibility');
const auth = require('../src/harness/qualification-authorization');
const run = require('../scripts/iso/qualification-run');

const ROOT = path.join(__dirname, '..');
const TMP_ROOT = path.join(ROOT, 'fixtures', 'isolated');

function tmpdir() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, 'qrr-'));
}

function writeRegistry(dir, mutate) {
  const base = JSON.parse(fs.readFileSync(registry.REGISTRY_PATH, 'utf8'));
  const doc = mutate ? mutate(JSON.parse(JSON.stringify(base))) : base;
  const p = path.join(dir, 'qualification-route-registry.json');
  fs.writeFileSync(p, JSON.stringify(doc, null, 2));
  return p;
}

// PF10 reads the SHIPPED financial-control evidence via the registry
// binding (there is no injection point), so fixture clocks must be
// derived from that document's own retrieval window. Pinning absolute
// 2027-01-01 dates broke on the 2027-01-02 Step-4 refresh (A21).
function shippedFinancialWindow() {
  const reg = JSON.parse(fs.readFileSync(registry.REGISTRY_PATH, 'utf8'));
  const control = reg.routes[0].financialControl;
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, control.evidenceArtifact), 'utf8'));
  return { retrievedAt: doc.retrievedAt, maxAgeMs: doc.maxAgeMs, retrievedMs: Date.parse(doc.retrievedAt) };
}

// ---------------------------------------------------------------- registry

test('r32: shipped qualification registry loads and is exact', () => {
  const loaded = registry.loadQualificationRegistry();
  assert.equal(loaded.ok, true, JSON.stringify(loaded));
  assert.equal(loaded.code, 'QUALIFICATION_REGISTRY_OK');
  assert.equal(loaded.routes.length, 1);
  assert.equal(loaded.record.model, registry.ROUTE_ID);
  assert.equal(loaded.record.providerModelId, registry.PROVIDER_MODEL);
  assert.equal(loaded.record.baseURL, registry.ENDPOINT);
  assert.equal(loaded.record.authMode, 'anonymous');
  assert.equal(loaded.record.boundedAnonymous, true);
});

test('r32: qualification binding cannot authorize production inference', () => {
  const loaded = registry.loadQualificationRegistry();
  const proof = registry.assertProductionIneligible({ routes: loaded.routes });
  assert.equal(proof.ok, true, JSON.stringify(proof));
  assert.equal(proof.code, 'PRODUCTION_INELIGIBLE_CONFIRMED');
  assert.equal(proof.verdict.eligible, false);
});

test('r32: production evaluator denies the qualification route directly', () => {
  const loaded = registry.loadQualificationRegistry();
  const verdict = routeEligibility.evaluateRouteEligibility({
    model: registry.ROUTE_ID,
    registry: loaded.routes
  });
  assert.equal(verdict.eligible, false);
  assert.equal(verdict.classification, 'UNVERIFIED');
});

test('r32: registry refuses a widened route set', () => {
  const dir = tmpdir();
  const p = writeRegistry(dir, (d) => {
    d.routes.push(JSON.parse(JSON.stringify(d.routes[0])));
    return d;
  });
  const loaded = registry.loadQualificationRegistry({ registryPath: p });
  assert.equal(loaded.ok, false);
  assert.equal(loaded.code, 'QUALIFICATION_REGISTRY_WIDENED');
});

test('r32: registry refuses a production-satisfying field', () => {
  const dir = tmpdir();
  const p = writeRegistry(dir, (d) => {
    d.routes[0].noPaidFallback = true;
    return d;
  });
  const loaded = registry.loadQualificationRegistry({ registryPath: p });
  assert.equal(loaded.ok, false);
  assert.match(loaded.code, /PRODUCTION_FIELD_PRESENT/);
});

test('r32: registry refuses a wrong endpoint, model or auth mode', () => {
  const cases = [
    [(d) => { d.routes[0].baseURL = 'https://evil.example/api/v1'; return d; }, 'ENDPOINT_BINDING'],
    [(d) => { d.routes[0].providerModelId = 'nvidia/other:free'; return d; }, 'MODEL_BINDING'],
    [(d) => { d.routes[0].authMode = 'credential'; return d; }, 'AUTH_MODE_BINDING'],
    [(d) => { d.routes[0].boundedAnonymous = false; return d; }, 'EXCEPTION_NOT_BOUNDED'],
    [(d) => { d.routes[0].classification = 'PREVENTIVE_REMOTE'; return d; }, 'CLASSIFICATION_BINDING']
  ];
  for (const [mutate, code] of cases) {
    const dir = tmpdir();
    const loaded = registry.loadQualificationRegistry({ registryPath: writeRegistry(dir, mutate) });
    assert.equal(loaded.ok, false, code);
    assert.equal(loaded.code, code);
  }
});

test('r32: registry refuses a non-qualification scope and a missing file', () => {
  const dir = tmpdir();
  const p = writeRegistry(dir, (d) => { d.scope = 'production'; return d; });
  assert.equal(registry.loadQualificationRegistry({ registryPath: p }).code, 'QUALIFICATION_REGISTRY_SCOPE');
  const missing = registry.loadQualificationRegistry({ registryPath: path.join(dir, 'absent.json') });
  assert.equal(missing.code, 'QUALIFICATION_REGISTRY_UNAVAILABLE');
});

test('r32: a production-eligible record is refused by the ineligibility proof', () => {
  const forged = [{
    model: registry.ROUTE_ID,
    classification: 'PREVENTIVE_REMOTE',
    providerSidePreventiveControl: 'provider-zero-spend-key-cap',
    noPaidFallback: true,
    quotaState: 'healthy',
    provenance: { source: 'omniroute-cost-ledger', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 }
  }];
  const proof = registry.assertProductionIneligible({ routes: forged });
  assert.equal(proof.ok, false);
  assert.equal(proof.code, 'QUALIFICATION_BINDING_IS_PRODUCTION_ELIGIBLE');
});

// ---------------------------------------------------------------- preflight

test('r32: preflight refuses a consumed authorization without writing a marker', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  // A disposable authorization, not the shipped artifact: the shipped one is a
  // consumed historical record whose expiry is wall-clock, so binding this test
  // to it would make the suite fail once that timestamp passed.
  const keyPath = path.join(dir, 'key.bin');
  const artifactPath = path.join(dir, 'authorization.json');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key);
  const now = Date.parse('2026-12-24T12:31:00.000Z');
  // Tmp pricing fixture retrieved just before the pinned now: this test
  // must not move when the shipped evidence file is refreshed again.
  const pricingPath = path.join(dir, 'pricing.json');
  fs.writeFileSync(pricingPath, JSON.stringify({
    source: 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',
    retrievedAt: '2026-12-24T12:30:00.000Z',
    maxAgeMs: 86400000,
    models: [{ routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL, inputPricePerMillion: 0, outputPricePerMillion: 0 }]
  }, null, 2));
  const pricingSha = crypto.createHash('sha256').update(fs.readFileSync(pricingPath)).digest('hex');
  const runId = crypto.randomUUID();
  const payload = {
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId,
    status: 'APPROVED',
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    singleUse: true,
    maxCostUsd: 0,
    approvedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 3600000).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: pricingSha,
    nonce: crypto.randomBytes(32).toString('hex')
  };
  payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
  fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2));

  const loaded = auth.loadAuthorization({ nowMs: now, artifactPath, keyPath });
  assert.equal(loaded.ok, true, JSON.stringify(loaded));
  assert.equal(loaded.runId, runId);
  fs.writeFileSync(path.join(consumeDir, `${loaded.runId}.json`), JSON.stringify({ runId: loaded.runId }));

  const pre = run.runPreflight({ nowMs: now, artifactPath, keyPath, consumeDir, pricingPath, resultsRoot: path.join(dir, 'results') });
  assert.equal(pre.ok, false);
  assert.equal(pre.code, 'AUTHORIZATION_ALREADY_CONSUMED');
  assert.equal(fs.readdirSync(consumeDir).length, 1);
});

test('r32: preflight refuses when the qualification registry is absent', () => {
  const dir = tmpdir();
  const pre = run.runPreflight({ pricingPath: path.join(dir, 'absent-pricing.json') });
  assert.equal(pre.ok, false);
  assert.equal(pre.code, 'PRICING_EVIDENCE_UNAVAILABLE');
});

test('r32: runQualification stops at preflight before consuming', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  const result = run.runQualification({
    consumeDir,
    skipPreflight: false,
    preflightImpl: () => ({ ok: false, code: 'ROUTE_NOT_REGISTERED', detail: null, checks: [] })
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'ROUTE_NOT_REGISTERED');
  assert.equal(fs.readdirSync(consumeDir).length, 0);
});

test('r32: preflight passes every structural check for a fresh authorization', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  const keyPath = path.join(dir, 'key.bin');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key);

  // Inside the shipped financial-control evidence window (derived from
  // the shipped document itself, A21). A tmp pricing fixture carries the
  // same retrieval instant; the shipped repo pricing record may lag.
  const fin = shippedFinancialWindow();
  const now = fin.retrievedMs + 300000;
  const pricingPath = path.join(dir, 'pricing.json');
  fs.writeFileSync(pricingPath, JSON.stringify({
    source: 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',
    retrievedAt: fin.retrievedAt,
    maxAgeMs: 86400000,
    models: [{ routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL, inputPricePerMillion: 0, outputPricePerMillion: 0 }]
  }, null, 2));
  const pricingSha = crypto.createHash('sha256').update(fs.readFileSync(pricingPath)).digest('hex');
  const runId = crypto.randomUUID();
  const payload = {
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId,
    status: 'APPROVED',
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    singleUse: true,
    maxCostUsd: 0,
    approvedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 3600000).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: pricingSha,
    nonce: crypto.randomBytes(32).toString('hex')
  };
  payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
  const artifactPath = path.join(dir, 'authorization.json');
  fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2));

  const resultsRoot = path.join(dir, 'results');
  const pre = run.runPreflight({ nowMs: now, artifactPath, keyPath, consumeDir, pricingPath, resultsRoot });
  assert.equal(pre.ok, true, JSON.stringify(pre));
  assert.equal(pre.code, 'PREFLIGHT_OK');
  assert.equal(pre.runId, runId);
  assert.equal(pre.exception.code, 'EXEMPTION_GRANTED');
  assert.equal(fs.readdirSync(consumeDir).length, 0, 'preflight must not consume');
  for (const id of ['PF1', 'PF2', 'PF3', 'PF4', 'PF5', 'PF6', 'PF7', 'PF8', 'PF9', 'PF10']) {
    const c = pre.checks.find((x) => x.id === id);
    assert.ok(c && c.ok, `${id} should pass`);
  }
});

test('preflight: expired financial-control evidence is a free pre-consume refusal (PF10)', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  const keyPath = path.join(dir, 'key.bin');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key);

  // Past the shipped financial-control window (derived from the shipped
  // document itself, A21). Pricing here is freshly retrieved relative
  // to the same fixture clock, so PF10 is the only failing check — the
  // activation attempt-3 regression (expiry discovered at dispatch,
  // after the authorization had been consumed).
  const fin = shippedFinancialWindow();
  const now = fin.retrievedMs + fin.maxAgeMs + 60000;
  const pricingPath = path.join(dir, 'pricing.json');
  fs.writeFileSync(pricingPath, JSON.stringify({
    source: 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',
    retrievedAt: new Date(now - 60000).toISOString(),
    maxAgeMs: 86400000,
    models: [{ routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL, inputPricePerMillion: 0, outputPricePerMillion: 0 }]
  }, null, 2));
  const pricingSha = crypto.createHash('sha256').update(fs.readFileSync(pricingPath)).digest('hex');
  const payload = {
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId: crypto.randomUUID(),
    status: 'APPROVED',
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    singleUse: true,
    maxCostUsd: 0,
    approvedAt: new Date(now - 60000).toISOString(),
    expiresAt: new Date(now + 3600000).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: pricingSha,
    nonce: crypto.randomBytes(32).toString('hex')
  };
  payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
  const artifactPath = path.join(dir, 'authorization.json');
  fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2));

  const pre = run.runPreflight({ nowMs: now, artifactPath, keyPath, consumeDir, pricingPath, resultsRoot: path.join(dir, 'results') });
  assert.equal(pre.ok, false);
  assert.equal(pre.code, 'FINANCIAL_EVIDENCE_EXPIRED');
  const pf10 = pre.checks.find((x) => x.id === 'PF10');
  assert.ok(pf10 && pf10.ok === false, 'PF10 should be the failing check');
  assert.equal(fs.readdirSync(consumeDir).length, 0, 'preflight must not consume');
});

test('r32: preflight refuses an expired authorization before consuming', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  const keyPath = path.join(dir, 'key.bin');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key);

  const now = Date.parse('2026-12-24T12:31:00.000Z');
  const pricingPath = path.join(dir, 'pricing.json');
  fs.writeFileSync(pricingPath, JSON.stringify({
    source: 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',
    retrievedAt: '2026-12-24T12:30:00.000Z',
    maxAgeMs: 86400000,
    models: [{ routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL, inputPricePerMillion: 0, outputPricePerMillion: 0 }]
  }, null, 2));
  const pricingSha = crypto.createHash('sha256').update(fs.readFileSync(pricingPath)).digest('hex');
  const payload = {
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId: crypto.randomUUID(),
    status: 'APPROVED',
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    singleUse: true,
    maxCostUsd: 0,
    approvedAt: new Date(now - 7200000).toISOString(),
    expiresAt: new Date(now - 3600000).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: pricingSha,
    nonce: crypto.randomBytes(32).toString('hex')
  };
  payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
  const artifactPath = path.join(dir, 'authorization.json');
  fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2));

  const pre = run.runPreflight({ nowMs: now, artifactPath, keyPath, consumeDir, pricingPath, resultsRoot: path.join(dir, 'results') });
  assert.equal(pre.ok, false);
  assert.equal(pre.code, 'AUTHORIZATION_EXPIRED');
  assert.equal(fs.readdirSync(consumeDir).length, 0);
});

test('r33: a programmatic caller cannot bypass mandatory live preflight', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  const results = run.runQualification({ consumeDir, skipPreflight: true });
  assert.equal(results.ok, false);
  assert.equal(results.code, 'PREFLIGHT_BYPASS_REFUSED');
  assert.equal(fs.readdirSync(consumeDir).length, 0, 'refusal must not consume');
});

test('r33: bypass is refused for every non-mock declaration', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  for (const mockTransport of [undefined, false, 'true', 1, null]) {
    const r = run.runQualification({ consumeDir, skipPreflight: true, mockTransport });
    assert.equal(r.ok, false, String(mockTransport));
    assert.equal(r.code, 'PREFLIGHT_BYPASS_REFUSED', String(mockTransport));
  }
  assert.equal(fs.readdirSync(consumeDir).length, 0);
});

test('r33: preflight is the default for a live caller', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  let called = false;
  const r = run.runQualification({
    consumeDir,
    preflightImpl: () => { called = true; return { ok: false, code: 'ROUTE_NOT_REGISTERED', detail: null, checks: [] }; }
  });
  assert.equal(called, true, 'preflight must run without being asked');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ROUTE_NOT_REGISTERED');
  assert.equal(fs.readdirSync(consumeDir).length, 0);
});

test('r33: the CLI entry point cannot skip preflight', () => {
  const cli = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'qualification-run-r23.js'), 'utf8');
  assert.match(cli, /skipPreflight:\s*false/);
  assert.doesNotMatch(cli, /skipPreflight:\s*true/);
  assert.doesNotMatch(cli, /mockTransport:\s*true/);
});

test('r32: preflight refuses a pricing hash that does not match the binding', () => {
  const dir = tmpdir();
  const consumeDir = path.join(dir, 'consumption');
  fs.mkdirSync(consumeDir, { recursive: true });
  const keyPath = path.join(dir, 'key.bin');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, key);

  const now = Date.parse('2026-12-24T12:31:00.000Z');
  const pricingPath = path.join(dir, 'pricing.json');
  fs.writeFileSync(pricingPath, JSON.stringify({
    source: 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',
    retrievedAt: '2026-12-24T12:30:00.000Z',
    maxAgeMs: 86400000,
    models: [{ routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL, inputPricePerMillion: 0, outputPricePerMillion: 0 }]
  }, null, 2));
  const pricingSha = crypto.createHash('sha256').update(fs.readFileSync(pricingPath)).digest('hex');
  const payload = {
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId: crypto.randomUUID(),
    status: 'APPROVED',
    routeId: auth.ROUTE_ID,
    providerModelId: auth.PROVIDER_MODEL,
    endpoint: auth.ENDPOINT,
    maxCalls: auth.MAX_CALLS,
    deadlineMs: auth.DEADLINE_MS,
    singleUse: true,
    maxCostUsd: 0,
    approvedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 3600000).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: 'f'.repeat(64),
    nonce: crypto.randomBytes(32).toString('hex')
  };
  payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
  const artifactPath = path.join(dir, 'authorization.json');
  fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2));

  const pre = run.runPreflight({ nowMs: now, artifactPath, keyPath, consumeDir, pricingPath, resultsRoot: path.join(dir, 'results') });
  assert.equal(pre.ok, false);
  assert.equal(pre.code, 'AUTHORIZATION_PRICING_BINDING');
  assert.equal(fs.readdirSync(consumeDir).length, 0);
});
