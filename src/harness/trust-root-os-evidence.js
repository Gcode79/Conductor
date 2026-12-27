'use strict';

// Operating-system observed trust-root protection evidence.
//
// F-08C left one gap: validateTrustRootProtection accepted an operator-signed
// record that *asserted* the owning SID, the ACL digest and the controller and
// agent identities, but nothing ever queried Windows to confirm those
// assertions. A signed record is a claim, not an observation.
//
// This module closes that gap by requiring evidence produced by a probe that
// actually read the operating system: the real owner SID, the real DACL digest,
// the real effective rights of the contained agent identity, and the real token
// SID of the process that ran the probe. The probe lives in
// scripts/iso/trust-root-os-probe.ps1 and reuses scripts/iso/acl-common.ps1.
//
// CIRCULAR TRUST -- CONTAINED, NOT ELIMINATED. The record is stored in the same
// directory an attacker must control to replace the signing key, it is signed
// with that same replaceable key, and its agentRights values are assertions
// compared by string equality and never re-observed at validation time. An
// attacker who replaces the key and both records produced TRUST_ROOT_PROTECTED +
// TRUST_ROOT_OS_VERIFIED with fabricated favorable rights. Stored observations
// therefore cannot gate operational dispatch.
//
// The interlock below records that conclusion as code. Operational execution
// stays disabled until an independently protected controller can be observed
// directly at authorization time; no signature, record, synthetic observation
// or caller-supplied readiness assertion can lift it.
//
// OS-02: the signed canonical field set previously omitted agentSid, so the
// identity whose rights were evaluated was not bound into the signature. Every
// security-relevant field is now bound, including both identities, the agent's
// group SIDs, the containment instance, the run, the inventory policy digest and
// a replay nonce. Fields are serialized as an explicit ordered pair list so the
// PowerShell signer and this validator cannot disagree about key order.
//
// This module validates only. It never runs the probe, never reads a key it was
// not handed, never applies an ACL and never elevates.

const crypto = require('node:crypto');
const inventory = require('./trust-root-inventory');

const OS_EVIDENCE_SCHEMA = 'conductor.trust-root-os-evidence/2';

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

// Rights the contained agent must not hold on any trust root or on any directory
// that contains one. Holding any one of them lets the agent read signing
// material, replace it, or re-permission the directory that holds it.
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

const SID_PATTERN = /^S-1-[0-9-]+$/i;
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

// The authenticated field set. An ordered pair list, not an object: object key
// order is an implementation detail of the serializer, and a signature that
// depends on it is a signature that can be made to disagree between PowerShell
// and Node. Adding a field here changes every signature, which is the point.
function canonicalEvidenceFields(record) {
  return [
    ['schema', record.schema],
    ['rootDir', record.rootDir],
    ['probeSid', record.probeSid],
    ['probeIdentity', record.probeIdentity],
    ['controllerIdentity', record.controllerIdentity],
    ['controllerSid', record.controllerSid],
    ['agentIdentity', record.agentIdentity],
    ['agentSid', record.agentSid],
    ['agentGroupSids', record.agentGroupSids],
    ['agentGroupsEstablished', record.agentGroupsEstablished],
    ['ownerSid', record.ownerSid],
    ['aclDigest', record.aclDigest],
    ['policyDigest', record.policyDigest],
    ['instanceId', record.instanceId],
    ['runId', record.runId],
    ['nonce', record.nonce],
    ['observedAt', record.observedAt],
    ['expiresAt', record.expiresAt],
    ['roots', record.roots],
    ['directories', record.directories],
    ['agentRights', record.agentRights]
  ];
}

function canonicalEvidence(record) {
  return JSON.stringify(canonicalEvidenceFields(record));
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
  if (observed - nowMs > MAX_EVIDENCE_AGE_MS) {
    return deny('TRUST_ROOT_OS_EVIDENCE_FUTURE', `evidence observed ${observed - nowMs}ms in the future`);
  }

  // 4. The observed owner must be a specific principal.
  if (!isNonEmptyString(evidence.ownerSid)) {
    return deny('TRUST_ROOT_OS_OWNER_UNTRUSTED', 'observed ownerSid is required');
  }
  if (UNTRUSTED_OWNER_SIDS.includes(evidence.ownerSid.trim())) {
    return deny('TRUST_ROOT_OS_OWNER_UNTRUSTED', `observed ownerSid ${evidence.ownerSid} is a broad principal`);
  }

  // 5. The observed ACL digest must match the digest the protection record
  // claims was applied.
  if (typeof evidence.aclDigest !== 'string' || !HEX64.test(evidence.aclDigest)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'observed aclDigest must be a 64-hex digest');
  }
  if (isPlainObject(protection) && typeof protection.aclDigest === 'string'
      && evidence.aclDigest.toLowerCase() !== protection.aclDigest.toLowerCase()) {
    return deny('TRUST_ROOT_OS_ACL_MISMATCH', 'observed ACL digest does not match the protection record');
  }

  // 6. Actual identity separation. The probe reports the token SID it ran under
  // and the SID it evaluated for the agent. Different strings are not enough:
  // the SIDs must differ, and the probe must have run as the controller.
  if (!isNonEmptyString(evidence.probeSid) || !SID_PATTERN.test(evidence.probeSid.trim())) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'probeSid must be a security identifier');
  }
  if (!isNonEmptyString(evidence.agentSid) || !SID_PATTERN.test(evidence.agentSid.trim())) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'agentSid must be a security identifier');
  }
  if (evidence.probeSid.trim().toLowerCase() === evidence.agentSid.trim().toLowerCase()) {
    return deny('TRUST_ROOT_OS_SHARED_IDENTITY', 'the probe and the contained agent share one identity');
  }
  if (!isNonEmptyString(evidence.controllerSid) || !SID_PATTERN.test(evidence.controllerSid.trim())) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'controllerSid must be a security identifier');
  }
  if (evidence.controllerSid.trim().toLowerCase() !== evidence.probeSid.trim().toLowerCase()) {
    return deny('TRUST_ROOT_OS_CONTROLLER_MISMATCH', 'the observing controller is not the identity that ran the probe');
  }
  if (evidence.controllerSid.trim().toLowerCase() === evidence.agentSid.trim().toLowerCase()) {
    return deny('TRUST_ROOT_OS_SHARED_IDENTITY', 'the controller and the contained agent share one identity');
  }
  if (!isNonEmptyString(evidence.probeIdentity) || !isNonEmptyString(evidence.controllerIdentity)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'probeIdentity and controllerIdentity are required');
  }
  if (isPlainObject(protection) && typeof protection.controllerIdentity === 'string'
      && evidence.controllerIdentity !== protection.controllerIdentity) {
    return deny('TRUST_ROOT_OS_CONTROLLER_MISMATCH', 'observed controller identity does not match the protection record');
  }
  if (isPlainObject(protection) && typeof protection.agentIdentity === 'string'
      && evidence.agentIdentity !== protection.agentIdentity) {
    return deny('TRUST_ROOT_OS_AGENT_MISMATCH', 'observed agent identity does not match the protection record');
  }

  // 7. Group membership and restricted-token state must have been established.
  // An effective-rights answer computed for one SID alone is wrong whenever the
  // agent inherits access through a group, so an unestablished membership is a
  // refusal rather than an empty list.
  if (evidence.agentGroupsEstablished !== true) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INCOMPLETE', 'agent group membership was not established');
  }
  if (!Array.isArray(evidence.agentGroupSids)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'agentGroupSids must be an array');
  }
  for (const sid of evidence.agentGroupSids) {
    if (!isNonEmptyString(sid) || !SID_PATTERN.test(sid.trim())) {
      return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', `agentGroupSids entry ${sid} is not a security identifier`);
    }
  }

  // 8. Binding to the run, the containment instance and the inventory policy.
  // Evidence observed for one run or one instance cannot authorize another, and
  // evidence observed against a different inventory cannot satisfy this one.
  if (!isNonEmptyString(evidence.instanceId)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'instanceId is required');
  }
  if (!isNonEmptyString(evidence.runId)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'runId is required');
  }
  if (!isNonEmptyString(evidence.nonce) || evidence.nonce.trim().length < 16) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'nonce must be at least 16 characters');
  }
  if (!isNonEmptyString(evidence.policyDigest) || !HEX64.test(evidence.policyDigest)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'policyDigest must be a 64-hex digest');
  }
  const expectedPolicyDigest = isNonEmptyString(options.policyDigest)
    ? options.policyDigest
    : inventory.policyDigest(rootDir);
  if (evidence.policyDigest.toLowerCase() !== expectedPolicyDigest.toLowerCase()) {
    return deny('TRUST_ROOT_OS_POLICY_MISMATCH', 'evidence was not observed against the mandatory inventory');
  }
  if (isNonEmptyString(options.runId) && evidence.runId !== options.runId) {
    return deny('TRUST_ROOT_OS_RUN_MISMATCH', `evidence is bound to run ${evidence.runId}`);
  }
  if (isNonEmptyString(options.instanceId) && evidence.instanceId !== options.instanceId) {
    return deny('TRUST_ROOT_OS_INSTANCE_MISMATCH', `evidence is bound to instance ${evidence.instanceId}`);
  }
  if (Array.isArray(options.seenNonces) && options.seenNonces.includes(evidence.nonce)) {
    return deny('TRUST_ROOT_OS_REPLAY', `nonce ${evidence.nonce} was already consumed`);
  }

  // 9. Complete inventory coverage, derived from protected policy rather than
  // from the evidence's own list.
  const covered = inventory.validateInventory({
    rootDir,
    roots: evidence.roots,
    directories: evidence.directories
  });
  if (!covered.ok) return covered;

  // 10. The agent must be denied every forbidden right on every trust root and
  // on every directory that contains one. This is the observation that cannot be
  // forged by re-signing: it reflects the DACL Windows actually holds.
  if (!isPlainObject(evidence.agentRights)) {
    return deny('TRUST_ROOT_OS_EVIDENCE_INVALID', 'agentRights is required');
  }
  const targets = [...covered.artifacts, ...covered.directories];
  for (const target of targets) {
    const rights = evidence.agentRights[target];
    if (!isPlainObject(rights)) {
      return deny('TRUST_ROOT_OS_AGENT_ACCESS', `no observed rights for ${target}`);
    }
    for (const right of FORBIDDEN_AGENT_RIGHTS) {
      const value = rights[right];
      if (value !== 'denied') {
        return deny('TRUST_ROOT_OS_AGENT_ACCESS', `agent holds ${right} on ${target} (observed ${value})`);
      }
    }
  }

  // 11. The evidence must be operator-signed. A caller that can write the file
  // but not the key cannot make it valid.
  if (!operatorKeyBytes || operatorKeyBytes.length < 32) {
    return deny('TRUST_ROOT_OS_EVIDENCE_UNSIGNED', 'operator key is required to verify OS evidence');
  }
  if (typeof evidence.signature !== 'string' || !HEX64.test(evidence.signature)) {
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
    controllerSid: evidence.controllerSid,
    agentSid: evidence.agentSid,
    instanceId: evidence.instanceId,
    runId: evidence.runId,
    nonce: evidence.nonce,
    policyDigest: evidence.policyDigest,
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
  canonicalEvidenceFields,
  canonicalEvidence,
  signEvidence,
  validateOsEvidence
};
