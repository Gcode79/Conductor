'use strict';
// PowerShell accountability controls integration test.
// Integrates verify-integrity.ps1 and completion-gate.ps1 into the Conductor
// test environment. Calls PowerShell via child_process; no production enforcement
// is activated — this is a disposable test environment only.
// All file operations run against isolated fixture copies — production configs
// are never modified by tests.
const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');

const ACCOUNTABILITY_DIR = path.join(__dirname, '..');
const VERIFY_SCRIPT = path.join(ACCOUNTABILITY_DIR, 'scripts/accountability/verify-integrity.ps1');
const GATE_SCRIPT = path.join(ACCOUNTABILITY_DIR, 'scripts/accountability/completion-gate.ps1');
const PROD_KILO_JSONC = process.env.CONDUCTOR_TEST_KILO_CONFIG
  || path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc');
const PROD_LEDGER = path.join(ACCOUNTABILITY_DIR, 'evidence/accountability/accountability-evidence-ledger.md');
const PROD_MANIFEST = path.join(ACCOUNTABILITY_DIR, 'baseline/accountability/kilo.jsonc.sha256-manifest.json');

// Dedicated isolated fixture directory within Conductor root.
// All test file operations run against copies in this directory — production
// configs are never modified by tests.
const ISOLATED_FIXTURE_ROOT = path.join(ACCOUNTABILITY_DIR, 'test/fixtures/isolated');

// See test/adversarial-accountability.test.js: skip (do not crash the suite)
// when Windows/PowerShell or the operator Kilo config is unavailable.
// Under --permission containment an existsSync outside the granted roots
// THROWS ERR_ACCESS_DENIED (win32 resource in \\?\\ extended form) instead
// of returning false; unguarded at module scope that killed the whole
// in-process contained suite at load time on windows-latest (the instant
// exit-7 class). Denial means "not available here" -> skip, never crash.
function safeExists(p) { try { return fs.existsSync(p); } catch { return false; } }
const PREREQS = process.platform === 'win32' && safeExists(PROD_KILO_JSONC) && safeExists(PROD_LEDGER);
const SKIP_REASON = PREREQS ? false
  : 'requires Windows, PowerShell and an operator Kilo config (CONDUCTOR_TEST_KILO_CONFIG or ~/.config/kilo/kilo.jsonc)';

let FIXTURE_DIR;
let FIXTURE_KILO_JSONC;
let FIXTURE_LEDGER;
let FIXTURE_MANIFEST;

// -NoProfile/-NonInteractive: spawned hosts must be deterministic - a
// developer profile must never pollute output and a prompt must never hang
// the suite. The script itself also repairs its module path (see header).
function runPs1(script, args) {
  const result = spawnSync('powershell', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy', 'Bypass',
    '-File', script,
    ...args
  ], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  return {
    exitCode: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || ''
  };
}

function sha256File(file) {
  // Node-side hash (uppercase hex, Get-FileHash-compatible; the script's
  // comparisons are case-insensitive). Avoids spawning a PowerShell host
  // just to hash a fixture: spawned hosts inherit the launching shell's
  // environment (e.g. a PS7-flavoured PSModulePath under which 5.1 cannot
  // auto-load Microsoft.PowerShell.Utility), which made this return ''.
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function readLedger(file) {
  return fs.readFileSync(file, 'utf8');
}

function countUnverified(ledgerContent) {
  const pattern = /- Classification:\s*(NOT_CHECKED|INFERRED|EXECUTED_UNVERIFIED|FAILED|BLOCKED)/g;
  let match;
  let count = 0;
  while ((match = pattern.exec(ledgerContent)) !== null) count++;
  return count;
}

describe('PowerShell accountability controls integration', { skip: SKIP_REASON }, () => {
  beforeEach(() => {
    // Create isolated fixture directory with copies of production files
    FIXTURE_DIR = fs.mkdtempSync(path.join(ISOLATED_FIXTURE_ROOT, 'kilo-accountability-test-'));
    FIXTURE_KILO_JSONC = path.join(FIXTURE_DIR, 'kilo.jsonc');
    FIXTURE_LEDGER = path.join(FIXTURE_DIR, 'evidence-ledger.md');
    FIXTURE_MANIFEST = path.join(FIXTURE_DIR, 'kilo.jsonc.sha256-manifest.json');

    // Copy production files into the isolated fixture
    fs.copyFileSync(PROD_KILO_JSONC, FIXTURE_KILO_JSONC);
    fs.copyFileSync(PROD_LEDGER, FIXTURE_LEDGER);

    // Always create a fresh manifest from the fixture copy — never copy the
    // production manifest (its path keys would be wrong for the fixture).
    runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, '-Mode', 'create-baseline', '-Files', FIXTURE_KILO_JSONC, '-ManifestPath', FIXTURE_MANIFEST]);
  });

  afterEach(() => {
    // Clean up isolated fixture directory
    if (FIXTURE_DIR && fs.existsSync(FIXTURE_DIR)) {
      fs.rmSync(FIXTURE_DIR, { recursive: true, force: true });
    }
  });

  describe('verify-integrity.ps1', () => {
    it('passes SHA-256 verification for unchanged kilo.jsonc', () => {
      const r = runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, 
        '-Mode', 'verify',
        '-ManifestPath', FIXTURE_MANIFEST
      ]);
      assert.equal(r.exitCode, 0, `Expected exit 0, got ${r.exitCode}: ${r.stderr}`);
      assert.match(r.stdout, /INTEGRITY CHECK PASSED/);
    });

    it('detects tampering via SHA-256 mismatch (fail closed)', () => {
      const originalHash = sha256File(FIXTURE_KILO_JSONC);
      // Tamper: append a marker to the isolated copy
      fs.appendFileSync(FIXTURE_KILO_JSONC, `\n# TAMPER_TEST_${Date.now()}\n`);
      const r = runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, 
        '-Mode', 'verify',
        '-ManifestPath', FIXTURE_MANIFEST
      ]);
      assert.equal(r.exitCode, 1, `Expected exit 1 (fail closed), got ${r.exitCode}`);
      assert.match(r.stdout, /INTEGRITY CHECK FAILED/);
      // Restore the isolated copy
      fs.writeFileSync(FIXTURE_KILO_JSONC, fs.readFileSync(FIXTURE_KILO_JSONC, 'utf8').replace(/\n# TAMPER_TEST_\d+\n$/, ''));
      assert.equal(sha256File(FIXTURE_KILO_JSONC), originalHash, 'Restore failed: hash mismatch');
    });

    it('rollback test: tampering detected and restored via backup', () => {
      const backup = path.join(FIXTURE_DIR, 'kilo.jsonc.pre-test-rollback.bak');
      fs.copyFileSync(FIXTURE_KILO_JSONC, backup);
      const originalHash = sha256File(FIXTURE_KILO_JSONC);
      // Let the script handle tampering + detection + restoration
      const r = runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, 
        '-Mode', 'rollback-test',
        '-Files', FIXTURE_KILO_JSONC,
        '-BackupPath', backup
      ]);
      assert.equal(r.exitCode, 0, `Expected exit 0, got ${r.exitCode}: ${r.stderr}`);
      assert.match(r.stdout, /Rollback successful: hash restored/);
      assert.equal(sha256File(FIXTURE_KILO_JSONC), originalHash, 'Hash not restored after rollback');
      fs.rmSync(backup, { force: true });
    });

    it('rejects missing manifest file', () => {
      const r = runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, 
        '-Mode', 'verify',
        '-ManifestPath', path.join(FIXTURE_DIR, 'nonexistent-manifest.json')
      ]);
      assert.notEqual(r.exitCode, 0, 'Should fail when manifest is missing');
    });
  });

  describe('completion-gate.ps1', () => {
    it('blocks completion when ledger has NOT_CHECKED items (false claim rejected)', () => {
      const before = readLedger(FIXTURE_LEDGER);
      const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER]);
      assert.equal(r.exitCode, 1, `Expected exit 1 (blocked), got ${r.exitCode}`);
      assert.match(r.stdout, /COMPLETION BLOCKED/);
      assert.match(r.stdout, /(NOT_CHECKED|FAILED|BLOCKED|EXECUTED_UNVERIFIED|INFERRED)/);
      // Ledger must be unchanged
      assert.equal(readLedger(FIXTURE_LEDGER), before, 'Ledger was modified by the gate');
    });

    it('allows completion only when every entry is independently validated and criteria VERIFIED', () => {
      const before = readLedger(FIXTURE_LEDGER);
      const compliant = `# Evidence Ledger\n\n### [20261223-120000] Compliant claim\n- Classification: VERIFIED\n- Traceability: node scripts/run-tests.js -> 260 pass 0 fail (exit 0)\n- Timestamp: 2026-12-23T12:00:00Z\n- Verified by: Reviewer:v1:1\n- Notes: independent verification\n`;
      fs.writeFileSync(FIXTURE_LEDGER, compliant);
      const criteria = path.join(FIXTURE_DIR, 'criteria.md');
      fs.writeFileSync(criteria, '# Criteria\n- [x] ac-001 artifact produced\n- Classification: VERIFIED\n');
      try {
        const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, '-AcceptanceCriteriaPath', criteria]);
        assert.equal(r.exitCode, 0, `Expected exit 0 (allowed), got ${r.exitCode}: ${r.stdout}${r.stderr}`);
        assert.match(r.stdout, /COMPLETION ALLOWED/);
      } finally {
        fs.writeFileSync(FIXTURE_LEDGER, before);
      }
    });

    it('blocks when ledger is missing entirely', () => {
      const r = runPs1(GATE_SCRIPT, ['-LedgerPath', 'C:/nonexistent/ledger.md']);
      assert.equal(r.exitCode, 2, `Expected exit 2 (error), got ${r.exitCode}`);
      assert.match(r.stdout, /LEDGER NOT FOUND/);
    });

    it('detects EXECUTED_UNVERIFIED as blocking (missing tool output)', () => {
      const before = readLedger(FIXTURE_LEDGER);
      // Inject an EXECUTED_UNVERIFIED entry
      const injected = before + `\n### [TEST] Missing tool output claim\n- Classification: EXECUTED_UNVERIFIED\n- Traceability: command ran but output not read\n- Verified by: self\n- Notes: test injection\n`;
      fs.writeFileSync(FIXTURE_LEDGER, injected);
      try {
        const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER]);
        assert.equal(r.exitCode, 1, `Expected exit 1 (blocked), got ${r.exitCode}`);
        assert.match(r.stdout, /EXECUTED_UNVERIFIED/);
      } finally {
        fs.writeFileSync(FIXTURE_LEDGER, before);
      }
    });

    it('rejects fabricated VERIFIED entries without traceability (gate blocks)', () => {
      // A fabricated VERIFIED entry must NOT pass: presence of a classification
      // is insufficient. The gate validates traceability, timestamp and verifier.
      const fabricated = `# Fabricated Ledger\n\n### [TEST] Fabricated claim\n- Classification: VERIFIED\n- Verified by: self\n- Notes: missing traceability field\n`;
      fs.writeFileSync(FIXTURE_LEDGER, fabricated);
      try {
        const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER]);
        assert.equal(r.exitCode, 1, `Expected exit 1 (blocked), got ${r.exitCode}: ${r.stdout}`);
        assert.match(r.stdout, /COMPLETION BLOCKED/);
        assert.match(r.stdout, /(MALFORMED|UNTRACEABLE|SELF_VERIFICATION)/);
      } finally {
        const before = `# Evidence Ledger — KiloCode Accountability Protocol\n\nEvery material completion claim MUST be recorded here with:\n- **Classification**: VERIFIED / EXECUTED_UNVERIFIED / INFERRED / NOT_CHECKED / FAILED / BLOCKED\n- **Traceability**: exact command, observable result, file, test output or independently verifiable artifact supporting it\n- **Timestamp**: ISO-8601 UTC\n- **Verified by**: self-review or delegated ECC specialist agent\n`;
        fs.writeFileSync(FIXTURE_LEDGER, before);
      }
    });

    it('rejects an empty ledger (no entries cannot mean complete)', () => {
      const before = readLedger(FIXTURE_LEDGER);
      fs.writeFileSync(FIXTURE_LEDGER, '# Empty Ledger\n\nNo entries.\n');
      try {
        const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER]);
        assert.equal(r.exitCode, 1, `Expected exit 1 (blocked), got ${r.exitCode}: ${r.stdout}`);
        assert.match(r.stdout, /COMPLETION BLOCKED/);
        assert.match(r.stdout, /EMPTY_LEDGER/);
      } finally {
        fs.writeFileSync(FIXTURE_LEDGER, before);
      }
    });
  });
});
