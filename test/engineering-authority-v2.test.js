'use strict';

// Synthetic Ed25519 keypairs and fixed historical time only. No provider,
// production key, operator authorization, or catalog refresh.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const auth = require('../src/harness/engineering-authorization');
const { sha256 } = require('../src/core/canonical');
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const other = crypto.generateKeyPairSync('ed25519');
const KEY = Buffer.alloc(32, 5);
const NOW = Date.parse('2026-12-26T14:00:00.000Z');
const TEXT = 'synthetic engineering objective';

function fixture(overrides = {}) {
  return auth.createAuthorization({
    runId: '67109865-d014-4a7d-89a8-2fb092ab8a60',
    objective: { text: TEXT, digest: sha256(TEXT) },
    candidate: { hash: 'a'.repeat(64) },
    workspace: { root: 'fixture', allowedResources: ['fixture/**'] },
    model: { routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL_ID, provider: auth.PROVIDER },
    network: { endpoint: auth.PINNED_ENDPOINT, allowedDestinations: [auth.PINNED_ENDPOINT] },
    deadlineAt: '2026-12-27T00:00:00.000Z',
    containment: { required: true, verified: true, launcherId: 'appcontainer' },
    pricing: auth.defaultPricing(),
    privacy: { persistRawTaskText: false },
    verification: { independent: true, reviewerRole: 'Reviewer', minScore: 95 },
    ...overrides
  });
}

function check(record, options = {}) {
  return auth.validateAuthorization(record, {
    mode: 'OPERATIONAL', operatorPublicKey: publicKey, nowMs: NOW,
    objectiveText: TEXT, workspaceRoot: 'fixture', candidateHash: 'a'.repeat(64),
    ...options
  });
}

test('operational engineering authorization needs Ed25519, not legacy symmetric authority', () => {
  const record = auth.signAuthorization(fixture(), KEY);
  assert.equal(check(record, { operatorKeyBytes: KEY }).code, 'AUTH_SYMMETRIC_AUTHORITY_REFUSED');
  assert.equal(auth.validateAuthorization(record, { mode: 'SYNTHETIC', operatorKeyBytes: KEY, nowMs: NOW }).ok, true);
});

test('operator cannot extend recorded pricing metadata by signing a longer validity window', () => {
  const forged = auth.signAuthorization(fixture({
    pricing: auth.defaultPricing({
      retrievedAt: '2026-12-26T13:00:00.000Z',
      maxAgeMs: 172800000, expiresAt: '2026-12-28T13:00:00.000Z'
    })
  }), KEY);
  assert.equal(auth.validateAuthorization(forged, { mode: 'SYNTHETIC', operatorKeyBytes: KEY, nowMs: NOW }).code,
    'AUTH_PRICING_STALE');
});

test('verification-only authority validates exact engineering contract', () => {
  const record = auth.signAuthorizationV2(fixture(), privateKey);
  assert.equal(record.schema, auth.SCHEMA_V2);
  assert.equal(Object.hasOwn(record, 'operatorMac'), false);
  const result = check(record);
  assert.equal(result.ok, true, result.code);
  assert.equal(result.authorityMode, 'asymmetric');
  assert.equal(result.digest, record.digest);
});

test('wrong public key, private verification material and symmetric substitution refuse', () => {
  const record = auth.signAuthorizationV2(fixture(), privateKey);
  for (const operatorPublicKey of [other.publicKey, privateKey, privateKey.export({ type: 'pkcs8', format: 'pem' })]) {
    assert.equal(check(record, { operatorPublicKey }).ok, false);
  }
  assert.equal(check(record, { operatorKeyBytes: KEY }).code, 'AUTH_KEY_OVERRIDE_REFUSED');
  assert.throws(() => auth.signAuthorizationV2(fixture(), publicKey));
});

test('digest recomputation cannot authorize altered contract fields', () => {
  const original = auth.signAuthorizationV2(fixture(), privateKey);
  for (const changes of [
    { objective: { text: 'another task', digest: sha256('another task') } },
    { maxDispatches: 1 }, { financialCeiling: '1.00' },
    { candidate: { hash: 'b'.repeat(64) } },
    { network: { endpoint: 'https://invalid.example', allowedDestinations: [] } },
    { pricing: { ...original.pricing, maxAgeMs: 1 } },
    { operatorMac: '0'.repeat(64) }, { keyId: '0'.repeat(64) },
    { added: 'unsigned extension' }
  ]) {
    const altered = { ...original, ...changes };
    altered.digest = auth.authorizationDigest(altered);
    assert.equal(check(altered).ok, false);
  }
});

test('signed extended pricing and expired record fail even with real operator key', () => {
  const record = auth.signAuthorizationV2(fixture({ pricing: auth.defaultPricing({
    maxAgeMs: 172800000, expiresAt: '2026-12-28T12:35:02.505Z'
  }) }), privateKey);
  assert.equal(check(record).code, 'AUTH_PRICING_STALE');
  const normal = auth.signAuthorizationV2(fixture({ deadlineAt: '2099-12-31T23:59:59.000Z' }), privateKey);
  assert.equal(check(normal, { nowMs: Date.parse(auth.PRICING_EVIDENCE_EXPIRES_AT) }).code, 'AUTH_PRICING_STALE');
});
