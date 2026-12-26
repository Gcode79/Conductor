'use strict';

// Premium backend quality gates (Phase 5).
//
// Placeholder implementations, fabricated responses, disconnected controls and
// mock production behaviour all fail. Every check is counted from a backend
// manifest, so a service that merely starts cannot pass.
//
// Pure: the manifest is never mutated.

const SECTIONS = Object.freeze([
  'architecture', 'api', 'data', 'auth', 'validation',
  'errors', 'transactions', 'logging', 'tests', 'placeholders'
]);

function isCount(v) {
  return Number.isInteger(v) && v >= 0;
}

function check(id, ok, detail) {
  return { id, ok: Boolean(ok), detail: detail || null };
}

function evaluate(manifest = {}) {
  const failures = [];
  const checks = [];
  const add = (c) => { checks.push(c); if (!c.ok) failures.push(c); };

  const missing = SECTIONS.filter((s) => !manifest[s] || typeof manifest[s] !== 'object');
  add(check('BQ-SECTION-MISSING', missing.length === 0, missing.length ? `missing sections: ${missing.join(', ')}` : null));

  const ph = manifest.placeholders || {};
  add(check('BQ-PLACEHOLDER', isCount(ph.count) && ph.count === 0, `${ph.count} placeholder implementations`));
  const fabricated = ph.fabricated === undefined ? 0 : ph.fabricated;
  add(check('BQ-FABRICATED', isCount(fabricated) && fabricated === 0, `${fabricated} fabricated responses`));

  const arch = manifest.architecture || {};
  const layers = Array.isArray(arch.layers) ? arch.layers : [];
  add(check('BQ-ARCH-LAYERS', layers.length >= 2, `layers ${layers.length} < 2`));
  add(check('BQ-ARCH-VIOLATION', isCount(arch.layerViolations) && arch.layerViolations === 0, `${arch.layerViolations} layer violations`));

  const api = manifest.api || {};
  const routes = Array.isArray(api.routes) ? api.routes : [];
  add(check('BQ-API-ROUTES', routes.length > 0, 'no routes declared'));
  add(check('BQ-API-DOCUMENTED', isCount(api.documented) && api.documented >= routes.length, `${api.documented}/${routes.length} routes documented`));
  const noErrorStatus = routes.filter((r) => !Array.isArray(r.statuses) || !r.statuses.some((s) => s >= 400));
  add(check('BQ-API-STATUS', routes.length > 0 && noErrorStatus.length === 0, noErrorStatus.length ? `no error status: ${noErrorStatus.map((r) => r.path).join(', ')}` : 'no routes'));

  const data = manifest.data || {};
  add(check('BQ-DATA-CONSTRAINTS', isCount(data.tables) && isCount(data.constraints) && data.tables > 0 && data.constraints >= data.tables, `${data.constraints} constraints for ${data.tables} tables`));
  add(check('BQ-DATA-MIGRATIONS', isCount(data.migrations) && data.migrations > 0, 'no migrations'));

  const auth = manifest.auth || {};
  add(check('BQ-AUTH-COVERAGE', isCount(auth.totalProtectedRoutes) && auth.totalProtectedRoutes > 0 && auth.authenticatedRoutes >= auth.totalProtectedRoutes, `${auth.authenticatedRoutes}/${auth.totalProtectedRoutes} protected routes authenticated`));
  add(check('BQ-AUTHZ-COVERAGE', isCount(auth.authorizationChecks) && auth.authorizationChecks >= auth.totalProtectedRoutes, `${auth.authorizationChecks} authorization checks for ${auth.totalProtectedRoutes} protected routes`));

  const val = manifest.validation || {};
  add(check('BQ-VALIDATION', isCount(val.inputs) && isCount(val.validated) && val.inputs > 0 && val.validated >= val.inputs, `${val.validated}/${val.inputs} inputs validated`));

  const err = manifest.errors || {};
  add(check('BQ-ERROR-HANDLERS', isCount(err.handlers) && err.handlers > 0, 'no error handlers'));
  add(check('BQ-ERROR-LEAK', err.leakInternalDetails === false, 'internal error details leak to callers'));

  const tx = manifest.transactions || {};
  add(check('BQ-TRANSACTION', isCount(tx.writeOperations) && isCount(tx.transactional) && tx.writeOperations > 0 && tx.transactional >= tx.writeOperations, `${tx.transactional}/${tx.writeOperations} writes transactional`));

  const log = manifest.logging || {};
  add(check('BQ-LOG-EVENTS', isCount(log.events) && log.events > 0, 'no logging events'));
  add(check('BQ-LOG-STRUCTURED', log.structured === true, 'logging is not structured'));
  add(check('BQ-LOG-CORRELATION', log.includesCorrelationId === true, 'logging has no correlation id'));

  const tests = manifest.tests || {};
  add(check('BQ-TEST-INTEGRATION', isCount(tests.integration) && tests.integration > 0, 'no integration tests'));
  add(check('BQ-TEST-E2E', isCount(tests.endToEnd) && tests.endToEnd > 0, 'no end-to-end tests'));

  const passed = checks.filter((x) => x.ok).length;
  return {
    ok: failures.length === 0,
    code: failures.length === 0 ? 'BACKEND_QUALITY_OK' : 'BACKEND_QUALITY_FAILED',
    score: checks.length === 0 ? 0 : Math.round((passed / checks.length) * 10000) / 100,
    checksTotal: checks.length,
    checksPassed: passed,
    checks,
    failures
  };
}

module.exports = { SECTIONS, evaluate };
