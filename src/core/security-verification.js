'use strict';

// Extensible security-verification provider interface.
//
// Daybreak Defense Factory is evaluated as an OPTIONAL independent provider. Its
// cloud access check returned denied access and an ineligible workspace, and its
// local capability, while reported enabled, has not been operationally verified.
// It is therefore registered as unavailable and is never a mandatory dependency:
// the local ECC and policy mechanisms remain the default verification path.
//
// No scan is initiated, no source is uploaded, no software is installed and no
// paid service is enabled here. A provider can only contribute findings once
// access, authorization, compatibility and zero-cost eligibility are established
// and recorded.

const PROVIDER_STATES = Object.freeze(['available', 'unavailable', 'unverified']);

const DEFAULT_PROVIDERS = Object.freeze({
  'local-policy': Object.freeze({
    id: 'local-policy',
    name: 'Local policy and ECC verification',
    kind: 'local',
    state: 'available',
    costUsd: 0,
    requiresNetwork: false,
    reason: null
  }),
  daybreak: Object.freeze({
    id: 'daybreak',
    name: 'Daybreak Defense Factory',
    kind: 'external',
    state: 'unavailable',
    costUsd: 0,
    requiresNetwork: true,
    reason: 'cloud access denied and workspace ineligible; local capability reported enabled but not operationally verified'
  })
});

function registry(overrides) {
  const base = {};
  for (const [id, p] of Object.entries(DEFAULT_PROVIDERS)) base[id] = { ...p };
  for (const [id, p] of Object.entries(overrides || {})) base[id] = { ...(base[id] || {}), ...p, id };
  return base;
}

function listProviders(overrides) {
  return Object.values(registry(overrides)).sort((a, b) => (a.id < b.id ? -1 : 1));
}

function availableProviders(overrides) {
  return listProviders(overrides).filter((p) => p.state === 'available');
}

function registerProvider({ overrides, id, name, kind, state, costUsd, requiresNetwork, reason } = {}) {
  if (typeof id !== 'string' || id.length === 0) return { ok: false, code: 'PROVIDER_ID_REQUIRED' };
  if (!PROVIDER_STATES.includes(state)) return { ok: false, code: 'PROVIDER_STATE_INVALID', detail: String(state) };
  if (costUsd !== 0) return { ok: false, code: 'PROVIDER_NOT_ZERO_COST', detail: String(costUsd) };
  const next = { ...(overrides || {}) };
  next[id] = { id, name: name || id, kind: kind || 'external', state, costUsd: 0, requiresNetwork: requiresNetwork === true, reason: reason || null };
  return { ok: true, code: 'PROVIDER_REGISTERED', overrides: next, provider: next[id] };
}

// Consume genuine findings from an available provider. An unavailable provider is
// refused rather than silently skipped, so a caller cannot claim coverage it did
// not obtain.
function verify({ overrides, providerId, findings } = {}) {
  const reg = registry(overrides);
  const provider = reg[providerId];
  if (!provider) return { ok: false, code: 'PROVIDER_UNKNOWN', detail: String(providerId) };
  if (provider.state !== 'available') {
    return { ok: false, code: 'PROVIDER_UNAVAILABLE', detail: provider.reason || provider.state, providerId };
  }
  const list = Array.isArray(findings) ? findings : [];
  const malformed = list.filter((f) => !f || typeof f.location !== 'string' || typeof f.severity !== 'string');
  if (malformed.length > 0) {
    return { ok: false, code: 'FINDINGS_MALFORMED', detail: `${malformed.length} finding(s) lack location or severity`, providerId };
  }
  return {
    ok: true,
    code: 'FINDINGS_ACCEPTED',
    detail: null,
    providerId,
    findings: list.map((f) => ({ location: f.location, severity: f.severity, rule: f.rule || null })),
    blocking: list.filter((f) => ['critical', 'high'].includes(f.severity)).length
  };
}

// The default verification path never depends on an external provider.
function verifyWithLocal({ findings } = {}) {
  return verify({ providerId: 'local-policy', findings });
}

module.exports = {
  PROVIDER_STATES,
  DEFAULT_PROVIDERS,
  registry,
  listProviders,
  availableProviders,
  registerProvider,
  verify,
  verifyWithLocal
};
