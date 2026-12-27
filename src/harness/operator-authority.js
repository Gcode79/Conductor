'use strict';

// Operator authority separation.
//
// The defect this module closes: the issuer previously verified operator
// authorizations with an HMAC key it also held, so the protected controller
// could mint the very authority it was supposed to check. Verification-only
// authority is not a property of how the key is used; it is a property of the
// key material. A symmetric secret cannot provide it.
//
// Operational authorizations are therefore Ed25519-signed by the operator and
// verified here against a public key only. The issuer holds no private key and
// cannot produce a signature that verifies.
//
// The legacy HMAC form is retained strictly for synthetic, offline fixtures and
// is refused whenever synthetic mode is off, so an operational run can never
// fall back to caller-controlled symmetric authority.

const crypto = require('node:crypto');

const AUTHORIZATION_SCHEMA_V2 = 'conductor.operator-authorization/2';
const AUTHORIZATION_SCHEMA_V1 = 'conductor.operator-authorization/1';
const DESCRIPTOR_SCHEMA_V2 = 'conductor.trusted-controller/2';
const DESCRIPTOR_SCHEMA_V1 = 'conductor.trusted-controller/1';
const ALG = 'ed25519';
const HEX64 = /^[0-9a-f]{64}$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null, mode: null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function authorizationFieldsV2(a) {
  return [
    ['schema', a.schema],
    ['authorizationId', a.authorizationId],
    ['runId', a.runId],
    ['instanceId', a.instanceId],
    ['agentSid', a.agentSid],
    ['policyDigest', a.policyDigest],
    ['issuedAt', a.issuedAt],
    ['expiresAt', a.expiresAt],
    ['maxDispatches', a.maxDispatches],
    ['alg', a.alg],
    ['keyId', a.keyId]
  ];
}

function authorizationFieldsV1(a) {
  return [
    ['schema', a.schema],
    ['authorizationId', a.authorizationId],
    ['runId', a.runId],
    ['instanceId', a.instanceId],
    ['agentSid', a.agentSid],
    ['policyDigest', a.policyDigest],
    ['issuedAt', a.issuedAt],
    ['expiresAt', a.expiresAt],
    ['maxDispatches', a.maxDispatches]
  ];
}

function descriptorFieldsV2(d) {
  return [
    ['schema', d.schema],
    ['controllerId', d.controllerId],
    ['controllerIdentity', d.controllerIdentity],
    ['controllerSid', d.controllerSid],
    ['agentIdentity', d.agentIdentity],
    ['agentSid', d.agentSid],
    ['policyDigest', d.policyDigest],
    ['channelKeyId', d.channelKeyId],
    ['issuedAt', d.issuedAt],
    ['expiresAt', d.expiresAt],
    ['alg', d.alg],
    ['keyId', d.keyId]
  ];
}

function descriptorFieldsV1(d) {
  return [
    ['schema', d.schema],
    ['controllerId', d.controllerId],
    ['controllerIdentity', d.controllerIdentity],
    ['controllerSid', d.controllerSid],
    ['agentIdentity', d.agentIdentity],
    ['agentSid', d.agentSid],
    ['policyDigest', d.policyDigest],
    ['channelKeyId', d.channelKeyId],
    ['issuedAt', d.issuedAt],
    ['expiresAt', d.expiresAt]
  ];
}

function message(fields) {
  return Buffer.from(JSON.stringify(fields), 'utf8');
}

// Accepts a KeyObject, PEM/DER Buffer, or base64url raw 32-byte public key.
function toPublicKey(material) {
  if (!material) return null;
  const acceptable = key => key && key.type === 'public' && key.asymmetricKeyType === 'ed25519';
  if (material instanceof crypto.KeyObject) {
    return acceptable(material) ? material : null;
  }
  if (Buffer.isBuffer(material) || typeof material === 'string') {
    // createPublicKey accepts private PEMs and derives a public key. Reject
    // private material rather than silently holding broader signing authority.
    if (/PRIVATE KEY/i.test(String(material))) return null;
    try {
      const key = crypto.createPublicKey(material);
      return acceptable(key) ? key : null;
    } catch {
      try {
        const raw = Buffer.from(String(material), 'base64url');
        if (raw.length !== 32) return null;
        const key = crypto.createPublicKey({
          key: { kty: 'OKP', crv: 'Ed25519', x: raw.toString('base64url') },
          format: 'jwk'
        });
        return acceptable(key) ? key : null;
      } catch {
        return null;
      }
    }
  }
  if (isPlainObject(material) && material.kty === 'OKP' && material.crv === 'Ed25519' && !Object.prototype.hasOwnProperty.call(material, 'd')) {
    try {
      const key = crypto.createPublicKey({ key: material, format: 'jwk' });
      return acceptable(key) ? key : null;
    } catch {
      return null;
    }
  }
  return null;
}

function verifyEd25519(fields, signature, publicKey) {
  if (typeof signature !== 'string' || signature.length === 0) return false;
  const key = toPublicKey(publicKey);
  if (!key) return false;
  let sig;
  try {
    sig = Buffer.from(signature, 'base64url');
  } catch {
    return false;
  }
  if (sig.length !== 64) return false;
  try {
    return crypto.verify(null, message(fields), key, sig) === true;
  } catch {
    return false;
  }
}

function verifyHmac(fields, signature, keyBytes) {
  if (typeof signature !== 'string' || !HEX64.test(signature)) return false;
  if (!Buffer.isBuffer(keyBytes) || keyBytes.length < 32) return false;
  const expected = Buffer.from(
    crypto.createHmac('sha256', keyBytes).update(JSON.stringify(fields), 'utf8').digest('hex'),
    'hex'
  );
  const supplied = Buffer.from(signature.toLowerCase(), 'hex');
  if (expected.length !== supplied.length) return false;
  return crypto.timingSafeEqual(expected, supplied);
}

// Operator-side signing helpers. These exist for fixture generation and for the
// operator's own tooling; the issuer never imports a private key.
function signAuthorizationV2(record, privateKey) {
  const { signature, ...rest } = record;
  const key = privateKey instanceof crypto.KeyObject ? privateKey : crypto.createPrivateKey(privateKey);
  const sig = crypto.sign(null, message(authorizationFieldsV2(rest)), key);
  return { ...rest, signature: sig.toString('base64url') };
}

function signDescriptorV2(record, privateKey) {
  const { signature, ...rest } = record;
  const key = privateKey instanceof crypto.KeyObject ? privateKey : crypto.createPrivateKey(privateKey);
  const sig = crypto.sign(null, message(descriptorFieldsV2(rest)), key);
  return { ...rest, signature: sig.toString('base64url') };
}

function verifyAuthorization(authorization, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  if (!isPlainObject(authorization)) return deny('AUTHORIZATION_MISSING', 'operator authorization is required');

  if (authorization.schema === AUTHORIZATION_SCHEMA_V2) {
    if (authorization.alg !== ALG) {
      return deny('AUTHORIZATION_INVALID', `alg must be ${ALG}`);
    }
    if (!isNonEmptyString(authorization.keyId)) {
      return deny('AUTHORIZATION_INVALID', 'keyId is required');
    }
    const key = toPublicKey(options.operatorPublicKey);
    if (!key) {
      return deny('AUTHORIZATION_UNSIGNED', 'operator public key is not provisioned');
    }
    if (!verifyEd25519(authorizationFieldsV2(authorization), authorization.signature, key)) {
      return deny('AUTHORIZATION_UNSIGNED', 'operator authorization signature does not verify');
    }
    const expires = Date.parse(authorization.expiresAt);
    if (!Number.isFinite(expires) || nowMs >= expires) {
      return deny('AUTHORIZATION_EXPIRED', `authorization expired at ${authorization.expiresAt}`);
    }
    return { ok: true, code: 'AUTHORIZATION_VERIFIED', detail: null, mode: 'asymmetric' };
  }

  if (authorization.schema === AUTHORIZATION_SCHEMA_V1) {
    // Symmetric authority is never acceptable operationally.
    if (options.allowSynthetic !== true) {
      return deny(
        'SYMMETRIC_AUTHORITY_REFUSED',
        'symmetric operator authority is refused outside synthetic mode'
      );
    }
    if (!verifyHmac(authorizationFieldsV1(authorization), authorization.signature, options.symmetricKeyBytes)) {
      return deny('AUTHORIZATION_UNSIGNED', 'synthetic authorization signature does not verify');
    }
    const expires = Date.parse(authorization.expiresAt);
    if (!Number.isFinite(expires) || nowMs >= expires) {
      return deny('AUTHORIZATION_EXPIRED', `authorization expired at ${authorization.expiresAt}`);
    }
    return { ok: true, code: 'AUTHORIZATION_VERIFIED', detail: null, mode: 'symmetric' };
  }

  return deny('AUTHORIZATION_INVALID', `schema must be ${AUTHORIZATION_SCHEMA_V2}`);
}

function verifyDescriptorSignature(descriptor, options = {}) {
  if (!isPlainObject(descriptor)) return deny('CONTROLLER_UNPROVISIONED', 'no controller descriptor');

  if (descriptor.schema === DESCRIPTOR_SCHEMA_V2) {
    if (descriptor.alg !== ALG) return deny('CONTROLLER_DESCRIPTOR_INVALID', `alg must be ${ALG}`);
    const key = toPublicKey(options.operatorPublicKey);
    if (!key) return deny('CONTROLLER_DESCRIPTOR_UNSIGNED', 'operator public key is not provisioned');
    if (!verifyEd25519(descriptorFieldsV2(descriptor), descriptor.signature, key)) {
      return deny('CONTROLLER_DESCRIPTOR_UNSIGNED', 'controller descriptor signature does not verify');
    }
    return { ok: true, code: 'CONTROLLER_DESCRIPTOR_VERIFIED', detail: null, mode: 'asymmetric' };
  }

  if (descriptor.schema === DESCRIPTOR_SCHEMA_V1) {
    if (options.allowSynthetic !== true) {
      return deny('SYMMETRIC_AUTHORITY_REFUSED', 'symmetric descriptor authority is refused outside synthetic mode');
    }
    if (!verifyHmac(descriptorFieldsV1(descriptor), descriptor.signature, options.symmetricKeyBytes)) {
      return deny('CONTROLLER_DESCRIPTOR_UNSIGNED', 'controller descriptor signature does not verify');
    }
    return { ok: true, code: 'CONTROLLER_DESCRIPTOR_VERIFIED', detail: null, mode: 'symmetric' };
  }

  return deny('CONTROLLER_DESCRIPTOR_INVALID', `schema must be ${DESCRIPTOR_SCHEMA_V2}`);
}

module.exports = {
  AUTHORIZATION_SCHEMA_V1,
  AUTHORIZATION_SCHEMA_V2,
  DESCRIPTOR_SCHEMA_V1,
  DESCRIPTOR_SCHEMA_V2,
  ALG,
  authorizationFieldsV1,
  authorizationFieldsV2,
  descriptorFieldsV1,
  descriptorFieldsV2,
  toPublicKey,
  signAuthorizationV2,
  signDescriptorV2,
  verifyAuthorization,
  verifyDescriptorSignature
};
