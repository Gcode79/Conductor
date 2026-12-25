'use strict';

// Benchmark artifact verification (r49).
//
// Integrates the existing protected verifier into the benchmark artifact path.
// It does not re-implement verification: every artifact verdict comes from
// src/core/verifier.js (unchanged, sha 67b6f47f...).
//
// Anchoring is a chain, and each link is checked here:
//   1. the elevated LOCAL SERVICE probe read the protected store and recorded
//      the digest it loaded (attestation);
//   2. the attestation must name the protected anchor path, must not have used a
//      repository fallback, and its digest must equal the pinned digest;
//   3. the registry used for artifact verification must reproduce that digest.
// A standalone probe is not accepted as proof of integration: the artifacts are
// only reported verified when this module, in the same run, validates them
// against that anchored registry.
//
// Usage: node benchmark-artifact-verify.js --artifacts <dir> --attestation <file>
//                                          [--out <file>] [--manifest <file>]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const verifier = require(path.join(ROOT, 'src/core/verifier.js'));

const PROTECTED_ANCHOR = 'C:/ProgramData/Conductor/anchor/verifier-registry.anchor.json';
const REPO_ANCHOR = path.join(ROOT, 'baseline/accountability/verifier-registry.anchor.json');
const EXPECTED_DIGEST = '414b34cc902ee29afee8684f75b142deb2739f01d07aece7713a18bb3b132718';
const EXPECTED_ANCHOR_SHA256 = '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a';
const VERIFIER_ID = 'verifier-independent-01';
const PRODUCER_ID = 'kilo-benchmark-arm';

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function loadAttestation(attestationPath) {
  if (!attestationPath) {
    return { ok: false, code: 'MISSING_ATTESTATION', reason: 'no protected attestation supplied' };
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(attestationPath, 'utf8'));
  } catch (e) {
    return { ok: false, code: 'MISSING_ATTESTATION', reason: `attestation unreadable: ${e.message}` };
  }
  if (parsed.loaded !== true) {
    return { ok: false, code: 'ATTESTATION_NOT_LOADED', reason: 'attestation does not record a loaded protected anchor' };
  }
  if (parsed.anchored !== true) {
    return { ok: false, code: 'ATTESTATION_NOT_ANCHORED', reason: 'attestation does not record an anchored registry' };
  }
  if (parsed.usedRepoFallback === true) {
    return { ok: false, code: 'ATTESTATION_REPO_FALLBACK', reason: 'attestation used a repository fallback' };
  }
  const source = String(parsed.anchorSource || '').replace(/\\/g, '/');
  if (source.toLowerCase() !== PROTECTED_ANCHOR.toLowerCase()) {
    return { ok: false, code: 'ATTESTATION_WRONG_SOURCE', reason: `attestation anchorSource=${parsed.anchorSource}` };
  }
  if (String(parsed.digest || '').toLowerCase() !== EXPECTED_DIGEST) {
    return { ok: false, code: 'ATTESTATION_DIGEST_MISMATCH', reason: `attestation digest=${parsed.digest}` };
  }
  return { ok: true, code: 'OK', digest: EXPECTED_DIGEST, anchorSource: parsed.anchorSource };
}

function verifyArtifacts({ artifactsDir, attestationPath, manifestPath, artifactNames }) {
  const steps = [];
  const record = (id, ok, detail) => steps.push({ id, ok, detail });

  const attestation = loadAttestation(attestationPath);
  record('P1', attestation.ok, `protected attestation ${attestation.code}${attestation.reason ? ' :: ' + attestation.reason : ''}`);

  // The anchor file used for registry self-consistency must be the provisioned
  // copy whose bytes are pinned to the protected store's hash. Its digest is
  // only accepted because the attestation above confirmed the protected store
  // reproduces it.
  let anchorSha = null;
  try {
    anchorSha = sha256(fs.readFileSync(REPO_ANCHOR));
  } catch { /* recorded below */ }
  record('P2', anchorSha === EXPECTED_ANCHOR_SHA256, `anchor file sha256=${anchorSha} pin=${EXPECTED_ANCHOR_SHA256}`);

  const anchor = JSON.parse(fs.readFileSync(REPO_ANCHOR, 'utf8'));
  const registry = verifier.createVerifierRegistry({ trusted: anchor.trusted, anchorPath: REPO_ANCHOR });
  const digestMatchesAttestation = attestation.ok && registry.digest === attestation.digest;
  record('P3', registry.anchored === true && digestMatchesAttestation,
    `registry anchored=${registry.anchored} digest=${registry.digest} matchesAttestation=${digestMatchesAttestation}`);
  record('P4', registry.isTrusted(VERIFIER_ID), `verifier ${VERIFIER_ID} trusted=${registry.isTrusted(VERIFIER_ID)}`);

  // The manifest pins the artifact hashes computed independently by the
  // acceptance suite. Without it the artifacts are verified but unpinned.
  let manifest = null;
  if (manifestPath && fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      manifest = parsed.artifacts || parsed;
    } catch { manifest = null; }
  }
  record('P5', manifest !== null, `artifact manifest ${manifest ? 'loaded' : 'absent'}`);

  const names = Array.isArray(artifactNames) && artifactNames.length
    ? artifactNames
    : ['planner.cjs', 'planner.test.cjs'];
  let verified = 0;
  for (const name of names) {
    const p = path.join(artifactsDir, name);
    let content = null;
    try { content = fs.readFileSync(p); } catch { content = null; }
    if (content === null) {
      record(`V-${name}`, false, 'artifact unreadable');
      continue;
    }
    const bound = verifier.bindVerification({
      producerId: PRODUCER_ID,
      verifierId: VERIFIER_ID,
      evidenceId: name,
      evidenceContent: content
    });
    const verdict = verifier.validateVerification({
      producerId: PRODUCER_ID,
      binding: bound.binding,
      registry,
      evidenceContent: content,
      manifest
    });
    if (verdict.ok) verified += 1;
    record(`V-${name}`, verdict.ok, `${verdict.code} sha256=${bound.binding.evidenceHash}${verdict.ok ? '' : ' :: ' + verdict.reason}`);
  }

  const allVerified = verified === names.length;
  record('P6', allVerified, `artifacts verified=${verified} of ${names.length}`);

  const failed = steps.filter((s) => !s.ok).length;
  return {
    suite: 'benchmark-artifact-verify',
    artifactsDir,
    attestationPath: attestationPath || null,
    anchorSource: attestation.ok ? 'PROTECTED_ATTESTED' : 'NOT_ESTABLISHED',
    anchorFile: REPO_ANCHOR,
    anchorFileSha256: anchorSha,
    registryDigest: registry.digest,
    total: steps.length,
    passed: steps.length - failed,
    failed,
    verdict: failed === 0 ? 'BENCHMARK_ARTIFACTS_VERIFIED' : 'BENCHMARK_ARTIFACTS_FAIL',
    steps
  };
}

if (require.main === module) {
  const artifactsDir = path.resolve(arg('--artifacts', '.'));
  const attestationPath = arg('--attestation', null);
  const manifestPath = arg('--manifest', null);
  const out = arg('--out', null);
  const result = verifyArtifacts({
    artifactsDir,
    attestationPath: attestationPath ? path.resolve(attestationPath) : null,
    manifestPath: manifestPath ? path.resolve(manifestPath) : null
  });
  const text = JSON.stringify(result, null, 2);
  if (out) fs.writeFileSync(path.resolve(out), text, 'utf8');
  process.stdout.write(text + '\n');
  process.exit(result.failed === 0 ? 0 : 1);
}

module.exports = { verifyArtifacts, loadAttestation, EXPECTED_DIGEST, EXPECTED_ANCHOR_SHA256, VERIFIER_ID, PRODUCER_ID };
