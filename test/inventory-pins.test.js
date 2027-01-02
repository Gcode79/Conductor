'use strict';

// Inventory pins (defect-free pass, review finding 10): sets that public
// docs enumerate must not drift silently — the ORC case inventory behind
// the README benchmark claim, and the synthetic external-asset metadata
// gate (selectForCommercialUse) that decides commercial usability.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const CASES = require('../src/harness/orc-cases');
const { SYNTHETIC_EXTERNAL, discoverExternalAssets, selectForCommercialUse, isSyntheticExternal, usableAsProvenance } = require('../src/harness/external-metadata');

describe('ORC case inventory pin', () => {
  it('is exactly ORC-001..014 + ORC-020..024, unique and frozen', () => {
    const ids = CASES.map((c) => c.id);
    const expected = [
      ...Array.from({ length: 14 }, (_, i) => `ORC-${String(i + 1).padStart(3, '0')}`),
      ...Array.from({ length: 5 }, (_, i) => `ORC-${String(i + 20).padStart(3, '0')}`),
    ];
    assert.deepEqual([...ids].sort(), expected);
    assert.equal(new Set(ids).size, ids.length, 'no duplicate case ids');
    assert.ok(Object.isFrozen(CASES), 'case list is frozen against runtime mutation');
    for (const c of CASES) {
      assert.ok(c.name && c.kind && c.text, `${c.id} carries name/kind/text`);
    }
  });

  it('README benchmark inventory wording still matches the pinned set', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
    assert.ok(readme.includes('ORC-001'), 'README names the ORC inventory range');
    assert.ok(readme.includes('ORC-020'), 'README names the ORC-020s range');
  });
});

describe('external-metadata commercial-use gate', () => {
  it('fixture set is frozen with the recorded licensing posture', () => {
    assert.ok(Object.isFrozen(SYNTHETIC_EXTERNAL));
    assert.deepEqual(SYNTHETIC_EXTERNAL.map((a) => a.id), ['ext-style-01', 'ext-icon-set-02', 'ext-font-03', 'ext-photo-04']);
    const photo = SYNTHETIC_EXTERNAL.find((a) => a.id === 'ext-photo-04');
    assert.equal(photo.license, 'UNVERIFIED');
    assert.equal(photo.commercialUse, false);
  });

  it('discovery matches tag tokens (prefix allowed), sorted by id, copies not references', () => {
    assert.deepEqual(discoverExternalAssets({ query: '' }), []);
    assert.deepEqual(discoverExternalAssets({ query: 'zzzznomatch' }), []);
    const hits = discoverExternalAssets({ query: 'premium typography' });
    assert.deepEqual(hits.map((h) => h.id), ['ext-font-03', 'ext-style-01']);
    hits[0].license = 'MUTATED';
    assert.equal(SYNTHETIC_EXTERNAL.find((a) => a.id === 'ext-font-03').license, 'OFL-1.1', 'results are copies');
  });

  it('provenance guard rejects every synthetic fixture and admits only live verified assets (V9)', () => {
    for (const a of SYNTHETIC_EXTERNAL) {
      assert.equal(isSyntheticExternal(a), true, a.id);
      assert.equal(usableAsProvenance(a), false, `${a.id} must never count as live provenance`);
    }
    assert.equal(usableAsProvenance({ provider: 'pexels', license: 'Pexels License', commercialUse: true, provenance: 'https://www.pexels.com/photo/1' }), true);
    assert.equal(usableAsProvenance({ provider: 'pexels', license: 'UNVERIFIED', commercialUse: true }), false);
    assert.equal(usableAsProvenance({ provider: 'pexels', license: 'Some License', commercialUse: false }), false);
    assert.equal(usableAsProvenance(null), false);
  });

  it('commercial selection admits verified-commercial assets and rejects unverified ones with reasons', () => {
    const visual = selectForCommercialUse({ query: 'visual' });
    assert.deepEqual(visual.selected.map((a) => a.id), ['ext-style-01']);
    assert.deepEqual(visual.rejected, [{ id: 'ext-photo-04', reason: 'license unverified' }]);
    const icons = selectForCommercialUse({ query: 'icon interface' });
    assert.deepEqual(icons.selected.map((a) => a.id), ['ext-icon-set-02']);
    assert.deepEqual(icons.rejected, []);
  });
});
