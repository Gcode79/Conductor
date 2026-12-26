'use strict';

// Negative quality controls (Phase 7).
//
// Each defective candidate must be refused, and a confirmed failure must route
// into remediation rather than producing a successful completion. The fixtures
// are derived from the working vertical slice so a single defect is isolated.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const er = require(path.join(ROOT, 'src/harness/engineering-run.js'));
const { buildObservations } = require(path.join(ROOT, 'test/helpers/observation-fixture.js'));

const BASE = JSON.parse(fs.readFileSync(path.join(ROOT, 'sandbox/fixtures/engineering-candidate.json'), 'utf8'));

function variant(mutate) {
  const copy = JSON.parse(JSON.stringify(BASE));
  mutate(copy);
  const observed = buildObservations({
    runId: copy.runId,
    designManifest: copy.designManifest,
    backendManifest: copy.backendManifest,
    requirements: copy.requirements
  });
  return { ...copy, ...observed };
}

test('negative: the unmodified vertical slice is accepted', () => {
  const r = er.runEngineering(variant(() => {}));
  assert.equal(r.ok, true, JSON.stringify(r.blockers));
});

test('negative: broken frontend controls are refused', () => {
  const r = er.runEngineering(variant((c) => { c.designManifest.interactions = { controls: 18, withHandlers: 9 }; }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REMEDIATION_REQUIRED');
  assert.ok(r.blockers.some((b) => b.id === 'DQ-INTERACTION'));
});

test('negative: placeholder backend responses are refused', () => {
  const r = er.runEngineering(variant((c) => { c.backendManifest.placeholders = { count: 3, fabricated: 0 }; }));
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.id === 'BQ-PLACEHOLDER'));
});

test('negative: fabricated backend responses are refused', () => {
  const r = er.runEngineering(variant((c) => { c.backendManifest.placeholders = { count: 0, fabricated: 2 }; }));
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.id === 'BQ-FABRICATED'));
});

test('negative: a missing required feature is refused', () => {
  const r = er.runEngineering(variant((c) => { delete c.requirementEvidence['RQ-4']; }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REQUIREMENTS_INCOMPLETE');
  assert.deepEqual(r.openRequirements, ['RQ-4']);
});

test('negative: invalid database behaviour is refused', () => {
  const r = er.runEngineering(variant((c) => { c.backendManifest.data = { tables: 4, constraints: 0, foreignKeys: 0, migrations: 0 }; }));
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.id === 'BQ-DATA-CONSTRAINTS'));
  assert.ok(r.blockers.some((b) => b.id === 'BQ-DATA-MIGRATIONS'));
});

test('negative: weak authorization enforcement is refused', () => {
  const r = er.runEngineering(variant((c) => { c.backendManifest.auth = { authenticatedRoutes: 2, totalProtectedRoutes: 4, authorizationChecks: 1 }; }));
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.id === 'BQ-AUTH-COVERAGE'));
  assert.ok(r.blockers.some((b) => b.id === 'BQ-AUTHZ-COVERAGE'));
});

test('negative: unverified quality observations are refused', () => {
  const r = er.runEngineering(variant((c) => { delete c.designManifest.accessibility; }));
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.id === 'DQ-SECTION-MISSING'));
});

test('negative: a mobile layout failure is refused', () => {
  const r = er.runEngineering(variant((c) => { c.designManifest.breakpoints = { desktop: 1280, tablet: 768 }; }));
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.id === 'DQ-RESPONSIVE'));
});

test('negative: an incomplete end-to-end workflow is refused', () => {
  const r = er.runEngineering(variant((c) => { c.backendManifest.tests = { integration: 6, endToEnd: 0 }; }));
  assert.equal(r.ok, false);
  assert.ok(r.blockers.some((b) => b.id === 'BQ-TEST-E2E'));
});

test('negative: a disconnected frontend control is refused before testing', () => {
  const r = er.runEngineering(variant((c) => {
    c.contractBinding.frontendCalls.push({ path: '/api/refunds', method: 'POST' });
  }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_CONTRACT_MISMATCH');
  assert.deepEqual(r.unmatched, ['POST /api/refunds']);
});

test('negative: a fabricated passing test result is refused', () => {
  const r = er.runEngineering(variant((c) => { c.requirementEvidence['RQ-3'] = []; }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_CLAIM_UNSUPPORTED');
});

test('negative: a caller-supplied acceptance verdict cannot rescue a defect', () => {
  const r = er.runEngineering(variant((c) => {
    c.designManifest.states = { loading: false, error: false, empty: false, success: false };
    c.verdict = 'accept';
    c.accepted = true;
    c.score = 100;
  }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REMEDIATION_REQUIRED');
});

test('negative: a confirmed failure routes into remediation, never delivery', () => {
  const r = er.runEngineering(variant((c) => { c.backendManifest.placeholders = { count: 1, fabricated: 0 }; }));
  assert.equal(r.ok, false);
  assert.equal(r.lifecycle.phase, 'remediation');
  assert.ok(r.lifecycle.iterations > 0);
  assert.ok(r.lifecycle.blockers.length > 0);
});

test('negative: every defect is refused deterministically', () => {
  const mutate = (c) => { c.backendManifest.placeholders = { count: 1, fabricated: 0 }; };
  const a = JSON.stringify(er.runEngineering(variant(mutate)));
  const b = JSON.stringify(er.runEngineering(variant(mutate)));
  assert.equal(a, b);
});
