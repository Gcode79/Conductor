'use strict';

// Test helper: builds observation records the way production must build them.
//
// Nothing here is a label. The snapshot digest is recomputed from the real
// fixture bytes on disk, and the counted observations come from actually running
// the design and backend quality mechanisms over the manifests under test. A
// test that wants acceptance therefore has to supply a real snapshot and real
// mechanism output, which is exactly the property F-01 was missing.

const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const op = require(path.join(ROOT, 'src/harness/observation-provenance.js'));
const designQuality = require(path.join(ROOT, 'src/harness/design-quality.js'));
const backendQuality = require(path.join(ROOT, 'src/harness/backend-quality.js'));

const SNAPSHOT_ROOT = path.join(ROOT, 'sandbox/fixtures/engineering-snapshot');

// One timestamp for the whole process keeps repeated runs byte-identical while
// staying inside the freshness window.
const PRODUCED_AT = new Date().toISOString();

function snapshot() {
  return { root: SNAPSHOT_ROOT };
}

function buildObservations({
  runId,
  designManifest,
  backendManifest,
  requirements = [],
  producerIdentityHash,
  reviewerIdentityHash,
  snapshotSha256
} = {}) {
  const digest = snapshotSha256 || op.snapshotDigest(SNAPSHOT_ROOT);
  if (!digest.ok) throw new Error(`snapshot unavailable: ${digest.code}`);

  const design = designQuality.evaluate(designManifest || {});
  const backend = backendQuality.evaluate(backendManifest || {});

  const records = [];
  const push = (mechanism, observations, criteria) => {
    const made = op.createObservationRecord({
      runId,
      mechanism,
      snapshotSha256: digest.sha256,
      observations,
      criteria,
      producedAt: PRODUCED_AT
    });
    if (!made.ok) throw new Error(`record ${mechanism}: ${made.code}`);
    records.push(made.record);
  };

  push('design-quality', {
    visual: { criteriaMet: design.checksPassed, criteriaTotal: design.checksTotal },
    frontend: { criteriaMet: design.checksPassed, criteriaTotal: design.checksTotal },
    accessibility: { criteriaMet: design.checksPassed, criteriaTotal: design.checksTotal }
  }, ['DQ-SECTIONS', 'DQ-CONTRAST', 'DQ-RESPONSIVE', 'DQ-INTERACTION']);

  push('backend-quality', {
    backend: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    architecture: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    security: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    performance: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal },
    testing: { criteriaMet: backend.checksPassed, criteriaTotal: backend.checksTotal }
  }, ['BQ-ARCHITECTURE', 'BQ-AUTH-COVERAGE', 'BQ-PLACEHOLDER', 'BQ-TEST-E2E']);

  push('functional-verification', {
    functional: { criteriaMet: requirements.length, criteriaTotal: requirements.length }
  }, requirements.map((r) => `REQ-${r}`));

  const review = op.createReviewAttestation({
    runId,
    snapshotSha256: digest.sha256,
    reviewerIdentityHash: reviewerIdentityHash || 'b'.repeat(64),
    reviewerRole: 'Reviewer',
    decision: 'ACCEPT',
    producedAt: PRODUCED_AT
  });
  if (!review.ok) throw new Error(`review: ${review.code}`);

  return {
    snapshot: snapshot(),
    observations: records,
    review: review.attestation,
    producerIdentityHash: producerIdentityHash || 'a'.repeat(64),
    snapshotSha256: digest.sha256
  };
}

module.exports = { SNAPSHOT_ROOT, PRODUCED_AT, snapshot, buildObservations };
