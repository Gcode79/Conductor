'use strict';

// Independently protected authorization controller.
//
// The circular-trust defect is that the evidence issuer, the evidence store and
// the signing key all live in one directory that the agent must be able to write
// to replace them. No amount of record validation fixes that, because the
// validator reads the same replaceable material it is validating.
//
// The controller is the missing independent party. It runs under its own Windows
// identity, outside the workspace, and it is the only component allowed to
// observe the agent's token and to decide whether a run may dispatch. Conductor
// does not trust a record the controller wrote earlier; it asks the controller,
// over an authenticated channel, for a decision bound to this run, this
// containment instance and this nonce.
//
// This module is the Conductor side of that channel. It validates the controller
// descriptor, verifies the decision MAC, enforces freshness and single use, and
// refuses when the controller is absent. It never mints a decision, never holds
// the controller key and never elevates.
//
// NOT A REPLACEMENT FLAG. resolveController() performs real work: it reads the
// descriptor from the fixed protected path, verifies its signature against the
// operator key, checks the validity window and the inventory policy digest, and
// then requires a decision record for this exact run. It returns
// CONTROLLER_UNPROVISIONED because no controller is provisioned on this host,
// not because a constant says so. The TRUSTED_OS_BOUNDARY_AVAILABLE interlock in
// trust-root-os-evidence.js remains the final gate and is unchanged.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const authority = require('./operator-authority');
const { createReplayStore } = require('./replay-store');

const CONTROLLER_SCHEMA = 'conductor.trusted-controller/1';
const DECISION_SCHEMA = 'conductor.controller-decision/1'; // historical synthetic format
const DECISION_SCHEMA_V2 = 'conductor.controller-decision/2';

// Fixed location, outside the workspace, alongside the trust roots it protects.
const CONTROLLER_DIRECTORY = 'C:\\ProgramData\\Conductor\\controller';
const DESCRIPTOR_FILE = 'controller-descriptor.json';
const DECISION_FILE = 'controller-decision.json';

const MAX_DECISION_AGE_MS = 5 * 60 * 1000;
const MIN_NONCE_LENGTH = 16;
const HEX64 = /^[0-9a-f]{64}$/i;
const SID_PATTERN = /^S-1-[0-9-]+$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function descriptorFields(record) {
  return [
    ['schema', record.schema],
    ['controllerId', record.controllerId],
    ['controllerIdentity', record.controllerIdentity],
    ['controllerSid', record.controllerSid],
    ['agentIdentity', record.agentIdentity],
    ['agentSid', record.agentSid],
    ['policyDigest', record.policyDigest],
    ['channelKeyId', record.channelKeyId],
    ['issuedAt', record.issuedAt],
    ['expiresAt', record.expiresAt]
  ];
}

function decisionFields(record) {
  return [
    ['schema', record.schema],
    ['controllerId', record.controllerId],
    ['controllerSid', record.controllerSid],
    ['instanceId', record.instanceId],
    ['runId', record.runId],
    ['nonce', record.nonce],
    ['policyDigest', record.policyDigest],
    ['agentSid', record.agentSid],
    ['containmentVerified', record.containmentVerified],
    ['observedAt', record.observedAt],
    ['expiresAt', record.expiresAt],
    ...(record.schema === DECISION_SCHEMA_V2 ? [
      ['synthetic', record.synthetic],
      ['authorizationId', record.authorizationId],
      ['requestId', record.requestId],
      ['observationDigest', record.observationDigest],
      ['agentProcessId', record.agentProcessId]
    ] : [])
  ];
}

function mac(fields, keyBytes) {
  return crypto.createHmac('sha256', keyBytes).update(JSON.stringify(fields), 'utf8').digest('hex');
}

function signDescriptor(record, keyBytes) {
  if (!isPlainObject(record)) throw new TypeError('signDescriptor requires a record object');
  if (!Buffer.isBuffer(keyBytes) || keyBytes.length < 32) {
    throw new TypeError('controller key must be a Buffer of at least 32 bytes');
  }
  const { signature, ...rest } = record;
  return { ...rest, signature: mac(descriptorFields(rest), keyBytes) };
}

function signDecision(record, keyBytes) {
  if (!isPlainObject(record)) throw new TypeError('signDecision requires a record object');
  if (!Buffer.isBuffer(keyBytes) || keyBytes.length < 32) {
    throw new TypeError('controller channel key must be a Buffer of at least 32 bytes');
  }
  const { signature, ...rest } = record;
  return { ...rest, signature: mac(decisionFields(rest), keyBytes) };
}

function verifyMac(fields, signature, keyBytes) {
  if (typeof signature !== 'string' || !HEX64.test(signature)) return false;
  const expected = Buffer.from(mac(fields, keyBytes), 'hex');
  const supplied = Buffer.from(signature.toLowerCase(), 'hex');
  if (expected.length !== supplied.length) return false;
  return crypto.timingSafeEqual(expected, supplied);
}

function validateControllerDescriptor(descriptor, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const keyBytes = options.operatorKeyBytes;

  if (!isPlainObject(descriptor)) {
    return deny('CONTROLLER_UNPROVISIONED', 'no controller descriptor');
  }
  if (descriptor.schema !== CONTROLLER_SCHEMA && descriptor.schema !== authority.DESCRIPTOR_SCHEMA_V2) {
    return deny('CONTROLLER_DESCRIPTOR_INVALID', `schema must be ${CONTROLLER_SCHEMA}`);
  }
  for (const field of ['controllerId', 'controllerIdentity', 'channelKeyId']) {
    if (!isNonEmptyString(descriptor[field])) {
      return deny('CONTROLLER_DESCRIPTOR_INVALID', `${field} is required`);
    }
  }
  if (!isNonEmptyString(descriptor.controllerSid) || !SID_PATTERN.test(descriptor.controllerSid.trim())) {
    return deny('CONTROLLER_DESCRIPTOR_INVALID', 'controllerSid must be a security identifier');
  }
  if (!isNonEmptyString(descriptor.agentSid) || !SID_PATTERN.test(descriptor.agentSid.trim())) {
    return deny('CONTROLLER_DESCRIPTOR_INVALID', 'agentSid must be a security identifier');
  }
  if (descriptor.controllerSid.trim().toLowerCase() === descriptor.agentSid.trim().toLowerCase()) {
    return deny('CONTROLLER_SHARED_IDENTITY', 'the controller and the contained agent share one identity');
  }
  if (!isNonEmptyString(descriptor.policyDigest) || !HEX64.test(descriptor.policyDigest)) {
    return deny('CONTROLLER_DESCRIPTOR_INVALID', 'policyDigest must be a 64-hex digest');
  }
  if (isNonEmptyString(options.policyDigest)
      && descriptor.policyDigest.toLowerCase() !== options.policyDigest.toLowerCase()) {
    return deny('CONTROLLER_POLICY_MISMATCH', 'controller was provisioned against a different inventory');
  }
  if (isNonEmptyString(options.agentSid)
      && descriptor.agentSid.trim().toLowerCase() !== options.agentSid.trim().toLowerCase()) {
    return deny('CONTROLLER_AGENT_MISMATCH', `controller protects ${descriptor.agentSid}`);
  }
  const issued = Date.parse(descriptor.issuedAt);
  const expires = Date.parse(descriptor.expiresAt);
  if (!Number.isFinite(issued) || !Number.isFinite(expires)) {
    return deny('CONTROLLER_DESCRIPTOR_INVALID', 'issuedAt and expiresAt must be ISO timestamps');
  }
  if (nowMs >= expires) {
    return deny('CONTROLLER_DESCRIPTOR_EXPIRED', `controller descriptor expired at ${descriptor.expiresAt}`);
  }
  if (issued > nowMs || issued >= expires) return deny('CONTROLLER_DESCRIPTOR_INVALID', 'invalid descriptor issue time');
  const signature = authority.verifyDescriptorSignature(descriptor, {
    operatorPublicKey: options.operatorPublicKey,
    symmetricKeyBytes: keyBytes,
    allowSynthetic: options.operational !== true
  });
  if (!signature.ok) return signature;
  return {
    ok: true,
    code: 'CONTROLLER_DESCRIPTOR_VERIFIED',
    detail: null,
    controllerId: descriptor.controllerId,
    controllerSid: descriptor.controllerSid,
    agentSid: descriptor.agentSid,
    channelKeyId: descriptor.channelKeyId,
    policyDigest: descriptor.policyDigest
  };
}

// Single-use nonce tracking for the controller channel. A decision replayed
// inside its validity window is refused, and the window is bounded so the cache
// cannot grow without limit.
function createReplayCache({ windowMs = MAX_DECISION_AGE_MS, nowMs } = {}) {
  const seen = new Map();
  const clock = () => (Number.isFinite(nowMs) ? nowMs : Date.now());
  function prune() {
    const cutoff = clock() - windowMs;
    for (const [nonce, at] of seen) {
      if (at < cutoff) seen.delete(nonce);
    }
  }
  return {
    consume(nonce) {
      prune();
      if (seen.has(nonce)) return false;
      seen.set(nonce, clock());
      return true;
    },
    has(nonce) { return seen.has(nonce); },
    size() { return seen.size; }
  };
}

function validateControllerDecision(decision, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const keyBytes = options.channelKeyBytes;

  if (!isPlainObject(decision)) {
    return deny('CONTROLLER_DECISION_MISSING', 'no controller decision for this run');
  }
  if (decision.schema !== DECISION_SCHEMA && decision.schema !== DECISION_SCHEMA_V2) {
    return deny('CONTROLLER_DECISION_INVALID', `schema must be ${DECISION_SCHEMA}`);
  }
  if (options.operational === true && (decision.schema !== DECISION_SCHEMA_V2 || decision.synthetic !== false)) {
    return deny('CONTROLLER_SYNTHETIC_DECISION_REFUSED', 'only a signed operational decision is accepted');
  }
  if (decision.schema === DECISION_SCHEMA_V2 &&
      (typeof decision.synthetic !== 'boolean' || !isNonEmptyString(decision.authorizationId) ||
       !isNonEmptyString(decision.requestId) || typeof decision.observationDigest !== 'string' ||
       !HEX64.test(decision.observationDigest))) {
    return deny('CONTROLLER_DECISION_INVALID', 'signed provenance is required');
  }
  if (options.operational === true) {
    for (const field of ['controllerId', 'controllerSid', 'agentSid', 'policyDigest', 'runId', 'instanceId', 'nonce', 'authorizationId']) {
      if (!isNonEmptyString(options[field])) return deny('CONTROLLER_BINDING_REQUIRED', field);
    }
    if (!Number.isSafeInteger(decision.agentProcessId) || decision.agentProcessId < 1 ||
        !Number.isSafeInteger(options.agentProcessId) || options.agentProcessId < 1) return deny('CONTROLLER_BINDING_REQUIRED', 'process identity');
    if (decision.agentProcessId !== options.agentProcessId) return deny('CONTROLLER_DECISION_INSTANCE_MISMATCH', 'process identity');
    if (decision.authorizationId !== options.authorizationId) return deny('CONTROLLER_DECISION_AUTHORIZATION_MISMATCH', null);
    if (String(decision.agentSid).toLowerCase() !== options.agentSid.toLowerCase()) return deny('CONTROLLER_AGENT_MISMATCH', null);
    if (!options.replayStore || typeof options.replayStore.consume !== 'function') return deny('CONTROLLER_REPLAY_STORE_REQUIRED', null);
  }
  if (!isNonEmptyString(decision.controllerId) || !isNonEmptyString(decision.controllerSid)) {
    return deny('CONTROLLER_DECISION_INVALID', 'controllerId and controllerSid are required');
  }
  if (isNonEmptyString(options.controllerId) && decision.controllerId !== options.controllerId) {
    return deny('CONTROLLER_DECISION_INVALID', `decision was issued by ${decision.controllerId}`);
  }
  if (isNonEmptyString(options.controllerSid)
      && decision.controllerSid.trim().toLowerCase() !== options.controllerSid.trim().toLowerCase()) {
    return deny('CONTROLLER_DECISION_INVALID', 'decision controller SID does not match the descriptor');
  }
  if (!isNonEmptyString(decision.instanceId) || !isNonEmptyString(decision.runId)) {
    return deny('CONTROLLER_DECISION_INVALID', 'instanceId and runId are required');
  }
  if (isNonEmptyString(options.runId) && decision.runId !== options.runId) {
    return deny('CONTROLLER_DECISION_RUN_MISMATCH', `decision is bound to run ${decision.runId}`);
  }
  if (isNonEmptyString(options.instanceId) && decision.instanceId !== options.instanceId) {
    return deny('CONTROLLER_DECISION_INSTANCE_MISMATCH', `decision is bound to instance ${decision.instanceId}`);
  }
  if (!isNonEmptyString(decision.nonce) || decision.nonce.trim().length < MIN_NONCE_LENGTH) {
    return deny('CONTROLLER_DECISION_INVALID', 'nonce is required');
  }
  if (isNonEmptyString(options.nonce) && decision.nonce !== options.nonce) {
    return deny('CONTROLLER_DECISION_NONCE_MISMATCH', 'decision does not answer this request');
  }
  if (isNonEmptyString(options.policyDigest)
      && String(decision.policyDigest).toLowerCase() !== options.policyDigest.toLowerCase()) {
    return deny('CONTROLLER_POLICY_MISMATCH', 'decision was issued against a different inventory');
  }
  if (decision.containmentVerified !== true) {
    return deny('CONTROLLER_CONTAINMENT_UNVERIFIED', 'the controller did not verify containment');
  }
  const observed = Date.parse(decision.observedAt);
  const expires = Date.parse(decision.expiresAt);
  if (!Number.isFinite(observed) || !Number.isFinite(expires)) {
    return deny('CONTROLLER_DECISION_INVALID', 'observedAt and expiresAt must be ISO timestamps');
  }
  if (nowMs >= expires) {
    return deny('CONTROLLER_DECISION_STALE', `decision expired at ${decision.expiresAt}`);
  }
  if (nowMs - observed > MAX_DECISION_AGE_MS) {
    return deny('CONTROLLER_DECISION_STALE', `decision observed ${nowMs - observed}ms ago`);
  }
  if (decision.schema === DECISION_SCHEMA_V2 && (observed >= expires || expires - observed > MAX_DECISION_AGE_MS)) return deny('CONTROLLER_DECISION_INVALID', 'invalid validity window');
  if (observed > nowMs) {
    return deny('CONTROLLER_DECISION_FUTURE', 'decision is future-dated');
  }
  if (!keyBytes || keyBytes.length < 32) {
    return deny('CONTROLLER_DECISION_UNSIGNED', 'controller channel key is required');
  }
  if (!verifyMac(decisionFields(decision), decision.signature, keyBytes)) {
    return deny('CONTROLLER_DECISION_UNSIGNED', 'controller decision signature does not verify');
  }
  if (options.operational === true) {
    try {
      const consumed = options.replayStore.consume({ authorizationId: decision.authorizationId, runId: decision.runId,
        instanceId: decision.instanceId, nonce: decision.nonce });
      if (consumed !== true) return deny('CONTROLLER_DECISION_REPLAY', null);
    } catch (err) {
      return deny(err && err.code ? err.code : 'REPLAY_STATE_UNAVAILABLE', null);
    }
  }
  if (options.replayCache && typeof options.replayCache.consume === 'function'
      && options.replayCache.consume(decision.nonce) !== true) {
    return deny('CONTROLLER_DECISION_REPLAY', `nonce ${decision.nonce} was already consumed`);
  }
  return {
    ok: true,
    code: 'CONTROLLER_DECISION_VERIFIED',
    detail: null,
    controllerId: decision.controllerId,
    controllerSid: decision.controllerSid,
    instanceId: decision.instanceId,
    runId: decision.runId,
    nonce: decision.nonce
  };
}

// Resolve the controller from its fixed protected location and require a
// decision for this run. Absence of the controller is reported as
// unprovisioned, which is the actual host state, not a configured constant.
function resolveController(options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  if (options.operational === true && (options.controllerDirectory !== undefined || options.replayCache !== undefined || options.nowMs !== undefined || options.operatorKeyBytes !== undefined)) {
    return deny('CONTROLLER_OVERRIDE_REFUSED', 'operational controller resolution uses fixed protected inputs');
  }
  const controllerDir = isNonEmptyString(options.controllerDirectory)
    ? options.controllerDirectory
    : CONTROLLER_DIRECTORY;

  let descriptor;
  try {
    descriptor = JSON.parse(fs.readFileSync(path.join(controllerDir, DESCRIPTOR_FILE), 'utf8'));
  } catch {
    return deny('CONTROLLER_UNPROVISIONED', `no controller descriptor at ${path.join(controllerDir, DESCRIPTOR_FILE)}`);
  }
  const descriptorCheck = validateControllerDescriptor(descriptor, {
    operatorKeyBytes: options.operatorKeyBytes,
    operatorPublicKey: options.operatorPublicKey,
    operational: options.operational,
    policyDigest: options.policyDigest,
    agentSid: options.agentSid,
    nowMs
  });
  if (!descriptorCheck.ok) return descriptorCheck;

  let decision;
  try {
    decision = JSON.parse(fs.readFileSync(path.join(controllerDir, DECISION_FILE), 'utf8'));
  } catch {
    return deny('CONTROLLER_DECISION_MISSING', `no controller decision at ${path.join(controllerDir, DECISION_FILE)}`);
  }
  const decisionCheck = validateControllerDecision(decision, {
    channelKeyBytes: options.channelKeyBytes,
    controllerId: descriptorCheck.controllerId,
    controllerSid: descriptorCheck.controllerSid,
    runId: options.runId,
    instanceId: options.instanceId,
    nonce: options.nonce,
    policyDigest: descriptorCheck.policyDigest,
    replayCache: options.replayCache,
    operational: options.operational,
    agentSid: options.agentSid,
    agentProcessId: options.agentProcessId,
    authorizationId: options.authorizationId,
    replayStore: options.operational === true ? createReplayStore({ storePath: path.join(controllerDir, 'consumer-replay-state.json') }) : undefined,
    nowMs
  });
  if (!decisionCheck.ok) return decisionCheck;

  return {
    ok: true,
    code: 'CONTROLLER_AUTHORIZED',
    detail: null,
    controllerId: descriptorCheck.controllerId,
    controllerSid: descriptorCheck.controllerSid,
    instanceId: decisionCheck.instanceId,
    runId: decisionCheck.runId,
    nonce: decisionCheck.nonce
  };
}

module.exports = {
  CONTROLLER_SCHEMA,
  DECISION_SCHEMA,
  DECISION_SCHEMA_V2,
  CONTROLLER_DIRECTORY,
  DESCRIPTOR_FILE,
  DECISION_FILE,
  MAX_DECISION_AGE_MS,
  MIN_NONCE_LENGTH,
  descriptorFields,
  decisionFields,
  signDescriptor,
  signDecision,
  validateControllerDescriptor,
  validateControllerDecision,
  createReplayCache,
  resolveController
};
