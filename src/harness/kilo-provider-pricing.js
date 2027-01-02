'use strict';

// Anonymous-mode pricing evidence and response validation for the
// Kilo provider transport. Extracted from kilo-provider-transport.js
// (formal review F-02, 2026-12-29); behavior verbatim — fail closed
// on stale/ambiguous/nonzero pricing evidence and on any nonzero or
// missing cost accounting in anonymous responses.

const {
  ANONYMOUS_ROUTE_ID,
  ANONYMOUS_PROVIDER_MODEL,
  ANONYMOUS_PRICING_SOURCE,
  OUTCOME
} = require('./kilo-provider-constants');
const { redact } = require('./kilo-provider-credential');

// Pricing evidence validation. Fail closed on missing, untrusted, stale,
// ambiguous or nonzero evidence. A ':free' suffix is never sufficient on its
// own: the record must bind both ids and carry explicit zero input and output
// prices from the official catalog.
function evaluateAnonymousPricingEvidence(evidence, opts = {}) {
  const routeId = opts.routeId || ANONYMOUS_ROUTE_ID;
  const providerModel = opts.providerModel || ANONYMOUS_PROVIDER_MODEL;
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const fail = (code, detail) => ({ ok: false, code, detail });

  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return fail('PRICING_EVIDENCE_UNAVAILABLE', 'pricing evidence missing');
  }
  if (evidence.source !== ANONYMOUS_PRICING_SOURCE) {
    return fail('PRICING_EVIDENCE_UNTRUSTED', `pricing evidence source is not the official catalog: ${String(evidence.source)}`);
  }
  const retrievedAt = Date.parse(evidence.retrievedAt);
  if (!Number.isFinite(retrievedAt)) {
    return fail('PRICING_EVIDENCE_STALE', 'pricing evidence retrievedAt is not a valid timestamp');
  }
  if (!Number.isFinite(evidence.maxAgeMs) || evidence.maxAgeMs <= 0) {
    return fail('PRICING_EVIDENCE_STALE', 'pricing evidence maxAgeMs missing or invalid');
  }
  const age = nowMs - retrievedAt;
  if (age < 0) {
    return fail('PRICING_EVIDENCE_STALE', 'pricing evidence retrievedAt is in the future');
  }
  if (age > evidence.maxAgeMs) {
    return fail('PRICING_EVIDENCE_STALE', `pricing evidence expired: age ${Math.round(age / 1000)}s exceeds maxAgeMs ${Math.round(evidence.maxAgeMs / 1000)}s`);
  }
  if (!Array.isArray(evidence.models)) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'pricing evidence has no model list');
  }
  const matches = evidence.models.filter((m) => m && (m.routeId === routeId || m.providerModelId === providerModel));
  if (matches.length === 0) {
    return fail('PRICING_EVIDENCE_UNAVAILABLE', `no pricing evidence for ${routeId}`);
  }
  if (matches.length > 1) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'conflicting pricing evidence records');
  }
  const rec = matches[0];
  if (rec.routeId !== routeId || rec.providerModelId !== providerModel) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'pricing evidence model binding mismatch');
  }
  const inPrice = rec.inputPricePerMillion;
  const outPrice = rec.outputPricePerMillion;
  if (typeof inPrice !== 'number' || !Number.isFinite(inPrice)
    || typeof outPrice !== 'number' || !Number.isFinite(outPrice)) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'pricing evidence is missing numeric input/output prices');
  }
  if (inPrice !== 0 || outPrice !== 0) {
    return fail('PRICING_EVIDENCE_NONZERO', `pricing evidence reports nonzero price: input=${inPrice} output=${outPrice}`);
  }
  for (const key of ['inputPrice', 'outputPrice', 'price', 'cost', 'costMicrodollars']) {
    if (rec[key] !== undefined && rec[key] !== 0) {
      return fail('PRICING_EVIDENCE_AMBIGUOUS', `pricing evidence has conflicting field ${key}=${String(rec[key])}`);
    }
  }
  return { ok: true, eligible: false, scope: 'INPUT_OUTPUT_ONLY', routeId, providerModel, retrievedAt: evidence.retrievedAt };
}

// Any cost field present in an anonymous response must be a finite number equal
// to zero. A nonzero or non-numeric cost is a financial stop.
function inspectAnonymousCost(parsed) {
  const candidates = [];
  const push = (label, value) => {
    if (value !== undefined && value !== null) candidates.push([label, value]);
  };
  push('cost', parsed.cost);
  push('cost_microdollars', parsed.cost_microdollars);
  push('costMicrodollars', parsed.costMicrodollars);
  if (parsed.usage && typeof parsed.usage === 'object') {
    push('usage.cost', parsed.usage.cost);
    push('usage.cost_microdollars', parsed.usage.cost_microdollars);
    push('usage.costMicrodollars', parsed.usage.costMicrodollars);
    push('usage.total_cost', parsed.usage.total_cost);
  }
  for (const [label, value] of candidates) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { ok: false, detail: `financial ambiguity: ${label} is not a finite number` };
    }
    if (value !== 0) {
      return { ok: false, detail: `nonzero cost reported: ${label}=${value}` };
    }
  }
  return { ok: true };
}

// Anonymous response validation. Stricter than credential mode: the response
// must name the exact bound provider model, must carry usage accounting, must
// not report BYOK or nonzero cost, and must not be a quota/rate-limit stop.
function evaluateAnonymousResponse(status, text) {
  const base = { providerContacted: true, providerConfirmed: false };
  if (status === 429) {
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* non-JSON body */ }
    const errCode = parsed && parsed.error && typeof parsed.error === 'object'
      ? parsed.error.code
      : (parsed && parsed.error_type);
    const quota = errCode === 'PROMOTION_MODEL_LIMIT_REACHED'
      || /PROMOTION_MODEL_LIMIT_REACHED|quota/i.test(text);
    return Object.assign(base, {
      outcome: quota ? OUTCOME.QUOTA_EXHAUSTED : OUTCOME.RATE_LIMITED,
      detail: redact(`provider rate limited (429${quota ? ', quota exhausted' : ''}): ${text.slice(0, 200)}`)
    });
  }
  if (status < 200 || status >= 300) {
    const label = status === 402
      ? 'payment required'
      : (status === 401 || status === 403 ? 'authentication refused' : 'provider status');
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: redact(`${label} ${status}: ${text.slice(0, 200)}`)
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return Object.assign(base, { outcome: OUTCOME.UNKNOWN, detail: 'provider returned unparseable body' });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return Object.assign(base, { outcome: OUTCOME.UNKNOWN, detail: 'provider returned non-object body' });
  }
  if (parsed.error !== undefined) {
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: redact(`provider returned an error object: ${text.slice(0, 200)}`)
    });
  }
  if (parsed.model !== ANONYMOUS_PROVIDER_MODEL) {
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: `unexpected response: model mismatch (expected ${ANONYMOUS_PROVIDER_MODEL}, got ${String(parsed.model)})`
    });
  }
  const cost = inspectAnonymousCost(parsed);
  if (!cost.ok) {
    return Object.assign(base, { outcome: OUTCOME.FAILED, detail: cost.detail });
  }
  const usage = parsed.usage;
  if (usage && usage.is_byok === true) {
    return Object.assign(base, { outcome: OUTCOME.FAILED, detail: 'unexpected response: BYOK reported on an anonymous request' });
  }
  const hasUsage = usage && typeof usage === 'object'
    && Number.isFinite(usage.prompt_tokens)
    && (Number.isFinite(usage.total_tokens) || Number.isFinite(usage.completion_tokens));
  if (!hasUsage) {
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: 'financial ambiguity: usage accounting absent from provider response'
    });
  }
  if (!Array.isArray(parsed.choices) || parsed.choices.length === 0) {
    return Object.assign(base, { outcome: OUTCOME.FAILED, detail: 'unexpected response: no choices' });
  }
  const choice = parsed.choices[0];
  const message = choice && choice.message ? choice.message : null;
  return Object.assign(base, {
    outcome: OUTCOME.CONFIRMED,
    detail: 'anonymous response with usage; no nonzero cost observed',
    providerConfirmed: true,
    usage: {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens
    },
    content: message && typeof message.content === 'string' ? redact(message.content) : null,
    toolCalls: message && Array.isArray(message.tool_calls) ? message.tool_calls : null
  });
}

module.exports = { evaluateAnonymousPricingEvidence, evaluateAnonymousResponse, inspectAnonymousCost };
