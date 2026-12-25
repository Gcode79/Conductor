'use strict';

// Effective-model-route policy for Conductor qualification.
//
// Kilo resolves more models than the primary one: small (titling), subagent,
// memory, compaction and per-agent overrides. A free primary model alone does
// not make a route financially safe, because any of those auxiliary slots can
// point at a billable model and Kilo will fall back to the primary only when the
// small model is unavailable. This module therefore validates EVERY effective
// slot, not just the primary, and fails closed on anything not explicitly
// allowed.

const SLOTS = ['model', 'small_model', 'subagent_model', 'memory_model', 'compaction.model'];

function readSlot(config, slot) {
  if (slot === 'compaction.model') {
    const c = config && config.compaction;
    return c && typeof c === 'object' ? c.model : undefined;
  }
  return config ? config[slot] : undefined;
}

function collectAgentModels(config) {
  const agents = (config && config.agents) || {};
  const out = [];
  for (const [name, def] of Object.entries(agents)) {
    if (def && typeof def === 'object' && typeof def.model === 'string') {
      out.push({ slot: `agents.${name}.model`, model: def.model });
    }
  }
  return out;
}

// allowed: Set/array of model ids permitted for qualification.
// Returns { ok, slots, violations } — ok is true only when every slot resolves
// to an allowed model and no slot is missing.
function validateEffectiveRoutes(config, allowed) {
  const allow = new Set(allowed || []);
  const slots = [];
  const violations = [];

  for (const slot of SLOTS) {
    const model = readSlot(config, slot);
    if (typeof model !== 'string' || model.length === 0) {
      slots.push({ slot, model: null, allowed: false });
      violations.push({ slot, model: null, code: 'MISSING_MODEL' });
      continue;
    }
    const ok = allow.has(model);
    slots.push({ slot, model, allowed: ok });
    if (!ok) violations.push({ slot, model, code: 'ROUTE_NOT_ALLOWED' });
  }

  for (const { slot, model } of collectAgentModels(config)) {
    const ok = allow.has(model);
    slots.push({ slot, model, allowed: ok });
    if (!ok) violations.push({ slot, model, code: 'ROUTE_NOT_ALLOWED' });
  }

  return { ok: violations.length === 0, slots, violations };
}

// A provider allowlist is checked separately because enabling a provider that
// hosts billable models widens the fallback surface even when every slot is
// free.
function validateProviderScope(config, allowedProviders) {
  const allow = new Set(allowedProviders || []);
  const enabled = Array.isArray(config && config.enabled_providers) ? config.enabled_providers : null;
  if (!enabled) {
    return { ok: false, code: 'PROVIDER_SCOPE_UNBOUNDED', enabled: null };
  }
  const extra = enabled.filter((p) => !allow.has(p));
  if (extra.length) return { ok: false, code: 'PROVIDER_NOT_ALLOWED', enabled, extra };
  return { ok: true, enabled };
}

module.exports = { SLOTS, readSlot, collectAgentModels, validateEffectiveRoutes, validateProviderScope };
