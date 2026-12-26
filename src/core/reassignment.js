'use strict';

// Automatic alternative-agent reassignment.
//
// Wraps the existing capability-based selection in `agent-selection` rather than
// duplicating it. This module owns the decision the runtime needs: given a
// failed step, is reassignment appropriate, is there another authorized capable
// agent, and has the reassignment budget been spent?
//
// Three invariants are enforced here, not left to the caller:
//
//   1. Reassignment never resets a budget. The planner reports the aggregate
//      consumption it was given, unchanged, so the runtime's cumulative counters
//      keep counting across agents.
//   2. Reassignment never loops. Each step carries a bounded reassignment count
//      and a growing exclusion set, so the same agent cannot be reselected and
//      the step cannot be reassigned forever.
//   3. Reassignment never widens authority. The acceptance target is the
//      existing premium target and no paid fallback is introduced.

const agentSelection = require('./agent-selection');
const modelCapability = require('../harness/model-capability');

// Failure classes the runtime can distinguish. Only a capability failure is a
// reason to change agent: a denial is an authorization decision, an exhausted
// budget is a resource decision, and a transient fault is retried on the same
// agent before any reassignment is considered.
const FAILURE_CLASSES = Object.freeze({
  authorization: Object.freeze({ reassignable: false, reason: 'policy or role contract denied the dispatch' }),
  resource: Object.freeze({ reassignable: false, reason: 'aggregate budget exhausted; another agent cannot create budget' }),
  transient: Object.freeze({ reassignable: false, reason: 'transient fault; retried on the same agent first' }),
  capability: Object.freeze({ reassignable: true, reason: 'agent could not satisfy its execution contract' }),
  contract: Object.freeze({ reassignable: true, reason: 'agent could not satisfy its execution contract' }),
  unknown: Object.freeze({ reassignable: false, reason: 'failure could not be classified' })
});

function classifyFailure({ status, error, recoverable, code } = {}) {
  const s = String(status || '').toLowerCase();
  const c = String(code || '').toUpperCase();
  if (s === 'denied' || c.includes('DENIED') || c.includes('AUTHORIZATION')) {
    return { class: 'authorization', reassignable: false, reason: FAILURE_CLASSES.authorization.reason };
  }
  if (s === 'budget_exceeded' || c.includes('BUDGET') || c.includes('EXHAUST')) {
    return { class: 'resource', reassignable: false, reason: FAILURE_CLASSES.resource.reason };
  }
  if (s === 'interrupted' || recoverable === true) {
    return { class: 'transient', reassignable: false, reason: FAILURE_CLASSES.transient.reason };
  }
  if (s === 'failed' && recoverable === false) {
    return { class: 'capability', reassignable: true, reason: FAILURE_CLASSES.capability.reason };
  }
  if (c.startsWith('HANDOFF_') || c.startsWith('SOP_') || c.startsWith('CONTRACT_')) {
    return { class: 'contract', reassignable: true, reason: FAILURE_CLASSES.contract.reason };
  }
  if (s === 'failed') {
    return { class: 'capability', reassignable: true, reason: FAILURE_CLASSES.capability.reason };
  }
  return { class: 'unknown', reassignable: false, reason: FAILURE_CLASSES.unknown.reason };
}

// Decide and select. `consumption` is passed through untouched so the caller can
// see that nothing was reset.
function planReassignment({
  stepId,
  failure,
  agents,
  evidence,
  exclude = [],
  reassignmentsUsed = 0,
  maxReassignments = 1,
  task = {},
  consumption = null
} = {}) {
  const classified = failure && failure.class
    ? failure
    : classifyFailure(failure || {});

  if (!classified.reassignable) {
    return {
      ok: false,
      code: 'REASSIGNMENT_NOT_APPLICABLE',
      detail: classified.reason,
      failureClass: classified.class,
      consumption,
      paidFallback: false
    };
  }
  if (reassignmentsUsed >= maxReassignments) {
    return {
      ok: false,
      code: 'REASSIGNMENT_LIMIT_REACHED',
      detail: `${reassignmentsUsed} of ${maxReassignments} reassignment(s) used for ${stepId}`,
      failureClass: classified.class,
      consumption,
      paidFallback: false
    };
  }
  const selected = agentSelection.reassign({
    task: { ...task, kind: task.kind || 'general' },
    candidates: agents,
    evidence,
    exclude
  });
  if (!selected.ok) {
    return {
      ok: false,
      code: 'NO_QUALIFIED_ALTERNATIVE',
      detail: selected.detail,
      blockers: selected.blockers || [],
      failureClass: classified.class,
      consumption,
      paidFallback: false
    };
  }
  return {
    ok: true,
    code: 'AGENT_REASSIGNED',
    detail: null,
    failureClass: classified.class,
    stepId,
    agent: selected.selected,
    ranked: selected.ranked,
    excluded: [...exclude],
    reassignmentsUsed: reassignmentsUsed + 1,
    maxReassignments,
    acceptanceTarget: modelCapability.ACCEPTANCE_TARGET,
    // Aggregate consumption is reported unchanged: reassignment creates no
    // budget and resets no counter.
    consumption,
    paidFallback: false
  };
}

module.exports = {
  FAILURE_CLASSES,
  classifyFailure,
  planReassignment
};
