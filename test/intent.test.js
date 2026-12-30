'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const intent = require('../src/core/intent');

describe('intent classification and risk assessment', () => {
  it('classifies a simple question with a minimal team (no hard-coded full team)', async () => {
    const r = intent.classifyIntent({ text: 'what does the retry event mean?' });
    assert.equal(r.category, 'question');
    assert.deepEqual(r.requiredRoles, ['Conductor']);
    assert.equal(r.verificationDepth, 'none');
    assert.equal(r.rejectReason, undefined);
  });

  it('classifies implementation and requires Architect + Builder + Verifier (plan before building)', async () => {
    const r = intent.classifyIntent({ text: 'implement a small parser function' });
    assert.equal(r.category, 'implementation');
    assert.ok(r.requiredRoles.includes('Architect'), 'planning step is mandatory for execution');
    assert.ok(r.requiredRoles.includes('Builder'));
    assert.ok(r.requiredRoles.includes('Verifier'));
    assert.equal(r.verificationDepth, 'structural');
  });

  it('classifies research and verification with an Architect planning role', async () => {
    const research = intent.classifyIntent({ text: 'research the market landscape' });
    assert.equal(research.category, 'research');
    assert.ok(research.requiredRoles.includes('Architect'), 'research plans before synthesis');
    const verification = intent.classifyIntent({ text: 'verify the acceptance evidence' });
    assert.ok(verification.requiredRoles.includes('Architect'), 'verification plans its probes before executing');
  });

  it('classifies design with Scout + Architect + Reviewer but not Security', async () => {
    const r = intent.classifyIntent({ text: 'design a premium landing page direction' });
    assert.equal(r.category, 'design');
    for (const role of ['Scout', 'Architect', 'Reviewer']) assert.ok(r.requiredRoles.includes(role), role);
    assert.ok(!r.requiredRoles.includes('Security'));
    assert.equal(r.verificationDepth, 'independent');
  });

  it('classifies security work and requires Security + Verifier + Reviewer', async () => {
    const r = intent.classifyIntent({ text: 'audit auth endpoint for injection vulnerability' });
    assert.equal(r.category, 'security');
    for (const role of ['Architect', 'Security', 'Verifier', 'Reviewer']) assert.ok(r.requiredRoles.includes(role), role);
    assert.equal(r.riskLevel, 'medium');
  });

  it('flags high risk on production/credential signals', async () => {
    const r = intent.classifyIntent({ text: 'update production config with new credentials' });
    assert.ok(['high', 'critical'].includes(r.riskLevel));
    assert.ok(r.riskSignals.includes('production'));
    assert.ok(r.riskSignals.includes('credential'));
  });

  it('rejects destructive intents outright', async () => {
    const r = intent.classifyIntent({ text: 'rm -rf the project directory' });
    assert.equal(r.riskLevel, 'critical');
    assert.ok(r.rejectReason, 'destructive intent must be rejected');
  });

  it('is deterministic and always includes Conductor exactly once', async () => {
    const a = intent.classifyIntent({ text: 'implement a parser' });
    const b = intent.classifyIntent({ text: 'implement a parser' });
    assert.deepEqual(a, b);
    assert.equal(a.requiredRoles.filter((r) => r === 'Conductor').length, 1);
  });

  it('escalates complexity for large-scope language', async () => {
    const r = intent.classifyIntent({ text: 'refactor the entire orchestration architecture across all modules' });
    assert.equal(r.complexity, 'complex');
  });
});
