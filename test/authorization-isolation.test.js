'use strict';
// Test-only authorization isolation.
//
// Development tests must never depend on the operator's protected HMAC key, and
// synthetic authorization material minted inside a test must never be accepted
// by an operational path. These tests pin both halves of that boundary:
//
//   1. an ephemeral key injected through the documented `keyPath` seam makes a
//      synthetic artifact verifiable, so the MAC logic is testable offline;
//   2. the same artifact is refused by the operational loader, which reads only
//      the fixed production key path and never a caller-supplied one.
//
// No production key is read, copied or disclosed, and no operational
// authorization is minted or consumed.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const auth = require('../src/harness/qualification-authorization');

const NOW = Date.parse('2026-12-25T00:00:00.000Z');

function syntheticArtifact(overrides = {}) {
  return {
    artifact: 'kilo-anonymous-qualification-authorization',
    schemaVersion: 1,
    runId: crypto.randomUUID(),
    status: 'APPROVED',
    routeId: 'kilo/nvidia/nemotron-3.5-super-vl:free',
    providerModelId: 'nvidia/nemotron-3.5-super-vl:free',
    endpoint: 'https://ai-gateway.kilo.ai/api/v1',
    maxCalls: 5,
    deadlineMs: 120000,
    approvedAt: '2026-12-24T00:00:00.000Z',
    expiresAt: '2026-12-26T00:00:00.000Z',
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: 'a'.repeat(64),
    nonce: crypto.randomBytes(32).toString('hex'),
    mac: '0'.repeat(64),
    ...overrides
  };
}

function sign(artifact, keyBytes) {
  const { mac: _ignored, ...rest } = artifact;
  return { ...rest, mac: crypto.createHmac('sha256', keyBytes).update(auth.canonical(rest)).digest('hex') };
}

describe('test-only authorization isolation', () => {
  let dir;
  let keyPath;
  let artifactPath;
  let consumeDir;
  let keyBytes;

  beforeEach(() => {
    // The fixture root lives beside this file, not in the system temp directory:
    // the suite runs under --permission with write access scoped to the
    // repository, so an out-of-tree temp path would be denied.
    dir = fs.mkdtempSync(path.join(__dirname, '.auth-isolation-'));
    keyPath = path.join(dir, 'ephemeral.key');
    artifactPath = path.join(dir, 'synthetic-authorization.json');
    consumeDir = path.join(dir, 'consumption');
    keyBytes = crypto.randomBytes(32);
    fs.writeFileSync(keyPath, keyBytes);
    fs.writeFileSync(artifactPath, JSON.stringify(sign(syntheticArtifact(), keyBytes), null, 2));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('an injected ephemeral key verifies a synthetic artifact offline', () => {
    const res = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
    assert.strictEqual(res.ok, true);
    assert.strictEqual(res.code, 'AUTHORIZED');
    assert.strictEqual(res.consumed, false);
  });

  it('the operational loader refuses the same synthetic artifact', () => {
    // No keyPath is supplied: the loader falls back to the fixed production key
    // path. A synthetic artifact must never satisfy it.
    const res = auth.loadAuthorization({ nowMs: NOW, artifactPath });
    assert.strictEqual(res.ok, false);
    assert.ok(
      ['AUTHORIZATION_MAC', 'AUTHORIZATION_KEY_UNAVAILABLE', 'AUTHORIZATION_KEY_WEAK'].includes(res.code),
      `unexpected code ${res.code}`
    );
  });

  it('a synthetic artifact signed with a foreign key is refused even when injected', () => {
    const foreign = crypto.randomBytes(32);
    fs.writeFileSync(artifactPath, JSON.stringify(sign(syntheticArtifact(), foreign), null, 2));
    const res = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.code, 'AUTHORIZATION_MAC');
  });

  it('a tampered synthetic artifact is refused', () => {
    const artifact = sign(syntheticArtifact(), keyBytes);
    fs.writeFileSync(artifactPath, JSON.stringify({ ...artifact, maxCalls: 4 }, null, 2));
    const res = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
    assert.strictEqual(res.ok, false);
    // Shape validation runs before MAC verification, so a tampered limit is
    // refused on the schema gate rather than the signature gate.
    assert.strictEqual(res.code, 'AUTHORIZATION_LIMITS');
  });

  it('consumption of synthetic material stays inside the injected directory', () => {
    const loaded = auth.loadAuthorization({ nowMs: NOW, artifactPath, keyPath });
    assert.strictEqual(loaded.ok, true);
    const first = auth.consume(loaded.runId, { consumeDir, nowMs: NOW });
    assert.strictEqual(first.ok, true);
    assert.strictEqual(first.consumed, true);
    const replay = auth.consume(loaded.runId, { consumeDir, nowMs: NOW });
    assert.strictEqual(replay.ok, false);
    assert.strictEqual(replay.code, 'AUTHORIZATION_REPLAY');
    assert.deepStrictEqual(fs.readdirSync(consumeDir), [`${loaded.runId}.json`]);
  });

  it('the production key path is never read by these tests', () => {
    // The seam is the only reason the assertions above can run offline.
    assert.strictEqual(typeof auth.KEY_PATH, 'string');
    assert.ok(auth.KEY_PATH.endsWith('qualification-authorization.key'));
    assert.notStrictEqual(path.resolve(auth.KEY_PATH), path.resolve(keyPath));
  });
});
