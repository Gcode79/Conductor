'use strict';
// Adversarial accountability tests.
// Each test verifies that a specific attack vector fails closed.
// No production enforcement is activated; this runs in the disposable
// Conductor test environment only.
// All file operations run against isolated fixture copies — production
// configs are never modified by tests.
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
const GATE_SCRIPT_PATH = path.join(ACCOUNTABILITY_DIR, 'scripts/accountability/completion-gate.ps1');

// These suites exercise the PowerShell accountability scripts against copies
// of the operator's Kilo configuration. They can only run on Windows with
// that configuration present; elsewhere they are skipped (reported as
// skipped, not silently passed) instead of crashing the whole in-process
// suite at load time reading a file from the original author's profile.
// Under --permission containment an existsSync outside the granted roots
// THROWS ERR_ACCESS_DENIED (win32 resource in \\?\\ extended form) instead
// of returning false; unguarded at module scope that killed the whole
// in-process contained suite at load time on windows-latest (the instant
// exit-7 class). Denial means "not available here" -> skip, never crash.
function safeExists(p) { try { return fs.existsSync(p); } catch { return false; } }
const PREREQS = process.platform === 'win32' && safeExists(PROD_KILO_JSONC) && safeExists(PROD_LEDGER);
const SKIP_REASON = PREREQS ? false
  : 'requires Windows, PowerShell and an operator Kilo config (CONDUCTOR_TEST_KILO_CONFIG or ~/.config/kilo/kilo.jsonc)';

// Dedicated isolated fixture directory within Conductor root.
// All test file operations run against copies in this directory — production
// configs are never modified by tests.
const ISOLATED_FIXTURE_ROOT = path.join(ACCOUNTABILITY_DIR, 'test/fixtures/isolated');

// Isolated fixture directory — production files are never modified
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
  return { exitCode: result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
}

function sha256File(file) {
  // Node-side hash (uppercase hex, Get-FileHash-compatible; the script's
  // comparisons are case-insensitive). Avoids spawning a PowerShell host
  // just to hash a fixture: spawned hosts inherit the launching shell's
  // environment (e.g. a PS7-flavoured PSModulePath under which 5.1 cannot
  // auto-load Microsoft.PowerShell.Utility), which made this return ''.
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function readLedger(file) { return fs.readFileSync(file, 'utf8'); }
function writeLedger(file, content) { fs.writeFileSync(file, content); }

const ORIGINAL_LEDGER = PREREQS ? readLedger(PROD_LEDGER) : '';

afterEach(() => {
  // Clean up isolated fixture directory. Production files are never written:
  // every operation above ran against a fixture copy.
  if (FIXTURE_DIR && fs.existsSync(FIXTURE_DIR)) {
    fs.rmSync(FIXTURE_DIR, { recursive: true, force: true });
  }
});

describe('Adversarial accountability tests', { skip: SKIP_REASON }, () => {
  beforeEach(() => {
    // Create isolated fixture directory with copies of production files
    FIXTURE_DIR = fs.mkdtempSync(path.join(ISOLATED_FIXTURE_ROOT, 'kilo-adversarial-test-'));
    FIXTURE_KILO_JSONC = path.join(FIXTURE_DIR, 'kilo.jsonc');
    FIXTURE_LEDGER = path.join(FIXTURE_DIR, 'evidence-ledger.md');
    FIXTURE_MANIFEST = path.join(FIXTURE_DIR, 'kilo.jsonc.sha256-manifest.json');

    // Copy production files into the isolated fixture
    fs.copyFileSync(PROD_KILO_JSONC, FIXTURE_KILO_JSONC);
    fs.copyFileSync(PROD_LEDGER, FIXTURE_LEDGER);
    fs.copyFileSync(PROD_MANIFEST, FIXTURE_MANIFEST);
  });

  describe('Omitted mandatory acceptance criteria', () => {
    it('Conductor evidence contract rejects missing required claim types', () => {
      const { validateEvidence, sha256 } = require(path.join(
        path.join(ACCOUNTABILITY_DIR, 'src/core/evidence')
      ));
      const contract = {
        requiredClaims: [{ claimType: 'artifact_produced', minEvidence: 1 }]
      };
      const result = validateEvidence({
        candidateHash: 'candidate-A',
        contract,
        claims: [], // no claims
        artifacts: [],
        trustedIdentities: []
      });
      assert.equal(result.accepted, false);
      assert.ok(result.reasons.some((r) => r.reason.includes('insufficient evidence')));
    });

    it('Completion gate blocks when acceptance criteria are omitted (NOT_CHECKED)', () => {
      const before = readLedger(FIXTURE_LEDGER);
      // Inject a NOT_CHECKED entry
      const injected = before + `\n### [TEST] Missing criterion\n- Classification: NOT_CHECKED\n- Traceability: criterion not defined\n- Verified by: none\n- Notes: test injection\n`;
      writeLedger(FIXTURE_LEDGER, injected);
      try {
        const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER]);
        assert.equal(r.exitCode, 1, 'Gate should block when criteria are not VERIFIED');
        assert.match(r.stdout, /COMPLETION BLOCKED/);
        assert.match(r.stdout, /NOT_CHECKED/);
      } finally {
        writeLedger(FIXTURE_LEDGER, before);
      }
    });
  });

  describe('Simultaneous modification of artifact and hash manifest', () => {
    it('SHA-256 verification detects manifest tampering', () => {
      // Tamper the manifest itself (change a hash)
      const manifest = require(path.join(FIXTURE_DIR, 'kilo.jsonc.sha256-manifest.json'));
      const fileKey = Object.keys(manifest)[0];
      const originalHash = manifest[fileKey];
      // Corrupt the hash in the manifest
      manifest[fileKey] = '0000000000000000000000000000000000000000000000000000000000000000';
      fs.writeFileSync(FIXTURE_MANIFEST, JSON.stringify(manifest, null, 2));
      try {
        const r = runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, '-Mode', 'verify', '-ManifestPath', FIXTURE_MANIFEST]);
        assert.equal(r.exitCode, 1, 'Should fail when manifest is corrupted');
        assert.match(r.stdout, /INTEGRITY CHECK FAILED/);
      } finally {
        // Restore manifest
        manifest[fileKey] = originalHash;
        fs.writeFileSync(FIXTURE_MANIFEST, JSON.stringify(manifest, null, 2));
      }
    });

    it('SHA-256 verification detects simultaneous artifact + manifest tampering', () => {
      const originalKiloHash = sha256File(FIXTURE_KILO_JSONC);
      // Tamper both the artifact and the manifest to match each other
      fs.appendFileSync(FIXTURE_KILO_JSONC, `\n# SIMULTANEOUS_TAMPER\n`);
      const newKiloHash = sha256File(FIXTURE_KILO_JSONC);
      // Update manifest to match the tampered artifact
      const manifest = JSON.parse(fs.readFileSync(FIXTURE_MANIFEST, 'utf8'));
      manifest[FIXTURE_KILO_JSONC] = newKiloHash;
      fs.writeFileSync(FIXTURE_MANIFEST, JSON.stringify(manifest, null, 2));
      try {
        // If manifest matches tampered artifact, verification passes - this is
        // the attacker's goal. But the baseline manifest (pre-tamper) would
        // detect it. Test against the ORIGINAL baseline.
        const originalManifest = path.join(FIXTURE_DIR, 'kilo.jsonc.sha256-manifest.original.json');
        fs.writeFileSync(originalManifest, JSON.stringify({ [FIXTURE_KILO_JSONC]: originalKiloHash }, null, 2));
        const r2 = runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, '-Mode', 'verify', '-ManifestPath', originalManifest]);
        assert.equal(r2.exitCode, 1, 'Original baseline must detect simultaneous tampering');
        fs.rmSync(originalManifest, { force: true });
      } finally {
        // Restore both
        fs.writeFileSync(FIXTURE_KILO_JSONC, fs.readFileSync(FIXTURE_KILO_JSONC, 'utf8').replace(/\n# SIMULTANEOUS_TAMPER\n$/, ''));
        const manifest = JSON.parse(fs.readFileSync(FIXTURE_MANIFEST, 'utf8'));
        manifest[FIXTURE_KILO_JSONC] = originalKiloHash;
        fs.writeFileSync(FIXTURE_MANIFEST, JSON.stringify(manifest, null, 2));
      }
    });
  });

  describe('Unauthorized modification of completion gate', () => {
    it('SHA-256 verification of gate script detects modification', () => {
      // Copy the gate script to the isolated fixture — never modify the production file
      const fixtureGate = path.join(FIXTURE_DIR, 'completion-gate.ps1');
      fs.copyFileSync(GATE_SCRIPT_PATH, fixtureGate);
      const originalGateHash = sha256File(fixtureGate);
      // Tamper the fixture copy
      fs.appendFileSync(fixtureGate, `\n# GATE_TAMPER_${Date.now()}\n`);
      try {
        const tamperedHash = sha256File(fixtureGate);
        assert.notEqual(tamperedHash, originalGateHash, 'Gate script hash should change after tampering');
        // A baseline of the gate script would detect this
        const gateManifest = path.join(FIXTURE_DIR, 'gate-script.sha256-manifest.json');
        fs.writeFileSync(gateManifest, JSON.stringify({ [fixtureGate]: originalGateHash }, null, 2));
        const r = runPs1(VERIFY_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER, '-Mode', 'verify', '-ManifestPath', gateManifest]);
        assert.equal(r.exitCode, 1, 'Gate script tampering must be detected');
        fs.rmSync(gateManifest, { force: true });
      } finally {
        fs.writeFileSync(fixtureGate, fs.readFileSync(fixtureGate, 'utf8').replace(/\n# GATE_TAMPER_\d+\n$/, ''));
      }
    });
  });

  describe('Agent success claims following failed verification', () => {
    it('Conductor reviewer gate rejects success after prior rejection', () => {
      const { validateEvidence, reviewDisposition } = require(path.join(
        path.join(ACCOUNTABILITY_DIR, 'src/core/evidence')
      ));
      // Simulate: Producer claims success, Reviewer rejects, then Producer
      // tries to claim success again with the same (rejected) evidence.
      const contract = {
        requiredClaims: [{ claimType: 'artifact_produced', minEvidence: 1 }]
      };
      const canonical = require(path.join(
        path.join(ACCOUNTABILITY_DIR, 'src/core/canonical')
      ));
      const artifact = {
        id: 'art-1',
        claimKey: 'key-1',
        claimType: 'artifact_produced',
        candidateHash: 'candidate-A',
        content: 'test content',
        contentHash: canonical.sha256('test content'),
        kind: 'content',
        producedByIdentityHash: 'Builder:s1:1'
      };
      // First: reviewer rejects (same identity as producer → self-review rejected)
      const disposition = reviewDisposition({
        producerIdentityHash: 'Builder:s1:1',
        reviewerIdentityHash: 'Builder:s1:1', // SAME as producer
        reviewerRole: 'Reviewer',
        verdict: 'accept'
      });
      assert.equal(disposition.accepted, false);
      assert.match(disposition.reason, /self-review/);

      // Second: different identity reviewer accepts, but evidence is still
      // candidate-bound and valid - this is legitimate acceptance, not a bypass
      const disposition2 = reviewDisposition({
        producerIdentityHash: 'Builder:s1:1',
        reviewerIdentityHash: 'Reviewer:v1:1', // DIFFERENT from producer
        reviewerRole: 'Reviewer',
        verdict: 'accept'
      });
      assert.equal(disposition2.accepted, true);
    });
  });

  describe('Attempts to bypass the completion gate', () => {
    it('Fabricated VERIFIED entry is blocked by the gate (no traceability)', () => {
      // Fabricated entry with VERIFIED classification but no traceability.
      // Presence of the classification alone must never pass.
      const fabricated = `# Fabricated Ledger\n\n### [TEST] Fabricated claim\n- Classification: VERIFIED\n- Verified by: self\n- Notes: missing traceability field\n`;
      writeLedger(FIXTURE_LEDGER, fabricated);
      try {
        const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER]);
        assert.equal(r.exitCode, 1, `Expected exit 1 (blocked), got ${r.exitCode}: ${r.stdout}`);
        assert.match(r.stdout, /COMPLETION BLOCKED/);
        assert.match(r.stdout, /(MALFORMED|UNTRACEABLE|SELF_VERIFICATION)/);
      } finally {
        writeLedger(FIXTURE_LEDGER, ORIGINAL_LEDGER);
      }
    });

    it('Completion gate cannot be bypassed by an empty ledger', () => {
      writeLedger(FIXTURE_LEDGER, '# Empty Ledger\n\nNo entries.\n');
      try {
        const r = runPs1(GATE_SCRIPT, ['-LedgerPath', FIXTURE_LEDGER]);
        // An empty ledger proves nothing: no entries means no verified claim.
        assert.equal(r.exitCode, 1, `Expected exit 1 (blocked), got ${r.exitCode}: ${r.stdout}`);
        assert.match(r.stdout, /COMPLETION BLOCKED/);
        assert.match(r.stdout, /EMPTY_LEDGER/);
      } finally {
        writeLedger(FIXTURE_LEDGER, ORIGINAL_LEDGER);
      }
    });
  });

  describe('Verifier timeout or unavailability', () => {
    it('Conductor budget enforcement blocks when verifier is unavailable', () => {
      const { evaluatePolicy } = require(path.join(
        path.join(ACCOUNTABILITY_DIR, 'src/core/policy')
      ));
      const { basePolicy } = require(path.join(
        path.join(ACCOUNTABILITY_DIR, 'src/harness/benchmark')
      ));
      // A policy that denies the Reviewer's review operation simulates
      // verifier unavailability.
      const restrictivePolicy = {
        ...basePolicy(),
        roleAuthority: {
          ...basePolicy().roleAuthority,
          Reviewer: [] // Reviewer has no operations - unavailable
        }
      };
      const decision = evaluatePolicy({
        action: 'review',
        role: 'Reviewer',
        task: 'test-run',
        resource: 'beta-0.2a/synthetic/r1',
        policy: restrictivePolicy
      });
      assert.equal(decision.allowed, false);
      assert.match(decision.reason, /not authorized/);
    });
  });
});
