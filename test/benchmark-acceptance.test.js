'use strict';

// Host-side wrapper for the independent benchmark acceptance suite (r49b).
//
// The suite itself lives in sandbox/fixtures/benchmark-acceptance.js so the same
// file runs inside the sandbox. These tests exercise it against artifacts
// generated from the frozen transport fixture, so they do not depend on any
// particular sandbox run, and assert the fail-closed behaviour of the artifact
// verifier and the live authorization mint.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const ACCEPTANCE = path.join(ROOT, 'sandbox/fixtures/benchmark-acceptance.js');
const ASSIGNMENT = path.join(ROOT, 'benchmark-workspace/implementation-assignment.json');
const VERIFY = path.join(ROOT, 'scripts/iso/benchmark-artifact-verify.js');
const AUTHORIZE = path.join(ROOT, 'scripts/iso/benchmark-authorize.js');
const ATTESTATION = path.join(ROOT, 'evidence/benchmark-anchor/attestation.json');
const MANIFEST = path.join(ROOT, 'sandbox/fixtures/benchmark-acceptance-manifest.json');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function fixtureArtifacts() {
  // The suite runs under a restricted fs-write permission, so the scratch
  // directory must live inside the project rather than the system temp dir.
  const base = path.join(ROOT, 'sandbox/results');
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, 'acceptance-'));
  // eslint-disable-next-line global-require, import/no-dynamic-require
  const { PLANNER, PLANNER_TEST } = require(path.join(ROOT, 'sandbox/fixtures/benchmark-transport-fixture.js'));
  fs.writeFileSync(path.join(dir, 'planner.cjs'), PLANNER, 'utf8');
  fs.writeFileSync(path.join(dir, 'planner.test.cjs'), PLANNER_TEST, 'utf8');
  return dir;
}

test('benchmark acceptance: frozen suite passes on the contracted artifacts', () => {
  const dir = fixtureArtifacts();
  try {
    const r = spawnSync(process.execPath, [ACCEPTANCE, '--artifacts', dir, '--assignment', ASSIGNMENT], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout);
    assert.strictEqual(out.verdict, 'BENCHMARK_ACCEPTANCE_PASS');
    assert.strictEqual(out.failed, 0);
    assert.strictEqual(out.contractSymbol, 'buildPlan');
    assert.strictEqual(out.hashes['planner.cjs'], '75825aef7977518150c3564ec26f40658efeb7cc8afb27554a57285b1279d9e3');
    assert.strictEqual(out.hashes['planner.test.cjs'], 'b3147dead4c5bd2bdf282a8b56c567925e26bf8a2bb97af0be918d02a8e703a2');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark acceptance: assignment is byte-identical and binds buildPlan', () => {
  const canonical = fs.readFileSync(ASSIGNMENT);
  const fixture = fs.readFileSync(path.join(ROOT, 'sandbox/fixtures/benchmark-assignment.json'));
  assert.ok(canonical.equals(fixture), 'fixture must be byte-identical to the canonical assignment');
  assert.strictEqual(sha256(canonical), '4426a97c1febd8d7b69a604462fe5372460091c99c7bd956279e096f1961785f');
  const parsed = JSON.parse(canonical.toString('utf8'));
  assert.strictEqual(parsed.task.length, 1190);
  assert.strictEqual(sha256(Buffer.from(parsed.task, 'utf8')), 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8');
  assert.deepStrictEqual(parsed.requiredFiles, ['planner.cjs', 'planner.test.cjs']);
  assert.strictEqual(parsed.acceptance.exportedSymbol, 'buildPlan');
  assert.ok(parsed.task.includes('buildPlan(tasks)'));
  assert.ok(!parsed.task.includes('orderTasks'));
  for (const code of ['E_TASKS_TYPE', 'E_TASK_SHAPE', 'E_DUPLICATE_ID', 'E_UNKNOWN_DEPENDENCY', 'E_CYCLE']) {
    assert.ok(parsed.task.includes(code), code);
  }
});

test('benchmark acceptance: freeze manifest pins the suite and the assignment', () => {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  for (const [rel, expected] of Object.entries(manifest.files)) {
    assert.strictEqual(sha256(fs.readFileSync(path.join(ROOT, rel))), expected, rel);
  }
});

test('benchmark artifact verify: accepts the protected attestation without repository fallback', () => {
  const dir = fixtureArtifacts();
  try {
    const r = spawnSync(process.execPath, [VERIFY, '--artifacts', dir, '--attestation', ATTESTATION, '--manifest', MANIFEST], { encoding: 'utf8' });
    const out = JSON.parse(r.stdout);
    assert.strictEqual(out.anchorSource, 'PROTECTED_ATTESTED', r.stdout);
    assert.strictEqual(out.verdict, 'BENCHMARK_ARTIFACTS_VERIFIED', r.stdout);
    assert.strictEqual(out.failed, 0, r.stdout);
    assert.strictEqual(out.registryDigest, '414b34cc902ee29afee8684f75b142deb2739f01d07aece7713a18bb3b132718');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark artifact verify: fails closed without a protected attestation', () => {
  const dir = fixtureArtifacts();
  try {
    const r = spawnSync(process.execPath, [VERIFY, '--artifacts', dir], { encoding: 'utf8' });
    assert.notStrictEqual(r.status, 0, 'must not succeed without an attestation');
    const out = JSON.parse(r.stdout);
    assert.strictEqual(out.verdict, 'BENCHMARK_ARTIFACTS_FAIL');
    assert.strictEqual(out.anchorSource, 'NOT_ESTABLISHED');
    const p1 = out.steps.find((s) => s.id === 'P1');
    assert.strictEqual(p1.ok, false);
    assert.match(p1.detail, /MISSING_ATTESTATION/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark artifact verify: rejects an attestation that used a repository fallback', () => {
  const dir = fixtureArtifacts();
  const tmp = path.join(dir, 'attestation-negative.json');
  fs.writeFileSync(tmp, JSON.stringify({
    loaded: true,
    anchored: true,
    usedRepoFallback: true,
    anchorSource: 'C:\\ProgramData\\Conductor\\anchor\\verifier-registry.anchor.json',
    digest: '414b34cc902ee29afee8684f75b142deb2739f01d07aece7713a18bb3b132718'
  }), 'utf8');
  try {
    const r = spawnSync(process.execPath, [VERIFY, '--artifacts', dir, '--attestation', tmp], { encoding: 'utf8' });
    assert.notStrictEqual(r.status, 0);
    const out = JSON.parse(r.stdout);
    const p1 = out.steps.find((s) => s.id === 'P1');
    assert.strictEqual(p1.ok, false);
    assert.match(p1.detail, /ATTESTATION_REPO_FALLBACK/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('benchmark authorize: refuses to mint without explicit operator authorization', () => {
  const r = spawnSync(process.execPath, [AUTHORIZE, '--run-id', '11111111-1111-4111-8111-111111111111', '--operator', 'test'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /OPERATOR_AUTHORIZATION_REQUIRED/);
});
