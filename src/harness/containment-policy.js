'use strict';

// Fail-closed containment selection.
//
// An optional launcher must never silently degrade to unrestricted execution.
// In production, a missing or unusable containment configuration is a hard
// error; only an explicit non-production mode may fall back to plain spawn, and
// even then the fallback is recorded so it cannot pass unnoticed.

const PRODUCTION_MODES = new Set(['production', 'prod']);

function resolveContainment({ mode, containment, testMode } = {}) {
  const isProduction = PRODUCTION_MODES.has(String(mode || '').toLowerCase());
  const hasContainment = containment && typeof containment === 'object' && containment.enabled === true;

  if (isProduction) {
    if (!hasContainment) {
      return { ok: false, code: 'CONTAINMENT_REQUIRED', contained: false, fallback: false };
    }
    if (containment.verified !== true) {
      return { ok: false, code: 'CONTAINMENT_UNVERIFIED', contained: false, fallback: false };
    }
    return { ok: true, code: 'CONTAINED', contained: true, fallback: false };
  }

  if (hasContainment) {
    return { ok: true, code: 'CONTAINED', contained: true, fallback: false };
  }
  if (testMode === true) {
    return { ok: true, code: 'UNCONTAINED_TEST', contained: false, fallback: true };
  }
  return { ok: false, code: 'CONTAINMENT_REQUIRED', contained: false, fallback: false };
}

module.exports = { PRODUCTION_MODES, resolveContainment };
