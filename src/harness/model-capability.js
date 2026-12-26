'use strict';

// Model-adaptive engineering strategy (Phase 7).
//
// The harness adjusts scope, decomposition and verification strength to the
// model's verified capabilities while holding the acceptance target identical for
// every model. It never switches model and never proposes a paid fallback.
//
// Pure: the descriptor is never mutated.

const ACCEPTANCE_TARGET = 95;

const LEVELS = Object.freeze({
  toolCalling: Object.freeze(['reliable', 'unreliable', 'absent']),
  reasoning: Object.freeze(['high', 'medium', 'low']),
  structuredOutput: Object.freeze(['reliable', 'unreliable']),
  coding: Object.freeze(['high', 'medium', 'low']),
  errorRecovery: Object.freeze(['strong', 'weak'])
});

const REQUIRED_FIELDS = Object.freeze([
  'id', 'toolCalling', 'reasoning', 'contextTokens',
  'structuredOutput', 'coding', 'errorRecovery'
]);

function validateDescriptor(model) {
  if (!model || typeof model !== 'object') return 'descriptor missing';
  for (const f of REQUIRED_FIELDS) {
    if (model[f] === undefined || model[f] === null) return `missing field ${f}`;
  }
  if (typeof model.id !== 'string' || model.id.length === 0) return 'id must be a non-empty string';
  if (!Number.isInteger(model.contextTokens) || model.contextTokens <= 0) return 'contextTokens must be a positive integer';
  for (const [field, allowed] of Object.entries(LEVELS)) {
    if (!allowed.includes(model[field])) return `${field} must be one of ${allowed.join(', ')}`;
  }
  return null;
}

function isStrong(model) {
  return model.toolCalling === 'reliable'
    && model.reasoning === 'high'
    && model.coding === 'high'
    && model.errorRecovery === 'strong';
}

function selectStrategy({ model, task } = {}) {
  const invalid = validateDescriptor(model);
  if (invalid) return { ok: false, code: 'MODEL_DESCRIPTOR_INVALID', detail: invalid, blockers: [invalid] };

  const t = task && typeof task === 'object' ? task : {};
  const complexity = ['trivial', 'moderate', 'complex'].includes(t.complexity) ? t.complexity : 'moderate';
  const blockers = [];

  if (t.requiresTools === true && model.toolCalling === 'absent') {
    blockers.push('model cannot call tools, which this task requires');
  }
  const estimated = Number.isInteger(t.estimatedContextTokens) ? t.estimatedContextTokens : 0;
  if (estimated > model.contextTokens) {
    return {
      ok: false,
      code: 'MODEL_CONTEXT_INSUFFICIENT',
      detail: `task needs ${estimated} tokens, model has ${model.contextTokens}`,
      blockers: [`context ${estimated} > ${model.contextTokens}`]
    };
  }
  if (blockers.length > 0) {
    return { ok: false, code: 'MODEL_CAPABILITY_INSUFFICIENT', detail: blockers.join('; '), blockers };
  }

  const strong = isStrong(model);
  const adaptations = [];

  const scope = strong && complexity !== 'complex' ? 'FULL' : strong ? 'FULL' : 'NARROW';
  if (scope === 'NARROW') adaptations.push('scope narrowed to a single deliverable per step');

  const decomposition = strong ? 'COARSE' : 'FINE';
  if (decomposition === 'FINE') adaptations.push('task decomposed into smaller steps');

  const requireSchemaValidation = model.structuredOutput !== 'reliable';
  if (requireSchemaValidation) adaptations.push('every structured output schema-validated before use');

  const maxCorrections = model.errorRecovery === 'strong' ? 3 : 1;
  if (maxCorrections < 3) adaptations.push('correction budget reduced to escalate sooner');

  if (model.toolCalling === 'unreliable') adaptations.push('tool results re-read and verified before use');
  if (model.coding === 'low') adaptations.push('implementation paired with executable tests per step');

  return {
    ok: true,
    code: 'MODEL_STRATEGY_SELECTED',
    detail: null,
    strategy: {
      modelId: model.id,
      modelSwitched: false,
      paidFallback: false,
      scope,
      decomposition,
      verificationDepth: 'independent',
      requireSchemaValidation,
      maxCorrections,
      acceptanceTarget: ACCEPTANCE_TARGET,
      adaptations
    }
  };
}

module.exports = { LEVELS, REQUIRED_FIELDS, ACCEPTANCE_TARGET, selectStrategy };
