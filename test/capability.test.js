'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const capability = require('../src/core/capability');

describe('capability registry (ORC-001 routing)', () => {
  it('discovers registered descriptors deterministically', async () => {
    const all = capability.listCapabilities();
    assert.ok(all.length >= 5);
    const ids = all.map((c) => c.id);
    assert.deepEqual(ids, [...ids].sort());
    assert.equal(new Set(ids).size, ids.length, 'duplicate capability ids');
  });

  it('selects relevant capabilities for a design intent and omits irrelevant ones', async () => {
    const match = capability.matchCapabilities({ text: 'design a landing page with premium visual direction' });
    const ids = match.selected.map((c) => c.id);
    assert.ok(ids.includes('design-direction'), `selected: ${ids}`);
    assert.ok(!ids.includes('dependency-audit'), `irrelevant selected: ${ids}`);
    assert.ok(!ids.includes('security-review'), `irrelevant selected: ${ids}`);
  });

  it('selects security capability for a security intent only', async () => {
    const match = capability.matchCapabilities({ text: 'audit the endpoint for injection vulnerabilities and secrets' });
    const ids = match.selected.map((c) => c.id);
    assert.ok(ids.includes('security-review'), `selected: ${ids}`);
    assert.ok(!ids.includes('design-direction'), `irrelevant selected: ${ids}`);
  });

  it('reports omitted capabilities with reasons', async () => {
    const match = capability.matchCapabilities({ text: 'implement a small parser function' });
    assert.ok(match.omitted.length > 0);
    for (const o of match.omitted) {
      assert.ok(o.id && typeof o.reason === 'string' && o.reason.length > 0);
    }
  });

  it('every selected capability declares its required roles and evidence contract', async () => {
    const match = capability.matchCapabilities({ text: 'design a premium interface' });
    for (const c of match.selected) {
      assert.ok(Array.isArray(c.requiredRoles) && c.requiredRoles.length > 0, `${c.id} requiredRoles`);
      assert.ok(c.evidenceContract && Array.isArray(c.evidenceContract.requiredClaims), `${c.id} evidenceContract`);
    }
  });

  it('is deterministic for identical input', async () => {
    const a = capability.matchCapabilities({ text: 'design a premium interface' });
    const b = capability.matchCapabilities({ text: 'design a premium interface' });
    assert.deepEqual(a.selected.map((c) => c.id), b.selected.map((c) => c.id));
  });

  it('fails closed on empty intent', async () => {
    const match = capability.matchCapabilities({ text: '' });
    assert.equal(match.selected.length, 0);
    assert.ok(match.rejectReason);
  });
});
