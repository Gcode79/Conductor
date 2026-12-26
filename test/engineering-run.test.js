'use strict';

// Offline controls for the integrated engineering run (Phase 5).
//
// The integration wires the existing runtime, lifecycle, quality gates and
// acceptance contract into one execution path. Transitions are driven by actual
// gate results, never by a caller asserting success.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const er = require(path.join(ROOT, 'src/harness/engineering-run.js'));
const { buildObservations } = require(path.join(ROOT, 'test/helpers/observation-fixture.js'));

function designManifest(over = {}) {
  return {
    typography: { sizesPx: [12, 14, 16, 20, 24, 32, 48], families: ['Inter'], lineHeights: [1.5, 1.25] },
    spacing: { valuesPx: [4, 8, 12, 16, 24, 32, 48, 64], basePx: 4 },
    color: { tokens: ['--bg', '--surface', '--text', '--muted', '--accent', '--danger'], contrast: [{ pair: 'text/bg', ratio: 12.6 }, { pair: 'muted/bg', ratio: 5.1 }] },
    components: { total: 12, variants: 4, sharedPrimitives: 6 },
    breakpoints: { desktop: 1280, tablet: 768, mobile: 375 },
    accessibility: { images: 8, imagesWithAlt: 8, inputs: 6, inputsLabelled: 6, landmarks: 3, focusVisible: true },
    states: { loading: true, error: true, empty: true, success: true },
    navigation: { routes: ['/', '/bookings'], reachable: ['/', '/bookings'] },
    interactions: { controls: 14, withHandlers: 14 },
    ...over
  };
}

function backendManifest(over = {}) {
  return {
    architecture: { layers: ['http', 'service', 'repository'], layerViolations: 0 },
    api: { routes: [{ method: 'POST', path: '/api/bookings', statuses: [201, 400, 401] }, { method: 'GET', path: '/api/bookings', statuses: [200, 400] }], documented: 2 },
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

function base(over = {}) {
  const core = {
    runId: 'run-1',
    text: 'build a premium booking application',
    requirements: ['RQ-1', 'RQ-2'],
    designManifest: designManifest(),
    backendManifest: backendManifest(),
    contractBinding: {
      frontendCalls: [{ path: '/api/bookings', method: 'POST' }, { path: '/api/bookings', method: 'GET' }],
      backendRoutes: [{ path: '/api/bookings', method: 'POST' }, { path: '/api/bookings', method: 'GET' }]
    },
    requirementEvidence: { 'RQ-1': ['ev-1'], 'RQ-2': ['ev-2'] },
    ...over
  };
  const observed = buildObservations({
    runId: core.runId,
    designManifest: core.designManifest,
    backendManifest: core.backendManifest,
    requirements: core.requirements,
    producerIdentityHash: core.producerIdentityHash,
    reviewerIdentityHash: core.reviewerIdentityHash
  });
  return { ...core, ...observed };
}

test('integration: a complete candidate reaches delivery and is accepted', () => {
  const r = er.runEngineering(base());
  assert.equal(r.ok, true, JSON.stringify(r.blockers));
  assert.equal(r.code, 'ENGINEERING_ACCEPTED');
  assert.equal(r.lifecycle.phase, 'delivery');
  assert.equal(r.acceptance.accepted, true);
});

test('integration: the lifecycle advances through every phase on real gate results', () => {
  const r = er.runEngineering(base());
  const visited = [r.lifecycle.history[0].from, ...r.lifecycle.history.map((h) => h.to)];
  assert.deepEqual(visited, er.PHASES);
});

test('integration: a design defect blocks delivery and routes into remediation', () => {
  const r = er.runEngineering(base({ designManifest: designManifest({ states: { loading: false, error: true, empty: true, success: true } }) }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REMEDIATION_REQUIRED');
  assert.ok(r.blockers.some((b) => b.id === 'DQ-STATE-LOADING'));
  assert.notEqual(r.lifecycle.phase, 'delivery');
});

test('integration: a placeholder backend blocks delivery', () => {
  const r = er.runEngineering(base({ backendManifest: backendManifest({ placeholders: { count: 2 } }) }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REMEDIATION_REQUIRED');
  assert.ok(r.blockers.some((b) => b.id === 'BQ-PLACEHOLDER'));
});

test('integration: a disconnected frontend control blocks before functional testing', () => {
  const r = er.runEngineering(base({
    contractBinding: {
      frontendCalls: [{ path: '/api/bookings', method: 'DELETE' }],
      backendRoutes: [{ path: '/api/bookings', method: 'POST' }]
    }
  }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_CONTRACT_MISMATCH');
  assert.deepEqual(r.unmatched, ['DELETE /api/bookings']);
});

test('integration: an unsatisfied requirement blocks acceptance even with perfect gates', () => {
  const r = er.runEngineering(base({ requirementEvidence: { 'RQ-1': ['ev-1'] } }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REQUIREMENTS_INCOMPLETE');
  assert.deepEqual(r.openRequirements, ['RQ-2']);
});

test('integration: a requirement satisfied without evidence is refused', () => {
  const r = er.runEngineering(base({ requirementEvidence: { 'RQ-1': [], 'RQ-2': ['ev-2'] } }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_CLAIM_UNSUPPORTED');
});

test('integration: the producer cannot accept its own work', () => {
  const r = er.runEngineering(base({
    requirementEvidence: { 'RQ-1': ['ev-1'], 'RQ-2': ['ev-2'] },
    producerIdentityHash: 'a'.repeat(64),
    reviewerIdentityHash: 'a'.repeat(64)
  }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REVIEW_UNVERIFIED');
  assert.equal(r.detail, 'REVIEW_SELF_ATTESTED');
});

test('integration: an independent reviewer accepts a qualifying candidate', () => {
  const r = er.runEngineering(base({
    requirementEvidence: { 'RQ-1': ['ev-1'], 'RQ-2': ['ev-2'] },
    producerIdentityHash: 'a'.repeat(64),
    reviewerIdentityHash: 'b'.repeat(64)
  }));
  assert.equal(r.ok, true, JSON.stringify(r.blockers));
  assert.equal(r.code, 'ENGINEERING_ACCEPTED');
});

test('integration: a caller cannot assert success by passing a verdict', () => {
  const r = er.runEngineering(base({ verdict: 'accept', accepted: true, score: 100 }));
  assert.equal(r.acceptance.accepted, true);
  assert.equal(r.acceptance.score, 100);
  const bad = er.runEngineering(base({ verdict: 'accept', designManifest: designManifest({ interactions: { controls: 14, withHandlers: 3 } }) }));
  assert.equal(bad.ok, false, 'a caller-supplied verdict must not override a failing gate');
});

test('integration: corrective iterations are bounded and then escalate', () => {
  const r = er.runEngineering(base({
    designManifest: designManifest({ states: { loading: false, error: true, empty: true, success: true } }),
    maxCorrections: 2
  }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REMEDIATION_REQUIRED');
  assert.equal(r.lifecycle.iterations, 2);
  assert.ok(r.lifecycle.blockers.length > 0);
});

test('integration: state is serializable and restorable mid-run', () => {
  const r = er.runEngineering(base());
  const text = er.serializeRun(r);
  const restored = er.deserializeRun(text);
  assert.equal(restored.ok, true, restored.code);
  assert.equal(restored.state.lifecycle.phase, 'delivery');
});

test('integration: a corrupted persisted run is refused', () => {
  assert.equal(er.deserializeRun('{').ok, false);
});

test('integration: the run is deterministic across repeated execution', () => {
  const a = JSON.stringify(er.runEngineering(base()));
  const b = JSON.stringify(er.runEngineering(base()));
  assert.equal(a, b);
});

test('integration: the run never mutates its inputs', () => {
  const input = base();
  const before = JSON.stringify(input);
  er.runEngineering(input);
  assert.equal(JSON.stringify(input), before);
});
