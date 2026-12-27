'use strict';

// The protected controller issuer: the missing executable party.
//
// trusted-controller.js is the consumer side. It validates a descriptor and a
// decision, but nothing on this host ever produced one from real observations.
// This module is that producer. It runs under the controller identity, receives
// a request over an authenticated local channel, obtains OS security
// observations itself, and signs a decision only when every mandatory condition
// holds.
//
// Two rules are structural, not advisory:
//   1. containmentVerified is never read from the request. A request that
//      carries it is refused outright, because accepting it would restore the
//      circular trust this component exists to break.
//   2. Observations carry a source. In operational mode a synthetic source is
//      refused, so an offline fixture can never mint operational authority.
//
// The issuer holds the channel key and the operator verification key. It does
// not hold, and cannot exercise, operator authorization signing authority: it
// only verifies an authorization the operator already signed.

const crypto = require('node:crypto');
const { signDecision, decisionFields, validateControllerDescriptor, DECISION_SCHEMA_V2 } = require('./trusted-controller');
const { verifyAuthorization, authorizationFieldsV1, authorizationFieldsV2, AUTHORIZATION_SCHEMA_V2 } = require('./operator-authority');
const { verifyObservationsMac, observationFields, OBSERVATION_SCHEMA } = require('./windows-observation-provider');

const REQUEST_SCHEMA = 'conductor.controller-request/1';
const AUTHORIZATION_SCHEMA = 'conductor.operator-authorization/1';
const ISSUER_SCHEMA = 'conductor.controller-issuer/1';

const MAX_REQUEST_AGE_MS = 5 * 60 * 1000;
const MIN_NONCE_LENGTH = 16;
const HEX64 = /^[0-9a-f]{64}$/i;
const SID_PATTERN = /^S-1-[0-9-]+$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null, decision: null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function requestFields(r) {
  return [
    ['schema', r.schema],
    ['requestId', r.requestId],
    ['nonce', r.nonce],
    ['runId', r.runId],
    ['instanceId', r.instanceId],
    ['agentSid', r.agentSid],
    ['policyDigest', r.policyDigest],
    ['authorizationId', r.authorizationId],
    ['requestedAt', r.requestedAt],
    ['expiresAt', r.expiresAt],
    ['agentProcessId', r.agentProcessId]
  ];
}

function authorizationFields(a) {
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

function hmac(fields, keyBytes) {
  return crypto.createHmac('sha256', keyBytes).update(JSON.stringify(fields), 'utf8').digest('hex');
}

function verifyHmac(fields, signature, keyBytes) {
  if (typeof signature !== 'string' || !HEX64.test(signature)) return false;
  if (!Buffer.isBuffer(keyBytes) || keyBytes.length < 32) return false;
  const expected = Buffer.from(hmac(fields, keyBytes), 'hex');
  const supplied = Buffer.from(signature.toLowerCase(), 'hex');
  if (expected.length !== supplied.length) return false;
  return crypto.timingSafeEqual(expected, supplied);
}

function signRequest(record, channelKeyBytes) {
  const { signature, ...rest } = record;
  return { ...rest, signature: hmac(requestFields(rest), channelKeyBytes) };
}

function signAuthorization(record, operatorKeyBytes) {
  const { signature, ...rest } = record;
  return { ...rest, signature: hmac(authorizationFields(rest), operatorKeyBytes) };
}

// Default observer: refuses. Real observations require the provisioned Windows
// probe; there is no implicit fallback that could fabricate them.
function unavailableObserver() {
  return { ok: false, code: 'OBSERVATION_UNAVAILABLE', detail: 'no OS observation provider is provisioned' };
}

function createIssuer(options = {}) {
  const descriptor = options.descriptor;
  const channelKeyBytes = options.channelKeyBytes;
  const operatorKeyBytes = options.operatorKeyBytes;
  const operatorPublicKey = options.operatorPublicKey;
  const replayStore = options.replayStore;
  const observe = typeof options.observe === 'function' ? options.observe : unavailableObserver;
  const allowSynthetic = options.allowSynthetic === true;
  const clock = () => (Number.isFinite(options.nowMs) ? options.nowMs : Date.now());

  if (!isPlainObject(descriptor)) {
    throw new TypeError('createIssuer requires a controller descriptor');
  }
  if (!Buffer.isBuffer(channelKeyBytes) || channelKeyBytes.length < 32) {
    throw new TypeError('createIssuer requires a channel key of at least 32 bytes');
  }
  if (!operatorPublicKey && (!Buffer.isBuffer(operatorKeyBytes) || operatorKeyBytes.length < 32)) {
    throw new TypeError('createIssuer requires an operator public key, or a synthetic symmetric key');
  }
  if (!replayStore || typeof replayStore.consume !== 'function') {
    throw new TypeError('createIssuer requires a durable replay store');
  }

  function handleRequest(request) {
    const nowMs = clock();

    if (!isPlainObject(request)) return deny('CONTROLLER_REQUEST_INVALID', 'request object is required');
    if (request.schema !== REQUEST_SCHEMA) {
      return deny('CONTROLLER_REQUEST_INVALID', `schema must be ${REQUEST_SCHEMA}`);
    }
    // Structural refusal: containment is never caller-asserted.
    if (Object.prototype.hasOwnProperty.call(request, 'containmentVerified')) {
      return deny('CALLER_SUPPLIED_CONTAINMENT_REFUSED', 'containmentVerified must originate from controller observations');
    }
    if (!isNonEmptyString(request.nonce) || request.nonce.trim().length < MIN_NONCE_LENGTH) {
      return deny('CONTROLLER_REQUEST_INVALID', 'nonce is required');
    }
    for (const field of ['requestId', 'runId', 'instanceId', 'authorizationId']) {
      if (!isNonEmptyString(request[field])) {
        return deny('CONTROLLER_REQUEST_INVALID', `${field} is required`);
      }
    }
    if (!isNonEmptyString(request.agentSid) || !SID_PATTERN.test(request.agentSid.trim())) {
      return deny('CONTROLLER_REQUEST_INVALID', 'agentSid must be a security identifier');
    }
    if (!isNonEmptyString(request.policyDigest) || !HEX64.test(request.policyDigest)) {
      return deny('CONTROLLER_REQUEST_INVALID', 'policyDigest must be a 64-hex digest');
    }
    if (!verifyHmac(requestFields(request), request.signature, channelKeyBytes)) {
      return deny('CONTROLLER_REQUEST_UNAUTHENTICATED', 'request signature does not verify on the controller channel');
    }
    const requested = Date.parse(request.requestedAt);
    const requestExpires = Date.parse(request.expiresAt);
    if (!Number.isFinite(requested) || !Number.isFinite(requestExpires)) {
      return deny('CONTROLLER_REQUEST_INVALID', 'requestedAt and expiresAt must be ISO timestamps');
    }
    if (requested > nowMs) return deny('CONTROLLER_REQUEST_FUTURE', 'request is future-dated');
    if (nowMs >= requestExpires) return deny('CONTROLLER_REQUEST_EXPIRED', `request expired at ${request.expiresAt}`);
    if (nowMs - requested > MAX_REQUEST_AGE_MS) return deny('CONTROLLER_REQUEST_STALE', 'request is older than the channel window');

    // Operator authority: verified, never minted here. Asymmetric verification
    // means the issuer holds no key capable of producing this signature.
    const authorization = request.authorization;
    if (!isPlainObject(authorization)) return deny('AUTHORIZATION_MISSING', 'operator authorization is required');
    if (authorization.authorizationId !== request.authorizationId) {
      return deny('AUTHORIZATION_MISMATCH', 'authorization does not answer this request');
    }
    const authCheck = verifyAuthorization(authorization, {
      operatorPublicKey,
      allowSynthetic,
      symmetricKeyBytes: operatorKeyBytes,
      nowMs
    });
    if (!authCheck.ok) return deny(authCheck.code, authCheck.detail);
    const authExpires = Date.parse(authorization.expiresAt);
    for (const field of ['runId', 'instanceId', 'agentSid', 'policyDigest']) {
      const normalize = (v) => ['agentSid', 'policyDigest'].includes(field) ? String(v).toLowerCase() : v;
      if (normalize(authorization[field]) !== normalize(request[field])) {
        return deny('AUTHORIZATION_MISMATCH', `authorization ${field} does not match the request`);
      }
    }
    const authIssued = Date.parse(authorization.issuedAt);
    if (!Number.isFinite(authIssued) || authIssued > nowMs || authIssued >= authExpires) {
      return deny('AUTHORIZATION_INVALID', 'invalid or future-dated issue time');
    }
    if (!Number.isSafeInteger(authorization.maxDispatches) || authorization.maxDispatches < 1) {
      return deny('AUTHORIZATION_INVALID', 'maxDispatches must be a positive integer');
    }

    const descriptorCheck = validateControllerDescriptor(descriptor, {
      operatorKeyBytes, operatorPublicKey, operational: !allowSynthetic,
      policyDigest: request.policyDigest, agentSid: request.agentSid, nowMs
    });
    if (!descriptorCheck.ok) return deny(descriptorCheck.code, descriptorCheck.detail);
    if (!allowSynthetic && (!Number.isSafeInteger(request.agentProcessId) || request.agentProcessId < 1)) {
      return deny('CONTROLLER_REQUEST_INVALID', 'a signed process identity is required');
    }

    // Independent OS observations.
    let observations;
    try {
      observations = observe({ request, descriptor, nowMs });
    } catch (err) {
      return deny('OBSERVATION_UNAVAILABLE', String(err && err.message));
    }
    if (!isPlainObject(observations) || observations.ok !== true) {
      return deny(
        (observations && observations.code) || 'OBSERVATION_UNAVAILABLE',
        (observations && observations.detail) || 'controller could not observe the host'
      );
    }
    if (observations.schema !== OBSERVATION_SCHEMA) {
      return deny('OBSERVATION_INVALID', `schema must be ${OBSERVATION_SCHEMA}`);
    }
    const source = observations.source;
    // Operational observations must be authenticated by the provider. A record
    // that merely claims source 'os' is not evidence.
    if (source === 'os' && !verifyObservationsMac(observations, channelKeyBytes)) {
      return deny('OBSERVATION_UNAUTHENTICATED', 'OS observations are not authenticated by the provider');
    }
    if (source !== 'os' && source !== 'synthetic') {
      return deny('OBSERVATION_INVALID', 'source must be os or synthetic');
    }
    if (source === 'synthetic' && allowSynthetic !== true) {
      return deny('SYNTHETIC_OBSERVATION_REFUSED', 'synthetic observations cannot issue an operational decision');
    }

    if (source === 'os') {
      if (observations.runId !== request.runId || observations.nonce !== request.nonce ||
          observations.agentProcessId !== request.agentProcessId) {
        return deny('OBSERVATION_BINDING_MISMATCH', 'authenticated observations do not bind this request');
      }
      const observed = Date.parse(observations.observedAt);
      if (!Number.isFinite(observed) || observed > nowMs || nowMs - observed > MAX_REQUEST_AGE_MS || observed < requested) {
        return deny('OBSERVATION_STALE', 'observations are outside the request freshness window');
      }
    }

    // Executing-agent security context.
    if (!isNonEmptyString(observations.controllerSid)
        || observations.controllerSid.trim().toLowerCase() !== String(descriptor.controllerSid).trim().toLowerCase()) {
      return deny('CONTROLLER_IDENTITY_MISMATCH', 'issuer is not running as the provisioned controller identity');
    }
    if (!isNonEmptyString(observations.agentSid)
        || observations.agentSid.trim().toLowerCase() !== request.agentSid.trim().toLowerCase()) {
      return deny('AGENT_IDENTITY_MISMATCH', 'observed agent identity does not match the request');
    }
    if (observations.agentSid.trim().toLowerCase() === observations.controllerSid.trim().toLowerCase()) {
      return deny('CONTROLLER_SHARED_IDENTITY', 'controller and agent share one identity');
    }
    if (observations.agentTokenValid !== true) {
      return deny('AGENT_TOKEN_UNVERIFIED', 'agent token could not be evaluated');
    }

    // Containment instance and restrictions.
    if (observations.containmentInstanceId !== request.instanceId) {
      return deny('CONTAINMENT_INSTANCE_MISMATCH', 'observed containment instance does not match the request');
    }
    if (observations.containmentRestricted !== true) {
      return deny('CONTAINMENT_UNVERIFIED', 'containment restrictions were not observed');
    }

    // Protected trust-root integrity.
    if (String(observations.trustRootPolicyDigest).toLowerCase() !== String(descriptor.policyDigest).toLowerCase()
        || String(request.policyDigest).toLowerCase() !== String(descriptor.policyDigest).toLowerCase()) {
      return deny('CONTROLLER_POLICY_MISMATCH', 'trust-root policy digest does not match the descriptor');
    }
    if (observations.trustRootIntact !== true) {
      return deny('TRUST_ROOT_INTEGRITY_FAILED', 'protected trust roots failed integrity verification');
    }

    // Durable single-use consumption at the authoritative boundary.
    let consumed;
    try {
      consumed = replayStore.consume({
        authorizationId: request.authorizationId,
        runId: request.runId,
        instanceId: request.instanceId,
        nonce: request.nonce
      }, {
        digest: crypto.createHash('sha256').update(JSON.stringify(
          authorization.schema === AUTHORIZATION_SCHEMA_V2 ? authorizationFieldsV2(authorization) : authorizationFieldsV1(authorization)
        ), 'utf8').digest('hex'),
        expiresAt: authExpires,
        maxDispatches: authorization.maxDispatches
      });
    } catch (err) {
      return deny(err && err.code ? err.code : 'REPLAY_STATE_UNAVAILABLE', String(err && err.message));
    }
    if (consumed !== true) {
      return deny('CONTROLLER_DECISION_REPLAY', `nonce ${request.nonce} was already consumed`);
    }

    const observedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(Math.min(nowMs + MAX_REQUEST_AGE_MS, requestExpires, authExpires)).toISOString();
    const synthetic = allowSynthetic || source === 'synthetic' || authCheck.mode !== 'asymmetric';
    const decision = signDecision({
      schema: DECISION_SCHEMA_V2,
      synthetic,
      authorizationId: request.authorizationId,
      requestId: request.requestId,
      observationDigest: crypto.createHash('sha256').update(JSON.stringify(observationFields(observations)), 'utf8').digest('hex'),
      agentProcessId: request.agentProcessId ?? null,
      controllerId: descriptor.controllerId,
      controllerSid: descriptor.controllerSid,
      instanceId: request.instanceId,
      runId: request.runId,
      nonce: request.nonce,
      policyDigest: descriptor.policyDigest,
      agentSid: request.agentSid,
      containmentVerified: true,
      observedAt,
      expiresAt
    }, channelKeyBytes);

    return {
      ok: true,
      code: 'CONTROLLER_DECISION_ISSUED',
      detail: null,
      synthetic,
      decision,
      signedFields: decisionFields(decision).map(([name]) => name)
    };
  }

  return {
    schema: ISSUER_SCHEMA,
    controllerId: descriptor.controllerId,
    controllerSid: descriptor.controllerSid,
    allowSynthetic: allowSynthetic === true,
    handleRequest
  };
}

module.exports = {
  REQUEST_SCHEMA,
  AUTHORIZATION_SCHEMA,
  OBSERVATION_SCHEMA,
  ISSUER_SCHEMA,
  MAX_REQUEST_AGE_MS,
  requestFields,
  authorizationFields,
  signRequest,
  signAuthorization,
  createIssuer
};
