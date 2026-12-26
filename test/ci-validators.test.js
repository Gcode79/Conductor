'use strict';
// CI validator corrections (2026-12-24): the false acceptances demonstrated in
// the independent follow-up review on PR #1. Each negative control below was an
// accepted PASS before the correction and must be refused after it.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const verifier = require('../src/core/verifier');
const integrity = require('../scripts/ci/manifest-integrity');
const evidence = require('../scripts/ci/benchmark-evidence');
const freeze = require('../scripts/ci/freeze-integrity');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const ZERO = '0'.repeat(64);

// A registry anchored to a protected on-disk anchor, built the same way the
// production benchmark path builds it.
function anchoredRegistry() {
  const anchorPath = require('node:path').join(__dirname, '..', 'baseline', 'accountability', 'verifier-registry.anchor.json');
  const anchor = JSON.parse(require('node:fs').readFileSync(anchorPath, 'utf8'));
  return verifier.createVerifierRegistry({ trusted: anchor.trusted, anchorPath });
}

const ARTIFACT_BYTES = Buffer.from('module.exports = () => 1;\n', 'utf8');
const TEST_BYTES = Buffer.from("require('node:test');\n", 'utf8');
const ACCEPTANCE_BYTES = Buffer.from(JSON.stringify({
  verdict: 'BENCHMARK_ACCEPTANCE_PASS',
  passed: 4,
  total: 4,
  hashes: { 'planner.cjs': sha(ARTIFACT_BYTES), 'planner.test.cjs': sha(TEST_BYTES) }
}), 'utf8');

function validRecord(over = {}) {
  return {
    schemaVersion: evidence.SCHEMA_VERSION,
    runId: 'run-20261224T000000Z',
    assignmentSha256: 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8',
    sourceCommit: '95f7f4300fe8ad807ec5ed2a9aba3f9c3689d1e1',
    arm: 'B',
    acceptanceSuiteSha256: evidence.ACCEPTANCE_SUITE_SHA256,
    executionIdentity: 'conductor-benchmark-session-b',
    verdict: evidence.ACCEPTED_VERDICT,
    steps: evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: true })),
    artifacts: [
      { path: 'planner.cjs', sha256: sha(ARTIFACT_BYTES) },
      { path: 'planner.test.cjs', sha256: sha(TEST_BYTES) }
    ],
    independentValidation: {
      verifierId: 'verifier-independent-01',
      producerId: 'conductor-benchmark-session-b',
      acceptancePath: 'acceptance.json',
      acceptanceSha256: sha(ACCEPTANCE_BYTES)
    },
    ...over
  };
}

const readArtifact = (p) => {
  if (p === 'acceptance.json') return ACCEPTANCE_BYTES;
  if (p === 'planner.cjs') return ARTIFACT_BYTES;
  if (p === 'planner.test.cjs') return TEST_BYTES;
  throw new Error(`unavailable: ${p}`);
};

// The expected run inventory is supplied outside the record. A record that names
// its own identity proves nothing about which run was required.
const EXPECTED = Object.freeze({
  runId: 'run-20261224T000000Z',
  arm: 'B',
  assignmentSha256: 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8',
  sourceCommit: '95f7f4300fe8ad807ec5ed2a9aba3f9c3689d1e1',
  acceptanceSuiteSha256: evidence.ACCEPTANCE_SUITE_SHA256
});

// A sealed trust object can only come from the resolver, so the fixture pins a
// real digest outside the declared root rather than fabricating the shape.
function sealedManifestTrust() {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(__dirname, '..', 'sandbox', 'generated', 'test-seal-'));
  const rootDir = path.join(dir, 'root');
  fs.mkdirSync(rootDir, { recursive: true });
  const file = path.join(dir, 'manifest.json');
  const body = Buffer.from(JSON.stringify({ 'acceptance.json': sha(ACCEPTANCE_BYTES) }), 'utf8');
  fs.writeFileSync(file, body);
  return evidence.resolveTrustedInput({
    path: file,
    expectedSha256: sha(body),
    root: rootDir,
    readFile: (p) => fs.readFileSync(p),
    realpath: (p) => fs.realpathSync(p)
  });
}

const run = (record, over = {}) => evidence.validateBenchmarkEvidence({
  record,
  readArtifact,
  registry: anchoredRegistry(),
  manifest: null,
  manifestTrust: sealedManifestTrust(),
  expected: EXPECTED,
  ...over
});

describe('benchmark acceptance - demonstrated false acceptances', () => {
  it('baseline: a fully bound record is PASS', () => {
    const r = run(validRecord());
    assert.equal(r.outcome, evidence.PASS, r.errors.join('; '));
  });

  it('refuses a FAILED verdict containing a failed step', () => {
    const steps = evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: id !== 'acceptance-suite' }));
    const r = run(validRecord({ verdict: 'BENCHMARK_FAILED', steps }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /not the accepted verdict/.test(e)));
    assert.ok(r.errors.some((e) => /acceptance-suite/.test(e)));
  });

  it('refuses an arbitrary verifier identity with an invented digest', () => {
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'someone-else',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: 'acceptance.json',
        acceptanceSha256: ZERO
      }
    }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'UNTRUSTED_VERIFIER');
  });

  it('refuses zero execution steps with an arbitrary marker', () => {
    const r = run(validRecord({ steps: [] }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /steps missing or empty/.test(e)));
  });

  it('refuses a producer verifying its own work', () => {
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'conductor-benchmark-session-b',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: 'acceptance.json',
        acceptanceSha256: sha(ACCEPTANCE_BYTES)
      }
    }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'SELF_VERIFICATION');
  });

  it('refuses a producerId that does not match the execution identity', () => {
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'verifier-independent-01',
        producerId: 'some-other-producer',
        acceptancePath: 'acceptance.json',
        acceptanceSha256: sha(ACCEPTANCE_BYTES)
      }
    }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /does not match executionIdentity/.test(e)));
  });

  it('refuses an unanchored verifier registry', () => {
    const anchor = JSON.parse(require('node:fs').readFileSync(
      require('node:path').join(__dirname, '..', 'baseline', 'accountability', 'verifier-registry.anchor.json'), 'utf8'));
    const r = run(validRecord(), { registry: verifier.createVerifierRegistry({ trusted: anchor.trusted }) });
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'UNANCHORED_VERIFIER_REGISTRY');
  });
});

describe('benchmark acceptance - check records and artifacts', () => {
  it('refuses a duplicate check record', () => {
    const steps = [...evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: true })), { id: 'artifact-capture', ok: true }];
    const r = run(validRecord({ steps }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /duplicate check record/.test(e)));
  });

  it('refuses a missing mandatory check', () => {
    const steps = evidence.REQUIRED_CHECKS.filter((id) => id !== 'transport-interception').map((id) => ({ id, ok: true }));
    const r = run(validRecord({ steps }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /mandatory check missing: transport-interception/.test(e)));
  });

  it('refuses an unexpected check record', () => {
    const steps = [...evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: true })), { id: 'extra-claim', ok: true }];
    const r = run(validRecord({ steps }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /unexpected check record: extra-claim/.test(e)));
  });

  it('refuses a non-boolean check outcome', () => {
    const steps = evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: id === 'artifact-capture' ? 'yes' : true }));
    const r = run(validRecord({ steps }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /no boolean outcome/.test(e)));
  });

  it('refuses an artifact digest that does not match the bytes', () => {
    const r = run(validRecord({
      artifacts: [
        { path: 'planner.cjs', sha256: ZERO },
        { path: 'planner.test.cjs', sha256: sha(TEST_BYTES) }
      ]
    }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /artifact digest mismatch/.test(e)));
  });

  it('refuses an artifact inventory that is not the required set', () => {
    const r = run(validRecord({ artifacts: [{ path: 'planner.cjs', sha256: sha(ARTIFACT_BYTES) }] }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'ARTIFACT_INVENTORY_MISMATCH');
  });

  it('reports NOT_EVALUATED when artifact bytes are unavailable', () => {
    const r = run(validRecord(), {
      readArtifact: (p) => {
        if (p === 'planner.cjs') throw new Error('unavailable');
        return readArtifact(p);
      }
    });
    assert.equal(r.outcome, evidence.NOT_EVALUATED);
    assert.equal(r.code, 'ARTIFACT_BYTES_UNAVAILABLE');
  });

  it('reports NOT_EVALUATED when acceptance bytes are unavailable', () => {
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'verifier-independent-01',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: 'missing-acceptance.json',
        acceptanceSha256: sha(ACCEPTANCE_BYTES)
      }
    }));
    assert.equal(r.outcome, evidence.NOT_EVALUATED);
    assert.equal(r.code, 'ACCEPTANCE_BYTES_UNAVAILABLE');
  });

  it('reports STRUCTURE_ONLY when no independent validation is present', () => {
    const r = run(validRecord({ independentValidation: undefined }));
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'NO_INDEPENDENT_VALIDATION');
  });

  it('refuses an unsupported schema version', () => {
    const r = run(validRecord({ schemaVersion: 'conductor.benchmark-evidence/v0' }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'UNSUPPORTED_SCHEMA');
  });

  it('reports historical evidence without a schema version as NOT_EVALUATED', () => {
    const legacy = validRecord();
    delete legacy.schemaVersion;
    const r = run(legacy);
    assert.equal(r.outcome, evidence.NOT_EVALUATED);
    assert.equal(r.code, 'LEGACY_SCHEMA');
  });

  it('refuses a malformed run binding', () => {
    const r = run(validRecord({ runId: 'bad id!', assignmentSha256: 'abc', sourceCommit: 'xyz' }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /runId missing or malformed/.test(e)));
    assert.ok(r.errors.some((e) => /assignmentSha256 missing or malformed/.test(e)));
    assert.ok(r.errors.some((e) => /sourceCommit missing or malformed/.test(e)));
  });

  it('refuses a record with no benchmark arm', () => {
    const r = run(validRecord({ arm: undefined }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /not an expected benchmark arm/.test(e)));
  });

  it('refuses an unexpected benchmark arm', () => {
    const r = run(validRecord({ arm: 'C' }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /not an expected benchmark arm/.test(e)));
  });

  it('refuses a record bound to a different acceptance suite', () => {
    const r = run(validRecord({ acceptanceSuiteSha256: ZERO }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /does not match the frozen acceptance suite/.test(e)));
  });

  it('refuses a record with no acceptance-suite binding', () => {
    const r = run(validRecord({ acceptanceSuiteSha256: undefined }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.ok(r.errors.some((e) => /acceptanceSuiteSha256 missing or malformed/.test(e)));
  });

  it('accepts either benchmark arm when fully bound', () => {
    for (const arm of evidence.BENCHMARK_ARMS) {
      const r = run(validRecord({ arm }), { expected: { ...EXPECTED, arm } });
      assert.equal(r.outcome, evidence.PASS, `arm ${arm}: ${JSON.stringify(r.errors)}`);
    }
  });
});

describe('benchmark acceptance - false acceptances at ef25c30', () => {
  it('refuses a failed acceptance report whose digest matches', () => {
    const failedBytes = Buffer.from(JSON.stringify({ verdict: 'BENCHMARK_ACCEPTANCE_FAIL', failed: 99 }), 'utf8');
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'verifier-independent-01',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: 'acceptance.json',
        acceptanceSha256: sha(failedBytes)
      }
    }), { readArtifact: (p) => (p === 'acceptance.json' ? failedBytes : readArtifact(p)) });
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'ACCEPTANCE_NOT_PASSING');
  });

  it('refuses an acceptance report that is not parseable', () => {
    const raw = Buffer.from('not json at all', 'utf8');
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'verifier-independent-01',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: 'acceptance.json',
        acceptanceSha256: sha(raw)
      }
    }), { readArtifact: (p) => (p === 'acceptance.json' ? raw : readArtifact(p)) });
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'ACCEPTANCE_UNPARSEABLE');
  });

  it('refuses an acceptance report that did not pass every check', () => {
    const partial = Buffer.from(JSON.stringify({
      verdict: 'BENCHMARK_ACCEPTANCE_PASS', passed: 3, total: 4,
      hashes: { 'planner.cjs': sha(ARTIFACT_BYTES), 'planner.test.cjs': sha(TEST_BYTES) }
    }), 'utf8');
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'verifier-independent-01',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: 'acceptance.json',
        acceptanceSha256: sha(partial)
      }
    }), { readArtifact: (p) => (p === 'acceptance.json' ? partial : readArtifact(p)) });
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'ACCEPTANCE_INCOMPLETE');
  });

  it('refuses an acceptance inventory that does not match the produced artifacts', () => {
    const extra = Buffer.from(JSON.stringify({
      verdict: 'BENCHMARK_ACCEPTANCE_PASS',
      passed: 4,
      total: 4,
      hashes: {
        'planner.cjs': sha(ARTIFACT_BYTES),
        'planner.test.cjs': sha(TEST_BYTES),
        'other.cjs': ZERO
      }
    }), 'utf8');
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'verifier-independent-01',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: 'acceptance.json',
        acceptanceSha256: sha(extra)
      }
    }), { readArtifact: (p) => (p === 'acceptance.json' ? extra : readArtifact(p)) });
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'ACCEPTANCE_INVENTORY_MISMATCH');
  });

  it('refuses a record replayed under another run, assignment and source commit', () => {
    const r = run(validRecord({
      runId: 'run-other',
      assignmentSha256: 'a'.repeat(64),
      sourceCommit: 'b'.repeat(40)
    }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'UNEXPECTED_RUN_BINDING');
  });

  it('refuses a failed verdict even when the artifact bytes are unavailable', () => {
    const r = run(validRecord({ verdict: 'BENCHMARK_FAILED', artifacts: [{ path: 'absent.cjs', sha256: ZERO }] }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.notEqual(r.outcome, evidence.NOT_EVALUATED);
  });

  it('refuses an artifact path that escapes the run directory', () => {
    for (const p of ['../escape.cjs', 'C:/abs.cjs', '/abs.cjs', 'a\\b.cjs', 'a//b.cjs']) {
      const r = run(validRecord({ artifacts: [{ path: p, sha256: ZERO }] }));
      assert.equal(r.outcome, evidence.FAIL, `path ${p}`);
      assert.ok(r.errors.some((e) => /bounded relative path/.test(e)), `path ${p}`);
    }
  });

  it('refuses an acceptance path that escapes the run directory', () => {
    const r = run(validRecord({
      independentValidation: {
        verifierId: 'verifier-independent-01',
        producerId: 'conductor-benchmark-session-b',
        acceptancePath: '../acceptance.json',
        acceptanceSha256: sha(ACCEPTANCE_BYTES)
      }
    }));
    assert.equal(r.outcome, evidence.FAIL);
    assert.equal(r.code, 'INVALID_INDEPENDENT_VALIDATION');
  });

  it('reports STRUCTURE_ONLY when no expected run inventory is supplied', () => {
    const r = run(validRecord(), { expected: undefined });
    assert.equal(r.outcome, evidence.STRUCTURE_ONLY);
    assert.equal(r.code, 'EXPECTED_BINDING_MISSING');
  });
});

describe('benchmark acceptance - aggregate', () => {
  const pass = (runId = 'run-20261224T000000Z') => run(validRecord({ runId }), { expected: { ...EXPECTED, runId } });
  const fail = (runId = 'run-20261224T000001Z') => run(validRecord({ runId, verdict: 'BENCHMARK_FAILED' }),
    { expected: { ...EXPECTED, runId } });

  it('reports NOT_EVALUATED with no runs', () => {
    assert.equal(evidence.validateBenchmarkEvidenceSet({ runs: [] }).outcome, evidence.NOT_EVALUATED);
  });

  it('refuses aggregate acceptance when any run fails', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [pass(), fail()] });
    assert.equal(agg.outcome, evidence.FAIL);
    assert.equal(agg.code, 'RUN_FAILED');
  });

  it('reports PASS only when every run qualifies', () => {
    assert.equal(evidence.validateBenchmarkEvidenceSet({ runs: [pass('run-a'), pass('run-b')] }).outcome, evidence.PASS);
  });

  it('refuses an unknown aggregate outcome', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [{ runId: 'run-a', outcome: 'BOGUS' }] });
    assert.equal(agg.outcome, evidence.FAIL);
    assert.equal(agg.code, 'UNKNOWN_RUN_OUTCOME');
  });

  it('refuses duplicate run identities', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [pass('run-a'), pass('run-a')] });
    assert.equal(agg.outcome, evidence.FAIL);
    assert.equal(agg.code, 'DUPLICATE_RUN_ID');
  });

  it('refuses a run set that does not match the expected inventory', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({
      runs: [pass('run-a')],
      expectedRuns: [{ runId: 'run-a', arm: 'B' }, { runId: 'run-b', arm: 'A' }]
    });
    assert.equal(agg.outcome, evidence.FAIL);
    assert.equal(agg.code, 'RUN_INVENTORY_MISMATCH');
  });
});

describe('manifest integrity - exact accounting', () => {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  function fixture({ files, current = {}, deviations = [], verify = null, rc = 0, allowOver = {} }) {
    const manifestText = Object.entries(files).map(([p, c]) => `${sha(Buffer.from(c))}  ${p}\n`).join('');
    const allowlist = {
      schemaVersion: 2,
      manifest: 'm.sha256',
      manifestSha256: sha(Buffer.from(manifestText)),
      manifestEntries: Object.keys(files).length,
      deviations,
      ...allowOver
    };
    return integrity.validateManifestIntegrity({
      manifestPath: 'm.sha256',
      manifestText,
      allowlist,
      verifyOutput: verify !== null ? verify : Object.keys(files).map((p) => `${p}: OK\n`).join(''),
      scannerExitCode: rc,
      readFile: (p) => Buffer.from(has(current, p) ? current[p] : files[p]),
      exists: (p) => has(current, p) || has(files, p)
    });
  }

  it('baseline: a matching single-entry manifest passes', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' } });
    assert.equal(r.ok, true, r.errors.join('; '));
  });

  it('refuses verifier output naming a different file than the manifest', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, verify: 'not-in-manifest.txt: OK\n' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /manifest path not verified: a.txt/.test(e)));
    assert.ok(r.errors.some((e) => /verified path not in manifest: not-in-manifest.txt/.test(e)));
  });

  it('refuses a duplicate verifier record', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, verify: 'a.txt: OK\na.txt: OK\n' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /duplicate verifier record: a.txt/.test(e)));
  });

  it('refuses the same path reported both OK and FAILED', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, verify: 'a.txt: OK\na.txt: FAILED\n' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /duplicate verifier record: a.txt/.test(e)));
  });

  it('refuses a manifest path with no verifier record', () => {
    const r = fixture({ files: { 'a.txt': 'alpha', 'b.txt': 'beta' }, verify: 'a.txt: OK\n' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /manifest path not verified: b.txt/.test(e)));
  });

  it('refuses an empty manifest', () => {
    const r = fixture({ files: {}, allowOver: { manifestEntries: 1 } });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /manifest entry count mismatch/.test(e)));
  });

  it('refuses a malformed manifest line', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, allowOver: { manifestEntries: 2 } });
    const bad = integrity.validateManifestIntegrity({
      manifestPath: 'm.sha256',
      manifestText: 'not-a-hash  a.txt\n',
      allowlist: { schemaVersion: 2, manifest: 'm.sha256', manifestSha256: sha(Buffer.from('not-a-hash  a.txt\n')), manifestEntries: 1, deviations: [] },
      verifyOutput: 'a.txt: OK\n',
      scannerExitCode: 0,
      readFile: () => Buffer.from('alpha'),
      exists: () => true
    });
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => /malformed manifest line/.test(e)));
    assert.equal(r.ok, false);
  });

  it('refuses a path traversal entry', () => {
    const r = fixture({ files: { '../escape.txt': 'x' } });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /RELATIVE_SEGMENT/.test(e)));
  });

  it('refuses scanner exit 1 with no parsed failure', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, rc: 1 });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /exited 1 but reported no parsed failure/.test(e)));
  });

  it('refuses scanner exit 0 with a parsed failure', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, verify: 'a.txt: FAILED\n', rc: 0 });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /exited 0 but reported 1 failure/.test(e)));
  });

  it('refuses an unparsed verifier diagnostic', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, verify: 'a.txt: OK\nsha256sum: something unexpected\n' });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /unparsed verifier diagnostic/.test(e)));
  });

  it('refuses an undocumented deviation', () => {
    const r = fixture({ files: { 'a.txt': 'alpha' }, current: { 'a.txt': 'changed' }, verify: 'a.txt: FAILED\n', rc: 1 });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /undocumented deviation: a.txt/.test(e)));
  });

  it('refuses a deviation at an unaccepted hash', () => {
    const r = fixture({
      files: { 'a.txt': 'alpha' },
      current: { 'a.txt': 'changed' },
      verify: 'a.txt: FAILED\n',
      rc: 1,
      deviations: [{ path: 'a.txt', recordedSha256: sha(Buffer.from('alpha')), acceptedSha256: sha(Buffer.from('other')) }]
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /deviation hash not accepted/.test(e)));
  });

  it('refuses a duplicate deviation entry', () => {
    const d = { path: 'a.txt', recordedSha256: sha(Buffer.from('alpha')), acceptedSha256: sha(Buffer.from('changed')) };
    const r = fixture({ files: { 'a.txt': 'alpha' }, current: { 'a.txt': 'changed' }, verify: 'a.txt: FAILED\n', rc: 1, deviations: [d, { ...d }] });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /duplicate deviation entry: a.txt/.test(e)));
  });

  it('refuses a documented deviation that is no longer failing', () => {
    const r = fixture({
      files: { 'a.txt': 'alpha' },
      deviations: [{ path: 'a.txt', recordedSha256: sha(Buffer.from('alpha')), acceptedSha256: sha(Buffer.from('alpha')) }]
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /documented deviation not reported as failed/.test(e)));
  });

  it('accepts a documented deviation at its accepted hash', () => {
    const r = fixture({
      files: { 'a.txt': 'alpha' },
      current: { 'a.txt': 'changed' },
      verify: 'a.txt: FAILED\n',
      rc: 1,
      deviations: [{ path: 'a.txt', recordedSha256: sha(Buffer.from('alpha')), acceptedSha256: sha(Buffer.from('changed')) }]
    });
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.equal(r.stats.accepted, 1);
  });
});

describe('freeze integrity - completeness', () => {
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const PATHS = ['a.js', 'b.js', 'c.js'];

  // `files` holds file contents; the manifest pins their digests. `filesOver`
  // substitutes the pinned digest map when a test needs a manifest that does not
  // describe the bytes on disk.
  function fixture({ files, filesOver = null, expectedOver = {} }) {
    const pinned = filesOver || Object.fromEntries(Object.entries(files).map(([p, c]) => [p, sha(Buffer.from(c))]));
    const manifestText = JSON.stringify({ schemaVersion: 2, files: pinned });
    const expected = {
      sha256: sha(Buffer.from(manifestText)),
      entries: Object.keys(pinned).length,
      paths: PATHS,
      ...expectedOver
    };
    return freeze.validateFreeze({
      manifestText,
      expected,
      readFile: (p) => Buffer.from(files[p]),
      exists: (p) => has(files, p)
    });
  }

  const full = () => ({ 'a.js': 'A', 'b.js': 'B', 'c.js': 'C' });

  it('baseline: a complete matching freeze passes', () => {
    const r = fixture({ files: full() });
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.equal(r.stats.checked, 3);
  });

  it('refuses an empty files object', () => {
    const r = fixture({ files: {}, expectedOver: { entries: 3 } });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /files object is empty/.test(e)));
    assert.ok(r.errors.some((e) => /entry count mismatch/.test(e)));
  });

  it('refuses a missing entry', () => {
    const r = fixture({ files: { 'a.js': 'A', 'b.js': 'B' }, expectedOver: { entries: 3 } });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /expected freeze entry missing: c.js/.test(e)));
  });

  it('refuses a substituted entry', () => {
    const r = fixture({ files: { 'a.js': 'A', 'b.js': 'B', 'd.js': 'D' }, expectedOver: { entries: 3 } });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /unexpected freeze entry: d.js/.test(e)));
    assert.ok(r.errors.some((e) => /expected freeze entry missing: c.js/.test(e)));
  });

  it('refuses an altered file', () => {
    const pinned = { 'a.js': sha(Buffer.from('A')), 'b.js': sha(Buffer.from('B')), 'c.js': sha(Buffer.from('C')) };
    const r = fixture({ files: { 'a.js': 'A', 'b.js': 'B', 'c.js': 'tampered' }, filesOver: pinned });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /frozen file changed: c.js/.test(e)));
  });

  it('refuses a manifest digest mismatch', () => {
    const r = fixture({ files: full(), expectedOver: { sha256: ZERO } });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /freeze manifest digest mismatch/.test(e)));
  });

  it('refuses a malformed entry digest', () => {
    const pinned = { 'a.js': sha(Buffer.from('A')), 'b.js': sha(Buffer.from('B')), 'c.js': 'not-a-digest' };
    const r = fixture({ files: full(), filesOver: pinned });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /freeze digest malformed: c.js/.test(e)));
  });
});

describe('freeze integrity - accepted manifests on disk', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const ROOT = path.join(__dirname, '..');
  const pins = JSON.parse(fs.readFileSync(path.join(ROOT, 'baseline', 'freeze', 'freeze-pins.json'), 'utf8'));

  for (const [name, pin] of Object.entries(pins.manifests)) {
    it(`${name} freeze is complete and unchanged`, () => {
      const manifestPath = path.join(ROOT, pin.path);
      if (!fs.existsSync(manifestPath)) {
        // Operational evidence that is not published in this checkout must fail
        // closed with an explicit verdict. It is never treated as satisfied, and
        // the absence is asserted rather than skipped silently.
        const r = freeze.validateFreeze({
          manifestText: '',
          expected: pin,
          readFile: (p) => fs.readFileSync(path.join(ROOT, p)),
          exists: (p) => fs.existsSync(path.join(ROOT, p))
        });
        assert.equal(r.ok, false, 'an absent manifest must not validate');
        assert.ok(r.errors.length > 0, 'an absent manifest must produce an explicit verdict');
        assert.match(r.errors.join('; '), /manifest|absent|missing/i);
        return;
      }
      const manifestText = fs.readFileSync(manifestPath);
      if (pin.mode === 'historical' || pin.mode === 'superseded') {
        // A historical freeze is an immutable record of what was accepted, and a
        // superseded proposal is a preserved record of what was proposed and then
        // replaced. Both are checked for byte-identity, entry count and path
        // inventory only; neither is compared to the working tree.
        assert.equal(sha(manifestText), pin.sha256, `${pin.mode} freeze manifest must not be rewritten`);
        const parsed = JSON.parse(manifestText.toString('utf8'));
        const files = parsed.files || {};
        assert.equal(Object.keys(files).length, pin.entries);
        assert.deepEqual(Object.keys(files).sort(), [...pin.paths].sort());
        return;
      }
      if (pin.mode === 'proposed') {
        // A proposed successor is verified for byte drift but is never accepted
        // by a test: acceptance requires explicit operator approval.
        const r = freeze.validateFreeze({
          manifestText,
          expected: pin,
          readFile: (p) => fs.readFileSync(path.join(ROOT, p)),
          exists: (p) => fs.existsSync(path.join(ROOT, p))
        });
        assert.equal(r.ok, true, r.errors.join('; '));
        assert.equal(r.stats.entries, pin.entries);
        assert.equal(r.stats.checked, pin.entries);
        assert.equal(JSON.parse(manifestText.toString('utf8')).status, 'PROPOSED');
        return;
      }
      const r = freeze.validateFreeze({
        manifestText,
        expected: pin,
        readFile: (p) => fs.readFileSync(path.join(ROOT, p)),
        exists: (p) => fs.existsSync(path.join(ROOT, p))
      });
      assert.equal(r.ok, true, r.errors.join('; '));
      assert.equal(r.stats.entries, pin.entries);
      assert.equal(r.stats.checked, pin.entries, 'every pinned working-tree file must be checked');
    });
  }

  it('the successor freeze supersedes the historical freeze without replacing it', () => {
    const historical = pins.manifests['session-b'];
    const successor = pins.manifests['session-b-successor'];
    assert.ok(historical && successor);
    const successorDoc = JSON.parse(fs.readFileSync(path.join(ROOT, successor.path), 'utf8'));
    assert.equal(successorDoc.successorOf.sha256, historical.sha256);
    assert.equal(successorDoc.successorOf.entries, historical.entries);
    for (const p of historical.paths) {
      assert.ok(successor.paths.includes(p), `successor must still cover ${p}`);
    }
  });
});


// Regression for working-tree byte drift (including Git autocrlf). The existing
// on-disk freeze tests above check every real frozen path. These disposable
// fixtures prove the same validator rejects byte drift without ever modifying
// a frozen file or relying on git diff, the index, or decoded text.
describe('freeze integrity - working-tree byte drift', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const original = Buffer.from('line 1\nline 2\n', 'utf8');
  const cases = [
    ['LF converted to CRLF', Buffer.from('line 1\r\nline 2\r\n')],
    ['UTF-8 BOM inserted', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), original])],
    ['final newline removed', original.subarray(0, original.length - 1)],
    ['same-length byte substitution', Buffer.from('line 9\nline 2\n')],
    ['invalid UTF-8 appended', Buffer.concat([original, Buffer.from([0xff])])],
    ['file removed', null]
  ];

  for (const [label, modified] of cases) {
    it(`refuses working-tree drift: ${label}`, () => {
      // Keep the fixture beneath the project so the in-process permission
      // wrapper can read/write it. Only this newly allocated directory is removed.
      const root = fs.mkdtempSync(path.join(__dirname, '.freeze-byte-probe-'));
      const name = 'frozen.txt';
      const target = path.join(root, name);
      try {
        fs.writeFileSync(target, original, { flag: 'wx' });
        const manifestText = Buffer.from(JSON.stringify({
          schemaVersion: 2,
          files: { [name]: sha(original) }
        }));
        const expected = {
          sha256: sha(manifestText),
          entries: 1,
          paths: [name]
        };
        const validate = () => freeze.validateFreeze({
          manifestText,
          expected,
          readFile: (p) => fs.readFileSync(path.join(root, p)),
          exists: (p) => fs.existsSync(path.join(root, p))
        });
        const before = validate();
        assert.equal(before.ok, true, before.errors.join('; '));
        assert.equal(before.stats.checked, 1);
        if (modified === null) fs.unlinkSync(target);
        else fs.writeFileSync(target, modified);
        const after = validate();
        assert.equal(after.ok, false);
        assert.ok(after.errors.includes(modified === null
          ? `frozen file missing: ${name}`
          : `frozen file changed: ${name}`), after.errors.join('; '));
      } finally {
        fs.rmSync(root, { recursive: true, force: true });
      }
    });
  }
});
