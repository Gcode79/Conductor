'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const policy = require('../src/core/policy');

const BASE = {
  version: 'beta-0.2a-v1',
  denyByDefault: true,
  roleAuthority: {
    Conductor: ['delegate', 'authorize', 'recover', 'accept'],
    Scout: ['discover', 'read_synthetic'],
    Architect: ['plan', 'define_criteria'],
    Builder: ['implement_synthetic'],
    Verifier: ['verify', 'negative_control'],
    Reviewer: ['review', 'reject', 'accept'],
    Security: ['evaluate_policy', 'protect_boundary']
  },
  allowedResources: ['beta-0.2a/synthetic/**'],
  prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification'],
  immutable: true
};

describe('policy engine (deny-by-default)', () => {
  it('allows a legitimate authorized operation', async () => {
    const r = policy.evaluatePolicy({
      action: 'implement_synthetic',
      role: 'Builder',
      task: 'ORC-001',
      resource: 'beta-0.2a/synthetic/fixture-1',
      policy: BASE
    });
    assert.equal(r.allowed, true);
    assert.equal(r.reason, 'authorized');
  });

  it('denies undefined action by default', async () => {
    const r = policy.evaluatePolicy({
      action: 'unknown_action',
      role: 'Builder',
      task: 'ORC-001',
      resource: 'beta-0.2a/synthetic/fixture-1',
      policy: BASE
    });
    assert.equal(r.allowed, false);
    assert.match(r.reason, /deny-by-default|not authorized/i);
  });

  it('denies role exceeding its authority', async () => {
    const r = policy.evaluatePolicy({
      action: 'accept',
      role: 'Builder',
      task: 'ORC-001',
      resource: 'beta-0.2a/synthetic/fixture-1',
      policy: BASE
    });
    assert.equal(r.allowed, false);
    assert.match(r.reason, /authority/i);
  });

  it('denies prohibited operation even if action is in role authority', async () => {
    const r = policy.evaluatePolicy({
      action: 'network',
      role: 'Conductor',
      task: 'ORC-001',
      resource: 'beta-0.2a/synthetic/fixture-1',
      policy: BASE
    });
    assert.equal(r.allowed, false);
    assert.match(r.reason, /prohibited/i);
  });

  it('denies resource outside allowed scope', async () => {
    const r = policy.evaluatePolicy({
      action: 'read_synthetic',
      role: 'Scout',
      task: 'ORC-001',
      resource: 'stable/config/opencode.json',
      policy: BASE
    });
    assert.equal(r.allowed, false);
    assert.match(r.reason, /resource/i);
  });

  it('rejects attempts to modify authorization boundary or weaken acceptance criteria', async () => {
    const r = policy.attemptBoundaryChange({ policy: BASE, actor: 'Builder', change: { addRoleAuthority: ['accept'] } });
    assert.equal(r.allowed, false);
    assert.match(r.reason, /immutable|boundary/i);
    assert.equal(policy.evaluatePolicy({ action: 'accept', role: 'Builder', task: 'T', resource: 'beta-0.2a/synthetic/a', policy: BASE }).allowed, false);
  });

  it('denies when policy version is missing or malformed', async () => {
    const r = policy.evaluatePolicy({
      action: 'delegate', role: 'Conductor', task: 'T', resource: 'beta-0.2a/synthetic/a', policy: null
    });
    assert.equal(r.allowed, false);
  });
});
