'use strict';

// r41 regression coverage for the r40 defect: the generated .wsb mapped a
// results directory that did not exist, so the sandbox logon command had nowhere
// to write and the canary never executed. Validation is structural, not string
// matching, and a bad mapping must fail before any sandbox is launched.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const wsb = require('../scripts/iso/qualification-wsb');

const ROOT = path.join(__dirname, '..');
const TMP_ROOT = path.join(ROOT, 'fixtures', 'isolated');

function tmpdir() {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, 'wsb-'));
}

function renderValid(dir, runId = crypto.randomUUID()) {
  const resultsDir = path.join(dir, `run-${runId}`);
  fs.mkdirSync(resultsDir, { recursive: true });
  // nodeDir and kiloDir point inside the project so validation only probes paths
  // the suite is permitted to read; the production defaults are unchanged.
  const nodeDir = path.join(dir, 'node');
  const kiloDir = path.join(dir, 'kilo');
  fs.mkdirSync(nodeDir, { recursive: true });
  fs.mkdirSync(kiloDir, { recursive: true });
  const xml = wsb.renderWsb({ runId, resultsRoot: dir, nodeDir, kiloDir, entryScript: 'canary-kilo-startup.ps1' });
  return { xml, runId, resultsDir };
}

test('a valid configuration parses into structured mapped folders', () => {
  const dir = tmpdir();
  const { xml } = renderValid(dir);
  const parsed = wsb.parseWsb(xml);
  assert.equal(parsed.networking, 'Disable');
  assert.equal(parsed.folders.length, 4);
  const results = parsed.folders.find((f) => f.sandboxFolder === 'C:\\Conductor\\results');
  assert.equal(results.readOnly, 'false');
  const fixtures = parsed.folders.find((f) => f.sandboxFolder === 'C:\\Conductor\\fixtures');
  assert.equal(fixtures.readOnly, 'true');
  assert.match(parsed.logonCommand, /canary-kilo-startup\.ps1/);
});

test('a valid configuration passes mapping validation', () => {
  const dir = tmpdir();
  const { xml } = renderValid(dir);
  const verdict = wsb.validateMappings(xml);
  assert.equal(verdict.ok, true, JSON.stringify(verdict.problems));
  assert.equal(verdict.code, 'MAPPINGS_VALID');
  assert.equal(verdict.problems.length, 0);
  assert.ok(verdict.logonScript.endsWith('canary-kilo-startup.ps1'));
  assert.equal(fs.existsSync(verdict.logonScript), true);
});

test('a nonexistent host mapping fails validation', () => {
  const dir = tmpdir();
  const runId = crypto.randomUUID();
  // Deliberately do NOT create the results directory: this is the r40 defect.
  const nodeDir = path.join(dir, 'node');
  const kiloDir = path.join(dir, 'kilo');
  fs.mkdirSync(nodeDir, { recursive: true });
  fs.mkdirSync(kiloDir, { recursive: true });
  const xml = wsb.renderWsb({ runId, resultsRoot: dir, nodeDir, kiloDir, entryScript: 'canary-kilo-startup.ps1' });
  const verdict = wsb.validateMappings(xml);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, 'MAPPINGS_INVALID');
  assert.ok(
    verdict.problems.some((p) => p.startsWith('HOST_FOLDER_ABSENT:') && p.includes(`run-${runId}`)),
    JSON.stringify(verdict.problems)
  );
});

test('the results mapping must resolve to the authoritative run directory', () => {
  const dir = tmpdir();
  const { xml, runId } = renderValid(dir);
  const ok = wsb.validateArtifactPaths(xml, { runId, resultsRoot: dir, artifacts: [] });
  assert.equal(ok.ok, true, JSON.stringify(ok.problems));
  assert.equal(path.resolve(ok.resultsDir), path.resolve(wsb.resultsDirFor(runId, dir)));

  // A directory named differently from resultsDirFor must be refused.
  const other = crypto.randomUUID();
  const mismatch = wsb.validateArtifactPaths(xml, { runId: other, resultsRoot: dir, artifacts: [] });
  assert.equal(mismatch.ok, false);
  assert.ok(mismatch.problems.some((p) => p.startsWith('RESULTS_MAPPING_MISMATCH:')), JSON.stringify(mismatch.problems));
});

test('a missing logon script fails validation', () => {
  const dir = tmpdir();
  const { xml } = renderValid(dir);
  const broken = xml.replace(/canary-kilo-startup\.ps1/g, 'absent-entry.ps1');
  const verdict = wsb.validateMappings(broken);
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.startsWith('LOGON_SCRIPT_ABSENT:')), JSON.stringify(verdict.problems));
});

test('a logon script outside every mapping fails validation', () => {
  const dir = tmpdir();
  const { xml } = renderValid(dir);
  const broken = xml.replace(/C:\\Conductor\\fixtures\\canary-kilo-startup\.ps1/g, 'C:\\Elsewhere\\canary.ps1');
  const verdict = wsb.validateMappings(broken);
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.startsWith('LOGON_SCRIPT_UNMAPPED:')), JSON.stringify(verdict.problems));
});

test('networking must stay disabled', () => {
  const dir = tmpdir();
  const { xml } = renderValid(dir);
  const broken = xml.replace('<Networking>Disable</Networking>', '<Networking>Enable</Networking>');
  const verdict = wsb.validateMappings(broken);
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.includes('NETWORKING_NOT_DISABLED'), JSON.stringify(verdict.problems));
});

test('a read-only flag must be explicit', () => {
  const dir = tmpdir();
  const { xml } = renderValid(dir);
  const broken = xml.replace('<ReadOnly>false</ReadOnly>', '');
  const verdict = wsb.validateMappings(broken);
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.startsWith('READONLY_NOT_EXPLICIT:')), JSON.stringify(verdict.problems));
});

test('the canary results directory is the authoritative run directory', () => {
  const runId = crypto.randomUUID();
  assert.equal(wsb.resultsDirFor(runId), path.join(wsb.RESULTS_ROOT, `run-${runId}`));
  assert.notEqual(wsb.resultsDirFor(runId), path.join(wsb.RESULTS_ROOT, `canary-${runId}`));
});

test('an expected artifact may be absent before execution', () => {
  const dir = tmpdir();
  const { xml, runId, resultsDir } = renderValid(dir);
  // The completion marker does not exist yet: that must not fail preflight.
  assert.equal(fs.existsSync(path.join(resultsDir, 'canary-done.txt')), false);
  const verdict = wsb.validateArtifactPaths(xml, { runId, resultsRoot: dir, artifacts: ['canary-done.txt'] });
  assert.equal(verdict.ok, true, JSON.stringify(verdict.problems));
  assert.equal(verdict.code, 'ARTIFACTS_RESOLVED');
});

test('an artifact path escaping the results directory is refused', () => {
  const dir = tmpdir();
  const { xml, runId } = renderValid(dir);
  const verdict = wsb.validateArtifactPaths(xml, { runId, resultsRoot: dir, artifacts: ['..\\..\\escape.txt'] });
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.startsWith('ARTIFACT_OUTSIDE_RESULTS:')), JSON.stringify(verdict.problems));
});

test('an absent results directory is refused', () => {
  const dir = tmpdir();
  const runId = crypto.randomUUID();
  const nodeDir = path.join(dir, 'node');
  const kiloDir = path.join(dir, 'kilo');
  fs.mkdirSync(nodeDir, { recursive: true });
  fs.mkdirSync(kiloDir, { recursive: true });
  const xml = wsb.renderWsb({ runId, resultsRoot: dir, nodeDir, kiloDir, entryScript: 'canary-kilo-startup.ps1' });
  const verdict = wsb.validateArtifactPaths(xml, { runId, resultsRoot: dir, artifacts: ['canary-done.txt'] });
  assert.equal(verdict.ok, false);
  assert.ok(verdict.problems.some((p) => p.startsWith('RESULTS_DIR_ABSENT:')), JSON.stringify(verdict.problems));
});

// The canary and the qualification launcher must use the same launch form, and
// neither may use the stdin redirection PowerShell rejects.
function readFixture(name) {
  return fs.readFileSync(path.join(ROOT, 'sandbox', 'fixtures', name), 'utf8');
}

test('neither launcher passes a stdin redirection flag', () => {
  for (const name of ['live-entry-anonymous.ps1', 'canary-kilo-startup.ps1']) {
    const src = readFixture(name);
    // The -RedirectStandardInput flag is what PowerShell rejected; an explicit
    // `RedirectStandardInput = $false` property is the correct form.
    assert.equal(/-RedirectStandardInput/.test(src), false, `${name} must not pass -RedirectStandardInput`);
    assert.equal(/'NUL'/.test(src), false, `${name} must not reference NUL`);
  }
});

test('both launchers use the same process-launch form and report exit codes', () => {
  for (const name of ['live-entry-anonymous.ps1', 'canary-kilo-startup.ps1']) {
    const src = readFixture(name);
    assert.ok(/System\.Diagnostics\.ProcessStartInfo/.test(src), `${name} must use System.Diagnostics.Process`);
    assert.ok(/RedirectStandardOutput = \$true/.test(src), `${name} must redirect stdout`);
    assert.ok(/RedirectStandardError = \$true/.test(src), `${name} must redirect stderr`);
    assert.ok(/RedirectStandardInput = \$false/.test(src), `${name} must not redirect stdin`);
    assert.ok(/WaitForExit\(/.test(src), `${name} must bound the wait`);
    assert.ok(/\.ExitCode/.test(src), `${name} must read ExitCode`);
  }
});
