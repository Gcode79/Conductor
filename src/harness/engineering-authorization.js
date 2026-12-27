'use strict';

// Run-bound engineering authorization contract.
//
// The historical benchmark authorization artifact is NOT authority for
// engineering execution: it is bound to a benchmark run, a benchmark candidate
// and a benchmark scope. Reusing it here would silently widen its meaning, so
// this module defines a separate contract with its own schema, its own digest
// and its own fail-closed validation.
//
// Every field that can change what executes is bound: the run, the objective,
// the candidate, the workspace, the exact model and provider, the authentication
// mode, the single allowed network destination, the permitted operations, the
// aggregate dispatch ceiling, the financial ceiling, the deadline, the
// containment requirement, the pricing evidence identity and freshness, the
// privacy restrictions and the independent verification requirement.
//
// Validation is pure and fail-closed. A missing, malformed, expired, substituted
// or mismatched contract returns a denial code and never a default. Nothing here
// manufactures operator authorization: createAuthorization() is a fixture
// builder for offline tests and is never reachable from the production runner.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { canonical, sha256 } = require('../core/canonical');
const { toPublicKey } = require('./operator-authority');

const ROOT = path.resolve(__dirname, '../..');

const SCHEMA = 'conductor.engineering-authorization/1'; // legacy synthetic fixtures only
const SCHEMA_V2 = 'conductor.engineering-authorization/2';

// The authoritative aggregate dispatch ceiling. A caller-supplied larger value
// is refused rather than clamped silently, so an attempt to widen the budget is
// visible in the result instead of being absorbed.
const MAX_DISPATCH_CEILING = 10;

const AUTH_MODES = Object.freeze(['ANONYMOUS']);

// The pinned anonymous route. Both identities are bound: the Conductor route id
// is what the broker allowlists and the provider model id is the only value ever
// placed in the outbound request body.
const ROUTE_ID = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const PROVIDER_MODEL_ID = 'nvidia/nemotron-3.5-super-vl:free';
const PROVIDER = 'nvidia';
const PINNED_ENDPOINT = 'https://ai-gateway.kilo.ai/api/v1';

// Pricing evidence identity and freshness. The evidence was retrieved once and
// expires at a fixed instant; an expired record blocks live execution. Missing
// pricing fields stay unknown and are never fabricated as zero.
//
// Identity, digest, retrieval instant, maximum age and expiry are bound
// together: expiry must equal retrieval + maximum age exactly. That single rule
// is what stops an older catalog identity from being presented with a newer
// expiry timestamp, which is otherwise the easiest way to keep stale pricing
// looking fresh.
const PRICING_EVIDENCE_ID = 'kilo-anonymous-catalog-2026-12-26T123502505Z';
const PRICING_EVIDENCE_SHA256 = 'a658a42fe826aeb29288ec35d04e4a0273fec31ddafc55b99c9155641118d957';
const PRICING_EVIDENCE_RETRIEVED_AT = '2026-12-26T12:35:02.505Z';
const PRICING_EVIDENCE_MAX_AGE_MS = 86400000;
const PRICING_EVIDENCE_EXPIRES_AT = '2026-12-27T12:35:02.505Z';
const PRICING_EVIDENCE_PATH = 'evidence/kilo-anonymous-catalog-2026-12-26T123502505Z.json';

// Legacy synthetic fixture authority. Operational engineering authorization
// uses Ed25519 verification-only material, separate from the issuer's channel
// and from the historical HMAC-format protection/attestation records.
const OPERATOR_KEY_PATH = 'evidence/engineering-authorization.key';
const OPERATOR_KEY_MIN_BYTES = 32;

const REQUIRED_OPERATIONS = Object.freeze([
  'delegate', 'authorize', 'recover', 'compose_team', 'accept',
  'discover', 'read_synthetic', 'plan', 'define_criteria',
  'implement_synthetic', 'verify', 'negative_control', 'review', 'reject',
  'evaluate_policy', 'protect_boundary'
]);

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

// The digest covers every field except itself, so a single altered byte in the
// contract is detectable without trusting the caller's own claim about it.
function authorizationDigest(auth) {
  if (!isPlainObject(auth)) return null;
  const { digest, ...rest } = auth;
  return sha256(canonical(rest));
}

function createAuthorization(over = {}) {
  const base = {
    schema: SCHEMA,
    runId: over.runId,
    objective: over.objective,
    candidate: over.candidate,
    workspace: over.workspace,
    model: over.model,
    authMode: over.authMode === undefined ? 'ANONYMOUS' : over.authMode,
    network: over.network,
    permittedOperations: over.permittedOperations || [...REQUIRED_OPERATIONS],
    maxDispatches: over.maxDispatches === undefined ? MAX_DISPATCH_CEILING : over.maxDispatches,
    financialCeiling: over.financialCeiling === undefined ? '0.00' : over.financialCeiling,
    deadlineAt: over.deadlineAt,
    containment: over.containment,
    pricing: over.pricing,
    privacy: over.privacy,
    verification: over.verification,
    operatorMac: over.operatorMac === undefined ? null : over.operatorMac
  };
  return { ...base, digest: authorizationDigest(base) };
}

// Operator signing. This is the only function that can produce a contract the
// validator will accept as operator-approved, and it requires the operator key.
// It is used by the operator tooling and by offline tests with disposable
// synthetic keys; the production runner never calls it.
function signAuthorization(auth, keyBytes) {
  if (!isPlainObject(auth)) throw new TypeError('signAuthorization requires an authorization object');
  if (!Buffer.isBuffer(keyBytes) || keyBytes.length < OPERATOR_KEY_MIN_BYTES) {
    throw new TypeError(`operator key must be a Buffer of at least ${OPERATOR_KEY_MIN_BYTES} bytes`);
  }
  const { digest, operatorMac, ...rest } = auth;
  const mac = crypto.createHmac('sha256', keyBytes).update(canonical(rest)).digest('hex');
  const signed = { ...auth, operatorMac: mac };
  signed.digest = authorizationDigest(signed);
  return signed;
}

function verifyOperatorMac(auth, keyBytes) {
  const { digest, operatorMac, ...rest } = auth;
  const expected = crypto.createHmac('sha256', keyBytes).update(canonical(rest)).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(String(operatorMac), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// The whole engineering contract (not just its routing or controller fields)
// is signed. The private key is available only to operator-side tooling or
// disposable test fixtures. The record digest includes the signature, so the
// controller's separately signed authorizationId binds this exact envelope.
function engineeringMessage(record) {
  const { digest, operatorSignature, ...body } = record;
  return Buffer.from(canonical(body), 'utf8');
}

function publicKeyId(key) {
  return crypto.createHash('sha256').update(key.export({ type: 'spki', format: 'der' })).digest('hex');
}

function signAuthorizationV2(record, privateMaterial) {
  if (!isPlainObject(record)) throw new TypeError('engineering authorization required');
  const key = privateMaterial instanceof crypto.KeyObject
    ? privateMaterial : crypto.createPrivateKey(privateMaterial);
  if (key.type !== 'private' || key.asymmetricKeyType !== 'ed25519') {
    throw new TypeError('Ed25519 operator private key required');
  }
  const { digest, operatorMac, operatorSignature, ...body } = record;
  const signed = { ...body, schema: SCHEMA_V2, alg: 'ed25519',
    keyId: publicKeyId(crypto.createPublicKey(key)) };
  signed.operatorSignature = crypto.sign(null, engineeringMessage(signed), key).toString('base64url');
  signed.digest = authorizationDigest(signed);
  return signed;
}

function verifyEngineeringAuthorityV2(record, options) {
  if (Object.prototype.hasOwnProperty.call(record, 'operatorMac')) {
    return deny('AUTH_SYMMETRIC_AUTHORITY_REFUSED', 'legacy symmetric field in asymmetric authorization');
  }
  if (options.operatorKeyBytes != null || options.operatorKeyPath != null) {
    return deny('AUTH_KEY_OVERRIDE_REFUSED', 'asymmetric authority refuses symmetric key overrides');
  }
  const key = toPublicKey(options.operatorPublicKey);
  if (!key) return deny('AUTH_OPERATOR_PUBLIC_KEY_UNAVAILABLE', 'operator Ed25519 public key required');
  if (record.alg !== 'ed25519' || record.keyId !== publicKeyId(key) ||
      typeof record.operatorSignature !== 'string' ||
      !/^[A-Za-z0-9_-]{86}$/.test(record.operatorSignature)) {
    return deny('AUTH_OPERATOR_SIGNATURE', 'operator signature or key identity invalid');
  }
  try {
    const signature = Buffer.from(record.operatorSignature, 'base64url');
    if (signature.toString('base64url') !== record.operatorSignature ||
        !crypto.verify(null, engineeringMessage(record), key, signature)) {
      return deny('AUTH_OPERATOR_SIGNATURE', 'operator signature does not verify');
    }
  } catch {
    return deny('AUTH_OPERATOR_SIGNATURE', 'operator signature does not verify');
  }
  return { ok: true };
}

function defaultPricing(over = {}) {
  return {
    evidenceId: PRICING_EVIDENCE_ID,
    sha256: PRICING_EVIDENCE_SHA256,
    retrievedAt: PRICING_EVIDENCE_RETRIEVED_AT,
    maxAgeMs: PRICING_EVIDENCE_MAX_AGE_MS,
    expiresAt: PRICING_EVIDENCE_EXPIRES_AT,
    ...over
  };
}

function validateAuthorization(auth, expectations = {}) {
  const nowMs = Number.isFinite(expectations.nowMs) ? expectations.nowMs : Date.now();

  if (auth === undefined || auth === null) return deny('AUTH_MISSING', 'no engineering authorization supplied');
  if (!isPlainObject(auth)) return deny('AUTH_MALFORMED', 'authorization is not an object');
  const mode = expectations.mode === undefined ? 'SYNTHETIC' : expectations.mode;
  if (!['SYNTHETIC', 'OPERATIONAL'].includes(mode)) return deny('AUTH_MODE_INVALID', 'unknown authorization mode');
  if (mode === 'OPERATIONAL' && auth.schema === SCHEMA) {
    return deny('AUTH_SYMMETRIC_AUTHORITY_REFUSED', 'legacy symmetric approval cannot authorize operational execution');
  }
  if (![SCHEMA, SCHEMA_V2].includes(auth.schema)) return deny('AUTH_SCHEMA', 'unsupported engineering authorization schema');

  const recomputed = authorizationDigest(auth);
  if (typeof auth.digest !== 'string' || !SHA256_HEX.test(auth.digest)) {
    return deny('AUTH_MALFORMED', 'authorization digest missing or not a sha256 hex string');
  }
  if (recomputed !== auth.digest) {
    return deny('AUTH_DIGEST_MISMATCH', 'authorization content does not match its digest');
  }

  // Operational execution cannot take the synthetic HMAC path.
  const authorityMode = auth.schema === SCHEMA_V2 ? 'asymmetric' : 'synthetic-symmetric';
  if (auth.schema === SCHEMA_V2) {
    const verified = verifyEngineeringAuthorityV2(auth, expectations);
    if (!verified.ok) return verified;
  } else {
    if (typeof auth.operatorMac !== 'string' || !SHA256_HEX.test(auth.operatorMac)) {
      return deny('AUTH_OPERATOR_MAC_MISSING', 'operator approval signature missing or malformed');
    }
    let operatorKey;
    if (Buffer.isBuffer(expectations.operatorKeyBytes)) {
      operatorKey = expectations.operatorKeyBytes;
    } else {
      const keyPath = typeof expectations.operatorKeyPath === 'string'
        ? expectations.operatorKeyPath
        : path.join(ROOT, OPERATOR_KEY_PATH);
      try {
        operatorKey = fs.readFileSync(keyPath);
      } catch {
        return deny('AUTH_OPERATOR_KEY_UNAVAILABLE', 'operator authorization key is not provisioned');
      }
    }
    if (operatorKey.length < OPERATOR_KEY_MIN_BYTES) {
      return deny('AUTH_OPERATOR_KEY_WEAK', `operator key must be at least ${OPERATOR_KEY_MIN_BYTES} bytes`);
    }
    if (!verifyOperatorMac(auth, operatorKey)) {
      return deny('AUTH_OPERATOR_MAC', 'operator approval signature does not verify');
    }
  }

  // Run binding. A contract issued for another run is a substitution, not a
  // near miss: it is refused outright.
  if (typeof auth.runId !== 'string' || !UUID_V4.test(auth.runId)) {
    return deny('AUTH_MALFORMED', 'runId is not a UUID v4');
  }
  if (expectations.runId !== undefined && auth.runId !== expectations.runId) {
    return deny('AUTH_RUN_MISMATCH', `authorization is bound to run ${auth.runId}, not ${String(expectations.runId)}`);
  }

  // Objective binding: the operator-approved objective is hashed into the
  // contract, so a different objective cannot ride an existing authorization.
  if (!isPlainObject(auth.objective) || typeof auth.objective.text !== 'string' || auth.objective.text.trim().length === 0) {
    return deny('AUTH_MALFORMED', 'objective text missing');
  }
  if (typeof auth.objective.digest !== 'string' || auth.objective.digest !== sha256(auth.objective.text)) {
    return deny('AUTH_OBJECTIVE_MISMATCH', 'objective digest does not match the objective text');
  }
  if (expectations.objectiveText !== undefined && sha256(String(expectations.objectiveText)) !== auth.objective.digest) {
    return deny('AUTH_OBJECTIVE_MISMATCH', 'requested objective differs from the authorized objective');
  }

  // Candidate and implementation identity.
  if (!isPlainObject(auth.candidate) || typeof auth.candidate.hash !== 'string' || !SHA256_HEX.test(auth.candidate.hash)) {
    return deny('AUTH_MALFORMED', 'candidate hash missing or not a sha256 hex string');
  }
  if (expectations.candidateHash !== undefined && auth.candidate.hash !== expectations.candidateHash) {
    return deny('AUTH_CANDIDATE_MISMATCH', 'candidate identity differs from the authorized candidate');
  }

  // Authorized workspace.
  if (!isPlainObject(auth.workspace) || typeof auth.workspace.root !== 'string' || auth.workspace.root.trim().length === 0) {
    return deny('AUTH_MALFORMED', 'workspace root missing');
  }
  if (!Array.isArray(auth.workspace.allowedResources) || auth.workspace.allowedResources.length === 0) {
    return deny('AUTH_MALFORMED', 'workspace allowedResources missing');
  }
  if (expectations.workspaceRoot !== undefined && auth.workspace.root !== expectations.workspaceRoot) {
    return deny('AUTH_WORKSPACE_MISMATCH', 'workspace differs from the authorized workspace');
  }

  // Exact model, provider and endpoint.
  if (!isPlainObject(auth.model)) return deny('AUTH_MALFORMED', 'model binding missing');
  if (auth.model.routeId !== ROUTE_ID || auth.model.providerModelId !== PROVIDER_MODEL_ID) {
    return deny('AUTH_MODEL_MISMATCH', `authorized route is ${ROUTE_ID}/${PROVIDER_MODEL_ID}`);
  }
  if (auth.model.provider !== PROVIDER) {
    return deny('AUTH_PROVIDER_MISMATCH', `authorized provider is ${PROVIDER}`);
  }
  if (expectations.model !== undefined && expectations.model !== auth.model.routeId) {
    return deny('AUTH_MODEL_MISMATCH', 'requested model differs from the authorized model');
  }
  if (expectations.provider !== undefined && expectations.provider !== auth.model.provider) {
    return deny('AUTH_PROVIDER_MISMATCH', 'requested provider differs from the authorized provider');
  }

  // Authentication mode. Anonymous only: no credential may be inherited.
  if (!AUTH_MODES.includes(auth.authMode)) {
    return deny('AUTH_AUTH_MODE', `authorized auth mode must be one of ${AUTH_MODES.join(', ')}`);
  }

  // Single allowed network destination.
  if (!isPlainObject(auth.network) || auth.network.endpoint !== PINNED_ENDPOINT) {
    return deny('AUTH_ENDPOINT_MISMATCH', `authorized endpoint is ${PINNED_ENDPOINT}`);
  }
  if (!Array.isArray(auth.network.allowedDestinations) || auth.network.allowedDestinations.length !== 1
    || auth.network.allowedDestinations[0] !== PINNED_ENDPOINT) {
    return deny('AUTH_ENDPOINT_MISMATCH', 'exactly one allowed network destination is permitted');
  }
  if (expectations.endpoint !== undefined && expectations.endpoint !== auth.network.endpoint) {
    return deny('AUTH_ENDPOINT_MISMATCH', 'requested endpoint differs from the authorized endpoint');
  }

  // Permitted operations: the contract may narrow the platform set, never widen
  // it, and every entry must be a known operation.
  if (!Array.isArray(auth.permittedOperations) || auth.permittedOperations.length === 0) {
    return deny('AUTH_OPERATIONS', 'permittedOperations missing');
  }
  const unknown = auth.permittedOperations.filter((op) => !REQUIRED_OPERATIONS.includes(op));
  if (unknown.length > 0) {
    return deny('AUTH_OPERATIONS', `unknown permitted operations: ${unknown.join(', ')}`);
  }

  // Aggregate dispatch ceiling. A larger caller-supplied budget is refused, not
  // clamped, so an attempt to widen it is reported rather than absorbed.
  if (!Number.isInteger(auth.maxDispatches) || auth.maxDispatches < 1) {
    return deny('AUTH_BUDGET_INVALID', 'maxDispatches must be a positive integer');
  }
  if (auth.maxDispatches > MAX_DISPATCH_CEILING) {
    return deny('AUTH_BUDGET_CEILING', `maxDispatches ${auth.maxDispatches} exceeds the authoritative ceiling ${MAX_DISPATCH_CEILING}`);
  }
  if (expectations.maxDispatches !== undefined && expectations.maxDispatches > auth.maxDispatches) {
    return deny('AUTH_BUDGET_CEILING', `requested budget ${expectations.maxDispatches} exceeds the authorized ${auth.maxDispatches}`);
  }

  // Financial ceiling.
  if (auth.financialCeiling !== '0.00') {
    return deny('AUTH_FINANCIAL_CEILING', `financial ceiling must be 0.00, got ${String(auth.financialCeiling)}`);
  }

  // Execution deadline.
  const deadlineMs = Date.parse(auth.deadlineAt);
  if (!Number.isFinite(deadlineMs)) return deny('AUTH_DEADLINE_INVALID', 'deadlineAt is not a valid timestamp');
  if (nowMs >= deadlineMs) return deny('AUTH_EXPIRED', `authorization deadline ${auth.deadlineAt} has passed`);

  // Containment requirement.
  if (!isPlainObject(auth.containment)) return deny('AUTH_CONTAINMENT_MISSING', 'containment requirement missing');
  if (auth.containment.required !== true) return deny('AUTH_CONTAINMENT_MISSING', 'containment.required must be true');
  if (auth.containment.verified !== true) return deny('AUTH_CONTAINMENT_UNVERIFIED', 'containment.verified must be true');
  if (typeof auth.containment.launcherId !== 'string' || auth.containment.launcherId.trim().length === 0) {
    return deny('AUTH_CONTAINMENT_MISSING', 'containment.launcherId missing');
  }

  // Pricing evidence identity and freshness.
  if (!isPlainObject(auth.pricing)) return deny('AUTH_PRICING_MISSING', 'pricing evidence binding missing');
  if (auth.pricing.evidenceId !== PRICING_EVIDENCE_ID) {
    return deny('AUTH_PRICING_MISSING', `pricing evidence identity must be ${PRICING_EVIDENCE_ID}`);
  }
  if (String(auth.pricing.sha256).toLowerCase() !== PRICING_EVIDENCE_SHA256) {
    return deny('AUTH_PRICING_MISSING', 'pricing evidence digest does not match the qualified artifact');
  }
  const retrievedMs = Date.parse(auth.pricing.retrievedAt);
  const expiresMs = Date.parse(auth.pricing.expiresAt);
  if (!Number.isFinite(retrievedMs) || !Number.isFinite(expiresMs)) {
    return deny('AUTH_PRICING_STALE', 'pricing evidence timestamps are not valid');
  }
  if (!Number.isInteger(auth.pricing.maxAgeMs) || auth.pricing.maxAgeMs <= 0) {
    return deny('AUTH_PRICING_STALE', 'pricing evidence maxAgeMs missing or invalid');
  }
  // The recorded catalog identity and digest have ONE retrieval timestamp,
  // maximum age and expiry. Checking arithmetic alone lets even a correctly
  // signed contract extend evidence that was never refreshed.
  if (auth.pricing.retrievedAt !== PRICING_EVIDENCE_RETRIEVED_AT ||
      auth.pricing.maxAgeMs !== PRICING_EVIDENCE_MAX_AGE_MS ||
      auth.pricing.expiresAt !== PRICING_EVIDENCE_EXPIRES_AT ||
      expiresMs !== retrievedMs + auth.pricing.maxAgeMs) {
    return deny('AUTH_PRICING_STALE', 'pricing timestamps or validity window differ from the pinned catalog');
  }
  if (nowMs < retrievedMs) return deny('AUTH_PRICING_STALE', 'pricing evidence is future-dated');
  // The authoritative freshness boundary is the recorded expiry instant. The
  // retrieval age is retained as provenance, not used as a second, tighter
  // expiry that would contradict the qualified record.
  if (nowMs >= expiresMs) return deny('AUTH_PRICING_STALE', `pricing evidence expired at ${auth.pricing.expiresAt}`);

  // Privacy restrictions.
  if (!isPlainObject(auth.privacy)) return deny('AUTH_PRIVACY', 'privacy restrictions missing');
  if (auth.privacy.persistRawTaskText !== false) {
    return deny('AUTH_PRIVACY', 'raw task text must not be persisted');
  }

  // Independent verification requirement.
  if (!isPlainObject(auth.verification)) return deny('AUTH_VERIFICATION', 'verification requirement missing');
  if (auth.verification.independent !== true) {
    return deny('AUTH_VERIFICATION', 'independent verification must be required');
  }
  if (auth.verification.reviewerRole !== 'Reviewer') {
    return deny('AUTH_VERIFICATION', 'reviewer role must be Reviewer');
  }
  if (!Number.isInteger(auth.verification.minScore) || auth.verification.minScore < 1 || auth.verification.minScore > 100) {
    return deny('AUTH_VERIFICATION', 'minScore must be an integer between 1 and 100');
  }

  return {
    ok: true,
    code: 'AUTH_VALID',
    detail: null,
    runId: auth.runId,
    maxDispatches: auth.maxDispatches,
    deadlineAt: auth.deadlineAt,
    deadlineMs,
    digest: auth.digest,
    authorityMode
  };
}

module.exports = {
  SCHEMA,
  SCHEMA_V2,
  MAX_DISPATCH_CEILING,
  AUTH_MODES,
  ROUTE_ID,
  PROVIDER_MODEL_ID,
  PROVIDER,
  PINNED_ENDPOINT,
  PRICING_EVIDENCE_ID,
  PRICING_EVIDENCE_SHA256,
  PRICING_EVIDENCE_RETRIEVED_AT,
  PRICING_EVIDENCE_MAX_AGE_MS,
  PRICING_EVIDENCE_EXPIRES_AT,
  PRICING_EVIDENCE_PATH,
  OPERATOR_KEY_PATH,
  OPERATOR_KEY_MIN_BYTES,
  REQUIRED_OPERATIONS,
  authorizationDigest,
  createAuthorization,
  signAuthorization,
  signAuthorizationV2,
  verifyOperatorMac,
  defaultPricing,
  validateAuthorization
};
