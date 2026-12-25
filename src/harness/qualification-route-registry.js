'use strict';

// Qualification-scoped route registry.
//
// The r31 attempt failed with ROUTE_NOT_REGISTERED because the qualification
// exception and the production eligibility gate both read the SAME file,
// evidence/conductor-route-registry.json. Satisfying the exception therefore
// required editing the production registry, which is prohibited.
//
// This module removes that coupling. It owns a separate file,
// evidence/qualification-route-registry.json, that only the qualification
// exception may read. The production registry is not imported, not read and not
// modified here, and src/harness/route-eligibility.js is untouched.
//
// Three properties are enforced mechanically rather than by convention:
//   1. the file may declare exactly ONE route, the approved one, and nothing else
//   2. the record must NOT carry anything that would satisfy production
//      eligibility, and assertProductionIneligible() proves that by running the
//      real production evaluator over this registry and requiring a denial
//   3. quota health and paid-fallback state stay UNKNOWN and are never asserted

const fs = require('node:fs');
const path = require('node:path');

const auth = require('./qualification-authorization');
const routeEligibility = require('./route-eligibility');

const ROOT = path.join(__dirname, '..', '..');
const REGISTRY_PATH = path.join(ROOT, 'evidence', 'qualification-route-registry.json');

const ROUTE_ID = auth.ROUTE_ID;
const PROVIDER_MODEL = auth.PROVIDER_MODEL;
const ENDPOINT = auth.ENDPOINT;
const CONTROL = 'anonymous-free-model-only-gateway';
const CLASSIFICATION = 'QUALIFICATION_EXCEPTION';

// Fields that would let this record satisfy the production gate. Their presence
// is a hard refusal, because it would mean the qualification binding had become a
// production authorization.
const PRODUCTION_SATISFYING_FIELDS = Object.freeze([
  'providerSidePreventiveControl',
  'quotaState',
  'noPaidFallback',
  'autoFallback',
  'provenance'
]);

function fail(code, detail) {
  return { ok: false, code, detail: detail || null, routes: [] };
}

function validateRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return 'RECORD_NOT_OBJECT';
  if (record.model !== ROUTE_ID) return 'ROUTE_BINDING';
  if (record.providerModelId !== PROVIDER_MODEL) return 'MODEL_BINDING';
  if (record.baseURL !== ENDPOINT) return 'ENDPOINT_BINDING';
  if (record.authMode !== 'anonymous') return 'AUTH_MODE_BINDING';
  if (record.boundedAnonymous !== true) return 'EXCEPTION_NOT_BOUNDED';
  if (record.classification !== CLASSIFICATION) return 'CLASSIFICATION_BINDING';
  if (record.providerSidePreventiveControl !== CONTROL) return 'CONTROL_BINDING';
  for (const field of PRODUCTION_SATISFYING_FIELDS) {
    if (field === 'providerSidePreventiveControl') continue;
    if (record[field] !== undefined) return `PRODUCTION_FIELD_PRESENT:${field}`;
  }
  return null;
}

// Load and validate. Any deviation is a refusal, never a warning: a qualification
// registry that is wrong in any dimension must stop the run at preflight.
function loadQualificationRegistry({ registryPath = REGISTRY_PATH } = {}) {
  let raw;
  try {
    raw = fs.readFileSync(registryPath, 'utf8');
  } catch (e) {
    return fail('QUALIFICATION_REGISTRY_UNAVAILABLE', e.code || e.message);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail('QUALIFICATION_REGISTRY_INVALID', 'not valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return fail('QUALIFICATION_REGISTRY_INVALID', 'root must be an object');
  }
  if (parsed.scope !== 'qualification') return fail('QUALIFICATION_REGISTRY_SCOPE', String(parsed.scope));
  if (!Array.isArray(parsed.routes)) return fail('QUALIFICATION_REGISTRY_INVALID', 'routes must be an array');
  if (parsed.routes.length !== 1) {
    return fail('QUALIFICATION_REGISTRY_WIDENED', `expected exactly 1 route, found ${parsed.routes.length}`);
  }
  const record = parsed.routes[0];
  const code = validateRecord(record);
  if (code) return fail(code, record && record.model ? String(record.model) : null);
  return { ok: true, code: 'QUALIFICATION_REGISTRY_OK', detail: null, routes: [record], record };
}

// Mechanical proof that this registry cannot authorize production inference. The
// real production evaluator is run over the qualification registry and must deny.
// If it ever returns eligible, the separation has been lost and this refuses.
function assertProductionIneligible({ routes, nowMs = Date.now() } = {}) {
  const verdict = routeEligibility.evaluateRouteEligibility({
    model: ROUTE_ID,
    registry: routes || [],
    nowMs
  });
  if (verdict.eligible === true) {
    return { ok: false, code: 'QUALIFICATION_BINDING_IS_PRODUCTION_ELIGIBLE', detail: verdict.classification, verdict };
  }
  return { ok: true, code: 'PRODUCTION_INELIGIBLE_CONFIRMED', detail: verdict.classification, verdict };
}

module.exports = {
  REGISTRY_PATH,
  ROUTE_ID,
  PROVIDER_MODEL,
  ENDPOINT,
  CONTROL,
  CLASSIFICATION,
  PRODUCTION_SATISFYING_FIELDS,
  validateRecord,
  loadQualificationRegistry,
  assertProductionIneligible
};
