'use strict';

// Bootstrap authorization for the provisioning transaction.
//
// Provisioning runs before any trust material exists, so it cannot verify
// against a key the controller already holds. The mechanism is therefore
// trust-on-first-use, stated plainly rather than dressed up:
//
//   First authorized run  - the operator presents an Ed25519 public key and an
//                           authorization signed by the matching private key.
//                           The key fingerprint is pinned in the journal.
//   Later runs            - the presented key must match the pinned fingerprint,
//                           so a different operator key is refused.
//
// What this does buy: the authorization is bound to the exact plan digest, the
// accepted candidate tree and the ordered operation list, so a stale, altered
// or substituted plan cannot be authorized by replaying an old signature. It is
// not an environment flag and not a caller assertion.
//
// What it does not buy: on the very first run the operator's key is trusted
// because the operator presented it. That is the bootstrap limit and it is
// recorded as such in the journal.

const crypto = require('node:crypto');
const fs = require('node:fs');
const { toPublicKey } = require('./operator-authority');

const SCHEMA = 'conductor.provisioning-authorization/1';
const PIN_SCHEMA = 'conductor.provisioning-key-pin/1';
const HEX64 = /^[0-9a-f]{64}$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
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

function planDigest(plan) {
  // Paths are normalized to forward slashes so a plan built from CLI arguments
  // and the same plan built with path.join produce one digest on Windows.
  const lines = plan.changes.map((c) => `${c.order} ${c.action} ${String(c.path).replace(/\\/g, '/')}`);
  return crypto.createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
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
  }, null, 2)}\n`, 'utf8');
}

// Verifies an authorization against a plan. Returns ok:true only when every
// binding holds and the signature verifies.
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
  } catch (err) {
    return deny('PROVISIONING_KEY_INVALID', String(err && err.message));
  }

  const fp = fingerprint(publicKey);
  if (pinPath) {
    const pin = readPin(pinPath);
    if (!pin.ok) return pin;
    if (pin.fingerprint && pin.fingerprint !== fp) {
      return deny('PROVISIONING_KEY_SUBSTITUTED', `presented key ${fp} does not match pinned ${pin.fingerprint}`);
    }
  }

  const expected = planDigest(plan);
  if (String(authorization.planDigest).toLowerCase() !== expected) {
    return deny('PROVISIONING_PLAN_MISMATCH', 'authorization does not cover this plan');
  }
  if (authorization.operationCount !== plan.changes.length) {
    return deny('PROVISIONING_PLAN_MISMATCH', 'authorization operation count does not match the plan');
  }
  if (options.candidateTree && String(authorization.candidateTree).toLowerCase() !== String(options.candidateTree).toLowerCase()) {
    return deny('PROVISIONING_CANDIDATE_MISMATCH', 'authorization does not cover this candidate');
  }

  const expiresMs = Date.parse(authorization.expiresAt);
  if (!Number.isFinite(expiresMs)) return deny('PROVISIONING_AUTHORIZATION_INVALID', 'expiresAt must be a timestamp');
  if (nowMs >= expiresMs) return deny('PROVISIONING_AUTHORIZATION_EXPIRED', `expired at ${authorization.expiresAt}`);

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
    code: 'PROVISIONING_AUTHORIZED',
    fingerprint: fp,
    planDigest: expected,
    firstUse: Boolean(pinPath) && !readPin(pinPath).fingerprint,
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
