'use strict';

// Observation provenance (Priority 5).
//
// A quality observation is only evidence if a named mechanism produced it against
// a real artifact snapshot. A caller-supplied label, a caller-supplied digest, a
// self-reported count and a declared role are all claims. Each of them is refused
// here, and the exact bypass that reached score 100 on an application that was
// never built is reproduced and refused.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..');
const op = require(path.join(ROOT, 'src/harness/observation-provenance.js'));
const er = require(path.join(ROOT, 'src/harness/engineering-run.js'));
const { SNAPSHOT_ROOT, PRODUCED_AT, buildObservations } = require(path.join(ROOT, 'test/helpers/observation-fixture.js'));

const BASE = JSON.parse(fs.readFileSync(path.join(ROOT, 'sandbox/fixtures/engineering-candidate.json'), 'utf8'));
const DIGEST = op.snapshotDigest(SNAPSHOT_ROOT).sha256;

function candidate(over = {}) {
  const core = JSON.parse(JSON.stringify(BASE));
  const observed = buildObservations({
    runId: core.runId,
    designManifest: core.designManifest,
    backendManifest: core.backendManifest,
    requirements: core.requirements
  });
  return { ...core, ...observed, ...over };
}

function emptyDir() {
  const dir = fs.mkdtempSync(path.join(ROOT, 'sandbox/fixtures/empty-'));
  return dir;
}

test('provenance: the snapshot digest is recomputed from real bytes', () => {
  const d = op.snapshotDigest(SNAPSHOT_ROOT);
  assert.equal(d.ok, true, d.code);
  assert.match(d.sha256, /^[0-9a-f]{64}$/);
  assert.ok(d.files >= 4);
});

test('provenance: a snapshot with no files cannot be observed', () => {
  const dir = emptyDir();
  try {
    const d = op.snapshotDigest(dir);
    assert.equal(d.ok, false);
    assert.equal(d.code, 'SNAPSHOT_EMPTY');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('provenance: an unreadable snapshot is refused, never assumed empty', () => {
  const d = op.snapshotDigest(path.join(ROOT, 'sandbox/fixtures/does-not-exist'));
  assert.equal(d.ok, false);
  assert.equal(d.code, 'SNAPSHOT_UNREADABLE');
});

test('provenance: an unknown mechanism cannot produce a record', () => {
  const r = op.createObservationRecord({
    runId: 'run-1',
    mechanism: 'caller-asserted',
    snapshotSha256: DIGEST,
    observations: { visual: { criteriaMet: 18, criteriaTotal: 18 } },
    criteria: ['DQ-SECTIONS'],
    producedAt: PRODUCED_AT
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'OBSERVATION_MECHANISM_UNKNOWN');
});

test('provenance: a mechanism cannot observe a dimension outside its scope', () => {
  const r = op.createObservationRecord({
    runId: 'run-1',
    mechanism: 'design-quality',
    snapshotSha256: DIGEST,
    observations: { security: { criteriaMet: 10, criteriaTotal: 10 } },
    criteria: ['DQ-SECTIONS'],
    producedAt: PRODUCED_AT
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'OBSERVATION_MECHANISM_SCOPE');
});

test('provenance: a genuine record verifies against its run and snapshot', () => {
  const built = buildObservations({ runId: 'run-1', requirements: ['RQ-1'] });
  for (const record of built.observations) {
    const v = op.verifyObservationRecord(record, { runId: 'run-1', snapshotSha256: DIGEST });
    assert.equal(v.ok, true, `${record.mechanism}: ${v.code}`);
  }
});

test('provenance: a tampered observation is refused by digest recomputation', () => {
  const built = buildObservations({ runId: 'run-1', requirements: ['RQ-1'] });
  const forged = JSON.parse(JSON.stringify(built.observations[0]));
  forged.observations.visual = { criteriaMet: 18, criteriaTotal: 18 };
  const v = op.verifyObservationRecord(forged, { runId: 'run-1', snapshotSha256: DIGEST });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'OBSERVATION_DIGEST_MISMATCH');
});

test('provenance: a record cannot be substituted across runs', () => {
  const built = buildObservations({ runId: 'run-1', requirements: ['RQ-1'] });
  const v = op.verifyObservationRecord(built.observations[0], { runId: 'run-2', snapshotSha256: DIGEST });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'OBSERVATION_RUN_MISMATCH');
});

test('provenance: a record cannot be substituted across snapshots', () => {
  const built = buildObservations({ runId: 'run-1', requirements: ['RQ-1'] });
  const v = op.verifyObservationRecord(built.observations[0], {
    runId: 'run-1',
    snapshotSha256: 'c'.repeat(64)
  });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'OBSERVATION_SNAPSHOT_MISMATCH');
});

test('provenance: a stale record is refused', () => {
  const built = buildObservations({ runId: 'run-1', requirements: ['RQ-1'] });
  const v = op.verifyObservationRecord(built.observations[0], {
    runId: 'run-1',
    snapshotSha256: DIGEST,
    nowMs: Date.parse(PRODUCED_AT) + op.DEFAULT_MAX_AGE_MS + 1000
  });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'OBSERVATION_STALE');
});

test('provenance: a dimension is credited from the record, not from the caller total', () => {
  const built = buildObservations({
    runId: 'run-1',
    designManifest: BASE.designManifest,
    backendManifest: BASE.backendManifest,
    requirements: ['RQ-1']
  });
  const gated = op.gateDimensions(
    { visual: { criteriaMet: 999, criteriaTotal: 999 } },
    built.observations,
    { runId: 'run-1', snapshotSha256: DIGEST }
  );
  assert.equal(gated.dimensions.visual.measured, true);
  assert.equal(gated.dimensions.visual.criteriaMet, 18);
  assert.equal(gated.dimensions.visual.criteriaTotal, 18);
});

test('provenance: a dimension with no verified record is unverified and earns zero', () => {
  const gated = op.gateDimensions(
    { visual: { criteriaMet: 18, criteriaTotal: 18 } },
    [],
    { runId: 'run-1', snapshotSha256: DIGEST }
  );
  assert.equal(gated.dimensions.visual.measured, false);
  assert.equal(gated.dimensions.visual.criteriaMet, 0);
  assert.deepEqual(gated.unverified, ['visual']);
});

// The exact bypass demonstrated before remediation: caller-supplied tool and
// browser labels on an application that was never built reached score 100.
test('F-01: caller-supplied tool and browser labels no longer reach acceptance', () => {
  const forged = JSON.parse(JSON.stringify(BASE));
  forged.provenance = { design: 'tool', backend: 'tool', functional: 'tool', browser: 'browser' };
  const r = er.runEngineering(forged);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SNAPSHOT_REQUIRED');
  assert.notEqual(r.code, 'ENGINEERING_ACCEPTED');
});

test('F-01: trusted-looking labels with a real snapshot but no records are refused', () => {
  const forged = candidate();
  delete forged.observations;
  forged.provenance = { design: 'tool', backend: 'tool', functional: 'tool', browser: 'browser' };
  const r = er.runEngineering(forged);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_OBSERVATIONS_UNVERIFIED');
});

test('F-01: fabricated observations carrying a caller digest are refused', () => {
  const forged = candidate();
  forged.observations = forged.observations.map((record) => ({
    ...record,
    observations: Object.fromEntries(
      Object.keys(record.observations).map((k) => [k, { criteriaMet: 99, criteriaTotal: 99 }])
    )
  }));
  const r = er.runEngineering(forged);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_OBSERVATIONS_UNVERIFIED');
});

test('F-01: an application that was never built cannot be accepted', () => {
  const forged = candidate();
  const dir = emptyDir();
  try {
    forged.snapshot = { root: dir };
    const r = er.runEngineering(forged);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'SNAPSHOT_EMPTY');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('F-01: observations from another run cannot be substituted', () => {
  const forged = candidate();
  forged.runId = 'run-2';
  const r = er.runEngineering(forged);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_OBSERVATIONS_UNVERIFIED');
});

test('F-01: a producer-controlled review identity is refused', () => {
  const forged = candidate();
  forged.producerIdentityHash = 'a'.repeat(64);
  forged.review = op.createReviewAttestation({
    runId: forged.runId,
    snapshotSha256: DIGEST,
    reviewerIdentityHash: 'a'.repeat(64),
    reviewerRole: 'Reviewer',
    decision: 'ACCEPT',
    producedAt: PRODUCED_AT
  }).attestation;
  const r = er.runEngineering(forged);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REVIEW_UNVERIFIED');
  assert.equal(r.detail, 'REVIEW_SELF_ATTESTED');
});

test('F-01: a tampered review attestation is refused', () => {
  const forged = candidate();
  forged.review = { ...forged.review, decision: 'REJECT' };
  const r = er.runEngineering(forged);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ENGINEERING_REVIEW_UNVERIFIED');
  assert.equal(r.detail, 'REVIEW_DIGEST_MISMATCH');
});

test('F-01: valid independently collected observations remain eligible', () => {
  const r = er.runEngineering(candidate());
  assert.equal(r.ok, true, JSON.stringify(r.blockers));
  assert.equal(r.code, 'ENGINEERING_ACCEPTED');
  assert.equal(r.acceptance.score, 100);
  assert.equal(r.snapshotSha256, DIGEST);
  assert.equal(r.observationDigests.length, 3);
});
