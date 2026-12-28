'use strict';

// Shared benchmark budget enforcement (pure). Used at every dispatch boundary
// by the Conductor adapter AND by the live transport, so A, B and C are subject
// to equivalent controls: calls, tokens, absolute duration, and cost (the
// paid-tier spend dimension; absent unless a registered route declares it).
//
// Recording consumption after execution is NOT enforcement: callers must check
// BEFORE dispatch (calls) and abort mid-stream (live transport) when exceeded.

const DIMENSIONS = ['calls', 'tokens', 'durationMs', 'cost'];

function evaluateBudget({ limits = {}, consumed = {} }) {
  const violations = [];
  for (const k of DIMENSIONS) {
    if (limits[k] === undefined) continue;
    const used = consumed[k] ?? 0;
    if (!Number.isFinite(used)) { violations.push(`${k}: consumption unavailable (${used}) - failing closed`); continue; }
    if (used > limits[k]) violations.push(`${k}: ${used} > ${limits[k]}`);
  }
  return { ok: violations.length === 0, violations };
}

// Pre-dispatch: only the calls dimension can be known in advance.
function canDispatch({ limits = {}, consumed = {} }) {
  if (limits.calls === undefined) return { ok: true };
  const used = consumed.calls ?? 0;
  if (!Number.isFinite(used) || used >= limits.calls) {
    return { ok: false, reason: `dispatch budget exhausted: ${used}/${limits.calls} calls` };
  }
  return { ok: true };
}

module.exports = { evaluateBudget, canDispatch, DIMENSIONS };
