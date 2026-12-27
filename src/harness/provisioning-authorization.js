'use strict';

// Verify the cryptographic binding between an authorization and an exact plan.
// This is not proof of operator authority: an independently established,
// protected bootstrap is required before any privileged mutation. A caller
// presenting a public key or writing a pin does not establish that authority.
//
// Version 2 binds the full change records (including source, digest, size and
// pre-state), not just the ordered action and destination. Version 1 records
// must not authorize a version 2 transaction.

const crypto = require('node:crypto');
const fs = require('node:fs');
const { toPublicKey } = require('./operator-authority');

const SCHEMA = 'conductor.provisioning-authorization/2';
const PIN_SCHEMA = 'conductor.provisioning-key-pin/1';
const HEX64 = /^[0-9a-f]{64}$/i;
const TREE_ID = /^[0-9a-f]{40}$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

// The signed message binds authority to one exact plan. Any change to the plan,
// the candidate or the operation order invalidates the signature.
function authorizationFields(a) {
  return [
    ['schema', a.schema],
    ['authorizationId', a.authorizationId],
    ['scope', a.scope],
    ['planDigest', a.planDigest],
    ['candidateTree', a.candidateTree],
    ['operationCount', a.operationCount],
    ['issuedAt', a.issuedAt],
    ['expiresAt', a.expiresAt],
    ['operator', a.operator]
  ];
}

function message(fields) {
  return Buffer.from(JSON.stringify(fields), 'utf8');
}

function fingerprint(publicKey) {
  const der = publicKey.export({ type: 'spki', format: 'der' });
  return crypto.createHash('sha256').update(der).digest('hex');
}

// JSON-compatible canonical form; path separators are normalized only for
// path-valued fields. Keep every signed change field, including pre-state and
// content identity. Array order is significant; object key insertion order is not.
function canonicalChange(value, key = '') {
  if (typeof value === 'string') {
    return ['path', 'source'].includes(key) ? value.replace(/\\/g, '/') : value;
  }
  if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;
  if (Array.isArray(value)) return value.map((item) => canonicalChange(item));
  if (isPlainObject(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((name) => [name, canonicalChange(value[name], name)]));
  }
  throw new TypeError('plan must contain only JSON-compatible data');
}

function planDigest(plan) {
  if (!isPlainObject(plan) || !Array.isArray(plan.changes) || plan.changes.length === 0) {
    throw new TypeError('a non-empty plan is required');
  }
  for (const [i, c] of plan.changes.entries()) {
    if (!isPlainObject(c) || c.order !== i + 1 || !isNonEmptyString(c.action) || !isNonEmptyString(c.path)) {
      throw new TypeError('each plan change requires a sequential order, action and path');
    }
  }
  const canonical = JSON.stringify(['conductor.provisioning-plan/2', canonicalChange(plan.changes)]);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function signProvisioningAuthorization(record, privateKey) {
  const { signature, ...rest } = record;
  return {
    ...rest,
    signature: crypto.sign(null, message(authorizationFields(rest)), privateKey).toString('base64')
  };
}

function readPin(pinPath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(pinPath, 'utf8'));
    if (!parsed || parsed.schema !== PIN_SCHEMA || !HEX64.test(parsed.fingerprint || '')) {
      return deny('PROVISIONING_PIN_CORRUPT', `${pinPath} is not a valid pin record`);
    }
    return { ok: true, fingerprint: parsed.fingerprint.toLowerCase(), pinnedAt: parsed.pinnedAt || null };
  } catch (err) {
    if (err && err.code === 'ENOENT') return { ok: true, fingerprint: null, pinnedAt: null };
    return deny('PROVISIONING_PIN_UNREADABLE', String(err && err.message));
  }
}

function writePin(pinPath, fp) {
  fs.writeFileSync(pinPath, `${JSON.stringify({
    schema: PIN_SCHEMA,
    fingerprint: fp,
    pinnedAt: new Date().toISOString()
  }, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
}

// Verifies a signature and bindings against caller-supplied verification inputs.
// ok:true deliberately does not assert independently established operator authority.
function verifyProvisioningAuthorization(authorization, options = {}) {
  const plan = options.plan;
  const publicKeyMaterial = options.publicKey;
  const pinPath = options.pinPath;
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const scope = options.scope || 'PROVISION';

  if (!isPlainObject(plan) || !Array.isArray(plan.changes)) {
    return deny('PROVISIONING_PLAN_INVALID', 'a plan with changes is required');
  }
  if (!isPlainObject(authorization)) return deny('PROVISIONING_AUTHORIZATION_MISSING', 'authorization is required');
  if (authorization.schema !== SCHEMA) return deny('PROVISIONING_AUTHORIZATION_INVALID', `schema must be ${SCHEMA}`);
  if (authorization.scope !== scope) {
    return deny('PROVISIONING_SCOPE_MISMATCH', `authorization scope ${authorization.scope} cannot authorize ${scope}`);
  }

  let publicKey;
  try {
    publicKey = toPublicKey(publicKeyMaterial);
    if (!publicKey || publicKey.asymmetricKeyType !== 'ed25519') return deny('PROVISIONING_KEY_INVALID', 'Ed25519 public key required');
  } catch (err) {
    return deny('PROVISIONING_KEY_INVALID', String(err && err.message));
  }

  const fp = fingerprint(publicKey);
  let firstUse = false;
  if (pinPath) {
    const pin = readPin(pinPath);
    if (!pin.ok) return pin;
    firstUse = !pin.fingerprint;
    if (pin.fingerprint && pin.fingerprint !== fp) {
      return deny('PROVISIONING_KEY_SUBSTITUTED', `presented key ${fp} does not match pinned ${pin.fingerprint}`);
    }
  }

  let expected;
  try { expected = planDigest(plan); }
  catch (err) { return deny('PROVISIONING_PLAN_INVALID', String(err && err.message)); }
  if (typeof authorization.planDigest !== 'string' || authorization.planDigest.toLowerCase() !== expected) {
    return deny('PROVISIONING_PLAN_MISMATCH', 'authorization does not cover this plan');
  }
  if (authorization.operationCount !== plan.changes.length) {
    return deny('PROVISIONING_PLAN_MISMATCH', 'authorization operation count does not match the plan');
  }
  if (typeof options.candidateTree !== 'string' || typeof authorization.candidateTree !== 'string' || !TREE_ID.test(options.candidateTree) || !TREE_ID.test(authorization.candidateTree)) {
    return deny('PROVISIONING_CANDIDATE_REQUIRED', 'an expected and signed 40-hex Git tree identity are required');
  }
  if (authorization.candidateTree.toLowerCase() !== options.candidateTree.toLowerCase()) {
    return deny('PROVISIONING_CANDIDATE_MISMATCH', 'authorization does not cover this candidate');
  }

  if (!isNonEmptyString(authorization.authorizationId) || !isNonEmptyString(authorization.operator)) {
    return deny('PROVISIONING_AUTHORIZATION_INVALID', 'authorizationId and operator are required');
  }
  if (typeof authorization.issuedAt !== 'string' || typeof authorization.expiresAt !== 'string') {
    return deny('PROVISIONING_AUTHORIZATION_INVALID', 'issue and expiry must be timestamps');
  }
  const issuedMs = Date.parse(authorization.issuedAt);
  const expiresMs = Date.parse(authorization.expiresAt);
  if (!Number.isFinite(expiresMs)) return deny('PROVISIONING_AUTHORIZATION_INVALID', 'expiresAt must be a timestamp');
  if (nowMs >= expiresMs) return deny('PROVISIONING_AUTHORIZATION_EXPIRED', `expired at ${authorization.expiresAt}`);
  if (!Number.isFinite(issuedMs) || issuedMs > nowMs || issuedMs >= expiresMs) {
    return deny('PROVISIONING_AUTHORIZATION_INVALID', 'invalid or future issue time');
  }

  if (typeof authorization.signature !== 'string' || !authorization.signature) {
    return deny('PROVISIONING_AUTHORIZATION_UNSIGNED', 'signature is required');
  }
  let verified = false;
  try {
    verified = crypto.verify(
      null,
      message(authorizationFields(authorization)),
      publicKey,
      Buffer.from(authorization.signature, 'base64')
    );
  } catch {
    verified = false;
  }
  if (!verified) return deny('PROVISIONING_AUTHORIZATION_UNSIGNED', 'signature does not verify');

  return {
    ok: true,
    code: 'PROVISIONING_SIGNATURE_VERIFIED',
    operatorAuthorityEstablished: false,
    fingerprint: fp,
    planDigest: expected,
    firstUse,
    scope
  };
}

module.exports = {
  SCHEMA,
  PIN_SCHEMA,
  authorizationFields,
  fingerprint,
  planDigest,
  signProvisioningAuthorization,
  verifyProvisioningAuthorization,
  readPin,
  writePin
};
