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

// Production accepts ONLY these provenance sources. A synthetic test fixture, a
// free-model label or an ad-hoc string is never a trusted production source.
// Tests inject their own explicit allowlist instead of widening this one.
const TRUSTED_PROVENANCE_SOURCES = Object.freeze([
  'local-route:127.0.0.1',
  'omniroute-cost-ledger',
  'omniroute-audit',
  'financial-incident',
  'evidence/zero-cost-models.json'
]);

const LOOPBACK = /^(https?:\/\/)?(127\.(0|1)\.\d+\.\d+|localhost|\[::1\])(:\d+)?(\/.*)?$/i;

// Loopback alone does not prove local inference: a gateway on 127.0.0.1 can
// forward to billable remote providers, and Ollama ':cloud' tags run remotely.
const LOCAL_MODEL = /^ollama-local\/(?!.*[:-]cloud$)/i;
const OLLAMA_PORT = /^(https?:\/\/)?[^/]+:11434(\/.*)?$/i;

function isLoopback(url) {
  return typeof url === 'string' && LOOPBACK.test(url.trim());
}

function freshProvenance(prov, nowMs, trustedSources) {
  return checkProvenance(prov, nowMs, trustedSources).ok;
}

// Explicit, ordered provenance validation. Each failure carries its own
// classification so a caller can distinguish an expired record from a
// future-dated one, a fabricated source from an unverified one.
function checkProvenance(prov, nowMs, trustedSources) {
  if (!prov || typeof prov !== 'object') {
    return { ok: false, classification: 'UNVERIFIED', reason: 'provenance record missing' };
  }
  if (typeof prov.source !== 'string' || prov.source.length === 0) {
    return { ok: false, classification: 'UNVERIFIED', reason: 'provenance source missing' };
  }
  if (!Array.isArray(trustedSources) || !trustedSources.includes(prov.source)) {
    return { ok: false, classification: 'UNTRUSTED_SOURCE', reason: `provenance source "${prov.source}" is not an explicitly trusted source` };
  }
  const t = Date.parse(prov.verifiedAt);
  if (!Number.isFinite(t)) {
    return { ok: false, classification: 'UNVERIFIED', reason: 'provenance verifiedAt is not a valid timestamp' };
  }
  if (!Number.isFinite(prov.maxAgeMs) || prov.maxAgeMs <= 0) {
    return { ok: false, classification: 'UNVERIFIED', reason: 'provenance maxAgeMs missing or invalid' };
  }
  const age = nowMs - t;
  if (age < 0) {
    return { ok: false, classification: 'FUTURE_DATED', reason: `provenance verifiedAt is ${Math.round(-age / 1000)}s in the future` };
  }
  if (age > prov.maxAgeMs) {
    return { ok: false, classification: 'EXPIRED', reason: `provenance expired: age ${Math.round(age / 1000)}s exceeds maxAgeMs ${Math.round(prov.maxAgeMs / 1000)}s` };
  }
  return { ok: true, classification: 'FRESH', reason: 'provenance fresh and trusted' };
}

function evaluateRouteEligibility({ model, registry = [], nowMs = Date.now(), localRuntimeAvailable = () => false, trustedSources = TRUSTED_PROVENANCE_SOURCES }) {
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
  const prov = checkProvenance(record.provenance, nowMs, trustedSources);
  if (!prov.ok) {
    audit.checks.push(`provenance rejected: ${prov.classification}`);
    return deny(prov.classification, `${prov.reason} - fail closed`);
  }
  audit.checks.push('provenance fresh and trusted');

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

function evaluateAllRoutes({ registry, nowMs, localRuntimeAvailable, trustedSources }) {
  return registry.map((r) => evaluateRouteEligibility({ model: r.model, registry, nowMs, localRuntimeAvailable, trustedSources }));
}

module.exports = {
  evaluateRouteEligibility,
  evaluateAllRoutes,
  isLoopback,
  checkProvenance,
  freshProvenance,
  PREVENTIVE_REMOTE_CONTROLS,
  TRUSTED_PROVENANCE_SOURCES
};
