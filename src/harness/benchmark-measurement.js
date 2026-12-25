'use strict';

// Financial and performance measurement (IR-06).
//
// A zero-dollar budget is an authorization restriction, not evidence of
// nonbilling. Token counts are captured only when the provider reports them;
// absent usage is UNKNOWN, never zero, and an aggregate that mixes known and
// unknown usage stays UNKNOWN so a partial measurement cannot be read as a
// complete one. Pricing evidence is a provider claim: freshness and route
// binding are checked, and independent nonbilling evidence is never inferred.
//
// Measurement covers every dispatch, not only the allows. A refused request, an
// unmeasured dispatch and a deadline cancellation are all counted, because a
// summary that silently drops them understates what the run actually did.

const UNKNOWN = 'UNKNOWN';

const DISPATCH_DECISIONS = Object.freeze(['ALLOW', 'UNMEASURED', 'FAIL']);

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function tokenCount(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  return UNKNOWN;
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) {
    return { inputTokens: UNKNOWN, outputTokens: UNKNOWN, totalTokens: UNKNOWN, source: 'ABSENT' };
  }
  const input = tokenCount(usage.prompt_tokens ?? usage.input_tokens ?? usage.inputTokens);
  const output = tokenCount(usage.completion_tokens ?? usage.output_tokens ?? usage.outputTokens);
  let total = tokenCount(usage.total_tokens ?? usage.totalTokens);
  if (total === UNKNOWN && input !== UNKNOWN && output !== UNKNOWN) total = input + output;
  const known = [input, output, total].filter((v) => v !== UNKNOWN).length;
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: total,
    source: known === 0 ? 'ABSENT' : 'PROVIDER_REPORTED'
  };
}

function sumField(rows, key) {
  if (rows.length === 0) return { value: UNKNOWN, known: 0, unknown: 0 };
  const values = rows.map((r) => (r.usage && r.usage[key] !== undefined ? r.usage[key] : UNKNOWN));
  const known = values.filter((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0);
  const unknown = values.length - known.length;
  if (unknown > 0) return { value: UNKNOWN, known: known.length, unknown };
  return { value: known.reduce((a, b) => a + b, 0), known: known.length, unknown: 0 };
}

function sumCost(rows) {
  if (rows.length === 0) return { value: UNKNOWN, known: 0, unknown: 0 };
  const values = rows.map((r) => (typeof r.costUsd === 'number' && Number.isFinite(r.costUsd) && r.costUsd >= 0
    ? r.costUsd
    : UNKNOWN));
  const known = values.filter((v) => v !== UNKNOWN);
  const unknown = values.length - known.length;
  if (unknown > 0) return { value: UNKNOWN, known: known.length, unknown };
  return { value: known.reduce((a, b) => a + b, 0), known: known.length, unknown: 0 };
}

function summarizeRun(records) {
  const list = Array.isArray(records) ? records : [];
  const allows = list.filter((r) => r && r.decision === 'ALLOW');
  const unmeasured = list.filter((r) => r && r.decision === 'UNMEASURED');
  const refused = list.filter((r) => r && r.decision === 'FAIL' && r.providerContacted !== true);
  const dispatches = list.filter((r) => r && r.providerContacted === true);
  const input = sumField(dispatches, 'inputTokens');
  const output = sumField(dispatches, 'outputTokens');
  const total = sumField(dispatches, 'totalTokens');
  const cost = sumCost(dispatches);
  return {
    auditEntries: list.length,
    allows: allows.length,
    unmeasured: unmeasured.length,
    refused: refused.length,
    dispatches: dispatches.length,
    calls: dispatches.length,
    inputTokens: input.value,
    outputTokens: output.value,
    totalTokens: total.value,
    costUsd: cost.value,
    usageAvailable: dispatches.length > 0 && input.unknown === 0 && output.unknown === 0,
    costAvailable: dispatches.length > 0 && cost.unknown === 0,
    unknownUsageCalls: Math.max(input.unknown, output.unknown),
    unknownCostCalls: cost.unknown,
    // Every allow and every unmeasured dispatch permanently reserved budget.
    permanentReservations: allows.length + unmeasured.length,
    deadlineCancelled: list.filter((r) => r && (r.decision === 'STOP' || r.code === 'DEADLINE_EXCEEDED')).length,
    toolCalls: allows.reduce((n, r) => n + (Number.isSafeInteger(r.toolCalls) ? r.toolCalls : 0), 0),
    providerContacted: dispatches.length
  };
}

// Both arms must be measured the same way. A field that is UNKNOWN in either arm
// stays UNKNOWN in the comparison, so one arm cannot be reported as cheaper or
// smaller because its usage was missing.
function reconcileArms(summaries) {
  const list = Array.isArray(summaries) ? summaries : [];
  if (list.length === 0) return { ok: false, code: 'NO_ARMS', arms: [] };
  const field = (key) => {
    const values = list.map((s) => (s && s[key] !== undefined ? s[key] : UNKNOWN));
    if (values.some((v) => v === UNKNOWN)) return UNKNOWN;
    return values.reduce((a, b) => a + b, 0);
  };
  return {
    ok: true,
    code: 'ARMS_RECONCILED',
    arms: list,
    totalTokens: field('totalTokens'),
    totalCostUsd: field('costUsd'),
    totalCalls: field('calls'),
    totalReservations: field('permanentReservations'),
    usageAvailable: list.every((s) => s && s.usageAvailable === true),
    costAvailable: list.every((s) => s && s.costAvailable === true)
  };
}

function validatePricingEvidence(pricing, opts = {}) {
  const { nowMs = Date.now(), maxAgeMs = 86400000, routeId, model } = opts;
  if (!pricing || typeof pricing !== 'object' || Array.isArray(pricing)) return deny('PRICING_ABSENT');
  const retrieved = Date.parse(pricing.retrievedAt);
  if (!Number.isFinite(retrieved)) return deny('PRICING_TIMESTAMP');
  const age = nowMs - retrieved;
  if (age < 0) return deny('PRICING_FUTURE');
  const window = Number.isSafeInteger(pricing.maxAgeMs) ? Math.min(pricing.maxAgeMs, maxAgeMs) : maxAgeMs;
  if (age > window) return deny('PRICING_STALE');
  const models = Array.isArray(pricing.models) ? pricing.models : [];
  const entry = models.find((m) => (routeId === undefined || m.routeId === routeId)
    && (model === undefined || m.providerModelId === model));
  if (!entry) return deny('PRICING_ROUTE');
  const zeroClaim = entry.inputPricePerMillion === 0 && entry.outputPricePerMillion === 0;
  return {
    ok: true,
    code: 'PRICING_FRESH',
    detail: null,
    zeroPriceClaim: zeroClaim,
    isFree: entry.isFree === true,
    mayTrainOnYourPrompts: entry.mayTrainOnYourPrompts === true,
    independentNonbillingEvidence: false,
    ageMs: age
  };
}

module.exports = {
  UNKNOWN,
  DISPATCH_DECISIONS,
  tokenCount,
  normalizeUsage,
  summarizeRun,
  reconcileArms,
  validatePricingEvidence
};
