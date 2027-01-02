'use strict';

// Runtime support helpers extracted from src/core/runtime.js
// (2027-01-01, defect-free pass review finding 4): budget validation,
// adapter-result normalization (the untrusted-boundary contract),
// failure diagnosis, and run metrics initialization. Pure functions of
// their inputs — no clock, no I/O, no runtime state. runtime.js imports
// and re-exports normalizeAdapterResult for existing consumers.

function emptyMetrics() {
  return {
    roleAssignments: 0,
    simulatedExecutionCalls: 0,
    workflowSteps: 0,
    recoveryAttempts: 0,
    correctionAttempts: 0,
    duplicateExecutionsPrevented: 0,
    unnecessaryDelegations: 0,
    durationMs: 0,
    maxConcurrentDispatches: 0,
    simulatedResourceConsumption: { calls: 0, tokens: 0, bytes: 0, cost: 0 },
    acceptanceOutcomes: { accepted: 0, rejected: 0, blocked: 0, failed: 0 }
  };
}

const SUPPORTED_BUDGETS = ['maxAttempts', 'maxCorrections', 'deadlineMs', 'calls', 'steps', 'tokens', 'maxParallel', 'cost'];

// Validate caller-supplied budgets explicitly: unsupported or malformed
// parameters are rejected, never silently ignored.
function validateBudgets(b) {
  if (b === undefined) return null;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) return 'budgets must be an object';
  for (const [k, v] of Object.entries(b)) {
    if (!SUPPORTED_BUDGETS.includes(k)) return `unsupported budget parameter "${k}" (supported: ${SUPPORTED_BUDGETS.join(', ')})`;
    // cost is the paid-tier spend dimension: fractional currency units are
    // legitimate, so it is validated as a finite non-negative number rather
    // than an integer count.
    if (k === 'cost') {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return `budget "cost" must be a finite non-negative number, got ${JSON.stringify(v)}`;
      continue;
    }
    if (!Number.isInteger(v) || v < 0) return `budget "${k}" must be a non-negative integer, got ${JSON.stringify(v)}`;
  }
  if (b.deadlineMs !== undefined && b.deadlineMs === 0) return 'budget "deadlineMs" must be positive when provided';
  if (b.maxParallel !== undefined && b.maxParallel === 0) return 'budget "maxParallel" must be positive when provided';
  return null;
}

const CONSUMPTION_FIELDS = ['calls', 'tokens', 'bytes', 'durationMs', 'cost'];

// The adapter is the untrusted boundary: anything it returns is validated
// before the runtime touches it. A result that is not an object, has no
// status string, carries non-array artifacts/claims, or reports consumption
// that is not a non-negative finite number is malformed and fails the step
// closed - it must never throw, poison budget arithmetic with NaN, or be
// silently coerced into an acceptance.
function normalizeAdapterResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return { ok: false, reason: 'adapter returned no result object' };
  }
  if (typeof result.status !== 'string' || result.status.length === 0) {
    return { ok: false, reason: 'adapter result has no status' };
  }
  if (result.artifacts !== undefined && !Array.isArray(result.artifacts)) {
    return { ok: false, reason: 'adapter result artifacts is not an array' };
  }
  if (result.claims !== undefined && !Array.isArray(result.claims)) {
    return { ok: false, reason: 'adapter result claims is not an array' };
  }
  if (result.reviewFindings !== undefined && !Array.isArray(result.reviewFindings)) {
    return { ok: false, reason: 'adapter result reviewFindings is not an array' };
  }
  const rawConsumption = result.consumption === undefined ? {} : result.consumption;
  if (!rawConsumption || typeof rawConsumption !== 'object' || Array.isArray(rawConsumption)) {
    return { ok: false, reason: 'adapter result consumption is not an object' };
  }
  const consumption = { ...rawConsumption };
  for (const field of CONSUMPTION_FIELDS) {
    const v = rawConsumption[field];
    if (v === undefined) { consumption[field] = 0; continue; }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      return { ok: false, reason: `adapter result consumption.${field} must be a non-negative finite number, got ${JSON.stringify(v)}` };
    }
    consumption[field] = v;
  }
  return {
    ok: true,
    result: {
      ...result,
      artifacts: result.artifacts || [],
      claims: result.claims || [],
      consumption
    }
  };
}

// Structured failure diagnosis (reliability observability): every terminal
// step failure and every reviewer rejection produces one diagnosis object,
// returned on the run result (never persisted as a new ledger event type, so
// the ledger format is unchanged). `retryable` means the governance budgets
// still permit another attempt/correction at the moment of failure; it is
// never permission to exceed them.
function diagnoseFailure({ code, stepId, role, retryable = false }) {
  return { code, stepId, role, retryable };
}

// Dispatch with an optional wall-clock bound. When the caller supplied an
// absolute deadlineMs budget, a single dispatch may not outlive it in real
// time either: a non-cooperating adapter that never returns must not hang
// the run (or leave the step `running` forever). The simulated-duration
// deadline checks after dispatch are unchanged.

module.exports = { emptyMetrics, validateBudgets, normalizeAdapterResult, diagnoseFailure, SUPPORTED_BUDGETS, CONSUMPTION_FIELDS };
