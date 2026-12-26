'use strict';

// Offline controls for premium backend quality (Phase 5).
//
// Placeholder implementations, fabricated responses, disconnected controls and
// mock production behaviour all fail. Every check is counted from a backend
// manifest, so a service that merely starts cannot pass.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const bq = require(path.join(ROOT, 'src/harness/backend-quality.js'));

function manifest(over = {}) {
  return {
    architecture: { layers: ['http', 'service', 'repository'], layerViolations: 0 },
    api: {
      routes: [
        { method: 'POST', path: '/api/bookings', statuses: [201, 400, 401, 409] },
        { method: 'GET', path: '/api/bookings/:id', statuses: [200, 404] }
      ],
      documented: 2
    },
    data: { tables: 3, constraints: 6, foreignKeys: 2, migrations: 2 },
    auth: { authenticatedRoutes: 2, totalProtectedRoutes: 2, authorizationChecks: 2 },
    validation: { inputs: 5, validated: 5 },
    errors: { handlers: 3, leakInternalDetails: false },
    transactions: { writeOperations: 2, transactional: 2 },
    logging: { events: 6, structured: true, includesCorrelationId: true },
    tests: { integration: 4, endToEnd: 2 },
    placeholders: { count: 0 },
    ...over
  };
}

test('backend: a complete manifest passes every check', () => {
  const r = bq.evaluate(manifest());
  assert.equal(r.ok, true, JSON.stringify(r.failures));
  assert.equal(r.code, 'BACKEND_QUALITY_OK');
});

test('backend: a placeholder implementation fails', () => {
  const r = bq.evaluate(manifest({ placeholders: { count: 2 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-PLACEHOLDER'));
});

test('backend: a fabricated response fails', () => {
  const r = bq.evaluate(manifest({ placeholders: { count: 0, fabricated: 1 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-FABRICATED'));
});

test('backend: a layer violation fails architecture', () => {
  const r = bq.evaluate(manifest({ architecture: { layers: ['http', 'service', 'repository'], layerViolations: 2 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-ARCH-VIOLATION'));
});

test('backend: an undocumented route fails the API contract', () => {
  const r = bq.evaluate(manifest({ api: { ...manifest().api, documented: 1 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-API-DOCUMENTED'));
});

test('backend: a route without an error status fails the API contract', () => {
  const r = bq.evaluate(manifest({
    api: { routes: [{ method: 'POST', path: '/api/bookings', statuses: [201] }], documented: 1 }
  }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-API-STATUS'));
});

test('backend: a table without constraints fails data integrity', () => {
  const r = bq.evaluate(manifest({ data: { tables: 3, constraints: 0, foreignKeys: 2, migrations: 2 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-DATA-CONSTRAINTS'));
});

test('backend: missing migrations fail data integrity', () => {
  const r = bq.evaluate(manifest({ data: { tables: 3, constraints: 6, foreignKeys: 2, migrations: 0 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-DATA-MIGRATIONS'));
});

test('backend: an unauthenticated protected route fails authorization', () => {
  const r = bq.evaluate(manifest({ auth: { authenticatedRoutes: 1, totalProtectedRoutes: 2, authorizationChecks: 2 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-AUTH-COVERAGE'));
});

test('backend: a protected route without an authorization check fails', () => {
  const r = bq.evaluate(manifest({ auth: { authenticatedRoutes: 2, totalProtectedRoutes: 2, authorizationChecks: 1 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-AUTHZ-COVERAGE'));
});

test('backend: an unvalidated input fails validation', () => {
  const r = bq.evaluate(manifest({ validation: { inputs: 5, validated: 4 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-VALIDATION'));
});

test('backend: leaking internal error details fails error handling', () => {
  const r = bq.evaluate(manifest({ errors: { handlers: 3, leakInternalDetails: true } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-ERROR-LEAK'));
});

test('backend: a non-transactional write fails transaction integrity', () => {
  const r = bq.evaluate(manifest({ transactions: { writeOperations: 2, transactional: 1 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-TRANSACTION'));
});

test('backend: unstructured logging fails observability', () => {
  const r = bq.evaluate(manifest({ logging: { events: 6, structured: false, includesCorrelationId: true } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-LOG-STRUCTURED'));
});

test('backend: logging without a correlation id fails observability', () => {
  const r = bq.evaluate(manifest({ logging: { events: 6, structured: true, includesCorrelationId: false } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-LOG-CORRELATION'));
});

test('backend: absent end-to-end tests fail testing', () => {
  const r = bq.evaluate(manifest({ tests: { integration: 4, endToEnd: 0 } }));
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-TEST-E2E'));
});

test('backend: a missing section is reported rather than assumed present', () => {
  const m = manifest();
  delete m.transactions;
  const r = bq.evaluate(m);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.id === 'BQ-SECTION-MISSING'));
});

test('backend: the score reflects counted checks and is deterministic', () => {
  const a = bq.evaluate(manifest());
  const b = bq.evaluate(manifest());
  assert.equal(a.score, b.score);
  assert.equal(a.score, 100);
  const partial = bq.evaluate(manifest({ placeholders: { count: 1 } }));
  assert.ok(partial.score < 100);
  assert.equal(partial.checksTotal, a.checksTotal);
});

test('backend: evaluation is pure and does not mutate the manifest', () => {
  const m = manifest();
  const before = JSON.stringify(m);
  bq.evaluate(m);
  assert.equal(JSON.stringify(m), before);
});
