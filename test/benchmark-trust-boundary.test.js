'use strict';
// Evidence trust boundary (2026-12-25). The CLI treated any absolute path
// outside the checkout as a protected manifest, so a caller could point at a
// file it wrote itself and lift the STRUCTURE_ONLY cap. Location is not trust:
// a trusted input must also match a digest supplied independently of the file.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const evidence = require('../scripts/ci/benchmark-evidence');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const MANIFEST_BYTES = Buffer.from(JSON.stringify({ runs: [] }), 'utf8');
const MANIFEST_SHA = sha(MANIFEST_BYTES);

// Fixtures live under the gitignored sandbox/generated tree: the canonical suite
// runs with --permission and may only write inside the checkout.
const TMP_ROOT = path.join(__dirname, '..', 'sandbox', 'generated');
let TMP;
let REPO;
before(() => {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  TMP = fs.mkdtempSync(path.join(TMP_ROOT, 'test-trust-'));
  REPO = path.join(TMP, 'repo');
  fs.mkdirSync(REPO, { recursive: true });
});
after(() => { fs.rmSync(TMP, { recursive: true, force: true }); });

const outside = (name, bytes = MANIFEST_BYTES) => {
  const p = path.join(TMP, name);
  fs.writeFileSync(p, bytes);
  return p;
};

const resolve = (over = {}) => evidence.resolveTrustedInput({
  root: REPO,
  readFile: (p) => fs.readFileSync(p),
  realpath: (p) => fs.realpathSync(p),
  ...over
});

describe('trust boundary - trusted input resolution', () => {
  it('reports ABSENT when no path is supplied', () => {
    const r = resolve({ path: undefined });
    assert.equal(r.source, evidence.TRUST_ABSENT);
    assert.equal(r.ok, false);
  });

  it('reports REPOSITORY_COPY for a path inside the checkout', () => {
    const p = path.join(REPO, 'baseline', 'manifest.json');
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, MANIFEST_BYTES);
    const r = resolve({ path: p, expectedSha256: MANIFEST_SHA });
    assert.equal(r.source, evidence.TRUST_REPOSITORY_COPY);
    assert.equal(r.ok, false);
  });

  it('reports REPOSITORY_COPY for a relative path', () => {
    const r = resolve({ path: 'baseline/manifest.json', expectedSha256: MANIFEST_SHA });
    assert.equal(r.source, evidence.TRUST_REPOSITORY_COPY);
    assert.equal(r.ok, false);
  });

  it('refuses an outside path with no independently supplied digest', () => {
    const p = outside('caller-manifest.json');
    const r = resolve({ path: p });
    assert.equal(r.source, evidence.TRUST_UNVERIFIED);
    assert.equal(r.reason, 'NO_EXPECTED_DIGEST');
    assert.equal(r.ok, false);
  });

  it('accepts an outside path that matches an independently supplied digest', () => {
    const p = outside('pinned-manifest.json');
    const r = resolve({ path: p, expectedSha256: MANIFEST_SHA });
    assert.equal(r.source, evidence.TRUST_PROTECTED);
    assert.equal(r.ok, true);
    assert.equal(r.sha256, MANIFEST_SHA);
  });

  it('refuses an outside path whose bytes do not match the supplied digest', () => {
    const p = outside('tampered-manifest.json', Buffer.from('{"runs":[1]}', 'utf8'));
    const r = resolve({ path: p, expectedSha256: MANIFEST_SHA });
    assert.equal(r.source, evidence.TRUST_UNVERIFIED);
    assert.equal(r.reason, 'DIGEST_MISMATCH');
    assert.equal(r.ok, false);
  });

  it('refuses a malformed expected digest', () => {
    const p = outside('bad-digest-manifest.json');
    const r = resolve({ path: p, expectedSha256: 'not-a-digest' });
    assert.equal(r.source, evidence.TRUST_UNVERIFIED);
    assert.equal(r.reason, 'MALFORMED_EXPECTED_DIGEST');
  });

  it('refuses an unreadable outside path', () => {
    const r = resolve({ path: path.join(TMP, 'does-not-exist.json'), expectedSha256: MANIFEST_SHA });
    assert.equal(r.source, evidence.TRUST_UNVERIFIED);
    assert.equal(r.reason, 'UNREADABLE');
  });

  it('refuses a path that resolves back inside the checkout through a link', () => {
    const p = outside('linked-manifest.json');
    const r = resolve({ path: p, expectedSha256: MANIFEST_SHA, realpath: () => path.join(REPO, 'inside.json') });
    assert.equal(r.source, evidence.TRUST_REPOSITORY_COPY);
    assert.equal(r.ok, false);
  });
});

describe('trust boundary - contained real path', () => {
  const contained = (over) => evidence.containedRealPath(
    REPO,
    over.rel,
    over.realpath || ((p) => p)
  );

  it('accepts a path inside the root', () => {
    const r = contained({ rel: 'run-1/a.json', realpath: (p) => path.join(REPO, 'run-1', 'a.json') });
    assert.equal(r.ok, true);
    assert.equal(r.code, 'PATH_CONTAINED');
  });

  it('rejects a parent traversal', () => {
    const r = contained({ rel: '../outside.json' });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'PATH_NOT_RELATIVE');
  });

  it('rejects an absolute path', () => {
    const r = contained({ rel: 'C:/Windows/win.ini' });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'PATH_NOT_RELATIVE');
  });

  it('rejects a path that resolves outside the root', () => {
    const r = contained({
      rel: 'a.json',
      realpath: (p) => (p === REPO ? REPO : path.join(TMP, 'elsewhere.json'))
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'PATH_ESCAPES_ROOT');
  });

  it('rejects an unresolvable path', () => {
    const r = contained({ rel: 'a.json', realpath: () => { throw new Error('ENOENT'); } });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'PATH_UNRESOLVABLE');
  });
});

describe('trust boundary - acceptance cap', () => {
  const ARTIFACT = Buffer.from('module.exports = () => 1;\n', 'utf8');
  const TEST = Buffer.from("require('node:test');\n", 'utf8');
  const ACCEPT = Buffer.from(JSON.stringify({
    verdict: 'BENCHMARK_ACCEPTANCE_PASS',
    passed: 4,
    total: 4,
    hashes: { 'planner.cjs': sha(ARTIFACT), 'planner.test.cjs': sha(TEST) }
  }), 'utf8');

  const readArtifact = (p) => {
    if (p === 'acceptance.json') return ACCEPT;
    if (p === 'planner.cjs') return ARTIFACT;
    if (p === 'planner.test.cjs') return TEST;
    throw new Error('unavailable');
  };

  const registry = () => {
    const anchorPath = path.join(__dirname, '..', 'baseline', 'accountability', 'verifier-registry.anchor.json');
    const anchor = JSON.parse(fs.readFileSync(anchorPath, 'utf8'));
    return require('../src/core/verifier').createVerifierRegistry({ trusted: anchor.trusted, anchorPath });
  };

  const record = () => ({
    schemaVersion: evidence.SCHEMA_VERSION,
    runId: 'run-trust-01',
    arm: 'B',
    negative: 'none',
    assignmentSha256: 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8',
    sourceCommit: '95f7f4300fe8ad807ec5ed2a9aba3f9c3689d1e1',
    acceptanceSuiteSha256: evidence.ACCEPTANCE_SUITE_SHA256,
    executionIdentity: 'conductor-benchmark-runner-arm-B',
    verdict: evidence.ACCEPTED_VERDICT,
    steps: evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: true })),
    checks: evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: true })),
    artifacts: [
      { path: 'planner.cjs', sha256: sha(ARTIFACT) },
      { path: 'planner.test.cjs', sha256: sha(TEST) }
    ],
    independentValidation: {
      verifierId: 'verifier-independent-01',
      producerId: 'conductor-benchmark-runner-arm-B',
      acceptancePath: 'acceptance.json',
      acceptanceSha256: sha(ACCEPT)
    }
  });

  const EXPECTED = Object.freeze({
    runId: 'run-trust-01',
    arm: 'B',
    assignmentSha256: 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8',
    sourceCommit: '95f7f4300fe8ad807ec5ed2a9aba3f9c3689d1e1',
    acceptanceSuiteSha256: evidence.ACCEPTANCE_SUITE_SHA256
  });

  const run = (over = {}) => evidence.validateBenchmarkEvidence({
    record: record(),
    readArtifact,
    registry: registry(),
    expected: EXPECTED,
    manifest: null,
    manifestTrust: sealedManifestTrust(),
    ...over
  });

  // A sealed trust object can only come from the resolver.
  function sealedManifestTrust() {
    const dir = fs.mkdtempSync(path.join(TMP, 'seal-'));
    const rootDir = path.join(dir, 'root');
    fs.mkdirSync(rootDir, { recursive: true });
    const file = path.join(dir, 'manifest.json');
    const body = Buffer.from(JSON.stringify({ 'acceptance.json': sha(ACCEPT) }), 'utf8');
    fs.writeFileSync(file, body);
    return evidence.resolveTrustedInput({
      path: file,
      expectedSha256: sha(body),
      root: rootDir,
      readFile: (x) => fs.readFileSync(x),
      realpath: (x) => fs.realpathSync(x)
    });
  }

  it('caps acceptance when the manifest is caller controlled', () => {
    const r = run({
      manifest: { 'acceptance.json': sha(ACCEPT) },
      manifestTrust: { ok: false, source: evidence.TRUST_UNVERIFIED, sha256: null }
    });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'MANIFEST_NOT_PROTECTED');
  });

  it('caps acceptance when the manifest is a repository copy', () => {
    const r = run({
      manifest: { 'acceptance.json': sha(ACCEPT) },
      manifestTrust: { ok: false, source: evidence.TRUST_REPOSITORY_COPY, sha256: null }
    });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'MANIFEST_NOT_PROTECTED');
  });

  it('caps acceptance when a trust object claims protected without a digest', () => {
    const r = run({
      manifest: { 'acceptance.json': sha(ACCEPT) },
      manifestTrust: { ok: true, source: evidence.TRUST_PROTECTED, sha256: null }
    });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'MANIFEST_NOT_PROTECTED');
  });

  it('refuses a caller-fabricated trust object that mimics a protected one', () => {
    const fabricated = { ok: true, source: evidence.TRUST_PROTECTED, sha256: sha(ACCEPT), reason: 'DIGEST_PINNED' };
    const r = run({ manifest: { 'acceptance.json': sha(ACCEPT) }, manifestTrust: fabricated });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'MANIFEST_NOT_PROTECTED');
  });

  it('refuses a structurally perfect but unsealed trust object', () => {
    const real = evidence.resolveTrustedInput({
      path: outside('sealed-source.json', MANIFEST_BYTES),
      expectedSha256: MANIFEST_SHA,
      root: REPO,
      readFile: (x) => fs.readFileSync(x),
      realpath: (x) => fs.realpathSync(x)
    });
    assert.equal(real.ok, true);
    // A copy that carries every field but was not produced by the resolver.
    const copy = { ...real };
    const r = run({ manifest: { 'acceptance.json': sha(ACCEPT) }, manifestTrust: copy });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'MANIFEST_NOT_PROTECTED');
  });

  it('does not treat digest equality alone as authorization', () => {
    const r = run({
      manifest: { 'acceptance.json': sha(ACCEPT) },
      manifestTrust: { ok: true, source: evidence.TRUST_PROTECTED, sha256: sha(ACCEPT) }
    });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    // Even a genuinely verified acceptance carries no operational grant.
    const verified = run({ manifest: { 'acceptance.json': sha(ACCEPT) }, manifestTrust: sealedManifestTrust() });
    assert.equal(verified.outcome, evidence.PASS);
    assert.equal(verified.authorization, evidence.AUTHORIZATION_NOT_GRANTED);
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [verified] });
    assert.equal(agg.outcome, evidence.PASS);
    assert.equal(agg.authorization, evidence.AUTHORIZATION_NOT_GRANTED);
  });

  it('caps acceptance when no manifest is supplied at all', () => {
    const r = run({ manifest: null, manifestTrust: undefined });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'MANIFEST_NOT_PROTECTED');
  });

  it('rejects every forgery vector for a sealed trust object', () => {
    const real = sealedManifestTrust();
    assert.equal(evidence.isSealedTrust(real), true);
    const vectors = [
      { ...real },
      Object.create(real),
      Object.create({ ok: true, source: evidence.TRUST_PROTECTED, sha256: real.sha256 }),
      JSON.parse(JSON.stringify(real)),
      structuredClone(real)
    ];
    for (const forged of vectors) {
      assert.equal(evidence.isSealedTrust(forged), false);
      const r = run({ manifest: { 'acceptance.json': sha(ACCEPT) }, manifestTrust: forged });
      assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    }
  });

  it('does not cap acceptance when the manifest is digest-pinned end to end', () => {
    const body = Buffer.from(JSON.stringify({ 'acceptance.json': sha(ACCEPT) }), 'utf8');
    const p = outside('pinned-acceptance-manifest.json', body);
    const trust = evidence.resolveTrustedInput({
      path: p,
      expectedSha256: sha(body),
      root: REPO,
      readFile: (x) => fs.readFileSync(x),
      realpath: (x) => fs.realpathSync(x)
    });
    assert.equal(trust.source, evidence.TRUST_PROTECTED);
    assert.equal(trust.ok, true);
    const r = run({ manifest: { 'acceptance.json': sha(ACCEPT) }, manifestTrust: trust });
    assert.equal(r.outcome, evidence.PASS, r.errors.join('; '));
  });
});
