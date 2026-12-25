'use strict';

// Authorization context resolution.
//
// The eligibility gate accepts an injected clock (`nowMs`) and an injected
// trusted-source list (`trustedSources`) so tests can be deterministic. Those
// same parameters are a production hazard: a caller that supplies
// `trustedSources: ['test-synthetic-fixture']` would authorise a synthetic route
// in production.
//
// This module makes the boundary explicit and fail-closed:
//   - production (the default) REJECTS any injected clock or trust override;
//   - test mode requires BOTH an explicit `testMode` flag AND the
//     CONDUCTOR_TEST_MODE=1 environment opt-in;
//   - test mode can never widen trust beyond the caller's explicit list, and the
//     resolved context is frozen so it cannot be mutated after resolution.

const { TRUSTED_PROVENANCE_SOURCES } = require('./route-eligibility');

const TEST_ENV_FLAG = 'CONDUCTOR_TEST_MODE';

function deny(reason) {
  return { ok: false, mode: 'denied', reason };
}

function resolveAuthorizationContext({ testMode = false, nowMs, trustedSources, env = process.env } = {}) {
  const injectedClock = nowMs !== undefined;
  const injectedTrust = trustedSources !== undefined;

  if (!testMode) {
    if (injectedClock || injectedTrust) {
      return deny('production authorization rejects injected clock or trusted-source overrides - fail closed');
    }
    return Object.freeze({
      ok: true,
      mode: 'production',
      nowMs: Date.now(),
      trustedSources: TRUSTED_PROVENANCE_SOURCES
    });
  }

  if (env[TEST_ENV_FLAG] !== '1') {
    return deny(`test mode requires ${TEST_ENV_FLAG}=1 - fail closed`);
  }
  if (!injectedClock) {
    return deny('test mode requires an explicit deterministic clock (nowMs)');
  }
  if (!Number.isFinite(nowMs)) {
    return deny('test mode nowMs must be a finite epoch millisecond value');
  }
  if (!Array.isArray(trustedSources) || trustedSources.length === 0) {
    return deny('test mode requires an explicit non-empty trustedSources list');
  }
  for (const s of trustedSources) {
    if (typeof s !== 'string' || s.length === 0) return deny('test mode trustedSources entries must be non-empty strings');
  }
  return Object.freeze({
    ok: true,
    mode: 'test',
    nowMs,
    trustedSources: Object.freeze([...trustedSources])
  });
}

module.exports = { resolveAuthorizationContext, TEST_ENV_FLAG };
