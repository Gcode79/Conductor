'use strict';

// Capability-based agent selection and the pluggable security provider interface.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const sel = require(path.join(ROOT, 'src/core/agent-selection.js'));
const sec = require(path.join(ROOT, 'src/core/security-verification.js'));
const modelCapability = require(path.join(ROOT, 'src/harness/model-capability.js'));

const STRONG = { id: 'strong', toolCalling: 'reliable', reasoning: 'high', contextTokens: 200000, structuredOutput: 'reliable', coding: 'high', errorRecovery: 'strong' };
const WEAK = { id: 'weak', toolCalling: 'unreliable', reasoning: 'low', contextTokens: 8000, structuredOutput: 'unreliable', coding: 'low', errorRecovery: 'weak' };

test('selection: a strong agent outranks a weak one for the same task', () => {
  const r = sel.selectAgent({ task: { kind: 'backend' }, candidates: [WEAK, STRONG], evidence: {} });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.selected.modelId, 'strong');
  assert.ok(r.selected.score > r.ranked[1].score);
});

test('selection: selection is deterministic across repeated calls', () => {
  const a = JSON.stringify(sel.selectAgent({ task: { kind: 'backend' }, candidates: [WEAK, STRONG], evidence: {} }));
  const b = JSON.stringify(sel.selectAgent({ task: { kind: 'backend' }, candidates: [WEAK, STRONG], evidence: {} }));
  assert.equal(a, b);
});

test('selection: ties break on model id so assignment is stable', () => {
  const twin = { ...STRONG, id: 'aaa' };
  const r = sel.selectAgent({ task: { kind: 'backend' }, candidates: [STRONG, twin], evidence: {} });
  assert.equal(r.selected.modelId, 'aaa');
});

test('selection: local performance evidence can outrank declared capability', () => {
  const evidence = { 'weak::backend': { attempts: 10, accepted: 10 }, 'strong::backend': { attempts: 10, accepted: 1 } };
  const r = sel.selectAgent({ task: { kind: 'backend' }, candidates: [WEAK, STRONG], evidence });
  assert.equal(r.selected.modelId, 'weak');
  assert.equal(r.selected.proven, true);
});

test('selection: an unproven agent is eligible but marked unproven', () => {
  const r = sel.selectAgent({ task: { kind: 'backend' }, candidates: [STRONG], evidence: {} });
  assert.equal(r.selected.proven, false);
  assert.equal(r.selected.attempts, 0);
});

test('selection: a model with insufficient context is refused, not ranked', () => {
  const r = sel.selectAgent({ task: { kind: 'backend', estimatedContextTokens: 50000 }, candidates: [WEAK], evidence: {} });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NO_ELIGIBLE_AGENT');
  assert.ok(r.blockers.includes('MODEL_CONTEXT_INSUFFICIENT'));
});

test('selection: no candidates is a blocker, never a default agent', () => {
  const r = sel.selectAgent({ task: { kind: 'backend' }, candidates: [], evidence: {} });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NO_ELIGIBLE_AGENT');
});

test('selection: reassignment excludes the failed agent and keeps the target', () => {
  const r = sel.reassign({ task: { kind: 'backend' }, candidates: [STRONG, WEAK], evidence: {}, exclude: ['strong'] });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'AGENT_REASSIGNED');
  assert.equal(r.selected.modelId, 'weak');
  assert.equal(r.acceptanceTarget, modelCapability.ACCEPTANCE_TARGET);
  assert.equal(r.paidFallback, false);
});

test('selection: reassignment with no remaining agent reports a genuine blocker', () => {
  const r = sel.reassign({ task: { kind: 'backend' }, candidates: [STRONG], evidence: {}, exclude: ['strong'] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NO_SUITABLE_AGENT');
  assert.equal(r.paidFallback, false);
  assert.equal(r.acceptanceTarget, modelCapability.ACCEPTANCE_TARGET);
});

test('selection: recording an outcome is pure and accumulates', () => {
  const first = sel.recordOutcome({ evidence: {}, modelId: 'strong', taskKind: 'backend', accepted: true });
  assert.equal(first.ok, true);
  const second = sel.recordOutcome({ evidence: first.evidence, modelId: 'strong', taskKind: 'backend', accepted: false });
  assert.deepEqual(second.evidence['strong::backend'], { attempts: 2, accepted: 1 });
  assert.deepEqual(first.evidence['strong::backend'], { attempts: 1, accepted: 1 });
});

test('selection: performance is scoped per task kind', () => {
  const evidence = { 'strong::backend': { attempts: 4, accepted: 4 } };
  assert.equal(sel.performanceOf(evidence, 'strong', 'backend').proven, true);
  assert.equal(sel.performanceOf(evidence, 'strong', 'design').proven, false);
});

test('security: the local provider is available and zero cost', () => {
  const providers = sec.availableProviders();
  assert.deepEqual(providers.map((p) => p.id), ['local-policy']);
  assert.equal(providers[0].costUsd, 0);
});

test('security: Daybreak is registered unavailable with its recorded reason', () => {
  const daybreak = sec.listProviders().find((p) => p.id === 'daybreak');
  assert.equal(daybreak.state, 'unavailable');
  assert.match(daybreak.reason, /denied|ineligible/);
});

test('security: an unavailable provider is refused, never silently skipped', () => {
  const r = sec.verify({ providerId: 'daybreak', findings: [] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PROVIDER_UNAVAILABLE');
});

test('security: an unknown provider is refused', () => {
  const r = sec.verify({ providerId: 'nonexistent', findings: [] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PROVIDER_UNKNOWN');
});

test('security: local verification accepts well-formed findings', () => {
  const r = sec.verifyWithLocal({ findings: [{ location: 'src/a.js:10', severity: 'low', rule: 'x' }] });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.findings.length, 1);
  assert.equal(r.blocking, 0);
});

test('security: high severity findings are counted as blocking', () => {
  const r = sec.verifyWithLocal({ findings: [{ location: 'src/a.js:10', severity: 'high' }] });
  assert.equal(r.blocking, 1);
});

test('security: malformed findings are refused', () => {
  const r = sec.verifyWithLocal({ findings: [{ severity: 'low' }] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'FINDINGS_MALFORMED');
});

test('security: a provider cannot be registered at non-zero cost', () => {
  const r = sec.registerProvider({ id: 'paid-scanner', state: 'available', costUsd: 5 });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PROVIDER_NOT_ZERO_COST');
});

test('security: a provider cannot be registered in an unknown state', () => {
  const r = sec.registerProvider({ id: 'x', state: 'maybe', costUsd: 0 });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'PROVIDER_STATE_INVALID');
});

test('security: a registered available provider can contribute findings', () => {
  const reg = sec.registerProvider({ id: 'daybreak', name: 'Daybreak', state: 'available', costUsd: 0, requiresNetwork: true });
  assert.equal(reg.ok, true);
  const r = sec.verify({ overrides: reg.overrides, providerId: 'daybreak', findings: [{ location: 'a:1', severity: 'low' }] });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.providerId, 'daybreak');
});
