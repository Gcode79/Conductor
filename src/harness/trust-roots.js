'use strict';

// Trust-root policy.
//
// F-08: the operator authorization key, the containment attestation key and the
// independent verifier anchor were each resolved from a caller-supplied path.
// A caller that supplies the path also supplies the material behind it, so the
// signature verified against the caller's own key and the registry anchored
// against the caller's own anchor. A fixed default path is not a boundary
// either: it only applies when the caller declines to override it.
//
// This module makes the trust roots a property of the execution mode rather
// than of the request:
//
//   OPERATIONAL  the three roots are the fixed operator paths. Any override --
//                CLI flag, environment variable, injected Buffer or supplied
//                registry object -- is REFUSED rather than ignored, so an
//                attempt to substitute authority is visible in the result.
//   SYNTHETIC    disposable fixtures are permitted, the result is stamped
//                synthetic, and the caller cannot obtain operational authority
//                from it.
//
// The module resolves and validates paths only. It never reads key material and
// never creates, provisions or rotates anything.

const fs = require('node:fs');
const path = require('node:path');
const protection = require('./trust-root-protection');
const osEvidence = require('./trust-root-os-evidence');
const inventory = require('./trust-root-inventory');
const trustedController = require('./trusted-controller');

const ROOT = path.resolve(__dirname, '../..');

const TRUST_MODES = Object.freeze(['OPERATIONAL', 'SYNTHETIC']);

// The single authoritative location of each operational trust root. These are
// constants, not defaults: in OPERATIONAL mode there is no code path that can
// resolve a different file. They live outside the development workspace so that
// generated code and contained agents cannot reach them by writing evidence/.
const OPERATIONAL_TRUST_ROOTS = Object.freeze({
  operatorKey: 'keys/engineering-authorization.key',
  attestationKey: 'keys/containment-attestation.key',
  verifierAnchor: 'verifier-registry-anchor.json',
  protection: 'trust-root-protection.json',
  osEvidence: 'trust-root-os-evidence.json'
});

// Environment variables that would let a caller redirect a trust root without
// touching the command line. They are refused in OPERATIONAL mode for the same
// reason the flags are.
const TRUST_ROOT_ENV = Object.freeze([
  'CONDUCTOR_OPERATOR_KEY',
  'CONDUCTOR_OPERATOR_KEY_PATH',
  'CONDUCTOR_ATTESTATION_KEY',
  'CONDUCTOR_ATTESTATION_KEY_PATH',
  'CONDUCTOR_VERIFIER_ANCHOR',
  'CONDUCTOR_VERIFIER_ANCHOR_PATH'
]);

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function hasValue(v) {
  return v !== undefined && v !== null;
}

// A trust root must be a regular file that is not a link. A symlink or junction
// would let the resolved bytes live somewhere the operator does not control
// while the path still looks canonical.
function inspectRoot(absPath) {
  let st;
  try {
    st = fs.lstatSync(absPath);
  } catch {
    return deny('TRUST_ROOT_UNPROVISIONED', `${absPath} is not provisioned`);
  }
  if (st.isSymbolicLink()) {
    return deny('TRUST_ROOT_LINKED', `${absPath} is a link, not an operator-controlled file`);
  }
  if (!st.isFile()) {
    return deny('TRUST_ROOT_NOT_A_FILE', `${absPath} is not a regular file`);
  }
  return { ok: true, bytes: st.size };
}

// Resolve the three roots for a mode. `overrides` carries everything a caller
// could use to redirect authority: CLI paths, injected Buffers, a supplied
// registry object and the environment.
function resolveTrustRoots(input = {}) {
  const mode = input.mode;
  const overrides = isPlainObject(input.overrides) ? input.overrides : {};
  const env = isPlainObject(input.env) ? input.env : {};
  const root = typeof input.root === 'string' && input.root.length > 0 ? input.root : ROOT;

  if (!TRUST_MODES.includes(mode)) {
    return deny('TRUST_MODE_UNKNOWN', `trust mode must be one of ${TRUST_MODES.join(', ')}`);
  }

  if (mode === 'SYNTHETIC') {
    // Disposable fixtures are permitted, but the result can never be mistaken
    // for operational authority.
    return {
      ok: true,
      code: 'TRUST_ROOTS_SYNTHETIC',
      detail: null,
      mode,
      synthetic: true,
      operatorKeyPath: hasValue(overrides.operatorKeyPath) ? overrides.operatorKeyPath : null,
      attestationKeyPath: hasValue(overrides.attestationKeyPath) ? overrides.attestationKeyPath : null,
      verifierAnchorPath: hasValue(overrides.verifierAnchorPath) ? overrides.verifierAnchorPath : null
    };
  }

  // OPERATIONAL: every override is a refusal, named so the attempt is visible.
  const refused = [];
  if (hasValue(overrides.operatorKeyPath)) refused.push('operatorKeyPath');
  if (hasValue(overrides.operatorKeyBytes)) refused.push('operatorKeyBytes');
  if (hasValue(overrides.attestationKeyPath)) refused.push('attestationKeyPath');
  if (hasValue(overrides.attestationKeyBytes)) refused.push('attestationKeyBytes');
  if (hasValue(overrides.verifierAnchorPath)) refused.push('verifierAnchorPath');
  if (hasValue(overrides.verifierRegistry)) refused.push('verifierRegistry');
  // The observation mechanism and the identities it evaluates are not caller
  // inputs either: a caller that supplies the probe, its output path, or the
  // agent identity it is evaluated against is supplying the answer.
  if (hasValue(overrides.osEvidence)) refused.push('osEvidence');
  if (hasValue(overrides.osEvidencePath)) refused.push('osEvidencePath');
  if (hasValue(overrides.osProbe)) refused.push('osProbe');
  if (hasValue(overrides.agentSid)) refused.push('agentSid');
  if (hasValue(overrides.agentIdentity)) refused.push('agentIdentity');
  if (hasValue(overrides.controllerIdentity)) refused.push('controllerIdentity');
  if (hasValue(overrides.protection)) refused.push('protection');
  for (const name of TRUST_ROOT_ENV) {
    if (hasValue(env[name]) && String(env[name]).trim().length > 0) refused.push(`env:${name}`);
  }
  if (refused.length > 0) {
    return deny('TRUST_ROOT_OVERRIDE_REFUSED', `operational trust roots cannot be redirected: ${refused.join(', ')}`);
  }

  const rootDir = protection.OPERATIONAL_TRUST_ROOT_DIR;
  const operatorKeyPath = path.join(rootDir, OPERATIONAL_TRUST_ROOTS.operatorKey);
  const attestationKeyPath = path.join(rootDir, OPERATIONAL_TRUST_ROOTS.attestationKey);
  const verifierAnchorPath = path.join(rootDir, OPERATIONAL_TRUST_ROOTS.verifierAnchor);
  const protectionPath = path.join(rootDir, OPERATIONAL_TRUST_ROOTS.protection);

  // The directory must not resolve back into the workspace, and it must carry an
  // operator-signed protection record. Relocation alone is not a boundary: a
  // shared unrestricted identity can still read and replace the keys, so the
  // record must also assert separated controller and agent identities. The
  // record is verified with the operator key read from its fixed path, never
  // with caller-supplied bytes.
  const operatorKey = inspectRoot(operatorKeyPath);
  if (!operatorKey.ok) return { ...operatorKey, detail: `operator key: ${operatorKey.detail}` };

  let operatorKeyBytes = null;
  try {
    operatorKeyBytes = fs.readFileSync(operatorKeyPath);
  } catch {
    return deny('TRUST_ROOT_UNPROVISIONED', `operator key: ${operatorKeyPath} is unreadable`);
  }

  let protectionRecord = null;
  try {
    protectionRecord = JSON.parse(fs.readFileSync(protectionPath, 'utf8'));
  } catch {
    protectionRecord = null;
  }
  const protectedRoot = protection.validateTrustRootProtection(protectionRecord, {
    rootDir,
    repoRoot: root,
    operatorKeyBytes,
    nowMs: input.nowMs
  });
  if (!protectedRoot.ok) {
    return { ...protectedRoot, detail: `trust root protection: ${protectedRoot.detail}` };
  }

  // The protection record is an operator-signed assertion. It is not an
  // observation: an attacker who can write this directory can replace the key
  // and re-sign a fresh, internally consistent record, and every cryptographic
  // check above still passes. So operational resolution additionally requires
  // evidence produced by a probe that actually read Windows -- the real owner
  // SID, the real DACL digest and the real effective rights of the contained
  // agent identity. Absent, stale or inconsistent evidence is a refusal.
  let osEvidenceRecord = null;
  try {
    osEvidenceRecord = JSON.parse(fs.readFileSync(path.join(rootDir, OPERATIONAL_TRUST_ROOTS.osEvidence), 'utf8'));
  } catch {
    osEvidenceRecord = null;
  }
  const observed = osEvidence.validateOsEvidence(osEvidenceRecord, {
    rootDir,
    operatorKeyBytes,
    protection: protectionRecord,
    policyDigest: inventory.policyDigest(rootDir),
    runId: input.runId,
    instanceId: input.instanceId,
    seenNonces: input.seenNonces,
    nowMs: input.nowMs
  });
  if (!observed.ok) {
    return { ...observed, detail: `trust root OS evidence: ${observed.detail}` };
  }

  // The record validated, but a validated record is still a stored assertion
  // signed with a key that lives in the same directory the attacker must write
  // to replace it. Replacing the key and both records produced
  // TRUST_ROOT_PROTECTED + TRUST_ROOT_OS_VERIFIED with fabricated favorable
  // rights. So operational dispatch is gated on the interlock, which no
  // signature, record, synthetic observation or caller readiness assertion can
  // lift. Offline qualification is unaffected: SYNTHETIC returns earlier.
  if (!osEvidence.TRUSTED_OS_BOUNDARY_AVAILABLE) {
    return deny(
      osEvidence.TRUSTED_OS_BOUNDARY_REASON.code,
      osEvidence.TRUSTED_OS_BOUNDARY_REASON.detail
    );
  }

  // The controller gate. It is positioned after the interlock because the
  // interlock is the final refusal: with the interlock false this check is
  // unreachable in operational resolution by design, and it is qualified by
  // direct tests. When independent acceptance lifts the interlock this is the
  // next check on the only path to TRUST_ROOTS_OPERATIONAL, and it is already
  // wired. The channel key is read from the protected directory, never supplied
  // by the caller.
  const channelPath = path.join(rootDir, 'controller', 'channel.key');
  if (!inspectRoot(channelPath).ok) return deny('CONTROLLER_CHANNEL_KEY_UNPROVISIONED', null);
  let channelKeyBytes = null;
  try {
    channelKeyBytes = fs.readFileSync(channelPath);
  } catch {
    channelKeyBytes = null;
  }
  const operatorPublicKeyPath = path.join(rootDir, 'keys', 'engineering-authorization.pub.pem');
  const publicRoot = inspectRoot(operatorPublicKeyPath);
  if (!publicRoot.ok) return deny('CONTROLLER_PUBLIC_KEY_UNPROVISIONED', null);
  let operatorPublicKey;
  try { operatorPublicKey = fs.readFileSync(operatorPublicKeyPath); }
  catch { return deny('CONTROLLER_PUBLIC_KEY_UNPROVISIONED', null); }
  const controller = trustedController.resolveController({
    operational: true,
    operatorPublicKey,
    channelKeyBytes,
    policyDigest: observed.policyDigest,
    agentSid: observed.agentSid,
    agentProcessId: input.agentProcessId,
    runId: input.runId,
    instanceId: input.instanceId,
    nonce: input.controllerNonce,
    authorizationId: input.authorizationId
  });
  if (!controller.ok) {
    return { ...controller, detail: `trusted controller: ${controller.detail}` };
  }

  const attestationKey = inspectRoot(attestationKeyPath);
  if (!attestationKey.ok) return { ...attestationKey, detail: `attestation key: ${attestationKey.detail}` };
  const verifierAnchor = inspectRoot(verifierAnchorPath);
  if (!verifierAnchor.ok) return { ...verifierAnchor, detail: `verifier anchor: ${verifierAnchor.detail}` };

  return {
    ok: true,
    code: 'TRUST_ROOTS_OPERATIONAL',
    detail: null,
    mode,
    synthetic: false,
    rootDir,
    operatorKeyPath, // historical protection-record verification only
    operatorPublicKey,
    attestationKeyPath,
    verifierAnchorPath,
    protectionPath,
    osEvidencePath: path.join(rootDir, OPERATIONAL_TRUST_ROOTS.osEvidence),
    ownerSid: observed.ownerSid,
    aclDigest: observed.aclDigest,
    probeSid: observed.probeSid,
    controllerSid: observed.controllerSid,
    agentSid: observed.agentSid,
    instanceId: observed.instanceId,
    policyDigest: observed.policyDigest,
    controllerId: controller.controllerId,
    controllerNonce: controller.nonce,
    osVerified: true
  };
}

module.exports = {
  TRUST_MODES,
  OPERATIONAL_TRUST_ROOTS,
  OPERATIONAL_TRUST_ROOT_DIR: protection.OPERATIONAL_TRUST_ROOT_DIR,
  TRUST_ROOT_ENV,
  MANDATORY_TRUST_ROOTS: inventory.MANDATORY_ARTIFACTS,
  MANDATORY_TRUST_DIRECTORIES: inventory.MANDATORY_DIRECTORIES,
  trustRootPolicyDigest: inventory.policyDigest,
  resolveTrustRoots
};
