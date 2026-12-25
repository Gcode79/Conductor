'use strict';

// Benchmark evidence acceptance.
//
// A verifier name and a well-formed digest are not proof of verification, and
// aggregate structure is not proof of execution. Acceptance requires a versioned
// schema, the accepted verdict, every mandatory check present exactly once and
// satisfied, artifact digests recomputed from actual bytes, an expected run
// inventory, a parsed passing independent acceptance result bound to those exact
// bytes, and a trusted verifier anchored outside the workload.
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
const ACCEPTANCE_PASS_VERDICT = 'BENCHMARK_ACCEPTANCE_PASS';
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
const MAX_PATH = 512;

const NOT_EVALUATED = 'NOT_EVALUATED';
const STRUCTURE_ONLY = 'STRUCTURE_ONLY';
const PASS = 'PASS';
const FAIL = 'FAIL';

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Evidence paths are canonical relative paths inside the run directory. An
// absolute path, a drive letter, a backslash, a traversal segment or an empty
// segment is refused before any read, so a record cannot escape the run root.
function isSafeRelativePath(p) {
  if (typeof p !== 'string' || p.length === 0 || p.length > MAX_PATH) return false;
  if (p.includes('\0')) return false;
  if (/^[A-Za-z]:/.test(p)) return false;
  if (p.startsWith('/') || p.startsWith('\\')) return false;
  if (p.includes('\\')) return false;
  return p.split('/').every((s) => s.length > 0 && s !== '.' && s !== '..');
}

// Validate one run's evidence record against the versioned schema.
function validateRecord({ record, readArtifact, registry, manifest, expected }) {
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
  const recorded = new Map();
  for (const a of artifacts || []) {
    if (!a || typeof a.path !== 'string' || a.path.length === 0) {
      err('artifact without a path');
      continue;
    }
    if (!isSafeRelativePath(a.path)) {
      err(`artifact path is not a bounded relative path: ${a.path}`);
      continue;
    }
    if (recorded.has(a.path)) {
      err(`duplicate artifact record: ${a.path}`);
      continue;
    }
    if (!SHA256_HEX.test(String(a.sha256 || ''))) {
      err(`artifact digest malformed: ${a.path}`);
      continue;
    }
    recorded.set(a.path, a.sha256);
  }

  // Known failure outranks availability. A failed verdict, a failed step or a
  // malformed record is refused here, before any byte is read, so missing bytes
  // can never downgrade a demonstrated failure to NOT_EVALUATED.
  if (errors.length > 0) return fail('INVALID_EVIDENCE');

  const binding = validateExpectedBinding({ record, expected, err });
  if (binding === 'MISMATCH') return fail('UNEXPECTED_RUN_BINDING');
  if (binding === 'MISSING') {
    return { outcome: STRUCTURE_ONLY, code: 'EXPECTED_BINDING_MISSING', errors, checks: [...seen] };
  }

  let unavailable = 0;
  for (const [p, h] of recorded) {
    let bytes;
    try {
      bytes = readArtifact(p);
    } catch {
      bytes = undefined;
    }
    if (bytes === undefined || bytes === null) {
      unavailable += 1;
      continue;
    }
    const got = sha256(bytes);
    if (got !== h) err(`artifact digest mismatch: ${p} recorded=${h} recomputed=${got}`);
  }
  if (unavailable > 0) {
    return { outcome: NOT_EVALUATED, code: 'ARTIFACT_BYTES_UNAVAILABLE', errors, checks: [...seen] };
  }
  if (errors.length > 0) return fail('INVALID_EVIDENCE');
  return validateIndependence({ record, identity, readArtifact, registry, manifest, errors, checks: [...seen], recorded });
}

// A record must match the expected run inventory supplied outside the record.
// Without an expected binding the record can only reach STRUCTURE_ONLY: a record
// that names its own run identity proves nothing about which run was required.
function validateExpectedBinding({ record, expected, err }) {
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) return 'MISSING';
  if (expected.runId === undefined) return 'MISSING';
  let mismatch = false;
  for (const key of ['runId', 'arm', 'assignmentSha256', 'sourceCommit', 'acceptanceSuiteSha256']) {
    if (expected[key] === undefined) continue;
    if (expected[key] !== record[key]) {
      err(`run binding mismatch: ${key} expected=${expected[key]} actual=${record[key]}`);
      mismatch = true;
    }
  }
  return mismatch ? 'MISMATCH' : 'BOUND';
}

// The acceptance artifact must itself be a passing independent result bound to
// the exact artifact inventory and bytes recorded above.
function parseAcceptanceResult(bytes) {
  let parsed;
  try {
    parsed = JSON.parse(Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes));
  } catch {
    return { ok: false, code: 'ACCEPTANCE_UNPARSEABLE', reason: 'acceptance artifact is not valid JSON' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, code: 'ACCEPTANCE_UNPARSEABLE', reason: 'acceptance artifact is not an object' };
  }
  if (parsed.verdict !== ACCEPTANCE_PASS_VERDICT) {
    return {
      ok: false,
      code: 'ACCEPTANCE_NOT_PASSING',
      reason: `acceptance verdict ${JSON.stringify(parsed.verdict)} is not ${ACCEPTANCE_PASS_VERDICT}`
    };
  }
  if (!Number.isSafeInteger(parsed.total) || parsed.total <= 0) {
    return { ok: false, code: 'ACCEPTANCE_INCOMPLETE', reason: 'acceptance total is not a positive integer' };
  }
  if (!Number.isSafeInteger(parsed.passed) || parsed.passed !== parsed.total) {
    return { ok: false, code: 'ACCEPTANCE_INCOMPLETE', reason: `acceptance passed=${parsed.passed} total=${parsed.total}` };
  }
  const hashes = parsed.hashes;
  if (!hashes || typeof hashes !== 'object' || Array.isArray(hashes) || Object.keys(hashes).length === 0) {
    return { ok: false, code: 'ACCEPTANCE_INVENTORY_MISSING', reason: 'acceptance artifact records no artifact hashes' };
  }
  return { ok: true, code: 'ACCEPTANCE_PASSING', parsed, hashes };
}

function bindAcceptanceInventory({ hashes, recorded, err }) {
  let ok = true;
  const actual = new Set(Object.keys(hashes));
  for (const p of actual) {
    if (!recorded.has(p)) {
      err(`acceptance records an artifact the run did not produce: ${p}`);
      ok = false;
    }
  }
  for (const [p, h] of recorded) {
    if (!actual.has(p)) {
      err(`acceptance did not score a produced artifact: ${p}`);
      ok = false;
      continue;
    }
    if (String(hashes[p]).toLowerCase() !== h) {
      err(`acceptance hash mismatch for ${p}`);
      ok = false;
    }
  }
  return ok;
}

// Independence is established only through the trusted verifier registry, a
// digest recomputed from the acceptance artifact bytes, and the acceptance
// result those bytes contain. A verifier name, a formatted digest, or a marker
// object is never accepted as proof.
function validateIndependence({ record, identity, readArtifact, registry, manifest, errors, checks, recorded }) {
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
  if (typeof iv.acceptancePath !== 'string' || iv.acceptancePath.length === 0) {
    err('independentValidation.acceptancePath missing');
  } else if (!isSafeRelativePath(iv.acceptancePath)) {
    err(`independentValidation.acceptancePath is not a bounded relative path: ${iv.acceptancePath}`);
  }
  if (errors.length > 0) return { outcome: FAIL, code: 'INVALID_INDEPENDENT_VALIDATION', errors, checks };

  let acceptanceBytes;
  try {
    acceptanceBytes = readArtifact(iv.acceptancePath);
  } catch {
    acceptanceBytes = undefined;
  }
  if (acceptanceBytes === undefined || acceptanceBytes === null) {
    return { outcome: NOT_EVALUATED, code: 'ACCEPTANCE_BYTES_UNAVAILABLE', errors, checks };
  }

  const parsed = parseAcceptanceResult(acceptanceBytes);
  if (!parsed.ok) {
    return { outcome: FAIL, code: parsed.code, errors: [...errors, parsed.reason], checks };
  }
  if (!bindAcceptanceInventory({ hashes: parsed.hashes, recorded, err })) {
    return { outcome: FAIL, code: 'ACCEPTANCE_INVENTORY_MISMATCH', errors, checks };
  }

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

const KNOWN_OUTCOMES = new Set([PASS, FAIL, NOT_EVALUATED, STRUCTURE_ONLY]);

// Every applicable run must qualify before aggregate acceptance is reported. An
// unknown outcome, a duplicate run identity or a run set that does not match the
// expected inventory is refused rather than ignored.
function validateBenchmarkEvidenceSet({ runs, expectedRuns }) {
  const list = Array.isArray(runs) ? runs : [];
  if (list.length === 0) return { outcome: NOT_EVALUATED, code: 'NO_RUNS', runs: [] };
  if (list.some((r) => !r || !KNOWN_OUTCOMES.has(r.outcome))) {
    return { outcome: FAIL, code: 'UNKNOWN_RUN_OUTCOME', runs: list };
  }
  const ids = list.map((r) => r.runId);
  if (new Set(ids).size !== ids.length) return { outcome: FAIL, code: 'DUPLICATE_RUN_ID', runs: list };
  if (expectedRuns !== undefined) {
    const expected = Array.isArray(expectedRuns) ? expectedRuns : [];
    const key = (r) => `${r.runId}\u0000${r.arm}`;
    const want = new Set(expected.map(key));
    const got = new Set(list.map(key));
    if (want.size !== got.size || [...want].some((k) => !got.has(k))) {
      return { outcome: FAIL, code: 'RUN_INVENTORY_MISMATCH', runs: list };
    }
  }
  if (list.some((r) => r.outcome === FAIL)) return { outcome: FAIL, code: 'RUN_FAILED', runs: list };
  if (list.some((r) => r.outcome === NOT_EVALUATED)) return { outcome: NOT_EVALUATED, code: 'RUN_NOT_EVALUATED', runs: list };
  if (list.some((r) => r.outcome === STRUCTURE_ONLY)) return { outcome: STRUCTURE_ONLY, code: 'RUN_STRUCTURE_ONLY', runs: list };
  return { outcome: PASS, code: 'ALL_RUNS_VERIFIED', runs: list };
}

// The run identity and arm travel with the outcome so an aggregate can detect a
// duplicate or replayed run without trusting the caller to re-supply them.
function validateBenchmarkEvidence(args) {
  const result = validateRecord(args || {});
  const record = args && args.record;
  return {
    ...result,
    runId: record && typeof record.runId === 'string' ? record.runId : null,
    arm: record && typeof record.arm === 'string' ? record.arm : null
  };
}

module.exports = {
  validateBenchmarkEvidence,
  validateBenchmarkEvidenceSet,
  isSafeRelativePath,
  parseAcceptanceResult,
  SCHEMA_VERSION,
  ACCEPTED_VERDICT,
  ACCEPTANCE_PASS_VERDICT,
  REQUIRED_CHECKS,
  BENCHMARK_ARMS,
  ACCEPTANCE_SUITE_SHA256,
  NOT_EVALUATED,
  STRUCTURE_ONLY,
  PASS,
  FAIL,
  sha256
};
