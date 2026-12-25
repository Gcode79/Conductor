'use strict';

// Conductor-specific preventive financial containment gate (additive).
// Pure, deterministic, no network or inference. Evaluates dispatch eligibility
// BEFORE any upstream request. Fail-closed by design: only a proven loopback
// local runtime with a running provider, or a remote route with an independently
// verified provider-side zero-spend control and no paid fallback, may pass.
//
// Free-model labels, historical cost snapshots, application allowlists,
// post-charge alerts and reactive kill switches are NOT accepted as guarantees.

const PREVENTIVE_REMOTE_CONTROLS = Object.freeze([
  'provider-zero-spend-key-cap',
  'nonbillable-credential',
  'account-zero-spend-lock'
]);

const LOOPBACK = /^(https?:\/\/)?(127\.(0|1)\.\d+\.\d+|localhost|\[::1\])(:\d+)?(\/.*)?$/i;

// Loopback alone does not prove local inference: a gateway on 127.0.0.1 can
// forward to billable remote providers, and Ollama ':cloud' tags run remotely.
const LOCAL_MODEL = /^ollama-local\/(?!.*[:-]cloud$)/i;
const OLLAMA_PORT = /^(https?:\/\/)?[^/]+:11434(\/.*)?$/i;

function isLoopback(url) {
  return typeof url === 'string' && LOOPBACK.test(url.trim());
}

function freshProvenance(prov, nowMs) {
  if (!prov || typeof prov !== 'object') return false;
  const t = Date.parse(prov.verifiedAt);
  return Number.isFinite(t) && Number.isFinite(prov.maxAgeMs) && prov.maxAgeMs > 0 && (nowMs - t) <= prov.maxAgeMs && (nowMs - t) >= 0;
}

function evaluateRouteEligibility({ model, registry = [], nowMs = Date.now(), localRuntimeAvailable = () => false }) {
  const audit = { model: String(model || ''), checkedAt: new Date(nowMs).toISOString(), checks: [] };
  const deny = (classification, reason) => ({ eligible: false, classification, reason, audit });

  if (!model || typeof model !== 'string') return deny('UNKNOWN', 'missing model identifier');
  if (/^auto\//i.test(model) || model === 'auto') return deny('FALLBACK_FORBIDDEN', 'auto routing / fallback is forbidden');
  if (!/^[A-Za-z0-9._:/@-]+$/.test(model)) return deny('UNKNOWN', 'invalid model identifier syntax');

  const matches = registry.filter((r) => r && r.model === model);
  if (matches.length > 1) return deny('UNVERIFIED', 'conflicting eligibility records - fail closed');
  const record = matches[0];
  if (!record) {
    audit.checks.push('no registry entry - unknown pricing/eligibility');
    return deny('UNVERIFIED', 'model has no verified eligibility record - fail closed');
  }
  audit.checks.push(`registry class=${record.classification || 'unspecified'}`);

  if (record.noPaidFallback === false || record.autoFallback === true) {
    audit.checks.push('paid fallback permitted');
    return deny('FALLBACK_FORBIDDEN', 'route permits paid fallback');
  }
  if (record.quotaState === 'exhausted') {
    audit.checks.push('quota exhausted');
    return deny('QUOTA_EXHAUSTED', 'free/quota allocation exhausted; would trigger paid fallback');
  }
  if (record.classification === 'BILLABLE' || record.costClass === 'billable') {
    audit.checks.push('billable route');
    return deny('BILLABLE', 'route is billable');
  }
  if (!freshProvenance(record.provenance, nowMs)) {
    audit.checks.push('provenance missing/expired');
    return deny('UNVERIFIED', 'zero-cost provenance missing or expired - fail closed');
  }

  if (record.classification === 'PREVENTIVE_LOCAL') {
    if (!isLoopback(record.baseURL)) {
      audit.checks.push('local route is not loopback');
      return deny('UNVERIFIED', 'local claim rejected: baseURL is not loopback');
    }
    if (!LOCAL_MODEL.test(model) || !OLLAMA_PORT.test(record.baseURL.trim()) || record.noPaidFallback !== true) {
      audit.checks.push('not a direct local Ollama route without paid fallback');
      return deny('UNVERIFIED', 'local claim rejected: not a direct local Ollama route without paid fallback');
    }
    const available = (typeof localRuntimeAvailable === 'function'
      ? localRuntimeAvailable(model, record)
      : localRuntimeAvailable) === true;
    audit.checks.push(`loopback=${true} runtimeAvailable=${available}`);
    if (!available) return deny('LOCAL_RUNTIME_UNAVAILABLE', 'loopback local provider is not running');
    audit.checks.push('provider-side prevention: no remote provider on loopback route');
    return { eligible: true, classification: 'PREVENTIVE_LOCAL', reason: 'verified loopback local runtime', audit };
  }

  if (record.classification === 'PREVENTIVE_REMOTE') {
    const control = record.providerSidePreventiveControl;
    if (!PREVENTIVE_REMOTE_CONTROLS.includes(control)) {
      audit.checks.push(`unverified/absent provider-side control: ${String(control)}`);
      return deny('UNVERIFIED', 'no enforceable provider-side zero-spend control - fail closed');
    }
    if (record.noPaidFallback !== true || record.quotaState !== 'healthy') {
      audit.checks.push('paid fallback or quota state not verified');
      return deny('UNVERIFIED', 'no-paid-fallback / healthy-quota guarantee missing');
    }
    audit.checks.push(`provider-side control verified: ${control}`);
    return { eligible: true, classification: 'PREVENTIVE_REMOTE', reason: `enforceable provider control: ${control}`, audit };
  }

  audit.checks.push('free-label-only / unverified classification rejected');
  return deny(record.classification || 'UNVERIFIED', 'free-model label or historical cost is not a preventive guarantee');
}

function evaluateAllRoutes({ registry, nowMs, localRuntimeAvailable }) {
  return registry.map((r) => evaluateRouteEligibility({ model: r.model, registry, nowMs, localRuntimeAvailable }));
}

module.exports = {
  evaluateRouteEligibility,
  evaluateAllRoutes,
  isLoopback,
  PREVENTIVE_REMOTE_CONTROLS
};
