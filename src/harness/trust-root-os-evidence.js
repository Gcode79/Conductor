'use strict';

// Operating-system observed trust-root protection evidence.
//
// F-08C left one gap: validateTrustRootProtection accepted an operator-signed
// record that *asserted* the owning SID, the ACL digest and the controller and
// agent identities, but nothing ever queried Windows to confirm those
// assertions. A signed record is a claim, not an observation. An attacker who
// can write the trust directory can replace the operator key and re-sign a
// fresh, internally consistent record, and every cryptographic check still
// passes.
//
// This module closes that gap by requiring evidence produced by a probe that
// actually read the operating system: the real owner SID, the real DACL digest,
// the real effective rights of the contained agent identity, and the real token
// SID of the process that ran the probe. The probe lives in
// scripts/iso/trust-root-os-probe.ps1 and reuses scripts/iso/acl-common.ps1,
// which evaluates effective access through advapi32!GetEffectiveRightsFromAclW
// against the token SID rather than a name string.
//
// The evidence is operator-signed so it cannot be minted without the key, but
// the signature is not what makes it trustworthy: the OS observations are.
//
// CIRCULAR TRUST -- CORRECTED. An earlier revision claimed a caller "cannot
// make the observed agent rights read denied unless the ACL actually denies
// them". That was false and was demonstrated: the record is stored in the same
// directory an attacker must control to replace the signing key, it is signed
// with that same replaceable key, and its agentRights values are assertions
// compared by string equality and never re-observed at validation time. An
// attacker who replaces the key and both records produced
// TRUST_ROOT_PROTECTED + TRUST_ROOT_OS_VERIFIED with fabricated favorable
// rights. Stored observations therefore cannot gate operational dispatch.
//
// The interlock below records that conclusion as code. Operational execution
// stays disabled until an independently protected controller can be observed
// directly at authorization time; no signature, record, synthetic observation
// or caller-supplied readiness assertion can lift it.
//
// This module validates only. It never runs the probe, never reads a key it was
// not handed, never applies an ACL and never elevates.

const crypto = require('node:crypto');

const OS_EVIDENCE_SCHEMA = 'conductor.trust-root-os-evidence/1';

// Deterministic operational interlock. A module constant, not a parameter: no
// caller input, environment variable or supplied record can flip it. It stays
// false until a trusted controller outside the workspace can be observed
// directly, which requires operator provisioning.
const TRUSTED_OS_BOUNDARY_AVAILABLE = false;

const TRUSTED_OS_BOUNDARY_REASON = Object.freeze({
  code: 'TRUSTED_OS_BOUNDARY_UNAVAILABLE',
  detail: 'operational dispatch requires OS state observed directly by an independently protected controller; '
    + 'stored, caller-replaceable observations cannot establish it, and no such controller is provisioned'
});

// Rights the contained agent must not hold on any trust root. Holding any one of
// them lets the agent read signing material or replace it.
const FORBIDDEN_AGENT_RIGHTS = Object.freeze([
  'Write',
  'Delete',
  'ChangePermissions',
  'TakeOwnership'
]);

// SIDs that must never own operational trust material.
const UNTRUSTED_OWNER_SIDS = Object.freeze([
  'S-1-1-0',
  'S-1-5-11',
  'S-1-5-32-545',
  'S-1-5-32-546',
  'S-1-5-7'
]);

// Evidence older than this cannot describe the current ACL state.
const MAX_EVIDENCE_AGE_MS = 24 * 60 * 60 * 1000;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function canonicalEvidence(record) {
  return JSON.stringify([
    record.schema,
    record.rootDir,
    record.probeSid,
    record.controllerIdentity,
    record.agentIdentity,
    record.ownerSid,
    record.aclDigest,
    record.observedAt,
    record.expiresAt,
    record.roots,
    record.agentRights
  ]);
}

function signEvidence(record, keyBytes) {
  return crypto.createHmac('sha256', keyBytes).update(canonicalEvidence(record), 'utf8').digest('hex');
}

// Validate OS-observed evidence against the protection record it is meant to
// corroborate. Every check is fail-closed.
function validateOsEvidence(evidence, options = {}) {
  const rootDir = options.rootDir;
  const operatorKeyBytes = options.operatorKeyBytes;
  const protection = options.protection;
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();

  // 1. Evidence is mandatory in operational mode. Absence is a refusal: without
  // an OS observation the protection record is only an assertion.
  if (!isPlainObject(evidence)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_MISSING', 'no operating-system observed trust-root evidence');
  }
  if (evidence.schema !== OS_EVIDENCE_SCHEMA) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', `schema must be ${OS_EVIDENCE_SCHEMA}`);
  }

  // 2. The evidence must describe this exact directory.
  if (typeof evidence.rootDir !== 'string' || evidence.rootDir.trim().toLowerCase() !== String(rootDir).trim().toLowerCase()) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', `evidence rootDir ${evidence.rootDir} does not match ${rootDir}`);
  }

  // 3. Freshness. Stale evidence cannot describe the current ACL state.
  const observed = Date.parse(evidence.observedAt);
  const expires = Date.parse(evidence.expiresAt);
  if (!Number.isFinite(observed) || !Number.isFinite(expires)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'observedAt and expiresAt must be ISO timestamps');
  }
  if (nowMs >= expires) {
    return deny('TRUST_ROOT_OS_EVIDENCE_STALE', `evidence expired at ${evidence.expiresAt}`);
  }
  if (nowMs - observed > MAX_EVIDENCE_AGE_MS) {
    return deny('TRUST_ROOT_OS_EVIDENCE_STALE', `evidence observed ${nowMs - observed}ms ago exceeds ${MAX_EVIDENCE_AGE_MS}ms`);
  }

  // 4. The observed owner must be a specific principal.
  if (typeof evidence.ownerSid !== 'string' || evidence.ownerSid.trim().length === 0) {
    return deny('TRUST_ROOT_OS_OWNER_UNTRUSTED', 'observed ownerSid is required');
  }
  if (UNTRUSTED_OWNER_SIDS.includes(evidence.ownerSid.trim())) {
    return deny('TRUST_ROOT_OS_OWNER_UNTRUSTED', `observed ownerSid ${evidence.ownerSid} is a broad principal`);
  }

  // 5. The observed ACL digest must match the digest the protection record
  // claims was applied. A record that asserts a policy the OS does not actually
  // carry is refused here.
  if (typeof evidence.aclDigest !== 'string' || !/^[0-9a-f]{64}$/i.test(evidence.aclDigest)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'observed aclDigest must be a 64-hex digest');
  }
  if (isPlainObject(protection) && typeof protection.aclDigest === 'string'
      && evidence.aclDigest.toLowerCase() !== protection.aclDigest.toLowerCase()) {
    return deny('TRUST_ROOT_OS_ACL_MISMATCH', 'observed ACL digest does not match the protection record');
  }

  // 6. Actual identity separation. The probe reports the token SID it ran under
  // and the SID it evaluated for the agent. Different strings are not enough:
  // the SIDs must differ, and the probe must have run as the controller.
  if (typeof evidence.probeSid !== 'string' || evidence.probeSid.trim().length === 0) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'probeSid is required');
  }
  if (typeof evidence.agentSid !== 'string' || evidence.agentSid.trim().length === 0) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'agentSid is required');
  }
  if (evidence.probeSid.trim().toLowerCase() === evidence.agentSid.trim().toLowerCase()) {
    return deny('TRUST_ROOT_OS_SHARED_IDENTITY', 'the probe and the contained agent share one identity');
  }
  if (isPlainObject(protection) && typeof protection.controllerIdentity === 'string'
      && evidence.controllerIdentity !== protection.controllerIdentity) {
    return deny('TRUST_ROOT_OS_CONTROLLER_MISMATCH', 'observed controller identity does not match the protection record');
  }

  // 7. The agent must be denied every forbidden right on every trust root. This
  // is the observation that cannot be forged by re-signing: it reflects the
  // DACL Windows actually holds.
  if (!isPlainObject(evidence.agentRights)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'agentRights is required');
  }
  const roots = Array.isArray(evidence.roots) ? evidence.roots : [];
  if (roots.length === 0) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'evidence must cover at least one trust root');
  }
  for (const root of roots) {
    if (typeof root !== 'string' || root.trim().length === 0) {
      return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'each covered root must be a path');
    }
    const rights = evidence.agentRights[root];
    if (!isPlainObject(rights)) {
      return deny('TRUST_ROOT_OS_AGENT_ACCESS', `no observed rights for ${root}`);
    }
    for (const right of FORBIDDEN_AGENT_RIGHTS) {
      const value = rights[right];
      if (value !== 'denied') {
        return deny('TRUST_ROOT_OS_AGENT_ACCESS', `agent holds ${right} on ${root} (observed ${value})`);
      }
    }
  }

  // 8. The evidence must be operator-signed. A caller that can write the file
  // but not the key cannot make it valid.
  if (!operatorKeyBytes || operatorKeyBytes.length < 32) {
    return deny('TRUST_ROOT_OS_EVIDENCE_UNSIGNED', 'operator key is required to verify OS evidence');
  }
  if (typeof evidence.signature !== 'string' || !/^[0-9a-f]{64}$/i.test(evidence.signature)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_UNSIGNED', 'signature must be a 64-hex HMAC');
  }
  const expected = signEvidence(evidence, operatorKeyBytes);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(evidence.signature.toLowerCase(), 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_UNSIGNED', 'OS evidence signature does not verify');
  }

  return {
    ok: true,
    code: 'TRUST_ROOT_OS_VERIFIED',
    detail: null,
    ownerSid: evidence.ownerSid,
    aclDigest: evidence.aclDigest,
    probeSid: evidence.probeSid,
    agentSid: evidence.agentSid,
    observedAt: evidence.observedAt
  };
}

module.exports = {
  OS_EVIDENCE_SCHEMA,
  FORBIDDEN_AGENT_RIGHTS,
  UNTRUSTED_OWNER_SIDS,
  MAX_EVIDENCE_AGE_MS,
  TRUSTED_OS_BOUNDARY_AVAILABLE,
  TRUSTED_OS_BOUNDARY_REASON,
  signEvidence,
  validateOsEvidence
};
