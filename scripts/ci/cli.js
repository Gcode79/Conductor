'use strict';

// CLI entry points for the CI validators.
//
// Workflows call these instead of carrying duplicated inline scripts, so the
// exact code that runs in CI is the code covered by test/ci-validators.test.js.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const integrity = require('./manifest-integrity');
const evidence = require('./benchmark-evidence');
const freeze = require('./freeze-integrity');
const verifier = require('../../src/core/verifier');

const ROOT = path.join(__dirname, '..', '..');
const abs = (p) => path.join(ROOT, p);

function fail(lines) {
  for (const l of lines) console.log(`::error::${l}`);
  process.exit(1);
}

function manifest() {
  const manifestPath = 'baseline/freeze/r10-successor-immutable.sha256';
  const allowPath = 'baseline/freeze/documented-deviations.json';
  for (const p of [manifestPath, allowPath]) {
    if (!fs.existsSync(abs(p))) fail([`required file missing: ${p}`]);
  }
  const scan = spawnSync('sha256sum', ['-c', manifestPath], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
  if (scan.error) fail([`scanner could not run: ${scan.error.message}`]);
  const result = integrity.validateManifestIntegrity({
    manifestPath,
    manifestText: fs.readFileSync(abs(manifestPath)),
    allowlist: JSON.parse(fs.readFileSync(abs(allowPath), 'utf8')),
    verifyOutput: `${scan.stdout || ''}${scan.stderr || ''}`,
    scannerExitCode: scan.status,
    readFile: (p) => fs.readFileSync(abs(p)),
    exists: (p) => fs.existsSync(abs(p))
  });
  console.log(`manifest entries=${result.stats.entries} unique=${result.stats.unique} digest=${result.stats.digest}`);
  console.log(`verified ok=${result.stats.ok} failed=${result.stats.failed} accepted=${result.stats.accepted} documented=${result.stats.documented} errors=${result.errors.length}`);
  if (!result.ok) fail(result.errors);
  console.log('integrity OK: exact path set equality, every nonzero outcome accounted for');
}

function freezeManifest(name) {
  const pins = JSON.parse(fs.readFileSync(abs('baseline/freeze/freeze-pins.json'), 'utf8'));
  const pin = pins.manifests[name];
  if (!pin) fail([`no freeze pin named ${JSON.stringify(name)}`]);
  const manifestText = fs.readFileSync(abs(pin.path), 'utf8');
  if (pin.mode === 'historical') {
    // A historical freeze is an immutable record of what was accepted. It is
    // checked for byte-identity, entry count and path inventory only; the
    // successor freeze is what authorizes a controlled change to those files.
    const digest = freeze.sha256(manifestText);
    const parsed = JSON.parse(manifestText);
    const files = parsed.files || {};
    const errors = [];
    if (digest !== pin.sha256) errors.push(`historical freeze manifest digest mismatch: ${digest}`);
    if (Object.keys(files).length !== pin.entries) {
      errors.push(`historical freeze entry count mismatch: ${Object.keys(files).length}`);
    }
    const actual = Object.keys(files).sort();
    const expected = [...pin.paths].sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) errors.push('historical freeze path inventory mismatch');
    console.log(`${name} freeze entries=${Object.keys(files).length} checked=0 digest=${digest}`);
    if (errors.length > 0) fail(errors);
    console.log(`${name} freeze OK: historical record byte-identical, inventory complete, not compared to the working tree`);
    return;
  }
  const result = freeze.validateFreeze({
    manifestText,
    expected: pin,
    readFile: (p) => fs.readFileSync(abs(p)),
    exists: (p) => fs.existsSync(abs(p))
  });
  console.log(`${name} freeze entries=${result.stats.entries} checked=${result.stats.checked} digest=${result.stats.digest}`);
  if (!result.ok) fail(result.errors);
  console.log(`${name} freeze OK: pinned digest, complete inventory, unchanged files`);
}

function readJsonIfPresent(p) {
  if (!p || !fs.existsSync(abs(p))) return null;
  try {
    return JSON.parse(fs.readFileSync(abs(p), 'utf8'));
  } catch {
    return null;
  }
}

function benchmark() {
  const root = abs('sandbox/results');
  const summary = process.env.GITHUB_STEP_SUMMARY;
  const emit = (s) => {
    console.log(s);
    if (summary) fs.appendFileSync(summary, `${s}\n`);
  };
  if (!fs.existsSync(root)) {
    emit('BENCHMARK_EVIDENCE=UNAVAILABLE');
    emit('BENCHMARK_ACCEPTANCE=NOT_EVALUATED');
    emit('reason: sandbox/results is not present in this checkout (generated output, gitignored)');
    return;
  }

  // The anchor is read from the protected location when it is available. The
  // repository copy is a fallback for diagnosis only and is reported as such.
  const protectedPath = 'C:/ProgramData/Conductor/anchor/verifier-registry.anchor.json';
  const repoPath = abs('baseline/accountability/verifier-registry.anchor.json');
  const protectedLoad = verifier.loadProtectedAnchor(protectedPath);
  const anchorPath = protectedLoad.ok ? protectedPath : repoPath;
  const anchorSource = protectedLoad.ok ? 'PROTECTED' : 'REPOSITORY_COPY';
  const anchor = JSON.parse(fs.readFileSync(anchorPath, 'utf8'));
  const registry = verifier.createVerifierRegistry({ trusted: anchor.trusted, anchorPath });

  // The protected evidence manifest pins the acceptance artifact bytes. Without
  // it a record can still be structurally validated, but acceptance is capped at
  // STRUCTURE_ONLY rather than reported as verified.
  const manifest = readJsonIfPresent(process.env.CONDUCTOR_BENCHMARK_MANIFEST);
  const expectedDoc = readJsonIfPresent(process.env.CONDUCTOR_BENCHMARK_EXPECTED);
  const expectedRuns = expectedDoc && Array.isArray(expectedDoc.runs) ? expectedDoc.runs : undefined;
  const expectedByRun = new Map((expectedRuns || []).map((r) => [r.runId, r]));

  const dirs = fs.readdirSync(root).filter((d) => d.startsWith('run-')).sort();
  const runs = [];
  for (const d of dirs) {
    const file = path.join(root, d, 'benchmark-execution.json');
    if (!fs.existsSync(file)) {
      // A run directory without an execution record is reconciled, not skipped.
      runs.push({
        runId: d,
        outcome: evidence.NOT_EVALUATED,
        code: 'EXECUTION_RECORD_MISSING',
        errors: ['no benchmark-execution.json in the run directory'],
        checks: []
      });
      emit(`${d} outcome=NOT_EVALUATED code=EXECUTION_RECORD_MISSING`);
      continue;
    }
    let record = null;
    try {
      record = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      record = null;
    }
    const result = evidence.validateBenchmarkEvidence({
      record,
      readArtifact: (p) => fs.readFileSync(path.join(root, d, p)),
      registry,
      manifest,
      expected: expectedByRun.get(record && record.runId)
    });
    runs.push({ ...result, runId: result.runId || d });
    emit(`${d} outcome=${result.outcome} code=${result.code}`);
    for (const e of result.errors) emit(`  ${e}`);
  }

  const aggregate = evidence.validateBenchmarkEvidenceSet({ runs, expectedRuns });
  let outcome = aggregate.outcome;
  if (outcome === evidence.PASS && !manifest) {
    outcome = evidence.STRUCTURE_ONLY;
    emit('::notice::no protected evidence manifest supplied; acceptance capped at STRUCTURE_ONLY');
  }
  emit(`BENCHMARK_ANCHOR=${anchorSource}`);
  emit(`BENCHMARK_MANIFEST=${manifest ? 'BOUND' : 'ABSENT'}`);
  emit(`BENCHMARK_EXPECTED=${expectedRuns ? expectedRuns.length : 'ABSENT'}`);
  emit(`BENCHMARK_EVIDENCE=${runs.length > 0 ? 'PRESENT' : 'UNAVAILABLE'} checked=${runs.length}`);
  emit(`BENCHMARK_ACCEPTANCE=${outcome}`);
  if (aggregate.outcome === evidence.FAIL) process.exit(1);
  if (outcome !== evidence.PASS) emit('::notice::no benchmark acceptance is claimed');
}

const [, , command, arg] = process.argv;
if (command === 'manifest') manifest();
else if (command === 'freeze') freezeManifest(arg);
else if (command === 'benchmark') benchmark();
else fail([`usage: node scripts/ci/cli.js <manifest|freeze <name>|benchmark>`]);
