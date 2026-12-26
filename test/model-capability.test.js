'use strict';

// Offline controls for model-adaptive engineering (Phase 7).
//
// The harness adjusts scope, decomposition and verification strength to the
// model's verified capabilities while holding acceptance standards identical. It
// never silently switches to a paid model.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const mc = require(path.join(ROOT, 'src/harness/model-capability.js'));

function strong(over = {}) {
  return {
    id: 'model-strong',
    toolCalling: 'reliable',
    reasoning: 'high',
    contextTokens: 200000,
    structuredOutput: 'reliable',
    coding: 'high',
    errorRecovery: 'strong',
    ...over
  };
}

function weak(over = {}) {
  return {
    id: 'model-weak',
    toolCalling: 'unreliable',
    reasoning: 'low',
    contextTokens: 16000,
    structuredOutput: 'unreliable',
    coding: 'low',
    errorRecovery: 'weak',
    ...over
  };
}

test('model: a strong model on a complex task gets full scope and independent verification', () => {
  const r = mc.selectStrategy({ model: strong(), task: { complexity: 'complex' } });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.strategy.scope, 'FULL');
  assert.equal(r.strategy.verificationDepth, 'independent');
  assert.equal(r.strategy.decomposition, 'COARSE');
});

test('model: a weak model gets narrower scope and stronger verification', () => {
  const r = mc.selectStrategy({ model: weak(), task: { complexity: 'complex' } });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.strategy.scope, 'NARROW');
  assert.equal(r.strategy.verificationDepth, 'independent');
  assert.equal(r.strategy.decomposition, 'FINE');
  assert.ok(r.strategy.adaptations.length > 0);
});

test('model: acceptance standards are identical regardless of model', () => {
  const a = mc.selectStrategy({ model: strong(), task: { complexity: 'moderate' } });
  const b = mc.selectStrategy({ model: weak(), task: { complexity: 'moderate' } });
  assert.equal(a.strategy.acceptanceTarget, b.strategy.acceptanceTarget);
  assert.equal(a.strategy.acceptanceTarget, 95);
});

test('model: the selected model is never switched', () => {
  const r = mc.selectStrategy({ model: weak(), task: { complexity: 'complex' } });
  assert.equal(r.strategy.modelId, 'model-weak');
  assert.equal(r.strategy.modelSwitched, false);
});

test('model: a model without tool calling cannot take an implementation task', () => {
  const r = mc.selectStrategy({ model: strong({ toolCalling: 'absent' }), task: { complexity: 'moderate', requiresTools: true } });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MODEL_CAPABILITY_INSUFFICIENT');
  assert.ok(r.blockers.length > 0);
});

test('model: a context too small for the task is reported as a blocker', () => {
  const r = mc.selectStrategy({ model: weak(), task: { complexity: 'complex', estimatedContextTokens: 40000 } });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MODEL_CONTEXT_INSUFFICIENT');
});

test('model: unreliable structured output forces schema-validated steps', () => {
  const r = mc.selectStrategy({ model: weak(), task: { complexity: 'moderate' } });
  assert.equal(r.strategy.requireSchemaValidation, true);
});

test('model: reliable structured output does not force schema validation', () => {
  const r = mc.selectStrategy({ model: strong(), task: { complexity: 'moderate' } });
  assert.equal(r.strategy.requireSchemaValidation, false);
});

test('model: weak error recovery lowers the correction budget', () => {
  const a = mc.selectStrategy({ model: strong(), task: { complexity: 'moderate' } });
  const b = mc.selectStrategy({ model: weak(), task: { complexity: 'moderate' } });
  assert.ok(b.strategy.maxCorrections < a.strategy.maxCorrections);
});

test('model: a paid fallback is never proposed', () => {
  const r = mc.selectStrategy({ model: weak(), task: { complexity: 'complex' } });
  assert.equal(r.strategy.paidFallback, false);
  assert.ok(!JSON.stringify(r).includes('paidFallback":true'));
});

test('model: an unknown capability value is refused rather than guessed', () => {
  const r = mc.selectStrategy({ model: strong({ coding: 'excellent' }), task: { complexity: 'moderate' } });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MODEL_DESCRIPTOR_INVALID');
});

test('model: a missing descriptor field is refused', () => {
  const m = strong();
  delete m.contextTokens;
  const r = mc.selectStrategy({ model: m, task: { complexity: 'moderate' } });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MODEL_DESCRIPTOR_INVALID');
});

test('model: strategy selection is deterministic', () => {
  const a = JSON.stringify(mc.selectStrategy({ model: weak(), task: { complexity: 'complex' } }));
  const b = JSON.stringify(mc.selectStrategy({ model: weak(), task: { complexity: 'complex' } }));
  assert.equal(a, b);
});

test('model: the descriptor is not mutated', () => {
  const m = weak();
  const before = JSON.stringify(m);
  mc.selectStrategy({ model: m, task: { complexity: 'moderate' } });
  assert.equal(JSON.stringify(m), before);
});
