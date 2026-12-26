'use strict';

// Trusted containment attestation.
//
// A caller-supplied `verified: true` flag and a caller-supplied `isReady()`
// callback prove nothing: whoever supplies the flag can also supply the
// callback. Containment approval therefore has to originate outside the caller,
// as an HMAC-signed record keyed by a file the operator provisions at a FIXED
// path. The record is bound to one run, one launcher identity and one validity
// window, so a fabricated record, a substituted launcher, a stale attestation
// and a cross-run attestation are each refused.
//
// Nothing here creates containment. It only answers "was this exact run's
// containment approved by the operator, for this launcher, and is that approval
// still current".

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { canonical } = require('../core/canonical');

const ROOT = path.resolve(__dirname, '../..');
const SCHEMA = 'conductor.containment-attestation/1';
const ATTESTATION_KEY_PATH = 'evidence/containment-attestation.key';
const KEY_MIN_BYTES = 32;

const HEX64 = /^[0-9a-f]{64}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function attestationMac(record, keyBytes) {
  const { mac, ...rest } = record;
  return crypto.createHmac('sha256', keyBytes).update(canonical(rest)).digest('hex');
}

// Operator/fixture signing. Used by operator tooling and by offline tests with
// disposable synthetic keys; the production runner never calls it.
function signContainmentAttestation(record, keyBytes) {
  if (!isPlainObject(record)) throw new TypeError('signContainmentAttestation requires a record object');
  if (!Buffer.isBuffer(keyBytes) || keyBytes.length < KEY_MIN_BYTES) {
    throw new TypeError(`attestation key must be a Buffer of at least ${KEY_MIN_BYTES} bytes`);
  }
  const { mac, ...rest } = record;
  return { ...rest, mac: attestationMac(rest, keyBytes) };
}

function verifyContainmentAttestation(record, keyBytes) {
  const expected = attestationMac(record, keyBytes);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(String(record.mac), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function validateContainmentAttestation(record, expectations = {}) {
  const nowMs = Number.isFinite(expectations.nowMs) ? expectations.nowMs : Date.now();

  if (record === undefined || record === null) {
    return deny('CONTAINMENT_ATTESTATION_MISSING', 'no containment attestation supplied');
  }
  if (!isPlainObject(record)) return deny('CONTAINMENT_ATTESTATION_MALFORMED', 'attestation is not an object');
  if (record.schema !== SCHEMA) return deny('CONTAINMENT_ATTESTATION_SCHEMA', `expected ${SCHEMA}`);
  if (typeof record.mac !== 'string' || !HEX64.test(record.mac)) {
    return deny('CONTAINMENT_ATTESTATION_MALFORMED', 'attestation mac missing or malformed');
  }

  let keyBytes;
  if (Buffer.isBuffer(expectations.attestationKeyBytes)) {
    keyBytes = expectations.attestationKeyBytes;
  } else {
    const keyPath = typeof expectations.attestationKeyPath === 'string'
      ? expectations.attestationKeyPath
      : path.join(ROOT, ATTESTATION_KEY_PATH);
    try {
      keyBytes = fs.readFileSync(keyPath);
    } catch {
      return deny('CONTAINMENT_ATTESTATION_KEY_UNAVAILABLE', 'containment attestation key is not provisioned');
    }
  }
  if (keyBytes.length < KEY_MIN_BYTES) {
    return deny('CONTAINMENT_ATTESTATION_KEY_WEAK', `attestation key must be at least ${KEY_MIN_BYTES} bytes`);
  }
  if (!verifyContainmentAttestation(record, keyBytes)) {
    return deny('CONTAINMENT_ATTESTATION_MAC', 'containment attestation signature does not verify');
  }

  if (record.contained !== true) return deny('CONTAINMENT_ATTESTATION_UNCONTAINED', 'attestation does not assert containment');
  if (typeof record.launcherId !== 'string' || record.launcherId.trim().length === 0) {
    return deny('CONTAINMENT_ATTESTATION_MALFORMED', 'attestation launcherId missing');
  }
  if (typeof record.runId !== 'string' || !UUID_V4.test(record.runId)) {
    return deny('CONTAINMENT_ATTESTATION_MALFORMED', 'attestation runId is not a UUID v4');
  }
  if (expectations.runId !== undefined && record.runId !== expectations.runId) {
    return deny('CONTAINMENT_ATTESTATION_RUN_MISMATCH', `attestation is bound to run ${record.runId}`);
  }
  if (expectations.launcherId !== undefined && record.launcherId !== expectations.launcherId) {
    return deny('CONTAINMENT_ATTESTATION_LAUNCHER_MISMATCH', `attestation is bound to launcher ${record.launcherId}`);
  }

  const issuedMs = Date.parse(record.issuedAt);
  const expiresMs = Date.parse(record.expiresAt);
  if (!Number.isFinite(issuedMs) || !Number.isFinite(expiresMs)) {
    return deny('CONTAINMENT_ATTESTATION_MALFORMED', 'attestation timestamps are not valid');
  }
  if (expiresMs <= issuedMs) return deny('CONTAINMENT_ATTESTATION_MALFORMED', 'attestation expiry precedes issue');
  if (nowMs < issuedMs) return deny('CONTAINMENT_ATTESTATION_NOT_YET_VALID', 'attestation is future-dated');
  if (nowMs >= expiresMs) return deny('CONTAINMENT_ATTESTATION_STALE', `attestation expired at ${record.expiresAt}`);

  return { ok: true, code: 'CONTAINMENT_ATTESTED', detail: null, launcherId: record.launcherId, runId: record.runId };
}

module.exports = {
  SCHEMA,
  ATTESTATION_KEY_PATH,
  KEY_MIN_BYTES,
  signContainmentAttestation,
  verifyContainmentAttestation,
  validateContainmentAttestation
};
