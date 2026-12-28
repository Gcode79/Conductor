'use strict';

// Model tier registry: the explicit route table for live Kilo/OpenCode paths.
//
// Operator directive (2026-12-28): Conductor helps every model - free, paid,
// or local - troubleshoot and remedy tasks autonomously, with identical
// prompts, gates and remedy machinery on every route. Tier changes cost and
// capability fit only, never authority. This module is how that directive is
// enforced at the live boundary:
//
//   - A route may dispatch ONLY when it is explicitly registered here with a
//     known tier and a declared per-route budget. Unregistered models are
//     refused before any process exists (fail closed, as before).
//   - `auto/*` models and any record permitting automatic fallback are
//     refused outright: tier hopping is never silent. A paid route is an
//     operator-chosen primary route with a declared spend cap, never a
//     fallback that engages when a free route disappoints.
//   - free/local routes must forbid paid fallback and carry fresh zero-cost
//     provenance (checked by the adapters); ANY observed positive cost on
//     those tiers is refused.
//   - paid routes require `spendAuthorized: true` and a positive
//     `budget.maxCost`. Observed cost is accounting-checked cumulatively:
//     within the registered cap the dispatch completes like any other;
//     beyond it the dispatch is budget_exceeded and no evidence is accepted.
//
// Route record shape:
//   {
//     model: 'provider/model-id',          // required, never auto/*
//     provider: 'provider',                // optional; must prefix the model
//     backend: 'kilo' | 'opencode',        // optional; binds the route to one adapter
//     tier: 'free' | 'paid' | 'local',     // required
//     spendAuthorized: true,               // required for tier 'paid' only
//     noPaidFallback: true,                // required for 'free'/'local'
//     autoFallback: false,                 // must never be true
//     baseURL: 'http://127.0.0.1:11434/v1',// optional; 'local' must be loopback when present
//     budget: { calls, tokens, durationMs, maxCost }  // at least one dimension;
//                                          // maxCost required > 0 for 'paid',
//                                          // must be 0/absent for free/local
//   }
//
// The per-route budget INTERSECTS with caller-supplied limits: the tighter
// bound wins on every dimension (see effectiveRouteLimits).

const { isLoopback } = require('./route-eligibility');

const TIERS = Object.freeze(['free', 'paid', 'local']);
const BACKENDS = Object.freeze(['kilo', 'opencode']);
const BUDGET_DIMENSIONS = Object.freeze(['calls', 'tokens', 'durationMs']);

function isAutoModel(model) {
  return typeof model !== 'string' || model === 'auto' || /^auto\//i.test(model);
}

// Normalize a route budget to the enforcement dimensions used by
// budget-enforcement.js: maxCost (registry vocabulary) becomes cost.
function routeBudget(route) {
  const b = (route && route.budget) || {};
  const out = {};
  for (const dim of BUDGET_DIMENSIONS) {
    const v = dim === 'durationMs' ? (b.durationMs ?? b.deadlineMs) : b[dim];
    if (v !== undefined) out[dim] = v;
  }
  const cost = b.maxCost ?? b.cost;
  if (cost !== undefined) out.cost = cost;
  return out;
}

function validateBudget(record) {
  const violations = [];
  const b = record.budget;
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    violations.push('BUDGET_MISSING');
    return violations;
  }
  const normalized = routeBudget(record);
  if (Object.keys(normalized).length === 0) violations.push('BUDGET_EMPTY');
  for (const [dim, v] of Object.entries(normalized)) {
    if (!Number.isFinite(v) || v < 0) violations.push(`BUDGET_${dim.toUpperCase()}_INVALID`);
  }
  if (normalized.calls !== undefined && normalized.calls <= 0) violations.push('BUDGET_CALLS_INVALID');
  if (normalized.tokens !== undefined && normalized.tokens <= 0) violations.push('BUDGET_TOKENS_INVALID');
  if (normalized.durationMs !== undefined && normalized.durationMs <= 0) violations.push('BUDGET_DURATIONMS_INVALID');
  if (record.tier === 'paid') {
    if (!Number.isFinite(normalized.cost) || normalized.cost <= 0) violations.push('PAID_MAX_COST_REQUIRED');
    if (record.spendAuthorized !== true) violations.push('PAID_SPEND_NOT_AUTHORIZED');
  } else if (record.tier === 'free' || record.tier === 'local') {
    if (normalized.cost !== undefined && normalized.cost !== 0) violations.push('ZERO_COST_ROUTE_HAS_SPEND_CAP');
    if (record.spendAuthorized === true) violations.push('ZERO_COST_ROUTE_SPEND_AUTHORIZED');
  }
  return violations;
}

function validateRouteRecord(record) {
  const violations = [];
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return { ok: false, violations: ['RECORD_NOT_OBJECT'] };
  }
  if (typeof record.model !== 'string' || record.model.length === 0) violations.push('MODEL_MISSING');
  else if (isAutoModel(record.model)) violations.push('AUTO_MODEL_FORBIDDEN');
  if (!TIERS.includes(record.tier)) violations.push('TIER_MISSING_OR_UNKNOWN');
  if (record.backend !== undefined && !BACKENDS.includes(record.backend)) violations.push('BACKEND_UNKNOWN');
  if (record.provider !== undefined && (typeof record.provider !== 'string' || record.provider.length === 0)) {
    violations.push('PROVIDER_INVALID');
  } else if (record.provider && typeof record.model === 'string' && !record.model.startsWith(`${record.provider}/`)) {
    violations.push('PROVIDER_MODEL_MISMATCH');
  }
  if (record.autoFallback === true) violations.push('AUTO_FALLBACK_FORBIDDEN');
  if ((record.tier === 'free' || record.tier === 'local') && record.noPaidFallback !== true) {
    violations.push('PAID_FALLBACK_NOT_FORBIDDEN');
  }
  if (record.tier === 'local' && record.baseURL !== undefined && !isLoopback(record.baseURL)) {
    violations.push('LOCAL_ROUTE_NOT_LOOPBACK');
  }
  violations.push(...validateBudget(record));
  return { ok: violations.length === 0, violations };
}

// Resolve the single registered route for (backend, model, provider).
// Ambiguity, backend mismatch, provider mismatch, or any validation
// violation fails closed with a stable code - never a guess.
function resolveTierRoute({ routes = [], backend, model, provider } = {}) {
  if (isAutoModel(model)) {
    return { ok: false, code: 'AUTO_MODEL_FORBIDDEN', reason: `auto routing is forbidden (model "${model}") - refusing dispatch` };
  }
  if (!Array.isArray(routes)) {
    return { ok: false, code: 'REGISTRY_INVALID', reason: 'tier registry routes must be an array - refusing dispatch' };
  }
  const candidates = routes.filter((r) => r && r.model === model);
  if (candidates.length === 0) {
    return { ok: false, code: 'ROUTE_NOT_REGISTERED', reason: `model ${model} has no registered tier route - refusing dispatch` };
  }
  let pool = candidates;
  if (backend !== undefined) {
    const exact = pool.filter((r) => r.backend === backend);
    const unbound = pool.filter((r) => r.backend === undefined);
    pool = [...exact, ...unbound];
    if (pool.length === 0) {
      return { ok: false, code: 'BACKEND_MISMATCH', reason: `model ${model} is not registered for backend "${backend}" - refusing dispatch` };
    }
    // An exact-backend registration wins over an unbound one.
    if (exact.length > 0) pool = exact;
  }
  if (pool.length > 1) {
    return { ok: false, code: 'AMBIGUOUS_ROUTE', reason: `model ${model} has ${pool.length} tier registrations for this backend - refusing to guess` };
  }
  const route = pool[0];
  if (provider !== undefined && route.provider !== undefined && route.provider !== provider) {
    return { ok: false, code: 'PROVIDER_MISMATCH', reason: `model ${model} is registered under provider "${route.provider}", not "${provider}" - refusing dispatch` };
  }
  const check = validateRouteRecord(route);
  if (!check.ok) {
    return { ok: false, code: check.violations[0], violations: check.violations, route, reason: `tier route for ${model} is invalid (${check.violations.join(', ')}) - refusing dispatch` };
  }
  return { ok: true, tier: route.tier, route, budget: routeBudget(route) };
}

// Intersect caller limits with the route budget: on every dimension the
// tighter bound wins. Route `maxCost` maps to the `cost` dimension.
function effectiveRouteLimits({ limits = {}, route } = {}) {
  const rb = route ? routeBudget(route) : {};
  const out = { ...limits };
  for (const dim of [...BUDGET_DIMENSIONS, 'cost']) {
    const routeVal = rb[dim];
    if (routeVal === undefined) continue;
    out[dim] = out[dim] === undefined ? routeVal : Math.min(out[dim], routeVal);
  }
  return out;
}

function summarizeRoute(route) {
  if (!route) return null;
  return {
    model: route.model,
    provider: route.provider || null,
    backend: route.backend || null,
    tier: route.tier,
    budget: routeBudget(route)
  };
}

module.exports = {
  TIERS,
  BACKENDS,
  BUDGET_DIMENSIONS,
  isAutoModel,
  routeBudget,
  validateRouteRecord,
  resolveTierRoute,
  effectiveRouteLimits,
  summarizeRoute
};
