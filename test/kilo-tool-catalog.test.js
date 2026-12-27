'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { compareCatalogs, compareBytes, EXPECTED } = require('../scripts/verify-kilo-tool-catalog');

function fixture() {
  const baseline = ['read', 'edit', 'ecc_fixture_skill'];
  return { baseline, loaded: [...baseline, ...EXPECTED], removed: [...baseline] };
}

function assertRestricted(report) {
  assert.equal(report.scope, 'SUPPLIED_CATALOGS_ONLY');
  assert.equal(report.provenance, 'NOT_VERIFIED');
  assert.equal(report.nativeHostQualification, 'NOT_VERIFIED');
  assert.equal(report.execution, 'DISABLED');
  assert.equal(report.operationalReady, false);
  assert.equal(report.authorization, 'NONE');
  assert.equal(report.independentAcceptance, 'NOT_EVALUATED');
}

test('exact tool registration and removal delta is recognized, not native acceptance', () => {
  const evidence = fixture();
  const report = compareCatalogs(evidence);
  assert.equal(report.code, 'CATALOG_DELTA_VERIFIED');
  assert.equal(report.ok, true);
  assert.equal(report.snapshots.loaded.count - report.snapshots.baseline.count, 3);
  assert.equal(report.snapshots.baseline.sha256, report.snapshots.removed.sha256);
  assertRestricted(report);
  const shuffled = Object.fromEntries(Object.entries(evidence).map(([k, v]) => [k, [...v].reverse()]));
  assert.deepEqual(compareCatalogs(shuffled), report);
  assert.deepEqual(compareBytes(Buffer.from(JSON.stringify(evidence))), report);
  assert.equal(JSON.stringify(report).includes('ecc_fixture_skill'), false);
  assert.deepEqual(evidence, fixture());
});

test('preexisting Conductor tool collision is refused', () => {
  const evidence = fixture();
  evidence.baseline.push('conductor_status');
  assert.equal(compareCatalogs(evidence).code, 'CATALOG_BASELINE_COLLISION');
});

test('missing Conductor tool, missing baseline tool or extra tool all refuse', () => {
  for (const loaded of [
    fixture().loaded.filter(id => id !== 'conductor_preview'),
    fixture().loaded.filter(id => id !== 'ecc_fixture_skill'),
    [...fixture().loaded, 'unexpected_fixture_tool']
  ]) {
    const report = compareCatalogs({ ...fixture(), loaded });
    assert.equal(report.code, 'CATALOG_LOAD_DELTA_REFUSED');
    assert.equal(report.ok, false);
    assertRestricted(report);
    assert.equal(JSON.stringify(report).includes('unexpected_fixture_tool'), false);
  }
});

test('incomplete removal or baseline tool loss refuses', () => {
  for (const removed of [
    [...fixture().removed, 'conductor_status'],
    fixture().removed.filter(id => id !== 'read'),
    [...fixture().removed, 'unexpected_fixture_tool']
  ]) {
    assert.equal(compareCatalogs({ ...fixture(), removed }).code, 'CATALOG_REMOVAL_DELTA_REFUSED');
  }
});

test('invalid structure, duplicate IDs, invalid IDs and unexpected keys refuse', () => {
  for (const value of [null, [], {}, { ...fixture(), authorization: true },
    { ...fixture(), baseline: [] }, { ...fixture(), baseline: ['read', 'read'] },
    { ...fixture(), loaded: ['read', 42] }, { ...fixture(), removed: [' read'] },
    { ...fixture(), removed: ['read\u0000'] }, { ...fixture(), removed: ['x'.repeat(513)] },
    { ...fixture(), baseline: Array(4097).fill('read') }]) {
    const report = compareCatalogs(value);
    assert.equal(report.code, 'CATALOG_SNAPSHOT_INVALID');
    assertRestricted(report);
  }
});

test('malformed, non-UTF-8, empty and oversized serialized evidence refuses', () => {
  for (const bytes of [Buffer.from('{'), Buffer.from([0xff])]) {
    assert.equal(compareBytes(bytes).code, 'CATALOG_INPUT_INVALID');
  }
  for (const bytes of [null, Buffer.alloc(0), Buffer.alloc(1024 * 1024 + 1)]) {
    assert.equal(compareBytes(bytes).code, 'CATALOG_INPUT_SIZE_REFUSED');
  }
});
