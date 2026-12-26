'use strict';

// Model-driven engineering executor (Priority 1).
//
// Connects an objective to an authorized adapter call sequence, verification
// tools and the existing acceptance path. Every dependency is injected, so the
// same code runs against an offline transport fixture or a live adapter without
// changing behaviour.
//
// Authorization is not a callback result. A caller-supplied
// `authorize: () => ({ granted: true })` used to deliver real adapter calls,
// which meant a hardcoded boolean was the entire grant. The executor now takes a
// verdict from an authorization verifier and checks it against the run identity,
// the authorized route and model, the objective binding, expiry, the financial
// limit, the consumption state and the aggregate call ceiling before any adapter
// call. The default verifier is the governed single-use qualification path.
//
// Synthetic adapters stay available for offline testing, but a synthetic verdict
// can never reach a non-synthetic adapter, so a fixture cannot initiate live
// dispatch.

const crypto = require('node:crypto');
const lifecycle = require('./engineering-lifecycle');
const modelCapability = require('./model-capability');
const provenance = require('./observation-provenance');
const qualificationAuthorization = require('./qualification-authorization');

const MAX_STEPS = 24;
const AGGREGATE_CALL_CEILING = 10;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function refuse(code, detail, extra) {
  return { ok: false, code, detail: detail || null, adapterCalls: 0, ...(extra || {}) };
}

function objectiveDigest(objective) {
  return crypto.createHash('sha256').update(String(objective)).digest('hex');
}

// The governed verifier reads the fixed-path artifact, requires the run to have
// been consumed already, and takes the objective binding from the consumption
// marker. It never consumes, mints or contacts a provider.
function governedAuthorizationVerifier({ runId, nowMs = Date.now() } = {}) {
  const loaded = qualificationAuthorization.loadAuthorization({ nowMs });
  if (!loaded.ok) return loaded;
  if (loaded.runId !== runId) {
    return { ok: false, code: 'AUTHORIZATION_RUN_MISMATCH', detail: null, consumed: false };
  }
  const consumption = qualificationAuthorization.readConsumption(runId);
  if (!consumption.ok) return consumption;
  const objectiveSha256 = consumption.marker.objectiveSha256;
  if (typeof objectiveSha256 !== 'string') {
    return {
      ok: false,
      code: 'AUTHORIZATION_OBJECTIVE_UNBOUND',
      detail: 'consumption marker carries no objective binding',
      consumed: true
    };
  }
  const auth = loaded.auth;
  return {
    ok: true,
    code: 'AUTHORIZED',
    detail: null,
    consumed: true,
    synthetic: false,
    runId,
    routeId: auth.routeId,
    providerModelId: auth.providerModelId,
    maxCalls: auth.maxCalls,
    expiresAt: Date.parse(auth.expiresAt),
    maxCostUsd: 0,
    objectiveSha256
  };
}

function selectSkills({ registry, objective } = {}) {
  const list = Array.isArray(registry) ? registry : [];
  const words = new Set(String(objective || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  return list
    .map((s) => ({
      id: s.id,
      score: (Array.isArray(s.triggers) ? s.triggers : []).filter((t) => words.has(String(t).toLowerCase())).length
    }))
    .filter((s) => s.score > 0)
    .sort((a, b) => (b.score - a.score) || (a.id < b.id ? -1 : 1))
    .map((s) => s.id);
}

function checkAuthorization(verdict, { runId, objective, adapter, nowMs }) {
  if (!verdict || typeof verdict !== 'object' || verdict.ok !== true) {
    return { ok: false, code: 'EXECUTOR_NOT_AUTHORIZED', detail: verdict && verdict.code ? verdict.code : 'authorization not granted' };
  }
  if (verdict.synthetic === true && adapter.synthetic !== true) {
    return { ok: false, code: 'EXECUTOR_SYNTHETIC_AUTHORIZATION_REFUSED', detail: 'a synthetic verdict cannot reach a live adapter' };
  }
  if (verdict.runId !== runId) {
    return { ok: false, code: 'EXECUTOR_RUN_MISMATCH', detail: null };
  }
  if (adapter.routeId !== undefined && verdict.routeId !== adapter.routeId) {
    return { ok: false, code: 'EXECUTOR_ROUTE_MISMATCH', detail: String(verdict.routeId) };
  }
  if (adapter.providerModelId !== undefined && verdict.providerModelId !== adapter.providerModelId) {
    return { ok: false, code: 'EXECUTOR_MODEL_MISMATCH', detail: String(verdict.providerModelId) };
  }
  if (verdict.objectiveSha256 !== objectiveDigest(objective)) {
    return { ok: false, code: 'EXECUTOR_OBJECTIVE_MISMATCH', detail: null };
  }
  if (!Number.isSafeInteger(verdict.expiresAt) || verdict.expiresAt <= nowMs) {
    return { ok: false, code: 'EXECUTOR_AUTHORIZATION_EXPIRED', detail: null };
  }
  if (verdict.maxCostUsd !== 0) {
    return { ok: false, code: 'EXECUTOR_COST_LIMIT', detail: 'authorization must be zero-cost' };
  }
  if (!Number.isInteger(verdict.maxCalls) || verdict.maxCalls <= 0) {
    return { ok: false, code: 'EXECUTOR_BUDGET_REQUIRED', detail: 'authorization must state a call budget' };
  }
  if (verdict.maxCalls > AGGREGATE_CALL_CEILING) {
    return { ok: false, code: 'EXECUTOR_AGGREGATE_LIMIT', detail: `${verdict.maxCalls} exceeds ${AGGREGATE_CALL_CEILING}` };
  }
  if (verdict.consumed !== true) {
    return { ok: false, code: 'EXECUTOR_NOT_CONSUMED', detail: 'authorization must be consumed before dispatch' };
  }
  return { ok: true, code: 'AUTHORIZATION_VERIFIED', detail: null };
}

function execute({
  objective,
  runId,
  model,
  task,
  adapter,
  authorization,
  authorizationVerifier,
  verify,
  registry,
  observations,
  snapshot,
  maxCorrections,
  nowMs = Date.now()
} = {}) {
  if (typeof objective !== 'string' || objective.trim().length === 0) {
    return refuse('EXECUTOR_OBJECTIVE_REQUIRED');
  }
  if (!adapter || typeof adapter.invoke !== 'function') {
    return refuse('EXECUTOR_ADAPTER_REQUIRED');
  }
  if (typeof runId !== 'string' || !UUID_V4.test(runId)) {
    return refuse('EXECUTOR_RUN_ID_REQUIRED', 'a governed run identity is required');
  }
  if (typeof authorizationVerifier !== 'function') {
    return refuse('EXECUTOR_AUTHORIZATION_REQUIRED', 'an authorization verifier must be supplied');
  }

  // Authorization is verified before any adapter call. There is no path around it.
  const verdict = authorizationVerifier({ authorization, runId, objective, nowMs });
  const authorized = checkAuthorization(verdict, { runId, objective, adapter, nowMs });
  if (!authorized.ok) return refuse(authorized.code, authorized.detail);

  const maxCalls = verdict.maxCalls;

  let strategy = null;
  if (model) {
    const selected = modelCapability.selectStrategy({ model, task: task || {} });
    if (!selected.ok) return refuse(selected.code, selected.detail);
    strategy = selected.strategy;
  }

  const skills = selectSkills({ registry, objective });
  const steps = [];
  let calls = 0;

  const budget = Number.isInteger(maxCorrections) && maxCorrections >= 0
    ? Math.min(maxCorrections, lifecycle.MAX_CORRECTIONS)
    : strategy
      ? Math.min(strategy.maxCorrections, lifecycle.MAX_CORRECTIONS)
      : lifecycle.MAX_CORRECTIONS;

  // Plan: one adapter call per selected skill, bounded by the call budget.
  for (const skill of skills.slice(0, MAX_STEPS)) {
    if (calls >= maxCalls) {
      return refuse('EXECUTOR_BUDGET_EXHAUSTED', `budget ${maxCalls} reached at ${calls}`, { steps, adapterCalls: calls });
    }
    const res = adapter.invoke({ skill, objective, strategy });
    calls += 1;
    if (!res || res.ok !== true) {
      steps.push({ skill, ok: false, code: res && res.code ? res.code : 'ADAPTER_FAILED' });
      return refuse('EXECUTOR_ADAPTER_FAILED', res && res.code ? res.code : null, { steps, adapterCalls: calls });
    }
    steps.push({ skill, ok: true, code: res.code || 'ADAPTER_OK' });
  }

  // Verification is an independently executed mechanism, so its observations are
  // the only ones that may carry trusted provenance.
  if (typeof verify !== 'function') {
    return refuse('EXECUTOR_VERIFICATION_REQUIRED', 'verification must be supplied', { steps, adapterCalls: calls });
  }
  let verified = verify({ objective, steps, strategy });
  let corrections = 0;
  while (verified && verified.ok !== true && corrections < budget) {
    corrections += 1;
    verified = verify({ objective, steps, strategy, correction: corrections });
  }
  if (!verified || verified.ok !== true) {
    return {
      ok: false,
      code: 'EXECUTOR_REMEDIATION_REQUIRED',
      detail: verified && verified.code ? verified.code : null,
      steps,
      adapterCalls: calls,
      corrections,
      strategy
    };
  }

  const snapshotRoot = snapshot && typeof snapshot === 'object' ? snapshot.root : snapshot;
  const digested = provenance.snapshotDigest(snapshotRoot);
  if (!digested.ok) {
    return refuse(digested.code, digested.detail, { steps, adapterCalls: calls, corrections, strategy });
  }

  const gated = provenance.gateDimensions(verified.dimensions || {}, observations, {
    runId,
    snapshotSha256: digested.sha256,
    nowMs
  });
  if (gated.unverified.length > 0) {
    return {
      ok: false,
      code: 'EXECUTOR_OBSERVATIONS_UNVERIFIED',
      detail: gated.unverified.join(','),
      steps,
      adapterCalls: calls,
      corrections,
      strategy,
      unverified: gated.unverified
    };
  }

  return {
    ok: true,
    code: 'EXECUTOR_DELIVERED',
    detail: null,
    steps,
    adapterCalls: calls,
    corrections,
    strategy,
    skills,
    dimensions: gated.dimensions,
    snapshotSha256: digested.sha256,
    observationDigests: gated.verified
  };
}

module.exports = {
  MAX_STEPS,
  AGGREGATE_CALL_CEILING,
  objectiveDigest,
  governedAuthorizationVerifier,
  selectSkills,
  execute
};
