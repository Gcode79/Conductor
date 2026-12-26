'use strict';

// Offline controls for the task-specific acceptance contract (Phase 6).
//
// Scoring is deterministic: every dimension is computed from counted observations,
// never from a subjective assertion. A critical failure blocks acceptance
// regardless of the aggregate score, and the implementing model cannot accept its
// own work.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ac = require(path.join(ROOT, 'src/harness/acceptance-contract.js'));

function full(over = {}) {
  return {
    visual: { criteriaMet: 10, criteriaTotal: 10 },
    frontend: { criteriaMet: 8, criteriaTotal: 8 },
    backend: { criteriaMet: 8, criteriaTotal: 8 },
    functional: { criteriaMet: 12, criteriaTotal: 12 },
    architecture: { criteriaMet: 6, criteriaTotal: 6 },
    security: { criteriaMet: 6, criteriaTotal: 6 },
    performance: { criteriaMet: 4, criteriaTotal: 4 },
    testing: { criteriaMet: 4, criteriaTotal: 4 },
    accessibility: { criteriaMet: 4, criteriaTotal: 4 },
    ...over
  };
}

test('contract: the nine dimensions carry the published weights and sum to 100', () => {
  const dims = ac.DIMENSIONS;
  assert.equal(dims.length, 9);
  const total = dims.reduce((s, d) => s + d.weight, 0);
  assert.equal(total, 100);
  const byId = Object.fromEntries(dims.map((d) => [d.id, d.weight]));
  assert.deepEqual(byId, {
    visual: 20, frontend: 15, backend: 15, functional: 15,
    architecture: 10, security: 10, performance: 5, testing: 5, accessibility: 5
  });
});

test('contract: a fully satisfied task scores 100 and is accepted', () => {
  const r = ac.score(full());
  assert.equal(r.score, 100);
  assert.equal(r.accepted, true, JSON.stringify(r.blockers));
  assert.equal(r.code, 'ACCEPTANCE_ACCEPTED');
});

test('contract: the premium target is 95', () => {
  assert.equal(ac.PREMIUM_TARGET, 95);
});

test('contract: a score below the premium target is rejected even with no blockers', () => {
  const r = ac.score(full({ visual: { criteriaMet: 7, criteriaTotal: 10 } }));
  assert.ok(r.score < 95, String(r.score));
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_BELOW_TARGET');
});

test('contract: a critical functional failure blocks acceptance at any score', () => {
  const r = ac.score(full(), { criticalFailures: [{ id: 'F-1', dimension: 'functional', detail: 'checkout total wrong' }] });
  assert.equal(r.score, 100);
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_BLOCKED');
  assert.equal(r.blockers.length, 1);
  assert.equal(r.blockers[0].id, 'F-1');
});

test('contract: a critical security failure blocks acceptance at any score', () => {
  const r = ac.score(full(), { criticalFailures: [{ id: 'S-1', dimension: 'security', detail: 'unauthenticated write' }] });
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_BLOCKED');
});

test('contract: a critical requirement failure blocks acceptance at any score', () => {
  const r = ac.score(full(), { criticalFailures: [{ id: 'R-1', dimension: 'functional', detail: 'requirement RQ-3 unimplemented' }] });
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_BLOCKED');
});

test('contract: an unsatisfied dimension scores zero for its weight, not a partial guess', () => {
  const r = ac.score(full({ backend: { criteriaMet: 0, criteriaTotal: 8 } }));
  assert.equal(r.score, 85);
  assert.equal(r.dimensions.backend.score, 0);
  assert.equal(r.dimensions.backend.weighted, 0);
});

test('contract: a half-satisfied dimension scores proportionally', () => {
  const r = ac.score(full({ visual: { criteriaMet: 5, criteriaTotal: 10 } }));
  assert.equal(r.dimensions.visual.score, 50);
  assert.equal(r.dimensions.visual.weighted, 10);
  assert.equal(r.score, 90);
});

test('contract: a dimension with no declared criteria is unmeasured, not assumed perfect', () => {
  const r = ac.score(full({ accessibility: { criteriaMet: 0, criteriaTotal: 0 } }));
  assert.equal(r.dimensions.accessibility.measured, false);
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_UNMEASURED');
});

test('contract: a missing dimension is unmeasured rather than silently skipped', () => {
  const input = full();
  delete input.performance;
  const r = ac.score(input);
  assert.equal(r.dimensions.performance.measured, false);
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_UNMEASURED');
});

test('contract: criteriaMet above criteriaTotal is refused as malformed input', () => {
  const r = ac.score(full({ frontend: { criteriaMet: 9, criteriaTotal: 8 } }));
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_INPUT_INVALID');
});

test('contract: a negative count is refused as malformed input', () => {
  const r = ac.score(full({ testing: { criteriaMet: -1, criteriaTotal: 4 } }));
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_INPUT_INVALID');
});

test('contract: the implementing model cannot accept its own work', () => {
  const r = ac.score(full(), {
    producerIdentityHash: 'a'.repeat(64),
    reviewerIdentityHash: 'a'.repeat(64),
    reviewerRole: 'Reviewer'
  });
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_SELF_REVIEW');
});

test('contract: a reviewer without Reviewer authority cannot accept', () => {
  const r = ac.score(full(), {
    producerIdentityHash: 'a'.repeat(64),
    reviewerIdentityHash: 'b'.repeat(64),
    reviewerRole: 'Builder'
  });
  assert.equal(r.accepted, false);
  assert.equal(r.code, 'ACCEPTANCE_REVIEWER_UNAUTHORIZED');
});

test('contract: an independent Reviewer accepts a qualifying task', () => {
  const r = ac.score(full(), {
    producerIdentityHash: 'a'.repeat(64),
    reviewerIdentityHash: 'b'.repeat(64),
    reviewerRole: 'Reviewer'
  });
  assert.equal(r.accepted, true, JSON.stringify(r.blockers));
  assert.equal(r.code, 'ACCEPTANCE_ACCEPTED');
});

test('contract: scoring is deterministic across repeated evaluation', () => {
  const once = JSON.stringify(ac.score(full()));
  const twice = JSON.stringify(ac.score(full()));
  assert.equal(once, twice);
});

test('contract: the contract is created before implementation and is immutable', () => {
  const c = ac.createContract({ taskId: 'T-1', requirements: ['RQ-1', 'RQ-2'] });
  assert.equal(c.taskId, 'T-1');
  assert.equal(c.dimensions.length, 9);
  assert.equal(c.target, 95);
  assert.ok(Object.isFrozen(c));
  assert.throws(() => { c.target = 50; }, TypeError);
});

test('contract: a contract without requirements is refused', () => {
  const c = ac.createContract({ taskId: 'T-1', requirements: [] });
  assert.equal(c.ok, false);
  assert.equal(c.code, 'CONTRACT_NO_REQUIREMENTS');
});
