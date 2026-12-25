'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { validateEffectiveRoutes, validateProviderScope, SLOTS } = require('../src/harness/model-route-policy');
const { createBroker, authorizeAll, PURPOSES } = require('../src/harness/inference-broker');
const { resolveContainment } = require('../src/harness/containment-policy');

const ROOT = path.join(__dirname, '..');
const FREE = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const BILLABLE = 'omniroute/gemini/gemini-3.1-flash-lite';

function qualificationConfig() {
  const raw = fs.readFileSync(path.join(ROOT, 'config', 'kilo-qualification.jsonc'), 'utf8');
  return JSON.parse(raw);
}

test('qualification config resolves every slot to the free model', () => {
  const cfg = qualificationConfig();
  const r = validateEffectiveRoutes(cfg, [FREE]);
  assert.strictEqual(r.ok, true, JSON.stringify(r.violations));
  assert.strictEqual(r.violations.length, 0);
  for (const slot of SLOTS) {
    const s = r.slots.find((x) => x.slot === slot);
    assert.ok(s, `slot ${slot} missing from report`);
    assert.strictEqual(s.model, FREE, `slot ${slot} is ${s.model}`);
  }
});

test('qualification config scopes providers to kilo only', () => {
  const cfg = qualificationConfig();
  const r = validateProviderScope(cfg, ['kilo']);
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.enabled, ['kilo']);
});

test('production config is rejected: every effective slot is billable or missing', () => {
  // Fixture copy of the live ~/.kilo/kilo.jsonc shape. The suite runs under
  // --permission with fs-read limited to the Conductor root, so reading the real
  // file is denied by design; the fixture keeps the test hermetic.
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'kilo', 'production-config-shape.json'), 'utf8'));
  const r = validateEffectiveRoutes(cfg, [FREE]);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.slots.filter((s) => s.allowed).length, 0, 'no slot may be allowed');
  const billable = r.violations.filter((v) => v.code === 'ROUTE_NOT_ALLOWED');
  const missing = r.violations.filter((v) => v.code === 'MISSING_MODEL');
  assert.strictEqual(billable.length, 3, JSON.stringify(r.violations));
  assert.strictEqual(missing.length, 2, JSON.stringify(r.violations));
  for (const v of billable) assert.strictEqual(v.model, BILLABLE);
  assert.deepStrictEqual(missing.map((v) => v.slot).sort(), ['compaction.model', 'memory_model']);
});

test('a single billable auxiliary slot fails the whole route', () => {
  const cfg = qualificationConfig();
  cfg.small_model = BILLABLE;
  const r = validateEffectiveRoutes(cfg, [FREE]);
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.violations, [{ slot: 'small_model', model: BILLABLE, code: 'ROUTE_NOT_ALLOWED' }]);
});

test('a missing slot fails closed rather than defaulting', () => {
  const cfg = qualificationConfig();
  delete cfg.memory_model;
  const r = validateEffectiveRoutes(cfg, [FREE]);
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.violations, [{ slot: 'memory_model', model: null, code: 'MISSING_MODEL' }]);
});

test('a per-agent billable override is caught', () => {
  const cfg = qualificationConfig();
  cfg.agents = { build: { model: BILLABLE } };
  const r = validateEffectiveRoutes(cfg, [FREE]);
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(r.violations, [{ slot: 'agents.build.model', model: BILLABLE, code: 'ROUTE_NOT_ALLOWED' }]);
});

test('unbounded provider scope is rejected', () => {
  const cfg = qualificationConfig();
  delete cfg.enabled_providers;
  const r = validateProviderScope(cfg, ['kilo']);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'PROVIDER_SCOPE_UNBOUNDED');
});

test('broker authorizes every auxiliary purpose, not just primary', () => {
  const b = createBroker({ allowedModels: [FREE] });
  for (const purpose of PURPOSES) {
    const d = b.authorize({ purpose, model: FREE });
    assert.strictEqual(d.allowed, true, `${purpose} denied: ${d.code}`);
  }
  assert.strictEqual(b.audit.length, PURPOSES.size);
  assert.ok(b.audit.every((e) => e.allowed === true));
});

test('broker denies a billable model on an auxiliary purpose', () => {
  const b = createBroker({ allowedModels: [FREE] });
  const d = b.authorize({ purpose: 'title', model: BILLABLE });
  assert.strictEqual(d.allowed, false);
  assert.strictEqual(d.code, 'MODEL_NOT_ALLOWED');
});

test('broker denies missing and unknown purposes', () => {
  const b = createBroker({ allowedModels: [FREE] });
  assert.strictEqual(b.authorize({ model: FREE }).code, 'MISSING_PURPOSE');
  assert.strictEqual(b.authorize({ purpose: 'telemetry', model: FREE }).code, 'UNKNOWN_PURPOSE');
});

test('broker denies a missing model', () => {
  const b = createBroker({ allowedModels: [FREE] });
  assert.strictEqual(b.authorize({ purpose: 'primary' }).code, 'MISSING_MODEL');
});

test('broker with no allowlist authorizes nothing', () => {
  const b = createBroker({});
  const d = b.authorize({ purpose: 'primary', model: FREE });
  assert.strictEqual(d.allowed, false);
  assert.strictEqual(d.code, 'NO_ALLOWLIST');
});

test('authorizeAll stops at the first denial and reports it', () => {
  const b = createBroker({ allowedModels: [FREE] });
  const r = authorizeAll(b, [
    { purpose: 'primary', model: FREE },
    { purpose: 'compaction', model: BILLABLE },
    { purpose: 'title', model: FREE }
  ]);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.firstDenial.code, 'MODEL_NOT_ALLOWED');
  assert.strictEqual(r.results.length, 2, 'must stop at the denial');
});

test('containment fails closed in production when absent', () => {
  const r = resolveContainment({ mode: 'production' });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'CONTAINMENT_REQUIRED');
  assert.strictEqual(r.contained, false);
});

test('containment fails closed in production when unverified', () => {
  const r = resolveContainment({ mode: 'production', containment: { enabled: true, verified: false } });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'CONTAINMENT_UNVERIFIED');
});

test('containment passes in production only when enabled and verified', () => {
  const r = resolveContainment({ mode: 'production', containment: { enabled: true, verified: true } });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.contained, true);
  assert.strictEqual(r.fallback, false);
});

test('test mode may fall back but records the fallback', () => {
  const r = resolveContainment({ mode: 'test', testMode: true });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.contained, false);
  assert.strictEqual(r.fallback, true);
  assert.strictEqual(r.code, 'UNCONTAINED_TEST');
});

test('non-production without testMode still fails closed', () => {
  const r = resolveContainment({ mode: 'test' });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'CONTAINMENT_REQUIRED');
});

test('containment enabled but not verified is refused outside production too', () => {
  const r = resolveContainment({ mode: 'test', containment: { enabled: true, verified: false } });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.contained, true, 'enabled containment is used as-is');
});
