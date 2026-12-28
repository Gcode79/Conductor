'use strict';

// Domain leadership registry (SOP-06 §7): frozen descriptors, metadata-only
// planning views, body loading at dispatch, conformance validation, and
// deterministic domain matching. This slice is registry-only - prompt and
// runtime binding land in later slices; no live dispatch happens here.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  DOMAIN_DESCRIPTORS, FALLBACK_DOMAIN_ID, ROLE_IDS, AUTHORITY_NOTE,
  listDomains, domainById, loadLeadership, matchDomains,
  validateDomainLeadership, validateDomainLeaderships
} = require('../src/core/domain');
const { DESCRIPTORS: CAPABILITIES } = require('../src/core/capability');
const { ROLES } = require('../src/core/roles');

const TMP = path.join(__dirname, 'fixtures', `tmp-domain-leadership-${process.pid}`);

describe('domain leadership registry conformance', () => {
  it('validateDomainLeaderships passes on the shipped registry', () => {
    assert.deepEqual(validateDomainLeaderships(), { ok: true, issues: [] });
    for (const d of DOMAIN_DESCRIPTORS) {
      assert.deepEqual(validateDomainLeadership(d), [], d.id);
    }
  });

  it('covers the operator-named domains plus assurance and fallback', () => {
    const ids = DOMAIN_DESCRIPTORS.map((d) => d.id);
    for (const id of [
      'backend-engineering', 'frontend-engineering', 'web-design-leadership',
      'marketing', 'lead-nurture', 'research', 'shopping-procurement', 'scaling',
      'security-review', 'dependency-audit', 'verification', FALLBACK_DOMAIN_ID
    ]) {
      assert.ok(ids.includes(id), `missing domain ${id}`);
    }
    const fallbacks = DOMAIN_DESCRIPTORS.filter((d) => d.fallback === true);
    assert.equal(fallbacks.length, 1);
    assert.equal(fallbacks[0].id, 'generalist-principal');
    assert.deepEqual(fallbacks[0].tags, [], 'fallback never scores by tag');
  });

  it('every titleByRole key is a spine role; related ids resolve', () => {
    const domainIds = new Set(DOMAIN_DESCRIPTORS.map((d) => d.id));
    const capabilityIds = new Set(CAPABILITIES.map((c) => c.id));
    for (const d of DOMAIN_DESCRIPTORS) {
      for (const role of Object.keys(d.titleByRole)) {
        assert.ok(ROLE_IDS.includes(role), `${d.id}: ${role}`);
        assert.ok(ROLES[role], `${d.id}: ${role} exists in roles.js`);
      }
      for (const rel of d.relatedDomains) assert.ok(domainIds.has(rel), `${d.id} -> ${rel}`);
      for (const rel of d.relatedCapabilities) assert.ok(capabilityIds.has(rel), `${d.id} -> ${rel}`);
    }
  });

  it('validator rejects tampered descriptors with specific issues', () => {
    const base = structuredClone(DOMAIN_DESCRIPTORS.find((d) => d.id === 'frontend-engineering'));
    const cases = [
      [(d) => { d.excellenceBar = 'too short'; }, /excellenceBar must be at least 40 characters/],
      [(d) => { d.signaturePractices = d.signaturePractices.slice(0, 4); }, /signaturePractices must be exactly 5/],
      [(d) => { d.qualityGates = d.qualityGates.slice(0, 2); }, /qualityGates must be at least 3/],
      [(d) => { d.antiPatterns = [...d.antiPatterns, 'one too many']; }, /antiPatterns must be exactly 3/],
      [(d) => { delete d.titleByRole.Builder; }, /must carry a lead title for Builder/],
      [(d) => { d.titleByRole.Wizard = 'Grand Wizard'; }, /not a spine role/],
      [(d) => { d.version = 0; }, /version must be a positive integer/],
      [(d) => { d.tags = []; }, /tags must be non-empty/]
    ];
    for (const [mutate, pattern] of cases) {
      const bad = structuredClone(base);
      mutate(bad);
      const issues = validateDomainLeadership(bad);
      assert.ok(issues.some((i) => pattern.test(i)), `${pattern} in ${JSON.stringify(issues)}`);
    }
  });
});

describe('progressive disclosure', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('planning metadata never carries leadership body fields', () => {
    const listed = listDomains();
    assert.equal(listed.length, DOMAIN_DESCRIPTORS.length);
    for (const meta of listed) {
      assert.equal('excellenceBar' in meta, false, meta.id);
      assert.equal('signaturePractices' in meta, false, meta.id);
      assert.equal('qualityGates' in meta, false, meta.id);
      assert.equal('antiPatterns' in meta, false, meta.id);
      assert.equal(meta.leadershipVersion, 1, meta.id);
      assert.ok(meta.titleByRole.Builder, `${meta.id} Builder title visible to planning`);
    }
    const matched = matchDomains({ text: 'build a responsive frontend component' });
    assert.equal('qualityGates' in matched.selected[0], false);
  });

  it('registry is frozen and returned copies cannot mutate it', () => {
    assert.ok(Object.isFrozen(DOMAIN_DESCRIPTORS));
    assert.ok(Object.isFrozen(DOMAIN_DESCRIPTORS[0].titleByRole));
    const meta = listDomains().find((d) => d.id === 'scaling');
    meta.titleByRole.Builder = 'Tampered';
    meta.tags.push('tampered');
    const fresh = domainById('scaling');
    assert.equal(fresh.titleByRole.Builder, 'Lead Performance Engineer');
    assert.ok(!fresh.tags.includes('tampered'));
    const body = loadLeadership('scaling');
    body.qualityGates.push('tampered gate');
    assert.ok(!loadLeadership('scaling').qualityGates.includes('tampered gate'));
  });

  it('loadLeadership returns the full card for bound domains, null for unknown', () => {
    const nurture = loadLeadership('lead-nurture');
    assert.equal(nurture.titleByRole.Builder, 'Head of Lifecycle Marketing');
    assert.equal(nurture.titleByRole.Verifier, 'Consent & Claims Verification Lead');
    assert.equal(nurture.signaturePractices.length, 5);
    assert.ok(nurture.qualityGates.length >= 3);
    assert.equal(nurture.antiPatterns.length, 3);
    assert.ok(nurture.qualityGates.some((g) => g.includes('suppressed')), 'suppression negative control is a gate');
    assert.ok(nurture.authorityNote.includes('widens no permitted operations'));
    assert.equal(loadLeadership('no-such-domain'), null);
    assert.equal(domainById('no-such-domain'), null);
  });
});

describe('deterministic domain matching', () => {
  const top = (text) => matchDomains({ text }).selected.map((d) => d.id);

  it('binds the operator-named fields from intent text', () => {
    assert.ok(top('implement a responsive frontend component with accessibility checks').includes('frontend-engineering'));
    assert.ok(top('design a landing page with strong visual hierarchy and typography').includes('web-design-leadership'));
    assert.ok(top('plan a marketing campaign for our audience positioning').includes('marketing'));
    assert.ok(top('build a nurture email sequence for consented leads in our crm').includes('lead-nurture'));
    assert.ok(top('research the landscape and compare sources for a briefing').includes('research'));
    assert.ok(top('compare vendors for this purchase, procurement shortlist').includes('shopping-procurement'));
    assert.ok(top('profile the bottleneck and scale throughput capacity').includes('scaling'));
    assert.ok(top('build the backend api service and database endpoint').includes('backend-engineering'));
  });

  it('unclassified or empty intent falls back to generalist-principal, never dead-ends', () => {
    const empty = matchDomains({ text: '' });
    assert.deepEqual(empty.selected, []);
    assert.equal(empty.fallbackDomainId, 'generalist-principal');
    const generic = matchDomains({ text: 'do a thing please' });
    assert.deepEqual(generic.selected, []);
    assert.equal(generic.fallbackDomainId, FALLBACK_DOMAIN_ID);
    // The fallback itself is never tag-selected.
    assert.ok(!top('generalist principal consulting task').includes(FALLBACK_DOMAIN_ID));
  });

  it('matching is deterministic across calls', () => {
    const a = matchDomains({ text: 'frontend component accessibility' });
    const b = matchDomains({ text: 'frontend component accessibility' });
    assert.deepEqual(a, b);
  });
});
