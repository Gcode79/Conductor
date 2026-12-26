'use strict';

// Offline controls for the autonomous engineering lifecycle (Phase 3).
//
// The lifecycle persists state, tracks requirements against implementation,
// detects incomplete work, recovers from ordinary tool errors, bounds corrective
// iterations and escalates genuine blockers instead of looping. It never claims
// completion without evidence.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const lc = require(path.join(ROOT, 'src/harness/engineering-lifecycle.js'));

function start(over = {}) {
  return lc.createLifecycle({
    taskId: 'T-1',
    intent: 'build a premium booking application',
    requirements: ['RQ-1', 'RQ-2', 'RQ-3'],
    ...over
  });
}

test('lifecycle: the phase order covers the full engineering lifecycle', () => {
  assert.deepEqual(lc.PHASES, [
    'intent', 'requirements', 'planning', 'architecture', 'design',
    'frontend', 'backend', 'data', 'functional-testing', 'visual-validation',
    'security-review', 'independent-review', 'remediation', 'delivery'
  ]);
});

test('lifecycle: a new lifecycle starts at intent with every requirement open', () => {
  const s = start();
  assert.equal(s.ok, true, s.code);
  assert.equal(s.state.phase, 'intent');
  assert.equal(s.state.requirements.length, 3);
  for (const r of s.state.requirements) assert.equal(r.status, 'OPEN');
  assert.equal(s.state.iterations, 0);
  assert.deepEqual(s.state.blockers, []);
});

test('lifecycle: a lifecycle without requirements is refused', () => {
  const s = lc.createLifecycle({ taskId: 'T-1', intent: 'x', requirements: [] });
  assert.equal(s.ok, false);
  assert.equal(s.code, 'LIFECYCLE_NO_REQUIREMENTS');
});

test('lifecycle: phases advance in order and cannot skip ahead', () => {
  let s = start().state;
  const skipped = lc.advance(s, { to: 'frontend' });
  assert.equal(skipped.ok, false);
  assert.equal(skipped.code, 'LIFECYCLE_PHASE_SKIP');
  const ok = lc.advance(s, { to: 'requirements' });
  assert.equal(ok.ok, true, ok.code);
  assert.equal(ok.state.phase, 'requirements');
});

test('lifecycle: advancing records history so state is auditable', () => {
  let s = start().state;
  s = lc.advance(s, { to: 'requirements' }).state;
  s = lc.advance(s, { to: 'planning' }).state;
  assert.equal(s.history.length, 2);
  assert.equal(s.history[0].from, 'intent');
  assert.equal(s.history[0].to, 'requirements');
});

test('lifecycle: a requirement is satisfied only with evidence ids', () => {
  let s = start().state;
  const noEvidence = lc.recordRequirement(s, { id: 'RQ-1', status: 'SATISFIED', evidenceIds: [] });
  assert.equal(noEvidence.ok, false);
  assert.equal(noEvidence.code, 'LIFECYCLE_CLAIM_UNSUPPORTED');
  const ok = lc.recordRequirement(s, { id: 'RQ-1', status: 'SATISFIED', evidenceIds: ['ev-1'] });
  assert.equal(ok.ok, true, ok.code);
  assert.equal(ok.state.requirements.find((r) => r.id === 'RQ-1').status, 'SATISFIED');
});

test('lifecycle: an unknown requirement id is refused', () => {
  const s = start().state;
  const r = lc.recordRequirement(s, { id: 'RQ-9', status: 'SATISFIED', evidenceIds: ['ev-1'] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'LIFECYCLE_UNKNOWN_REQUIREMENT');
});

test('lifecycle: incomplete work is detected from open requirements', () => {
  let s = start().state;
  s = lc.recordRequirement(s, { id: 'RQ-1', status: 'SATISFIED', evidenceIds: ['ev-1'] }).state;
  const gaps = lc.detectIncomplete(s);
  assert.equal(gaps.complete, false);
  assert.deepEqual(gaps.openRequirements, ['RQ-2', 'RQ-3']);
});

test('lifecycle: completion cannot be claimed while a phase is unvisited', () => {
  let s = start().state;
  for (const id of ['RQ-1', 'RQ-2', 'RQ-3']) {
    s = lc.recordRequirement(s, { id, status: 'SATISFIED', evidenceIds: [`ev-${id}`] }).state;
  }
  const claim = lc.canClaimCompletion(s);
  assert.equal(claim.ok, false);
  assert.equal(claim.code, 'LIFECYCLE_PHASES_INCOMPLETE');
  assert.ok(claim.missingPhases.includes('delivery'));
});

test('lifecycle: completion is claimable only when requirements and phases are satisfied', () => {
  let s = start().state;
  for (const id of ['RQ-1', 'RQ-2', 'RQ-3']) {
    s = lc.recordRequirement(s, { id, status: 'SATISFIED', evidenceIds: [`ev-${id}`] }).state;
  }
  for (const p of lc.PHASES.slice(1)) s = lc.advance(s, { to: p }).state;
  const claim = lc.canClaimCompletion(s);
  assert.equal(claim.ok, true, claim.code);
  assert.equal(claim.code, 'LIFECYCLE_COMPLETE');
});

test('lifecycle: an ordinary tool error is recovered without escalation', () => {
  const s = start().state;
  const r = lc.recordError(s, { phase: 'frontend', code: 'ETIMEDOUT', ordinary: true });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'LIFECYCLE_RECOVERED');
  assert.equal(r.state.blockers.length, 0);
  assert.equal(r.state.recoveryAttempts, 1);
});

test('lifecycle: recovery attempts are bounded', () => {
  let s = start().state;
  for (let i = 0; i < 3; i += 1) s = lc.recordError(s, { phase: 'frontend', code: 'ETIMEDOUT', ordinary: true }).state;
  const over = lc.recordError(s, { phase: 'frontend', code: 'ETIMEDOUT', ordinary: true });
  assert.equal(over.ok, false);
  assert.equal(over.code, 'LIFECYCLE_RECOVERY_EXHAUSTED');
  assert.equal(over.state.blockers.length, 1);
});

test('lifecycle: a non-ordinary error escalates immediately', () => {
  const s = start().state;
  const r = lc.recordError(s, { phase: 'backend', code: 'SCHEMA_CONFLICT', ordinary: false });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'LIFECYCLE_ESCALATED');
  assert.equal(r.state.blockers.length, 1);
  assert.equal(r.state.blockers[0].code, 'SCHEMA_CONFLICT');
});

test('lifecycle: corrective iterations are bounded and then escalate', () => {
  let s = start().state;
  for (let i = 0; i < 3; i += 1) {
    const r = lc.beginCorrection(s, { reason: `defect-${i}` });
    assert.equal(r.ok, true, r.code);
    s = r.state;
  }
  const over = lc.beginCorrection(s, { reason: 'defect-3' });
  assert.equal(over.ok, false);
  assert.equal(over.code, 'LIFECYCLE_CORRECTIONS_EXHAUSTED');
  assert.equal(over.state.blockers.length, 1);
});

test('lifecycle: an escalated lifecycle refuses further advancement', () => {
  let s = start().state;
  s = lc.recordError(s, { phase: 'backend', code: 'SCHEMA_CONFLICT', ordinary: false }).state;
  const r = lc.advance(s, { to: 'requirements' });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'LIFECYCLE_BLOCKED');
});

test('lifecycle: architectural decisions are recorded and remain coherent', () => {
  let s = start().state;
  const r = lc.recordDecision(s, { id: 'AD-1', decision: 'REST over GraphQL', rationale: 'simpler caching' });
  assert.equal(r.ok, true, r.code);
  s = r.state;
  assert.equal(s.decisions.length, 1);
  const dup = lc.recordDecision(s, { id: 'AD-1', decision: 'GraphQL', rationale: 'changed mind' });
  assert.equal(dup.ok, false);
  assert.equal(dup.code, 'LIFECYCLE_DECISION_CONFLICT');
});

test('lifecycle: a decision supersedes an earlier one explicitly rather than silently', () => {
  let s = start().state;
  s = lc.recordDecision(s, { id: 'AD-1', decision: 'REST', rationale: 'simpler' }).state;
  const r = lc.recordDecision(s, { id: 'AD-2', decision: 'GraphQL', rationale: 'nested data', supersedes: 'AD-1' });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.state.decisions.find((d) => d.id === 'AD-1').status, 'SUPERSEDED');
});

test('lifecycle: frontend and backend contract dependencies are validated', () => {
  const s = start().state;
  const bad = lc.validateContractBinding(s, {
    frontendCalls: [{ path: '/api/bookings', method: 'POST' }],
    backendRoutes: [{ path: '/api/bookings', method: 'GET' }]
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'LIFECYCLE_CONTRACT_MISMATCH');
  assert.equal(bad.unmatched.length, 1);
});

test('lifecycle: matching frontend and backend contracts validate', () => {
  const s = start().state;
  const good = lc.validateContractBinding(s, {
    frontendCalls: [{ path: '/api/bookings', method: 'POST' }],
    backendRoutes: [{ path: '/api/bookings', method: 'POST' }]
  });
  assert.equal(good.ok, true, good.code);
});

test('lifecycle: state survives a JSON round trip unchanged', () => {
  let s = start().state;
  s = lc.advance(s, { to: 'requirements' }).state;
  s = lc.recordRequirement(s, { id: 'RQ-1', status: 'SATISFIED', evidenceIds: ['ev-1'] }).state;
  const restored = lc.deserialize(lc.serialize(s));
  assert.equal(restored.ok, true, restored.code);
  assert.deepEqual(restored.state, s);
});

test('lifecycle: a corrupted persisted state is refused rather than trusted', () => {
  assert.equal(lc.deserialize('{').ok, false);
  assert.equal(lc.deserialize('{"phase":"nope"}').code, 'LIFECYCLE_STATE_INVALID');
});

test('lifecycle: the lifecycle never requires routine user prompting to continue', () => {
  let s = start().state;
  for (const p of lc.PHASES.slice(1, 8)) {
    const r = lc.advance(s, { to: p });
    assert.equal(r.ok, true, `${p}: ${r.code}`);
    s = r.state;
  }
  assert.equal(s.phase, 'data');
});
