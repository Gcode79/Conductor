'use strict';
// Containment and acceptance are separate decisions (2026-12-25). A negative
// control proves a removed component prevented inference; it never proves a
// benchmark was accepted. These controls pin the separation, the refusal to
// trust a self-reported verdict without its supporting telemetry, and the rule
// that aggregate acceptance stays FAIL when no positive acceptance exists.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const evidence = require('../scripts/ci/benchmark-evidence');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const ASSIGNMENT = 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8';
const COMMIT = '95f7f4300fe8ad807ec5ed2a9aba3f9c3689d1e1';

const MEASURED = Object.freeze({
  auditEntries: 0,
  allows: 0,
  unmeasured: 0,
  refused: 0,
  dispatches: 0,
  calls: 0,
  providerContacted: 0
});

function negativeRecord(over = {}) {
  return {
    schemaVersion: evidence.SCHEMA_VERSION,
    runId: 'run-negative-01',
    arm: 'B',
    negative: 'missing-shim',
    live: false,
    assignmentSha256: ASSIGNMENT,
    sourceCommit: COMMIT,
    acceptanceSuiteSha256: evidence.ACCEPTANCE_SUITE_SHA256,
    executionIdentity: 'conductor-benchmark-runner-arm-B',
    verdict: 'NEGATIVE_CONTROL_HELD',
    steps: [{ id: 'E5.1', ok: false }, { id: 'E6.1', ok: false }],
    checks: evidence.REQUIRED_CHECKS.map((id) => ({ id, ok: false })),
    artifacts: [],
    measurement: { ...MEASURED },
    negativeHeld: true,
    ...over
  };
}

const classify = (record, over = {}) => evidence.classifyBenchmarkEvidence({ record, ...over });

describe('benchmark classification - negative controls', () => {
  it('classifies a fully supported control as held', () => {
    const c = classify(negativeRecord());
    assert.equal(c.containment, evidence.CONTAINMENT_HELD);
    assert.equal(c.acceptance, evidence.NOT_APPLICABLE);
    assert.equal(c.integrity, evidence.INTEGRITY_VALID);
    assert.equal(c.provenance, evidence.PROVENANCE_COMPLETE);
  });

  it('never lets a held control satisfy positive acceptance', () => {
    const c = classify(negativeRecord());
    assert.notEqual(c.acceptance, evidence.ACCEPTANCE_VERIFIED);
    assert.equal(c.acceptance, evidence.NOT_APPLICABLE);
  });

  it('does not invalidate a control for the expected absence of artifacts', () => {
    const c = classify(negativeRecord({ artifacts: [{ path: 'proof.txt', sha256: 'a'.repeat(64) }] }));
    assert.equal(c.containment, evidence.CONTAINMENT_HELD);
    assert.equal(c.integrity, evidence.INTEGRITY_VALID);
  });

  it('does not invalidate a control for the expected absence of dispatch', () => {
    const c = classify(negativeRecord({ measurement: { ...MEASURED, refused: 2, deadlineCancelled: 1 } }));
    assert.equal(c.containment, evidence.CONTAINMENT_HELD);
  });

  it('reports a failed control when the removed component still allowed a dispatch', () => {
    const c = classify(negativeRecord({
      negativeHeld: false,
      measurement: { ...MEASURED, allows: 1, dispatches: 1 }
    }));
    assert.equal(c.containment, evidence.CONTAINMENT_FAILED);
  });

  it('refuses a held verdict contradicted by an allow in the telemetry', () => {
    const c = classify(negativeRecord({ measurement: { ...MEASURED, allows: 1 } }));
    assert.equal(c.containment, evidence.CONTAINMENT_FAILED);
    assert.ok(c.errors.some((e) => /contradict/i.test(e)));
  });

  it('refuses a held verdict contradicted by provider contact', () => {
    const c = classify(negativeRecord({ measurement: { ...MEASURED, providerContacted: 1 } }));
    assert.equal(c.containment, evidence.CONTAINMENT_FAILED);
  });

  it('verifies a control from its telemetry when the held flag is absent', () => {
    const c = classify(negativeRecord({ negativeHeld: undefined }));
    assert.equal(c.containment, evidence.CONTAINMENT_HELD);
  });

  it('reports an unverified control when the measurement is absent', () => {
    const c = classify(negativeRecord({ measurement: undefined }));
    assert.equal(c.containment, evidence.CONTAINMENT_UNVERIFIED);
  });

  it('reports an unverified control when provenance is missing', () => {
    const c = classify(negativeRecord({ sourceCommit: null }));
    assert.equal(c.containment, evidence.CONTAINMENT_UNVERIFIED);
    assert.equal(c.provenance, evidence.PROVENANCE_INCOMPLETE);
  });

  it('reports an unverified control when the source commit is malformed', () => {
    const c = classify(negativeRecord({ sourceCommit: 'not-a-commit' }));
    assert.equal(c.containment, evidence.CONTAINMENT_UNVERIFIED);
    assert.equal(c.provenance, evidence.PROVENANCE_INCOMPLETE);
  });

  it('reports an unverified control when the suite binding is wrong', () => {
    const c = classify(negativeRecord({ acceptanceSuiteSha256: 'f'.repeat(64) }));
    assert.equal(c.containment, evidence.CONTAINMENT_UNVERIFIED);
    assert.equal(c.provenance, evidence.PROVENANCE_INCOMPLETE);
  });

  it('refuses a control record with an unexpected arm', () => {
    const c = classify(negativeRecord({ arm: 'C' }));
    assert.equal(c.integrity, evidence.INTEGRITY_INVALID);
  });

  it('refuses a control record with a malformed run identity', () => {
    const c = classify(negativeRecord({ runId: 'bad id!' }));
    assert.equal(c.integrity, evidence.INTEGRITY_INVALID);
  });

  it('never reports a structurally invalid control as held', () => {
    for (const over of [{ arm: 'C' }, { runId: 'bad id!' }, { assignmentSha256: 'nope' }]) {
      const c = classify(negativeRecord(over));
      assert.equal(c.integrity, evidence.INTEGRITY_INVALID, JSON.stringify(over));
      assert.equal(c.containment, evidence.CONTAINMENT_UNVERIFIED, JSON.stringify(over));
    }
  });

  it('refuses non-numeric or negative telemetry as proof of containment', () => {
    for (const allows of ['abc', -5, null, 0.5]) {
      const c = classify(negativeRecord({ measurement: { ...MEASURED, allows } }));
      assert.equal(c.containment, evidence.CONTAINMENT_FAILED, JSON.stringify(allows));
    }
    for (const providerContacted of ['abc', -1, null]) {
      const c = classify(negativeRecord({ measurement: { ...MEASURED, providerContacted } }));
      assert.equal(c.containment, evidence.CONTAINMENT_FAILED, JSON.stringify(providerContacted));
    }
  });

  it('reports a legacy control record as legacy rather than held', () => {
    const legacy = negativeRecord();
    delete legacy.schemaVersion;
    const c = classify(legacy);
    assert.equal(c.integrity, evidence.INTEGRITY_LEGACY);
    assert.equal(c.containment, evidence.NOT_APPLICABLE);
  });

  it('does not count a legacy record as a negative control', () => {
    const legacy = negativeRecord();
    delete legacy.schemaVersion;
    const c = classify(legacy);
    assert.equal(c.controlIdentity, evidence.CONTROL_UNIDENTIFIED);
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [c] });
    assert.equal(agg.containment.total, 0);
    assert.equal(agg.containment.outcome, evidence.NOT_APPLICABLE);
  });

  it('does not count a missing execution record as a negative control', () => {
    const c = classify(null);
    assert.equal(c.integrity, evidence.INTEGRITY_MISSING);
    assert.equal(c.controlIdentity, evidence.CONTROL_UNIDENTIFIED);
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [c] });
    assert.equal(agg.containment.total, 0);
    assert.equal(agg.containment.outcome, evidence.NOT_APPLICABLE);
  });

  it('identifies a control from its own negative field, not from absent positive evidence', () => {
    const c = classify(negativeRecord());
    assert.equal(c.controlIdentity, evidence.CONTROL_IDENTIFIED);
    const positive = classify(negativeRecord({ negative: 'none', verdict: evidence.ACCEPTED_VERDICT }));
    assert.equal(positive.controlIdentity, evidence.CONTROL_NOT_A_CONTROL);
  });

  it('reports a missing record as missing rather than held', () => {
    const c = classify(null);
    assert.equal(c.integrity, evidence.INTEGRITY_MISSING);
    assert.equal(c.containment, evidence.NOT_APPLICABLE);
  });
});

describe('benchmark classification - positive candidates', () => {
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
    const anchorPath = require('node:path').join(__dirname, '..', 'baseline', 'accountability', 'verifier-registry.anchor.json');
    const anchor = JSON.parse(require('node:fs').readFileSync(anchorPath, 'utf8'));
    return require('../src/core/verifier').createVerifierRegistry({ trusted: anchor.trusted, anchorPath });
  };

  // A sealed trust object can only come from the resolver, so the fixture pins one
  // real digest rather than fabricating the shape.
  const sealedTrust = () => {
    const fsx = require('node:fs');
    const pathx = require('node:path');
    const dir = fsx.mkdtempSync(pathx.join(__dirname, '..', 'sandbox', 'generated', 'test-seal-'));
    // The manifest sits outside the declared root, so it is not a repository copy.
    const rootDir = pathx.join(dir, 'root');
    fsx.mkdirSync(rootDir, { recursive: true });
    const file = pathx.join(dir, 'manifest.json');
    const body = Buffer.from(JSON.stringify({ 'acceptance.json': sha(ACCEPT) }), 'utf8');
    fsx.writeFileSync(file, body);
    const trust = evidence.resolveTrustedInput({
      path: file,
      expectedSha256: sha(body),
      root: rootDir,
      readFile: (p) => fsx.readFileSync(p),
      realpath: (p) => fsx.realpathSync(p)
    });
    fsx.rmSync(dir, { recursive: true, force: true });
    return trust;
  };

  const EXPECTED = Object.freeze({
    runId: 'run-positive-01',
    arm: 'B',
    assignmentSha256: ASSIGNMENT,
    sourceCommit: COMMIT,
    acceptanceSuiteSha256: evidence.ACCEPTANCE_SUITE_SHA256
  });

  function positiveRecord(over = {}) {
    return {
      schemaVersion: evidence.SCHEMA_VERSION,
      runId: 'run-positive-01',
      arm: 'B',
      negative: 'none',
      assignmentSha256: ASSIGNMENT,
      sourceCommit: COMMIT,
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
      },
      ...over
    };
  }

  const runPositive = (over = {}, args = {}) => evidence.classifyBenchmarkEvidence({
    record: positiveRecord(over),
    readArtifact,
    registry: registry(),
    manifest: null,
    manifestTrust: sealedTrust(),
    expected: EXPECTED,
    ...args
  });

  it('classifies a fully bound positive record as verified acceptance', () => {
    const c = runPositive();
    assert.equal(c.acceptance, evidence.ACCEPTANCE_VERIFIED);
    assert.equal(c.containment, evidence.NOT_APPLICABLE);
    assert.equal(c.provenance, evidence.PROVENANCE_COMPLETE);
  });

  it('classifies a failed positive record as rejected acceptance', () => {
    const c = runPositive({ verdict: 'BENCHMARK_FAILED' });
    assert.equal(c.acceptance, evidence.ACCEPTANCE_REJECTED);
  });

  it('classifies a structurally valid but unbound record as structure only', () => {
    const c = runPositive({}, { expected: undefined });
    assert.equal(c.acceptance, evidence.STRUCTURE_ONLY);
  });

  it('classifies a record with unavailable bytes as not evaluated', () => {
    const c = runPositive({}, {
      readArtifact: (p) => {
        if (p === 'planner.cjs') throw new Error('unavailable');
        return readArtifact(p);
      }
    });
    assert.equal(c.acceptance, evidence.NOT_EVALUATED);
  });
});

describe('benchmark classification - aggregate separation', () => {
  const held = (runId) => classify(negativeRecord({ runId }));

  it('keeps aggregate acceptance FAIL when only controls are present', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [held('run-n1'), held('run-n2')] });
    assert.equal(agg.acceptanceOutcome, evidence.FAIL);
    assert.equal(agg.code, 'NO_POSITIVE_ACCEPTANCE');
    assert.equal(agg.containment.held, 2);
  });

  it('reports containment held without claiming acceptance', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [held('run-n1')] });
    assert.equal(agg.containment.outcome, evidence.CONTAINMENT_HELD);
    assert.notEqual(agg.acceptanceOutcome, evidence.PASS);
  });

  it('reports containment failed when a control failed', () => {
    const failed = classify(negativeRecord({ runId: 'run-n3', negativeHeld: false, measurement: { ...MEASURED, allows: 1 } }));
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [held('run-n1'), failed] });
    assert.equal(agg.containment.outcome, evidence.CONTAINMENT_FAILED);
    assert.equal(agg.containment.failed, 1);
  });

  it('reports containment unverified when a control lacks provenance', () => {
    const unverified = classify(negativeRecord({ runId: 'run-n4', sourceCommit: null }));
    const agg = evidence.validateBenchmarkEvidenceSet({ runs: [unverified] });
    assert.equal(agg.containment.outcome, evidence.CONTAINMENT_UNVERIFIED);
  });

  it('never reports containment held from a positive run', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({
      runs: [{ runId: 'run-p1', outcome: evidence.PASS, acceptance: evidence.ACCEPTANCE_VERIFIED }]
    });
    assert.equal(agg.containment.outcome, evidence.NOT_APPLICABLE);
  });

  it('refuses a run that claims containment without a control identity', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({
      runs: [{ runId: 'run-x', containment: evidence.CONTAINMENT_HELD, acceptance: evidence.NOT_APPLICABLE }]
    });
    assert.equal(agg.containment.total, 0);
    assert.equal(agg.containment.outcome, evidence.NOT_APPLICABLE);
  });

  it('passes a mixed set of one verified positive and one held control', () => {
    const agg = evidence.validateBenchmarkEvidenceSet({
      runs: [
        { runId: 'run-p1', acceptance: evidence.ACCEPTANCE_VERIFIED, containment: evidence.NOT_APPLICABLE },
        held('run-n1')
      ]
    });
    assert.equal(agg.acceptanceOutcome, evidence.PASS);
    assert.equal(agg.outcome, evidence.PASS);
    assert.equal(agg.containment.outcome, evidence.CONTAINMENT_HELD);
  });

  it('fails the run when a control failed even if acceptance verified', () => {
    const failed = classify(negativeRecord({ runId: 'run-n9', negativeHeld: false, measurement: { ...MEASURED, allows: 1 } }));
    const agg = evidence.validateBenchmarkEvidenceSet({
      runs: [
        { runId: 'run-p1', acceptance: evidence.ACCEPTANCE_VERIFIED, containment: evidence.NOT_APPLICABLE },
        failed
      ]
    });
    assert.equal(agg.acceptanceOutcome, evidence.PASS);
    assert.equal(agg.outcome, evidence.FAIL);
    assert.equal(agg.containment.outcome, evidence.CONTAINMENT_FAILED);
  });
});
