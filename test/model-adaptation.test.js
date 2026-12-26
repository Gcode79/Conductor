'use strict';

// Model adaptation consumption (Priority 4).
//
// model-capability must influence the actual engineering run, not sit unused.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const er = require(path.join(ROOT, 'src/harness/engineering-run.js'));
const { buildObservations } = require(path.join(ROOT, 'test/helpers/observation-fixture.js'));

const BASE = JSON.parse(fs.readFileSync(path.join(ROOT, 'sandbox/fixtures/engineering-candidate.json'), 'utf8'));

const STRONG = Object.freeze({
  id: 'strong-model',
  toolCalling: 'reliable',
  reasoning: 'high',
  contextTokens: 200000,
  structuredOutput: 'reliable',
  coding: 'high',
  errorRecovery: 'strong'
});

const WEAK = Object.freeze({
  id: 'weak-model',
  toolCalling: 'unreliable',
  reasoning: 'low',
  contextTokens: 8000,
  structuredOutput: 'unreliable',
  coding: 'low',
  errorRecovery: 'weak'
});

function withModel(model, task) {
  const c = JSON.parse(JSON.stringify(BASE));
  c.model = model;
  if (task) c.task = task;
  const observed = buildObservations({
    runId: c.runId,
    designManifest: c.designManifest,
    backendManifest: c.backendManifest,
    requirements: c.requirements
  });
  return { ...c, ...observed };
}

test('adaptation: a strong model yields a full-scope coarse strategy', () => {
  const r = er.runEngineering(withModel(STRONG, { complexity: 'moderate' }));
  assert.equal(r.ok, true, JSON.stringify(r.blockers));
  assert.equal(r.strategy.scope, 'FULL');
  assert.equal(r.strategy.decomposition, 'COARSE');
  assert.equal(r.strategy.modelSwitched, false);
  assert.equal(r.strategy.paidFallback, false);
});

test('adaptation: a weak model narrows scope and decomposes finely', () => {
  const r = er.runEngineering(withModel(WEAK, { complexity: 'moderate' }));
  assert.equal(r.ok, true, JSON.stringify(r.blockers));
  assert.equal(r.strategy.scope, 'NARROW');
  assert.equal(r.strategy.decomposition, 'FINE');
  assert.ok(r.strategy.adaptations.length > 0);
});

test('adaptation: a weak model reduces the correction budget', () => {
  const strong = er.runEngineering(withModel(STRONG));
  const weak = er.runEngineering(withModel(WEAK));
  assert.equal(strong.strategy.maxCorrections, 3);
  assert.equal(weak.strategy.maxCorrections, 1);
});

test('adaptation: the correction budget actually bounds remediation', () => {
  const c = withModel(WEAK);
  c.backendManifest.placeholders = { count: 1, fabricated: 0 };
  const r = er.runEngineering(c);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REMEDIATION_REQUIRED');
  assert.equal(r.lifecycle.iterations, 1);
});

test('adaptation: acceptance target is identical regardless of model', () => {
  const strong = er.runEngineering(withModel(STRONG));
  const weak = er.runEngineering(withModel(WEAK));
  assert.equal(strong.strategy.acceptanceTarget, weak.strategy.acceptanceTarget);
  assert.equal(strong.acceptance.target, weak.acceptance.target);
});

test('adaptation: a model without tool calling is blocked when the task needs tools', () => {
  const noTools = { ...STRONG, toolCalling: 'absent' };
  const r = er.runEngineering(withModel(noTools, { requiresTools: true }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MODEL_CAPABILITY_INSUFFICIENT');
});

test('adaptation: a model with insufficient context is blocked, not truncated', () => {
  const r = er.runEngineering(withModel(WEAK, { estimatedContextTokens: 50000 }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MODEL_CONTEXT_INSUFFICIENT');
});

test('adaptation: an invalid descriptor is refused', () => {
  const r = er.runEngineering(withModel({ id: 'x' }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'MODEL_DESCRIPTOR_INVALID');
});

test('adaptation: no run ever switches model or falls back to a paid one', () => {
  for (const model of [STRONG, WEAK]) {
    const r = er.runEngineering(withModel(model));
    assert.equal(r.strategy.modelSwitched, false);
    assert.equal(r.strategy.paidFallback, false);
  }
});

test('adaptation: a run without a model descriptor still evaluates gates', () => {
  const r = er.runEngineering(withModel(null));
  assert.equal(r.ok, true);
  assert.equal(r.strategy, null);
});
