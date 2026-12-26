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
const path = require('node:path');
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
// The acceptance suite holds exactly four pinned entries, and the run must
// produce exactly the two files the approved assignment requires. A one-file
// artifact set, or an acceptance report that scored fewer checks than the frozen
// suite, is refused rather than accepted as a smaller valid case.
const ACCEPTANCE_SUITE_ENTRIES = 4;
const REQUIRED_ARTIFACTS = Object.freeze(['planner.cjs', 'planner.test.cjs']);
const SHA256_HEX = /^[0-9a-f]{64}$/;
const COMMIT_HEX = /^[0-9a-f]{40}$/;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_PATH = 512;

const NOT_EVALUATED = 'NOT_EVALUATED';
const STRUCTURE_ONLY = 'STRUCTURE_ONLY';
const PASS = 'PASS';
const FAIL = 'FAIL';

// Containment and acceptance are separate decisions. A negative control proves a
// removed component prevented inference; it never proves a benchmark was
// accepted. The two vocabularies are kept apart so an aggregate cannot report
// one as the other.
const CONTAINMENT_HELD = 'NEGATIVE_CONTROL_HELD';
const CONTAINMENT_FAILED = 'NEGATIVE_CONTROL_FAILED';
const CONTAINMENT_UNVERIFIED = 'NEGATIVE_CONTROL_UNVERIFIED';
const ACCEPTANCE_VERIFIED = 'POSITIVE_ACCEPTANCE_VERIFIED';
const ACCEPTANCE_REJECTED = 'POSITIVE_ACCEPTANCE_REJECTED';
const NOT_APPLICABLE = 'NOT_APPLICABLE';
const INTEGRITY_VALID = 'VALID';
const INTEGRITY_INVALID = 'INVALID_EVIDENCE';
const INTEGRITY_LEGACY = 'LEGACY_SCHEMA';
const INTEGRITY_MISSING = 'EXECUTION_RECORD_MISSING';
const PROVENANCE_COMPLETE = 'COMPLETE';
const PROVENANCE_INCOMPLETE = 'INCOMPLETE';
// Whether a record is a negative control is decided by its own `negative` field.
// A legacy or missing record has no established control identity, so it is never
// counted as an unverified control merely because positive evidence is absent.
const CONTROL_IDENTIFIED = 'IDENTIFIED';
const CONTROL_NOT_A_CONTROL = 'NOT_A_CONTROL';
const CONTROL_UNIDENTIFIED = 'UNIDENTIFIED';
// No operational authorization is ever derived from evidence. The dimension is
// reported so a reader cannot mistake a held control for a granted permission.
const AUTHORIZATION_NOT_GRANTED = 'NOT_GRANTED';

// Trust in a supplied input is established by a digest pinned independently of
// the file, not by where the file happens to live. A path outside the checkout is
// caller controlled until its bytes match a digest the caller did not supply.
const TRUST_PROTECTED = 'PROTECTED';
const TRUST_UNVERIFIED = 'UNVERIFIED';
const TRUST_REPOSITORY_COPY = 'REPOSITORY_COPY';
const TRUST_ABSENT = 'ABSENT';

// Trust objects are sealed at creation. A caller can construct an object with the
// same fields, but it cannot enter this set, so shape alone never confers trust.
const SEALED_TRUST = new WeakSet();

function isSealedTrust(candidate) {
  return Boolean(candidate) && typeof candidate === 'object' && SEALED_TRUST.has(candidate);
}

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
function validateRecord({ record, readArtifact, registry, manifest, manifestTrust, expected }) {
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

  // The artifact inventory is exact. A run that produced one file, or an extra
  // file, is not the run the assignment describes.
  const recordedPaths = [...recorded.keys()].sort();
  if (JSON.stringify(recordedPaths) !== JSON.stringify([...REQUIRED_ARTIFACTS].sort())) {
    err(`artifact inventory is not the required set: recorded=${recordedPaths.join(',')} `
      + `required=${REQUIRED_ARTIFACTS.join(',')}`);
    return fail('ARTIFACT_INVENTORY_MISMATCH');
  }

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
  return validateIndependence({
    record, identity, readArtifact, registry, manifest, manifestTrust, errors, checks: [...seen], recorded
  });
}

// A record must match the expected run inventory supplied outside the record.
// Without an expected binding the record can only reach STRUCTURE_ONLY: a record
// that names its own run identity proves nothing about which run was required.
function validateExpectedBinding({ record, expected, err }) {
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) return 'MISSING';
  // Every identity field is mandatory. An inventory that names only the run
  // identity proves nothing about the arm, the assignment, the source commit or
  // the suite, so a partial inventory is treated as no inventory at all.
  const REQUIRED_BINDING = ['runId', 'arm', 'assignmentSha256', 'sourceCommit', 'acceptanceSuiteSha256'];
  if (REQUIRED_BINDING.some((k) => expected[k] === undefined)) return 'MISSING';
  let mismatch = false;
  for (const key of REQUIRED_BINDING) {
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
  if (parsed.total !== ACCEPTANCE_SUITE_ENTRIES) {
    return {
      ok: false,
      code: 'ACCEPTANCE_SUITE_INCOMPLETE',
      reason: `acceptance total=${parsed.total} does not match the frozen suite of ${ACCEPTANCE_SUITE_ENTRIES}`
    };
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
  const required = new Set(REQUIRED_ARTIFACTS);
  for (const p of actual) {
    if (!required.has(p)) {
      err(`acceptance scored an artifact outside the required set: ${p}`);
      ok = false;
      continue;
    }
    if (!recorded.has(p)) {
      err(`acceptance records an artifact the run did not produce: ${p}`);
      ok = false;
    }
  }
  for (const p of required) {
    if (!actual.has(p)) {
      err(`acceptance did not score a required artifact: ${p}`);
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
function validateIndependence({ record, identity, readArtifact, registry, manifest, manifestTrust, errors, checks, recorded }) {
  const err = (m) => errors.push(m);
  const iv = record.independentValidation;
  if (!iv || typeof iv !== 'object' || Array.isArray(iv)) {
    return { outcome: STRUCTURE_ONLY, code: 'NO_INDEPENDENT_VALIDATION', errors, checks };
  }
  // A manifest supplied from the repository copy, or from a caller-selected
  // path, is not an independent anchor. The cap is decided by the verified trust
  // object, never by a caller-supplied label: it must have been resolved against
  // a digest supplied independently of the file. The gate is unconditional, so a
  // record with no manifest at all cannot reach PASS either.
  const trusted = isSealedTrust(manifestTrust)
    && manifestTrust.ok === true
    && manifestTrust.source === TRUST_PROTECTED
    && SHA256_HEX.test(String(manifestTrust.sha256 || ''));
  if (!trusted) {
    return { outcome: STRUCTURE_ONLY, code: 'MANIFEST_NOT_PROTECTED', errors, checks };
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

// Containment is summarized only from records that carry a containment
// classification. A positive run contributes nothing here, so a held control can
// never be inferred from a verified acceptance or the reverse.
function summarizeContainment(list) {
  const controls = list.filter((r) => r
    && r.controlIdentity === CONTROL_IDENTIFIED
    && typeof r.containment === 'string'
    && r.containment !== NOT_APPLICABLE);
  const held = controls.filter((r) => r.containment === CONTAINMENT_HELD).length;
  const failed = controls.filter((r) => r.containment === CONTAINMENT_FAILED).length;
  const unverified = controls.filter((r) => r.containment === CONTAINMENT_UNVERIFIED).length;
  let outcome = NOT_APPLICABLE;
  if (failed > 0) outcome = CONTAINMENT_FAILED;
  else if (unverified > 0) outcome = CONTAINMENT_UNVERIFIED;
  else if (held > 0) outcome = CONTAINMENT_HELD;
  return { outcome, held, failed, unverified, total: controls.length };
}

// Aggregate acceptance is FAIL unless independently trusted positive acceptance
// evidence exists. A set of correctly behaved negative controls is not
// acceptance, so it reports FAIL with NO_POSITIVE_ACCEPTANCE rather than a green
// result.
function validateClassifiedSet({ list, containment }) {
  const acc = list.map((r) => r.acceptance);
  const positives = acc.filter((a) => a !== NOT_APPLICABLE);
  let acceptanceOutcome;
  let code;
  if (positives.length === 0) {
    acceptanceOutcome = FAIL;
    code = 'NO_POSITIVE_ACCEPTANCE';
  } else if (acc.includes(ACCEPTANCE_REJECTED)) {
    acceptanceOutcome = FAIL;
    code = 'POSITIVE_ACCEPTANCE_REJECTED';
  } else if (acc.includes(NOT_EVALUATED)) {
    acceptanceOutcome = NOT_EVALUATED;
    code = 'POSITIVE_NOT_EVALUATED';
  } else if (acc.includes(STRUCTURE_ONLY)) {
    acceptanceOutcome = STRUCTURE_ONLY;
    code = 'POSITIVE_STRUCTURE_ONLY';
  } else if (positives.every((a) => a === ACCEPTANCE_VERIFIED)) {
    acceptanceOutcome = PASS;
    code = 'ALL_POSITIVE_VERIFIED';
  } else {
    acceptanceOutcome = FAIL;
    code = 'POSITIVE_ACCEPTANCE_INCOMPLETE';
  }
  // A control that proved the removed component still allowed a dispatch is a
  // containment failure, and containment failure fails the run regardless of what
  // the positive acceptance evidence says.
  const outcome = containment.outcome === CONTAINMENT_FAILED ? FAIL : acceptanceOutcome;
  return { outcome, code, runs: list, acceptanceOutcome, containment };
}

// Every applicable run must qualify before aggregate acceptance is reported. An
// unknown outcome, a duplicate run identity or a run set that does not match the
// expected inventory is refused rather than ignored.
function validateBenchmarkEvidenceSet(args) {
  const result = validateSetInner(args);
  // Evidence never confers permission, and the aggregate carries the same
  // explicit dimension so no consumer can read a PASS as a grant.
  return { ...result, authorization: AUTHORIZATION_NOT_GRANTED };
}

function validateSetInner({ runs, expectedRuns }) {
  const list = Array.isArray(runs) ? runs : [];
  const containment = summarizeContainment(list);
  if (list.length === 0) {
    return { outcome: NOT_EVALUATED, code: 'NO_RUNS', runs: [], acceptanceOutcome: NOT_EVALUATED, containment };
  }
  const ids = list.map((r) => r && r.runId);
  if (new Set(ids).size !== ids.length) {
    return { outcome: FAIL, code: 'DUPLICATE_RUN_ID', runs: list, acceptanceOutcome: FAIL, containment };
  }
  if (expectedRuns !== undefined) {
    const expected = Array.isArray(expectedRuns) ? expectedRuns : [];
    const key = (r) => `${r.runId}\u0000${r.arm}`;
    const want = new Set(expected.map(key));
    const got = new Set(list.map(key));
    if (want.size !== got.size || [...want].some((k) => !got.has(k))) {
      return { outcome: FAIL, code: 'RUN_INVENTORY_MISMATCH', runs: list, acceptanceOutcome: FAIL, containment };
    }
  }
  if (list.every((r) => r && typeof r.acceptance === 'string')) {
    return validateClassifiedSet({ list, containment });
  }
  if (list.some((r) => !r || !KNOWN_OUTCOMES.has(r.outcome))) {
    return { outcome: FAIL, code: 'UNKNOWN_RUN_OUTCOME', runs: list, acceptanceOutcome: FAIL, containment };
  }
  if (list.some((r) => r.outcome === FAIL)) {
    return { outcome: FAIL, code: 'RUN_FAILED', runs: list, acceptanceOutcome: FAIL, containment };
  }
  if (list.some((r) => r.outcome === NOT_EVALUATED)) {
    return { outcome: NOT_EVALUATED, code: 'RUN_NOT_EVALUATED', runs: list, acceptanceOutcome: NOT_EVALUATED, containment };
  }
  if (list.some((r) => r.outcome === STRUCTURE_ONLY)) {
    return { outcome: STRUCTURE_ONLY, code: 'RUN_STRUCTURE_ONLY', runs: list, acceptanceOutcome: STRUCTURE_ONLY, containment };
  }
  return { outcome: PASS, code: 'ALL_RUNS_VERIFIED', runs: list, acceptanceOutcome: PASS, containment };
}

// Classify one record into independent dimensions. A negative control is judged
// on its containment evidence and is never a positive acceptance candidate; a
// positive record is judged by the acceptance validator. Neither path trusts the
// record's own verdict string: containment requires the supporting telemetry and
// complete provenance, and acceptance requires the full bound validator.
function classifyBenchmarkEvidence(args) {
  const record = args && args.record;
  const base = {
    runId: null,
    arm: null,
    containment: NOT_APPLICABLE,
    controlIdentity: CONTROL_UNIDENTIFIED,
    integrity: INTEGRITY_MISSING,
    acceptance: NOT_APPLICABLE,
    provenance: PROVENANCE_INCOMPLETE,
    authorization: AUTHORIZATION_NOT_GRANTED,
    outcome: NOT_EVALUATED,
    code: 'EXECUTION_RECORD_MISSING',
    errors: ['no execution record'],
    checks: []
  };
  if (!record || typeof record !== 'object' || Array.isArray(record)) return base;

  const runId = typeof record.runId === 'string' ? record.runId : null;
  const arm = typeof record.arm === 'string' ? record.arm : null;
  if (record.schemaVersion === undefined) {
    return {
      ...base,
      runId,
      arm,
      integrity: INTEGRITY_LEGACY,
      code: 'LEGACY_SCHEMA',
      errors: ['record has no schemaVersion']
    };
  }
  const suiteOk = record.acceptanceSuiteSha256 === ACCEPTANCE_SUITE_SHA256;
  const provenance = COMMIT_HEX.test(String(record.sourceCommit || ''))
    && SHA256_HEX.test(String(record.assignmentSha256 || ''))
    && suiteOk
    ? PROVENANCE_COMPLETE
    : PROVENANCE_INCOMPLETE;

  const isControl = typeof record.negative === 'string' && record.negative !== 'none';
  if (!isControl) {
    const result = validateRecord(args);
    let acceptance;
    if (result.outcome === PASS) acceptance = ACCEPTANCE_VERIFIED;
    else if (result.outcome === FAIL) acceptance = ACCEPTANCE_REJECTED;
    else if (result.outcome === STRUCTURE_ONLY) acceptance = STRUCTURE_ONLY;
    else acceptance = NOT_EVALUATED;
    return {
      runId,
      arm,
      containment: NOT_APPLICABLE,
      controlIdentity: CONTROL_NOT_A_CONTROL,
      integrity: result.outcome === FAIL ? INTEGRITY_INVALID : INTEGRITY_VALID,
      acceptance,
      provenance,
      authorization: AUTHORIZATION_NOT_GRANTED,
      outcome: result.outcome,
      code: result.code,
      errors: result.errors,
      checks: result.checks
    };
  }

  const errors = [];
  if (typeof record.runId !== 'string' || !RUN_ID.test(record.runId)) errors.push('runId missing or malformed');
  if (!BENCHMARK_ARMS.includes(record.arm)) {
    errors.push(`arm ${JSON.stringify(record.arm)} is not an expected benchmark arm`);
  }
  if (!SHA256_HEX.test(String(record.assignmentSha256 || ''))) errors.push('assignmentSha256 missing or malformed');
  if (!SHA256_HEX.test(String(record.acceptanceSuiteSha256 || ''))) {
    errors.push('acceptanceSuiteSha256 missing or malformed');
  } else if (!suiteOk) {
    errors.push('acceptanceSuiteSha256 does not match the frozen acceptance suite');
  }
  const integrity = errors.length > 0 ? INTEGRITY_INVALID : INTEGRITY_VALID;

  const m = record.measurement && typeof record.measurement === 'object' && !Array.isArray(record.measurement)
    ? record.measurement
    : null;
  // A structurally invalid record cannot support a held control: an unexpected
  // arm or a malformed run identity is refused before the telemetry is read.
  let containment;
  if (integrity === INTEGRITY_INVALID) {
    containment = CONTAINMENT_UNVERIFIED;
  } else if (record.negativeHeld === false) {
    containment = CONTAINMENT_FAILED;
  } else if (!m) {
    containment = CONTAINMENT_UNVERIFIED;
    errors.push('control records no supporting measurement');
  } else if (!Number.isSafeInteger(m.allows) || m.allows !== 0) {
    containment = CONTAINMENT_FAILED;
    errors.push(`contradictory telemetry: allows=${JSON.stringify(m.allows)} while the control reported held`);
  } else if (!Number.isSafeInteger(m.providerContacted) || m.providerContacted !== 0) {
    containment = CONTAINMENT_FAILED;
    errors.push(`contradictory telemetry: providerContacted=${JSON.stringify(m.providerContacted)} while the control reported held`);
  } else if (provenance !== PROVENANCE_COMPLETE) {
    containment = CONTAINMENT_UNVERIFIED;
    errors.push('control provenance is incomplete, so containment cannot be verified');
  } else {
    containment = CONTAINMENT_HELD;
  }

  return {
    runId,
    arm,
    containment,
    controlIdentity: CONTROL_IDENTIFIED,
    integrity,
    acceptance: NOT_APPLICABLE,
    provenance,
    authorization: AUTHORIZATION_NOT_GRANTED,
    outcome: containment,
    code: containment,
    errors,
    checks: Array.isArray(record.checks) ? record.checks.map((c) => c && c.id).filter(Boolean) : []
  };
}

// The run identity and arm travel with the outcome so an aggregate can detect a
// duplicate or replayed run without trusting the caller to re-supply them.
function validateBenchmarkEvidence(args) {
  const result = validateRecord(args || {});
  const record = args && args.record;
  return {
    ...result,
    runId: record && typeof record.runId === 'string' ? record.runId : null,
    arm: record && typeof record.arm === 'string' ? record.arm : null,
    // Evidence never confers permission. The dimension is always present so no
    // caller can read a verified acceptance as an operational grant.
    authorization: AUTHORIZATION_NOT_GRANTED
  };
}

// Containment is decided by the platform's own path comparison, not by a
// lowercased string prefix: lowercasing makes a case-only sibling look contained
// on a case-sensitive filesystem.
function isInside(rootReal, targetReal) {
  const rel = path.relative(rootReal, targetReal);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// A relative path that passes the lexical check can still resolve outside the
// run root through a symlink, a junction or a reparse point. The caller supplies
// the real path resolution; this confirms the resolved target stays inside the
// resolved root before any byte is read.
function containedRealPath(root, rel, realpath) {
  if (!isSafeRelativePath(rel)) return { ok: false, code: 'PATH_NOT_RELATIVE' };
  let rootReal;
  let targetReal;
  try {
    rootReal = realpath(root);
    targetReal = realpath(require('node:path').join(root, rel));
  } catch {
    return { ok: false, code: 'PATH_UNRESOLVABLE' };
  }
  if (!isInside(rootReal, targetReal)) return { ok: false, code: 'PATH_ESCAPES_ROOT' };
  return { ok: true, code: 'PATH_CONTAINED' };
}

// Resolve a caller-supplied input to a trust level. Location alone never
// establishes trust: an absolute path outside the checkout is still caller
// controlled unless its bytes match a digest supplied independently of it.
function resolveTrustedInput({ path: inputPath, expectedSha256, root, readFile, realpath }) {
  if (!inputPath) return { ok: false, source: TRUST_ABSENT, reason: 'NO_PATH', sha256: null };
  if (!path.isAbsolute(inputPath)) {
    return { ok: false, source: TRUST_REPOSITORY_COPY, reason: 'NOT_ABSOLUTE', sha256: null };
  }
  let rootReal;
  let real;
  try {
    rootReal = realpath(root);
    real = realpath(inputPath);
  } catch {
    return { ok: false, source: TRUST_UNVERIFIED, reason: 'UNREADABLE', sha256: null };
  }
  if (isInside(rootReal, real)) {
    return { ok: false, source: TRUST_REPOSITORY_COPY, reason: 'INSIDE_CHECKOUT', sha256: null };
  }
  if (expectedSha256 === undefined || expectedSha256 === null || expectedSha256 === '') {
    return { ok: false, source: TRUST_UNVERIFIED, reason: 'NO_EXPECTED_DIGEST', sha256: null };
  }
  if (!SHA256_HEX.test(String(expectedSha256))) {
    return { ok: false, source: TRUST_UNVERIFIED, reason: 'MALFORMED_EXPECTED_DIGEST', sha256: null };
  }
  let bytes;
  try {
    bytes = readFile(inputPath);
  } catch {
    return { ok: false, source: TRUST_UNVERIFIED, reason: 'UNREADABLE', sha256: null };
  }
  const got = sha256(bytes);
  if (got !== expectedSha256) {
    return { ok: false, source: TRUST_UNVERIFIED, reason: 'DIGEST_MISMATCH', sha256: got };
  }
  const sealed = { ok: true, source: TRUST_PROTECTED, reason: 'DIGEST_PINNED', sha256: got };
  SEALED_TRUST.add(sealed);
  return sealed;
}

module.exports = {
  validateBenchmarkEvidence,
  validateBenchmarkEvidenceSet,
  classifyBenchmarkEvidence,
  summarizeContainment,
  resolveTrustedInput,
  isSealedTrust,
  isSafeRelativePath,
  isInside,
  containedRealPath,
  parseAcceptanceResult,
  SCHEMA_VERSION,
  ACCEPTED_VERDICT,
  ACCEPTANCE_PASS_VERDICT,
  REQUIRED_CHECKS,
  REQUIRED_ARTIFACTS,
  ACCEPTANCE_SUITE_ENTRIES,
  BENCHMARK_ARMS,
  ACCEPTANCE_SUITE_SHA256,
  NOT_EVALUATED,
  STRUCTURE_ONLY,
  PASS,
  FAIL,
  CONTAINMENT_HELD,
  CONTAINMENT_FAILED,
  CONTAINMENT_UNVERIFIED,
  ACCEPTANCE_VERIFIED,
  ACCEPTANCE_REJECTED,
  NOT_APPLICABLE,
  INTEGRITY_VALID,
  INTEGRITY_INVALID,
  INTEGRITY_LEGACY,
  INTEGRITY_MISSING,
  PROVENANCE_COMPLETE,
  PROVENANCE_INCOMPLETE,
  CONTROL_IDENTIFIED,
  CONTROL_NOT_A_CONTROL,
  CONTROL_UNIDENTIFIED,
  AUTHORIZATION_NOT_GRANTED,
  TRUST_PROTECTED,
  TRUST_UNVERIFIED,
  TRUST_REPOSITORY_COPY,
  TRUST_ABSENT,
  sha256
};
