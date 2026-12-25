'use strict';

// Benchmark evidence acceptance.
//
// A verifier name and a well-formed digest are not proof of verification, and
// aggregate structure is not proof of execution. Acceptance requires a versioned
// schema, the accepted verdict, every mandatory check present exactly once and
// satisfied, artifact digests recomputed from actual bytes, and an independent
// verifier bound through Conductor's existing trusted verifier infrastructure.
//
// Outcomes:
//   NOT_EVALUATED  required evidence unavailable
//   STRUCTURE_ONLY structure validated, independent acceptance not established
//   PASS           every applicable requirement mechanically verified
//   FAIL           invalid, contradictory, failed, tampered or unacceptable

const crypto = require('node:crypto');
const verifier = require('../../src/core/verifier');

const SCHEMA_VERSION = 'conductor.benchmark-evidence/v1';
const ACCEPTED_VERDICT = 'BENCHMARK_SANDBOX_VERIFIED';
const REQUIRED_CHECKS = Object.freeze([
  'assignment-integrity',
  'workspace-isolation',
  'transport-interception',
  'artifact-capture',
  'acceptance-suite'
]);
// The two benchmark arms. An unexpected arm is refused rather than ignored, so a
// record cannot be replayed from a different arm or invented arm.
const BENCHMARK_ARMS = Object.freeze(['A', 'B']);
// The frozen acceptance-suite manifest digest. A record must bind the exact suite
// that scored it; a record bound to any other suite is not comparable.
const ACCEPTANCE_SUITE_SHA256 = '950afe1ece1b2e182ac58104d4886e720668283bd3f7a0e8e5029f60280ae4b5';
const SHA256_HEX = /^[0-9a-f]{64}$/;
const COMMIT_HEX = /^[0-9a-f]{40}$/;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const NOT_EVALUATED = 'NOT_EVALUATED';
const STRUCTURE_ONLY = 'STRUCTURE_ONLY';
const PASS = 'PASS';
const FAIL = 'FAIL';

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Validate one run's evidence record against the versioned schema.
function validateBenchmarkEvidence({ record, readArtifact, registry, manifest }) {
  const errors = [];
  const err = (m) => errors.push(m);
  const fail = (code) => ({ outcome: FAIL, code, errors, checks: [] });

  if (!record || typeof record !== 'object' || Array.isArray(record)) return fail('MISSING_RECORD');
  // A record with no schema version is historical evidence produced before the
  // versioned contract existed. It is not invalid, but it cannot satisfy the
  // accepted schema, so it is reported as unavailable rather than accepted or
  // condemned. A record that claims a different version is a hard failure.
  if (record.schemaVersion === undefined) {
    return { outcome: NOT_EVALUATED, code: 'LEGACY_SCHEMA', errors: ['record has no schemaVersion'], checks: [] };
  }
  if (record.schemaVersion !== SCHEMA_VERSION) return fail('UNSUPPORTED_SCHEMA');
  if (typeof record.runId !== 'string' || !RUN_ID.test(record.runId)) err('runId missing or malformed');
  if (!SHA256_HEX.test(String(record.assignmentSha256 || ''))) err('assignmentSha256 missing or malformed');
  if (!COMMIT_HEX.test(String(record.sourceCommit || ''))) err('sourceCommit missing or malformed');
  if (!BENCHMARK_ARMS.includes(record.arm)) {
    err(`arm ${JSON.stringify(record.arm)} is not an expected benchmark arm`);
  }
  if (!SHA256_HEX.test(String(record.acceptanceSuiteSha256 || ''))) {
    err('acceptanceSuiteSha256 missing or malformed');
  } else if (record.acceptanceSuiteSha256 !== ACCEPTANCE_SUITE_SHA256) {
    err(`acceptanceSuiteSha256 ${record.acceptanceSuiteSha256} does not match the frozen acceptance suite`);
  }
  const identity = typeof record.executionIdentity === 'string' ? record.executionIdentity : '';
  if (identity.length === 0) err('executionIdentity missing');
  else if (verifier.SELF_ALIASES.test(identity)) err('executionIdentity is a self/placeholder alias');
  if (record.verdict !== ACCEPTED_VERDICT) {
    err(`verdict ${JSON.stringify(record.verdict)} is not the accepted verdict ${ACCEPTED_VERDICT}`);
  }

  const steps = Array.isArray(record.steps) ? record.steps : null;
  if (!steps || steps.length === 0) err('steps missing or empty');
  const seen = new Set();
  for (const s of steps || []) {
    if (!s || typeof s.id !== 'string' || s.id.length === 0) {
      err('step without an id');
      continue;
    }
    if (seen.has(s.id)) {
      err(`duplicate check record: ${s.id}`);
      continue;
    }
    seen.add(s.id);
    if (typeof s.ok !== 'boolean') {
      err(`check ${s.id} has no boolean outcome`);
      continue;
    }
    if (s.ok !== true) err(`check ${s.id} did not satisfy its acceptance condition`);
  }
  for (const id of REQUIRED_CHECKS) if (!seen.has(id)) err(`mandatory check missing: ${id}`);
  for (const id of seen) if (!REQUIRED_CHECKS.includes(id)) err(`unexpected check record: ${id}`);

  const artifacts = Array.isArray(record.artifacts) ? record.artifacts : null;
  if (!artifacts || artifacts.length === 0) err('artifacts missing or empty');
  const artifactPaths = new Set();
  let unavailable = 0;
  for (const a of artifacts || []) {
    if (!a || typeof a.path !== 'string' || a.path.length === 0) {
      err('artifact without a path');
      continue;
    }
    if (artifactPaths.has(a.path)) {
      err(`duplicate artifact record: ${a.path}`);
      continue;
    }
    artifactPaths.add(a.path);
    if (!SHA256_HEX.test(String(a.sha256 || ''))) {
      err(`artifact digest malformed: ${a.path}`);
      continue;
    }
    let bytes;
    try {
      bytes = readArtifact(a.path);
    } catch {
      bytes = undefined;
    }
    if (bytes === undefined || bytes === null) {
      unavailable += 1;
      continue;
    }
    const got = sha256(bytes);
    if (got !== a.sha256) err(`artifact digest mismatch: ${a.path} recorded=${a.sha256} recomputed=${got}`);
  }
  if (unavailable > 0) {
    return { outcome: NOT_EVALUATED, code: 'ARTIFACT_BYTES_UNAVAILABLE', errors, checks: [...seen] };
  }
  if (errors.length > 0) return fail('INVALID_EVIDENCE');
  return validateIndependence({ record, identity, readArtifact, registry, manifest, errors, checks: [...seen] });
}

// Independence is established only through the trusted verifier registry and a
// digest recomputed from the acceptance artifact bytes. A verifier name, a
// formatted digest, or a marker object is never accepted as proof.
function validateIndependence({ record, identity, readArtifact, registry, manifest, errors, checks }) {
  const err = (m) => errors.push(m);
  const iv = record.independentValidation;
  if (!iv || typeof iv !== 'object' || Array.isArray(iv)) {
    return { outcome: STRUCTURE_ONLY, code: 'NO_INDEPENDENT_VALIDATION', errors, checks };
  }
  if (typeof iv.verifierId !== 'string' || iv.verifierId.length === 0) err('independentValidation.verifierId missing');
  if (typeof iv.producerId !== 'string' || iv.producerId.length === 0) {
    err('independentValidation.producerId missing');
  } else if (verifier.normalizeIdentity(iv.producerId) !== verifier.normalizeIdentity(identity)) {
    err('independentValidation.producerId does not match executionIdentity');
  }
  if (!SHA256_HEX.test(String(iv.acceptanceSha256 || ''))) err('independentValidation.acceptanceSha256 malformed');
  if (typeof iv.acceptancePath !== 'string' || iv.acceptancePath.length === 0) err('independentValidation.acceptancePath missing');

  let acceptanceBytes;
  try {
    acceptanceBytes = readArtifact(iv.acceptancePath);
  } catch {
    acceptanceBytes = undefined;
  }
  if (acceptanceBytes === undefined || acceptanceBytes === null) {
    return { outcome: NOT_EVALUATED, code: 'ACCEPTANCE_BYTES_UNAVAILABLE', errors, checks };
  }
  if (errors.length > 0) return { outcome: FAIL, code: 'INVALID_INDEPENDENT_VALIDATION', errors, checks };

  const verdict = verifier.validateVerification({
    producerId: identity,
    binding: { verifierId: iv.verifierId, evidenceId: iv.acceptancePath, evidenceHash: iv.acceptanceSha256 },
    registry,
    evidenceContent: acceptanceBytes,
    manifest
  });
  if (!verdict.ok) {
    return { outcome: FAIL, code: verdict.code, errors: [...errors, verdict.reason], checks };
  }
  return { outcome: PASS, code: verdict.code, errors, checks };
}

// Every applicable run must qualify before aggregate acceptance is reported.
function validateBenchmarkEvidenceSet({ runs }) {
  const list = Array.isArray(runs) ? runs : [];
  if (list.length === 0) return { outcome: NOT_EVALUATED, code: 'NO_RUNS', runs: [] };
  const outcomes = list.map((r) => r && r.outcome);
  if (outcomes.some((o) => o === FAIL)) return { outcome: FAIL, code: 'RUN_FAILED', runs: list };
  if (outcomes.some((o) => o === NOT_EVALUATED)) return { outcome: NOT_EVALUATED, code: 'RUN_NOT_EVALUATED', runs: list };
  if (outcomes.some((o) => o === STRUCTURE_ONLY)) return { outcome: STRUCTURE_ONLY, code: 'RUN_STRUCTURE_ONLY', runs: list };
  return { outcome: PASS, code: 'ALL_RUNS_VERIFIED', runs: list };
}

module.exports = {
  validateBenchmarkEvidence,
  validateBenchmarkEvidenceSet,
  SCHEMA_VERSION,
  ACCEPTED_VERDICT,
  REQUIRED_CHECKS,
  BENCHMARK_ARMS,
  ACCEPTANCE_SUITE_SHA256,
  NOT_EVALUATED,
  STRUCTURE_ONLY,
  PASS,
  FAIL,
  sha256
};
