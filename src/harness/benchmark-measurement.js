'use strict';

// Financial and performance measurement (IR-06).
//
// A zero-dollar budget is an authorization restriction, not evidence of
// nonbilling. Token counts are captured only when the provider reports them;
// absent usage is UNKNOWN, never zero, and an aggregate that mixes known and
// unknown usage stays UNKNOWN so a partial measurement cannot be read as a
// complete one. Pricing evidence is a provider claim: freshness and route
// binding are checked, and independent nonbilling evidence is never inferred.

const UNKNOWN = 'UNKNOWN';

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

function sumField(allows, key) {
  if (allows.length === 0) return { value: UNKNOWN, known: 0, unknown: 0 };
  const values = allows.map((r) => (r.usage && r.usage[key] !== undefined ? r.usage[key] : UNKNOWN));
  const known = values.filter((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0);
  const unknown = values.length - known.length;
  if (unknown > 0) return { value: UNKNOWN, known: known.length, unknown };
  return { value: known.reduce((a, b) => a + b, 0), known: known.length, unknown: 0 };
}

function summarizeRun(records) {
  const list = Array.isArray(records) ? records : [];
  const allows = list.filter((r) => r && r.decision === 'ALLOW');
  const input = sumField(allows, 'inputTokens');
  const output = sumField(allows, 'outputTokens');
  const total = sumField(allows, 'totalTokens');
  return {
    auditEntries: list.length,
    allows: allows.length,
    calls: allows.length,
    inputTokens: input.value,
    outputTokens: output.value,
    totalTokens: total.value,
    usageAvailable: allows.length > 0 && input.unknown === 0 && output.unknown === 0,
    unknownUsageCalls: Math.max(input.unknown, output.unknown),
    toolCalls: allows.reduce((n, r) => n + (Number.isSafeInteger(r.toolCalls) ? r.toolCalls : 0), 0),
    providerContacted: allows.filter((r) => r.providerContacted === true).length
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
  tokenCount,
  normalizeUsage,
  summarizeRun,
  validatePricingEvidence
};
