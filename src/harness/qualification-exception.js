'use strict';

// Exact-route, temporary qualification exception.
//
// This module exists so that ONE route can be qualified without weakening
// production eligibility. It is deliberately separate from
// src/harness/route-eligibility.js, which is not imported and not modified: the
// production evaluator keeps requiring a proven provider-side zero-spend control
// plus a healthy quota and a verified no-paid-fallback guarantee.
//
// The exception is narrower than a general PREVENTIVE_REMOTE allowance:
//   - one exact route id, one exact provider model, one exact endpoint
//   - a bounded call cap and deadline that may only be lowered
//   - a valid, unconsumed operator authorization bound to fresh pricing evidence
//   - quota state and paid-fallback state stay UNKNOWN and are never asserted
//
// It distinguishes what the provider documents from what has been observed:
// documented nonbilling assurance is recorded as DOCUMENTED, while runtime
// enforcement of the anonymous/free-model separation stays UNVERIFIED.

const crypto = require('node:crypto');
const auth = require('./qualification-authorization');
const transport = require('./kilo-provider-transport');

const ROUTE_ID = auth.ROUTE_ID;
const PROVIDER_MODEL = auth.PROVIDER_MODEL;
const ENDPOINT = auth.ENDPOINT;
const CONTROL = 'anonymous-free-model-only-gateway';

function deny(code, detail) {
  return { ok: false, code, detail: detail || null, providerContacted: false };
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

// Pricing evidence must be fresh, bound to this exact route and model, and
// explicit about what it does not prove. The evaluation itself is delegated to
// the single reviewed pricing evaluator in the provider transport, so there is
// exactly one pricing schema in the codebase and no second, weaker one here.
function checkPricing(pricing, nowMs) {
  const verdict = transport.evaluateAnonymousPricingEvidence(pricing, {
    routeId: ROUTE_ID,
    providerModel: PROVIDER_MODEL,
    nowMs
  });
  if (!verdict.ok) return verdict.code;
  return null;
}

function evaluateQualificationException({
  model,
  registry = [],
  authorization = null,
  pricing = null,
  pricingArtifactSha256 = null,
  nowMs = Date.now(),
  requestedCalls = auth.MAX_CALLS,
  requestedDeadlineMs = auth.DEADLINE_MS
} = {}) {
  if (model !== ROUTE_ID) return deny('ROUTE_NOT_EXEMPT');

  const record = registry.find(r => r && r.model === ROUTE_ID);
  if (!record) return deny('ROUTE_NOT_REGISTERED');
  if (record.providerSidePreventiveControl !== CONTROL) return deny('CONTROL_BINDING');
  if (record.providerModelId !== PROVIDER_MODEL) return deny('MODEL_BINDING');
  if (record.baseURL !== ENDPOINT) return deny('ENDPOINT_BINDING');
  if (record.boundedAnonymous !== true) return deny('EXCEPTION_NOT_BOUNDED');

  if (!Number.isInteger(requestedCalls) || requestedCalls <= 0 || requestedCalls > auth.MAX_CALLS) {
    return deny('LIMIT_ESCALATION');
  }
  if (!Number.isInteger(requestedDeadlineMs) || requestedDeadlineMs <= 0 || requestedDeadlineMs > auth.DEADLINE_MS) {
    return deny('LIMIT_ESCALATION');
  }

  if (!authorization || authorization.ok !== true) {
    return deny(authorization && authorization.code ? authorization.code : 'AUTHORIZATION_ABSENT');
  }
  if (authorization.runId !== (authorization.auth && authorization.auth.runId)) return deny('AUTHORIZATION_RUN_ID');

  const pricingCode = checkPricing(pricing, nowMs);
  if (pricingCode) return deny(pricingCode);

  if (typeof pricingArtifactSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(pricingArtifactSha256)) {
    return deny('PRICING_ARTIFACT_HASH');
  }
  if (authorization.auth.pricingArtifactSha256 !== pricingArtifactSha256) {
    return deny('AUTHORIZATION_PRICING_BINDING');
  }

  return {
    ok: true,
    code: 'EXEMPTION_GRANTED',
    detail: null,
    providerContacted: false,
    runId: authorization.runId,
    route: ROUTE_ID,
    providerModelId: PROVIDER_MODEL,
    endpoint: ENDPOINT,
    maxCalls: requestedCalls,
    deadlineMs: requestedDeadlineMs,
    quotaState: 'UNKNOWN',
    paidFallback: 'UNKNOWN',
    assurance: {
      providerDocumentedNonbilling: 'DOCUMENTED',
      runtimeEnforcement: 'UNVERIFIED',
      quotaHealth: 'UNKNOWN',
      paidFallbackGuarantee: 'UNKNOWN'
    }
  };
}

module.exports = {
  ROUTE_ID,
  PROVIDER_MODEL,
  ENDPOINT,
  CONTROL,
  sha256,
  checkPricing,
  evaluateQualificationException
};
