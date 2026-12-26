'use strict';

// Protected operational trust storage.
//
// F-08 closure: the fixed trust-root paths previously resolved inside the
// development workspace (evidence/), which is the same tree generated code and
// contained agents can reach. A fixed path inside a writable workspace is not a
// boundary: an agent that can write evidence/ can replace the operator key, the
// attestation key or the verifier anchor and then sign its own authority.
//
// Relocation alone is also not a boundary. Moving the files to ProgramData stops
// nothing if the controller and the untrusted process run under the same
// unrestricted Windows identity, because that identity can still read and
// replace them. So this module requires, and fails closed without, an
// operator-signed protection record that states the owning SID, the controller
// and agent identities, and the ACL digest that was applied.
//
// This module validates only. It never creates a directory, never writes a key,
// never applies an ACL and never elevates.

const crypto = require('node:crypto');
const path = require('node:path');

// The single authoritative operational trust-root directory. A constant, not a
// default: no code path resolves a different directory in OPERATIONAL mode.
const OPERATIONAL_TRUST_ROOT_DIR = 'C:\\ProgramData\\Conductor';

const PROTECTION_SCHEMA = 'conductor.trust-root-protection/1';

// SIDs that must never own operational trust material. Each grants access to a
// broad or unauthenticated principal, so ownership by any of them means the
// untrusted agent can reach the keys.
const UNTRUSTED_OWNER_SIDS = Object.freeze([
  'S-1-1-0',      // Everyone
  'S-1-5-11',     // Authenticated Users
  'S-1-5-32-545', // Users
  'S-1-5-32-546', // Guests
  'S-1-5-7'       // Anonymous
]);

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

// True when `child` is the same path as, or nested inside, `parent`. Used to
// refuse a trust root that resolves back into the repository workspace.
function isInsideWorkspace(child, parent) {
  if (typeof child !== 'string' || typeof parent !== 'string') return false;
  const norm = (p) => path.resolve(p).replace(/[\\/]+$/, '').toLowerCase();
  const c = norm(child);
  const p = norm(parent);
  if (c === p) return true;
  return c.startsWith(`${p}${path.sep}`) || c.startsWith(`${p}/`) || c.startsWith(`${p}\\`);
}

function canonicalProtection(record) {
  return JSON.stringify([
    record.schema,
    record.rootDir,
    record.ownerSid,
    record.controllerIdentity,
    record.agentIdentity,
    record.aclDigest,
    record.separatedIdentity,
    record.issuedAt,
    record.expiresAt
  ]);
}

function signProtection(record, keyBytes) {
  return crypto.createHmac('sha256', keyBytes).update(canonicalProtection(record), 'utf8').digest('hex');
}

// Validate that the operational trust-root directory is protected by an
// operator-signed record and is not reachable from the workspace.
function validateTrustRootProtection(protection, options = {}) {
  const rootDir = options.rootDir || OPERATIONAL_TRUST_ROOT_DIR;
  const repoRoot = options.repoRoot;
  const operatorKeyBytes = options.operatorKeyBytes;
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();

  // 1. The directory must not resolve inside the repository workspace.
  if (repoRoot && isInsideWorkspace(rootDir, repoRoot)) {
    return deny('TRUST_ROOT_INSIDE_WORKSPACE', `${rootDir} resolves inside the workspace ${repoRoot}`);
  }

  // 2. A protection record is mandatory. Absence is a refusal, not a warning.
  if (!isPlainObject(protection)) {
    return deny('TRUST_ROOT_PROTECTION_MISSING', 'no operator-signed trust-root protection record');
  }
  if (protection.schema !== PROTECTION_SCHEMA) {
    return deny('TRUST_ROOT_PROTECTION_INVALID', `schema must be ${PROTECTION_SCHEMA}`);
  }

  // 3. The record must describe this exact directory. A record for another
  // directory cannot be replayed to authorize this one.
  if (typeof protection.rootDir !== 'string' || !isInsideWorkspace(rootDir, protection.rootDir) && !isInsideWorkspace(protection.rootDir, rootDir)) {
    return deny('TRUST_ROOT_PROTECTION_INVALID', `record rootDir ${protection.rootDir} does not match ${rootDir}`);
  }

  // 4. Ownership must be a specific principal, not a broad or anonymous one.
  if (typeof protection.ownerSid !== 'string' || protection.ownerSid.trim().length === 0) {
    return deny('TRUST_ROOT_OWNER_UNTRUSTED', 'ownerSid is required');
  }
  if (UNTRUSTED_OWNER_SIDS.includes(protection.ownerSid.trim())) {
    return deny('TRUST_ROOT_OWNER_UNTRUSTED', `ownerSid ${protection.ownerSid} is a broad principal`);
  }

  // 5. The controller and the contained agent must be different identities.
  // This is the case relocation alone cannot fix: if they share one
  // unrestricted identity, that identity can read and replace the keys.
  if (protection.separatedIdentity !== true) {
    return deny('TRUST_ROOT_SHARED_IDENTITY', 'controller and agent identities are not separated');
  }
  if (typeof protection.controllerIdentity !== 'string' || typeof protection.agentIdentity !== 'string') {
    return deny('TRUST_ROOT_SHARED_IDENTITY', 'controllerIdentity and agentIdentity are required');
  }
  if (protection.controllerIdentity.trim().toLowerCase() === protection.agentIdentity.trim().toLowerCase()) {
    return deny('TRUST_ROOT_SHARED_IDENTITY', 'controller and agent resolve to the same identity');
  }

  // 6. An ACL digest must be recorded so the applied policy is identifiable.
  if (typeof protection.aclDigest !== 'string' || !/^[0-9a-f]{64}$/i.test(protection.aclDigest)) {
    return deny('TRUST_ROOT_PROTECTION_INVALID', 'aclDigest must be a 64-hex digest');
  }

  // 7. Validity window.
  const issued = Date.parse(protection.issuedAt);
  const expires = Date.parse(protection.expiresAt);
  if (!Number.isFinite(issued) || !Number.isFinite(expires)) {
    return deny('TRUST_ROOT_PROTECTION_INVALID', 'issuedAt and expiresAt must be ISO timestamps');
  }
  if (nowMs >= expires) {
    return deny('TRUST_ROOT_PROTECTION_EXPIRED', `protection record expired at ${protection.expiresAt}`);
  }

  // 8. The record must be operator-signed. A caller that can write the record
  // but not the key still cannot make it valid.
  if (!operatorKeyBytes || operatorKeyBytes.length < 32) {
    return deny('TRUST_ROOT_PROTECTION_UNSIGNED', 'operator key is required to verify the protection record');
  }
  if (typeof protection.signature !== 'string' || !/^[0-9a-f]{64}$/i.test(protection.signature)) {
    return deny('TRUST_ROOT_PROTECTION_UNSIGNED', 'signature must be a 64-hex HMAC');
  }
  const expected = signProtection(protection, operatorKeyBytes);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(protection.signature.toLowerCase(), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return deny('TRUST_ROOT_PROTECTION_UNSIGNED', 'protection record signature does not verify');
  }

  return {
    ok: true,
    code: 'TRUST_ROOT_PROTECTED',
    detail: null,
    rootDir,
    ownerSid: protection.ownerSid,
    aclDigest: protection.aclDigest,
    separatedIdentity: true
  };
}

module.exports = {
  OPERATIONAL_TRUST_ROOT_DIR,
  PROTECTION_SCHEMA,
  UNTRUSTED_OWNER_SIDS,
  isInsideWorkspace,
  signProtection,
  validateTrustRootProtection
};
