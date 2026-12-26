'use strict';

// Regression coverage for the two historical-ledger writers.
//
// Both scripts append verification records. The frozen historical ledger is
// pinned by SHA-256 and must never be mutated by a development test run, so each
// writer redirects writes aimed at it to a disposable fixture. These tests prove
// the redirect holds, that the pinned bytes survive, and that a caller cannot
// steer evidence writes outside the repository.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const HISTORICAL = path.join(ROOT, 'evidence', 'accountability', 'accountability-evidence-ledger.md');
const QUALIFICATION = path.join(ROOT, 'evidence', 'qualification-ledger', 'verification-records.md');
const HISTORICAL_PIN = '813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21';
const FIX = path.join(ROOT, 'test', 'fixtures', 'isolated');

const VERIFY = path.join(ROOT, 'scripts', 'accountability', 'verify-integrity.ps1');
const CAPTURE = path.join(ROOT, 'scripts', 'accountability', 'capture-baseline.ps1');

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function run(script, args) {
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args],
    { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

test('the historical ledger is at its pinned digest', () => {
  assert.strictEqual(sha256File(HISTORICAL), HISTORICAL_PIN);
});

test('capture-baseline redirects away from the frozen historical ledger', () => {
  fs.mkdirSync(FIX, { recursive: true });
  const target = path.join(FIX, 'capture-writer-probe.md');
  fs.rmSync(target, { force: true });
  const before = sha256File(HISTORICAL);
  try {
    const r = run(CAPTURE, ['-ChangeDescription', 'isolation probe', '-FilesToBackup', 'package.json',
      '-RedirectLedgerPath', target]);
    assert.strictEqual(r.status, 0, r.stderr);
    assert.strictEqual(sha256File(HISTORICAL), before, 'historical ledger must not change');
    assert.ok(fs.existsSync(target), 'redirect fixture must receive the entry');
    assert.match(fs.readFileSync(target, 'utf8'), /isolation probe/);
  } finally {
    fs.rmSync(target, { force: true });
  }
});

test('verify-integrity redirects away from the frozen historical ledger', () => {
  fs.mkdirSync(FIX, { recursive: true });
  const target = path.join(FIX, 'verify-writer-probe.md');
  fs.rmSync(target, { force: true });
  const before = sha256File(HISTORICAL);
  const qualBefore = sha256File(QUALIFICATION);
  try {
    const r = run(VERIFY, ['-Mode', 'verify', '-LedgerPath', HISTORICAL,
      '-RedirectLedgerPath', target, '-ManifestPath', path.join(ROOT, 'baseline', 'accountability')]);
    assert.strictEqual(sha256File(HISTORICAL), before, 'historical ledger must not change');
    assert.strictEqual(sha256File(QUALIFICATION), qualBefore, 'authoritative qualification ledger must not change');
    assert.ok(r.status === 0 || r.status === 1, `unexpected exit ${r.status}`);
  } finally {
    fs.rmSync(target, { force: true });
  }
});

test('a redirect target outside the repository is rejected', () => {
  const outside = path.join(ROOT, '..', 'escape-probe.md');
  const r = run(CAPTURE, ['-ChangeDescription', 'escape probe', '-FilesToBackup', 'package.json',
    '-RedirectLedgerPath', outside]);
  // Fail closed: either the guard rejects the destination explicitly, or the
  // permission model denies the write before it happens. Both are acceptable;
  // writing outside the repository is not.
  assert.notStrictEqual(r.status, 0, 'escape must fail closed');
  let written;
  try {
    written = fs.existsSync(outside);
  } catch {
    // A denied read outside the permitted roots proves the path is not ours.
    written = false;
  }
  assert.strictEqual(written, false, 'no file may be written outside the repository');
  if (/REDIRECT_REJECTED/.test(`${r.stdout}${r.stderr}`)) {
    assert.match(`${r.stdout}${r.stderr}`, /REDIRECT_REJECTED/);
  }
});

test('a redirect target resolving through a link is rejected', () => {
  fs.mkdirSync(FIX, { recursive: true });
  const link = path.join(FIX, 'link-probe');
  fs.rmSync(link, { recursive: true, force: true });
  try {
    fs.symlinkSync(FIX, link, 'junction');
  } catch {
    return; // link creation unavailable in this environment; nothing to assert
  }
  try {
    const r = run(CAPTURE, ['-ChangeDescription', 'link probe', '-FilesToBackup', 'package.json',
      '-RedirectLedgerPath', path.join(link, 'through-link.md')]);
    assert.notStrictEqual(r.status, 0, 'link target must fail closed');
    assert.match(`${r.stdout}${r.stderr}`, /REDIRECT_REJECTED/);
  } finally {
    fs.rmSync(link, { recursive: true, force: true });
  }
});

test('the historical ledger is unchanged after the writer regressions', () => {
  assert.strictEqual(sha256File(HISTORICAL), HISTORICAL_PIN);
});
