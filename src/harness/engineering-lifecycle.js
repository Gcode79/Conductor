'use strict';

// Autonomous engineering lifecycle (Phase 3).
//
// A deterministic state machine for the full engineering lifecycle. It persists
// state, tracks requirements against implementation, detects incomplete work,
// recovers from ordinary tool errors, bounds corrective iterations and escalates
// genuine blockers instead of looping.
//
// Every function is pure: it takes a state and returns a new state. Persistence is
// an explicit serialize/deserialize pair so the caller owns the file, and the
// harness never claims completion without evidence.

const PHASES = Object.freeze([
  'intent', 'requirements', 'planning', 'architecture', 'design',
  'frontend', 'backend', 'data', 'functional-testing', 'visual-validation',
  'security-review', 'independent-review', 'remediation', 'delivery'
]);

const MAX_RECOVERY_ATTEMPTS = 3;
const MAX_CORRECTIONS = 3;

function fail(code, detail, state) {
  return { ok: false, code, detail: detail || null, state };
}

function ok(code, state, extra) {
  return { ok: true, code, detail: null, state, ...(extra || {}) };
}

function createLifecycle({ taskId, intent, requirements } = {}) {
  if (!Array.isArray(requirements) || requirements.length === 0) {
    return { ok: false, code: 'LIFECYCLE_NO_REQUIREMENTS', detail: 'a lifecycle needs at least one requirement' };
  }
  const state = {
    taskId: typeof taskId === 'string' ? taskId : null,
    intent: typeof intent === 'string' ? intent : '',
    phase: 'intent',
    requirements: requirements.map((id) => ({ id, status: 'OPEN', evidenceIds: [] })),
    decisions: [],
    history: [],
    blockers: [],
    iterations: 0,
    recoveryAttempts: 0,
    contractBinding: null
  };
  return ok('LIFECYCLE_CREATED', state);
}

function isBlocked(state) {
  return Array.isArray(state.blockers) && state.blockers.length > 0;
}

function advance(state, { to } = {}) {
  if (isBlocked(state)) return fail('LIFECYCLE_BLOCKED', 'lifecycle has an open blocker', state);
  const from = state.phase;
  const fromIndex = PHASES.indexOf(from);
  const toIndex = PHASES.indexOf(to);
  if (toIndex < 0) return fail('LIFECYCLE_PHASE_UNKNOWN', String(to), state);
  if (toIndex <= fromIndex) return fail('LIFECYCLE_PHASE_ORDER', `${to} is not after ${from}`, state);
  if (toIndex > fromIndex + 1) return fail('LIFECYCLE_PHASE_SKIP', `cannot jump from ${from} to ${to}`, state);
  const next = {
    ...state,
    phase: to,
    history: [...state.history, { from, to, at: state.history.length }]
  };
  return ok('LIFECYCLE_ADVANCED', next);
}

function recordRequirement(state, { id, status, evidenceIds } = {}) {
  const idx = state.requirements.findIndex((r) => r.id === id);
  if (idx < 0) return fail('LIFECYCLE_UNKNOWN_REQUIREMENT', String(id), state);
  const evidence = Array.isArray(evidenceIds) ? evidenceIds.filter((e) => typeof e === 'string' && e.length > 0) : [];
  if (status === 'SATISFIED' && evidence.length === 0) {
    return fail('LIFECYCLE_CLAIM_UNSUPPORTED', `requirement ${id} cannot be satisfied without evidence`, state);
  }
  const requirements = state.requirements.map((r, i) => (i === idx ? { ...r, status, evidenceIds: evidence } : r));
  return ok('LIFECYCLE_REQUIREMENT_RECORDED', { ...state, requirements });
}

function detectIncomplete(state) {
  const openRequirements = state.requirements.filter((r) => r.status !== 'SATISFIED').map((r) => r.id);
  const visited = new Set([state.phase]);
  for (const h of state.history) {
    visited.add(h.from);
    visited.add(h.to);
  }
  const missingPhases = PHASES.filter((p) => !visited.has(p));
  return {
    complete: openRequirements.length === 0 && missingPhases.length === 0,
    openRequirements,
    missingPhases
  };
}

function canClaimCompletion(state) {
  if (isBlocked(state)) return fail('LIFECYCLE_BLOCKED', 'lifecycle has an open blocker', state);
  const gaps = detectIncomplete(state);
  if (gaps.openRequirements.length > 0) {
    return { ok: false, code: 'LIFECYCLE_REQUIREMENTS_INCOMPLETE', detail: null, state, openRequirements: gaps.openRequirements };
  }
  if (gaps.missingPhases.length > 0) {
    return { ok: false, code: 'LIFECYCLE_PHASES_INCOMPLETE', detail: null, state, missingPhases: gaps.missingPhases };
  }
  return ok('LIFECYCLE_COMPLETE', state);
}

function recordError(state, { phase, code, ordinary } = {}) {
  if (ordinary === true) {
    if (state.recoveryAttempts >= MAX_RECOVERY_ATTEMPTS) {
      const blocked = {
        ...state,
        blockers: [...state.blockers, { code: String(code), phase: phase || state.phase, reason: 'recovery budget exhausted' }]
      };
      return fail('LIFECYCLE_RECOVERY_EXHAUSTED', String(code), blocked);
    }
    return ok('LIFECYCLE_RECOVERED', { ...state, recoveryAttempts: state.recoveryAttempts + 1 });
  }
  const blocked = {
    ...state,
    blockers: [...state.blockers, { code: String(code), phase: phase || state.phase, reason: 'non-ordinary error' }]
  };
  return fail('LIFECYCLE_ESCALATED', String(code), blocked);
}

function beginCorrection(state, { reason } = {}) {
  if (state.iterations >= MAX_CORRECTIONS) {
    const blocked = {
      ...state,
      blockers: [...state.blockers, { code: 'CORRECTIONS_EXHAUSTED', phase: state.phase, reason: String(reason || '') }]
    };
    return fail('LIFECYCLE_CORRECTIONS_EXHAUSTED', String(reason || ''), blocked);
  }
  return ok('LIFECYCLE_CORRECTION_STARTED', { ...state, iterations: state.iterations + 1 });
}

function recordDecision(state, { id, decision, rationale, supersedes } = {}) {
  if (typeof id !== 'string' || id.length === 0) return fail('LIFECYCLE_DECISION_INVALID', 'missing id', state);
  const existing = state.decisions.find((d) => d.id === id);
  if (existing && existing.status === 'ACTIVE') {
    return fail('LIFECYCLE_DECISION_CONFLICT', `decision ${id} already recorded`, state);
  }
  if (supersedes !== undefined && !state.decisions.some((d) => d.id === supersedes)) {
    return fail('LIFECYCLE_DECISION_INVALID', `cannot supersede unknown decision ${supersedes}`, state);
  }
  const decisions = state.decisions.map((d) => (d.id === supersedes ? { ...d, status: 'SUPERSEDED' } : d));
  decisions.push({ id, decision, rationale: rationale || '', supersedes: supersedes || null, status: 'ACTIVE' });
  return ok('LIFECYCLE_DECISION_RECORDED', { ...state, decisions });
}

// A frontend control that calls an endpoint the backend does not serve is a
// disconnected control, not a working feature. The binding is validated before
// functional testing rather than discovered by a user.
function validateContractBinding(state, { frontendCalls = [], backendRoutes = [] } = {}) {
  const key = (c) => `${String(c.method || 'GET').toUpperCase()} ${String(c.path || '')}`;
  const served = new Set(backendRoutes.map(key));
  const unmatched = frontendCalls.filter((c) => !served.has(key(c)));
  if (unmatched.length > 0) {
    return {
      ok: false,
      code: 'LIFECYCLE_CONTRACT_MISMATCH',
      detail: null,
      state,
      unmatched: unmatched.map(key)
    };
  }
  return ok('LIFECYCLE_CONTRACT_BOUND', {
    ...state,
    contractBinding: { frontendCalls: frontendCalls.length, backendRoutes: backendRoutes.length }
  });
}

function serialize(state) {
  return JSON.stringify(state, null, 2);
}

function deserialize(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, code: 'LIFECYCLE_STATE_INVALID', detail: 'not valid JSON' };
  }
  const valid = parsed
    && typeof parsed === 'object'
    && PHASES.includes(parsed.phase)
    && Array.isArray(parsed.requirements)
    && Array.isArray(parsed.decisions)
    && Array.isArray(parsed.history)
    && Array.isArray(parsed.blockers)
    && Number.isInteger(parsed.iterations)
    && Number.isInteger(parsed.recoveryAttempts);
  if (!valid) return { ok: false, code: 'LIFECYCLE_STATE_INVALID', detail: 'shape does not match a lifecycle state' };
  return { ok: true, code: 'LIFECYCLE_STATE_RESTORED', state: parsed };
}

module.exports = {
  PHASES,
  MAX_RECOVERY_ATTEMPTS,
  MAX_CORRECTIONS,
  createLifecycle,
  advance,
  recordRequirement,
  detectIncomplete,
  canClaimCompletion,
  recordError,
  beginCorrection,
  recordDecision,
  validateContractBinding,
  serialize,
  deserialize
};
