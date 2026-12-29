'use strict';
// Phase 3 - Conductor operational qualification and governance integration.
//
// Covers, in isolation:
//   item 2  authorization context: synthetic provenance, injected clocks,
//           trusted-source overrides and test fixtures cannot influence
//           production authorization;
//   item 3  independent verifier identity binding and protected evidence
//           validation (self-verification resolved without weakening the gate);
//   item 4  accountability controls integrated into the runtime execution path;
//   item 5  historical ledger preserved, separate qualification ledger scoped.
//
// Offline: no inference, no network, no production enforcement activation.
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const { resolveAuthorizationContext, TEST_ENV_FLAG } = require('../src/harness/authorization-context');
const { TRUSTED_PROVENANCE_SOURCES, evaluateRouteEligibility } = require('../src/harness/route-eligibility');
const verifier = require('../src/core/verifier');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');
const { runTrial } = require('../scripts/iso/conductor-benchmark');

const ROOT = path.join(__dirname, '..');
// Scratch ledger directory. This previously pointed at
// evidence/phase3-test, whose beforeEach rmSync deleted the tracked
// empty-ledger fixture on every run; test scratch belongs under fixtures/.
const DIR = path.join(ROOT, 'test', 'fixtures', 'phase3-test');
const HISTORICAL_LEDGER = path.join(ROOT, 'evidence', 'accountability', 'accountability-evidence-ledger.md');
const QUAL_DIR = path.join(ROOT, 'evidence', 'qualification-ledger');
const QUAL_LEDGER = path.join(QUAL_DIR, 'qualification-evidence-ledger.md');
const QUAL_MANIFEST = path.join(QUAL_DIR, 'manifest.json');
const GATE_SCRIPT = path.join(ROOT, 'scripts', 'accountability', 'completion-gate.ps1');

const sha256File = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// PowerShell/cmd-backed assertions only run on Windows; elsewhere they are
// reported as skipped rather than failing on a missing `powershell` binary.
const SKIP_WINDOWS = process.platform !== 'win32' ? 'requires Windows PowerShell' : false;
// verify-integrity.ps1 compares the ledger target against a hardcoded
// operator-machine path; off that machine its frozen-ledger redirect does not
// trigger, so the two item-9 PowerShell assertions skip rather than fail (or
// mutate the frozen ledger). See scripts/accountability/verify-integrity.ps1.
const OPERATOR_LEDGER_DEFAULT = 'C:/Users/josho/Conductor/Beta-0.2A/evidence/accountability/accountability-evidence-ledger.md';
// Same containment guard as the accountability suites: a denied existsSync
// outside the granted roots must skip, not crash the in-process suite load.
function safeExists(p) { try { return fs.existsSync(p); } catch { return false; } }
const SKIP_PS_DEFAULTS = SKIP_WINDOWS || (!safeExists(OPERATOR_LEDGER_DEFAULT)
  ? 'requires operator accountability paths (verify-integrity.ps1 hardcoded defaults)' : false);

// A registry is only usable when anchored to an independently protected anchor
// file, so every test registry is built against a fixture anchor written to disk
// rather than a digest computed from the caller's own list.
const ANCHOR_DIR = path.join(ROOT, 'fixtures', 'isolated', 'anchors');
const anchoredRegistry = (trusted) => {
  fs.mkdirSync(ANCHOR_DIR, { recursive: true });
  const name = crypto.createHash('sha256').update(JSON.stringify(trusted)).digest('hex').slice(0, 12);
  const file = path.join(ANCHOR_DIR, `anchor-${name}.json`);
  fs.writeFileSync(file, JSON.stringify({ trusted, digest: verifier.computeRegistryDigest(trusted) }, null, 2));
  return verifier.createVerifierRegistry({ trusted, anchorPath: file });
};

function runGate(ledgerPath, extra = []) {
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', GATE_SCRIPT, '-LedgerPath', ledgerPath, ...extra], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  return { exitCode: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

describe('Phase 3 item 2 - authorization context boundary', () => {
  it('production rejects an injected clock', () => {
    const ctx = resolveAuthorizationContext({ nowMs: Date.parse('2026-12-23T00:00:00Z') });
    assert.equal(ctx.ok, false);
    assert.equal(ctx.mode, 'denied');
    assert.match(ctx.reason, /injected clock or trusted-source/i);
  });

  it('production rejects an injected trusted-source override', () => {
    const ctx = resolveAuthorizationContext({ trustedSources: ['test-synthetic-fixture'] });
    assert.equal(ctx.ok, false);
    assert.equal(ctx.mode, 'denied');
  });

  it('production rejects an empty trusted-source override rather than ignoring it', () => {
    assert.equal(resolveAuthorizationContext({ trustedSources: [] }).ok, false);
  });

  it('production resolves to the frozen allowlist with a real clock', () => {
    const before = Date.now();
    const ctx = resolveAuthorizationContext({});
    assert.equal(ctx.ok, true);
    assert.equal(ctx.mode, 'production');
    assert.equal(ctx.trustedSources, TRUSTED_PROVENANCE_SOURCES);
    assert.ok(ctx.nowMs >= before && ctx.nowMs <= Date.now());
    assert.ok(!ctx.trustedSources.includes('test-synthetic-fixture'));
    assert.ok(Object.isFrozen(ctx));
  });

  it('test mode requires the environment opt-in', () => {
    const ctx = resolveAuthorizationContext({ testMode: true, nowMs: 1, trustedSources: ['test-synthetic-fixture'], env: {} });
    assert.equal(ctx.ok, false);
    assert.match(ctx.reason, new RegExp(`${TEST_ENV_FLAG}=1`));
  });

  it('test mode requires a deterministic clock and a non-empty trust list', () => {
    const env = { [TEST_ENV_FLAG]: '1' };
    assert.equal(resolveAuthorizationContext({ testMode: true, trustedSources: ['x'], env }).ok, false);
    assert.equal(resolveAuthorizationContext({ testMode: true, nowMs: NaN, trustedSources: ['x'], env }).ok, false);
    assert.equal(resolveAuthorizationContext({ testMode: true, nowMs: 1, trustedSources: [], env }).ok, false);
    assert.equal(resolveAuthorizationContext({ testMode: true, nowMs: 1, trustedSources: [''], env }).ok, false);
    assert.equal(resolveAuthorizationContext({ testMode: true, nowMs: 1, trustedSources: [7], env }).ok, false);
  });

  it('test mode is frozen and cannot be widened after resolution', () => {
    const trust = ['test-synthetic-fixture'];
    const ctx = resolveAuthorizationContext({ testMode: true, nowMs: 1000, trustedSources: trust, env: { [TEST_ENV_FLAG]: '1' } });
    assert.equal(ctx.ok, true);
    assert.equal(ctx.mode, 'test');
    assert.equal(ctx.nowMs, 1000);
    assert.ok(Object.isFrozen(ctx));
    assert.ok(Object.isFrozen(ctx.trustedSources));
    trust.push('attacker-source');
    assert.deepEqual([...ctx.trustedSources], ['test-synthetic-fixture']);
    assert.throws(() => { 'use strict'; ctx.trustedSources.push('x'); }, TypeError);
  });

  it('a synthetic provenance source cannot authorize a route under production trust', () => {
    const ctx = resolveAuthorizationContext({});
    const route = {
      model: 'openrouter/nvidia/nemotron-3.5-super-vl:free',
      classification: 'PREVENTIVE_REMOTE',
      providerSidePreventiveControl: 'account-zero-spend-lock',
      noPaidFallback: true,
      quotaState: 'healthy',
      provenance: { source: 'test-synthetic-fixture', verifiedAt: new Date(ctx.nowMs).toISOString(), maxAgeMs: 3600000 }
    };
    const gate = evaluateRouteEligibility({ model: route.model, registry: [route], nowMs: ctx.nowMs, trustedSources: ctx.trustedSources });
    assert.equal(gate.eligible, false);
    assert.equal(gate.classification, 'UNTRUSTED_SOURCE');
  });

  it('the benchmark entry point refuses injected trust without test mode', async () => {
    const r = await runTrial({ env: 'A', taskFile: path.join(ROOT, 'fixtures', 'tasks', 'T4-implementation.md'), trial: 90, live: true, nowMs: 1000, trustedSources: ['test-synthetic-fixture'] });
    assert.equal(r.code, 2);
    assert.equal(r.auth.ok, false);
  });

  it('the benchmark entry point refuses test mode without the environment opt-in', async () => {
    const saved = process.env[TEST_ENV_FLAG];
    delete process.env[TEST_ENV_FLAG];
    try {
      const r = await runTrial({ env: 'A', taskFile: path.join(ROOT, 'fixtures', 'tasks', 'T4-implementation.md'), trial: 91, live: true, testMode: true, nowMs: 1000, trustedSources: ['test-synthetic-fixture'] });
      assert.equal(r.code, 2);
      assert.equal(r.auth.ok, false);
    } finally {
      if (saved === undefined) delete process.env[TEST_ENV_FLAG];
      else process.env[TEST_ENV_FLAG] = saved;
    }
  });
});

describe('Phase 3 item 3 - independent verifier binding', () => {
  const registry = anchoredRegistry([{ id: 'verifier-independent-01', role: 'verifier' }]);
  const content = 'artifact-body';
  const goodBinding = verifier.bindVerification({ producerId: 'Builder:s1:1', verifierId: 'verifier-independent-01', evidenceId: 'art-1', evidenceContent: content }).binding;

  it('the registry refuses self aliases and malformed entries', () => {
    const r = verifier.createVerifierRegistry({ trusted: [{ id: 'self' }, { id: 'n/a' }, { id: '' }, { id: 'verifier-independent-01' }] });
    assert.deepEqual(r.list(), ['verifier-independent-01']);
    assert.equal(r.isTrusted('self'), false);
    assert.equal(r.size, 1);
  });

  it('binding requires evidence content and a verifier identity', () => {
    assert.equal(verifier.bindVerification({ verifierId: 'v', evidenceContent: undefined }).code, 'MISSING_EVIDENCE');
    assert.equal(verifier.bindVerification({ verifierId: '', evidenceContent: content }).code, 'MISSING_VERIFIER');
  });

  it('a valid independent binding is accepted', () => {
    const v = verifier.validateVerification({ producerId: 'Builder:s1:1', binding: goodBinding, registry, evidenceContent: content });
    assert.equal(v.ok, true);
    assert.equal(v.code, 'VERIFIED');
    assert.equal(v.verifier.id, 'verifier-independent-01');
  });

  it('self-verification is rejected by alias and by producer identity', () => {
    const alias = verifier.validateVerification({ producerId: 'Builder:s1:1', binding: { verifierId: 'self', evidenceHash: goodBinding.evidenceHash }, registry, evidenceContent: content });
    assert.equal(alias.code, 'SELF_VERIFICATION');
    const same = verifier.validateVerification({ producerId: 'verifier-independent-01', binding: goodBinding, registry, evidenceContent: content });
    assert.equal(same.code, 'SELF_VERIFICATION');
    assert.match(same.reason, /not independent/);
  });

  it('an unregistered verifier is rejected', () => {
    const v = verifier.validateVerification({ producerId: 'Builder:s1:1', binding: { ...goodBinding, verifierId: 'verifier-unknown' }, registry, evidenceContent: content });
    assert.equal(v.code, 'UNTRUSTED_VERIFIER');
  });

  it('a malformed or mismatched hash is rejected', () => {
    assert.equal(verifier.validateVerification({ producerId: 'p', binding: { ...goodBinding, evidenceHash: 'abc' }, registry, evidenceContent: content }).code, 'INVALID_ARTIFACT_HASH');
    assert.equal(verifier.validateVerification({ producerId: 'p', binding: goodBinding, registry, evidenceContent: 'tampered' }).code, 'EVIDENCE_HASH_MISMATCH');
    assert.equal(verifier.validateVerification({ producerId: 'p', binding: goodBinding, registry, evidenceContent: null }).code, 'MISSING_EVIDENCE');
    assert.equal(verifier.validateVerification({ producerId: 'p', binding: null, registry, evidenceContent: content }).code, 'MISSING_VERIFIER');
  });

  it('protected manifest pinning is enforced when supplied', () => {
    const okManifest = { 'art-1': goodBinding.evidenceHash };
    assert.equal(verifier.validateVerification({ producerId: 'p', binding: goodBinding, registry, evidenceContent: content, manifest: okManifest }).ok, true);
    const unpinned = verifier.validateVerification({ producerId: 'p', binding: goodBinding, registry, evidenceContent: content, manifest: { other: goodBinding.evidenceHash } });
    assert.equal(unpinned.code, 'UNPROTECTED_EVIDENCE');
    const wrong = verifier.validateVerification({ producerId: 'p', binding: goodBinding, registry, evidenceContent: content, manifest: { 'art-1': 'f'.repeat(64) } });
    assert.equal(wrong.code, 'PROTECTED_MANIFEST_MISMATCH');
  });

  it('protected evidence validation recomputes every pinned hash', () => {
    const manifest = { 'a.txt': crypto.createHash('sha256').update('hello').digest('hex') };
    const read = (id) => (id === 'a.txt' ? 'hello' : null);
    const ok = verifier.validateProtectedEvidence({ manifest, readEvidence: read });
    assert.equal(ok.ok, true);
    assert.equal(ok.checked, 1);

    const mismatch = verifier.validateProtectedEvidence({ manifest: { 'a.txt': 'f'.repeat(64) }, readEvidence: read });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.failures[0].code, 'PROTECTED_MANIFEST_MISMATCH');

    const missing = verifier.validateProtectedEvidence({ manifest: { 'gone.txt': 'f'.repeat(64) }, readEvidence: read });
    assert.equal(missing.failures[0].code, 'MISSING_EVIDENCE');

    assert.equal(verifier.validateProtectedEvidence({ manifest: null, readEvidence: read }).code, 'MISSING_MANIFEST');
    assert.equal(verifier.validateProtectedEvidence({ manifest: {}, readEvidence: read }).code, 'EMPTY_MANIFEST');
  });

  it('a step with no artifacts is unsupported, not accepted', () => {
    const v = verifier.validateStepAccountability({ stepId: 's1', role: 'Builder', producerIdentity: 'Builder:s1:1', result: { artifacts: [] }, registry });
    assert.equal(v.ok, false);
    assert.equal(v.code, 'MISSING_EVIDENCE');
  });
});

describe('Phase 3 item 4 - runtime accountability gate', () => {
  const registry = anchoredRegistry([{ id: 'verifier-independent-01', role: 'verifier' }]);
  const TEXT = 'implement a small parser function';
  let seq = 0;

  const run = (accountability, scenarioMap = {}) => runtime.runWorkflow({
    runId: `p3-${++seq}`,
    text: TEXT,
    policy: basePolicy(),
    ledgerDir: DIR,
    adapterFactory: () => createMockAdapter({ scenarioMap }),
    budgets: {},
    accountability
  });

  const boundAdapter = (verifierId) => {
    const base = createMockAdapter({});
    return {
      execute: async (req) => {
        const r = await base.execute(req);
        const artifacts = (r.artifacts || []).map((a) => ({
          ...a,
          verification: verifier.bindVerification({ producerId: a.producedByIdentityHash, verifierId, evidenceId: a.id, evidenceContent: a.content }).binding
        }));
        return { ...r, artifacts };
      }
    };
  };

  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('without an accountability context the run is accepted only under the test-mode opt-in', async () => {
    const r = await run(undefined);
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
  });

  it('a completed step with unverified artifacts blocks the run', async () => {
    const r = await run({ verifierRegistry: registry });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /failed accountability \(MISSING_VERIFIER\)/.test(x)), r.reasons.join(' | '));
  });

  it('a self-verifying step blocks the run', async () => {
    const r = await runtime.runWorkflow({
      runId: `p3-${++seq}`,
      text: TEXT,
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => boundAdapter('self'),
      budgets: {},
      accountability: { verifierRegistry: registry }
    });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /SELF_VERIFICATION/.test(x)), r.reasons.join(' | '));
  });

  it('an independently verified step is accepted', async () => {
    const r = await runtime.runWorkflow({
      runId: `p3-${++seq}`,
      text: TEXT,
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => boundAdapter('verifier-independent-01'),
      budgets: {},
      accountability: { verifierRegistry: registry }
    });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
  });

  it('a protected manifest mismatch blocks an otherwise valid binding', async () => {
    const r = await runtime.runWorkflow({
      runId: `p3-${++seq}`,
      text: TEXT,
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => boundAdapter('verifier-independent-01'),
      budgets: {},
      accountability: { verifierRegistry: registry, manifest: { 'art-s1-key-criterion': 'f'.repeat(64) } }
    });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /PROTECTED_MANIFEST_MISMATCH|UNPROTECTED_EVIDENCE/.test(x)), r.reasons.join(' | '));
  });

  it('the block is persisted as step_blocked in the run ledger', async () => {
    const runId = `p3-${++seq}`;
    const r = await runtime.runWorkflow({
      runId,
      text: TEXT,
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => createMockAdapter({}),
      budgets: {},
      accountability: { verifierRegistry: registry }
    });
    assert.equal(r.outcome, 'blocked');
    const events = fs.readFileSync(path.join(DIR, `${runId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).ev);
    const blocked = events.filter((e) => e.type === 'step_blocked' && /accountability/.test(String(e.error)));
    assert.equal(blocked.length, 1);
    assert.match(String(blocked[0].error), /accountability: MISSING_VERIFIER/);
  });
});

describe('Phase 3 item 3 - accountability context cannot be omitted or mode-switched away', () => {
  const TEXT = 'implement a small parser function';
  let seq = 0;

  const runWith = (opts) => runtime.runWorkflow({
    runId: `p3-omit-${++seq}`,
    text: TEXT,
    policy: basePolicy(),
    ledgerDir: DIR,
    adapterFactory: () => createMockAdapter({}),
    budgets: {},
    ...opts
  });

  const withoutTestEnv = async (fn) => {
    const saved = process.env[TEST_ENV_FLAG];
    delete process.env[TEST_ENV_FLAG];
    try {
      return await fn();
    } finally {
      if (saved === undefined) delete process.env[TEST_ENV_FLAG];
      else process.env[TEST_ENV_FLAG] = saved;
    }
  };

  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('production blocks a run that omits the accountability context', async () => {
    const r = await withoutTestEnv(() => runWith({}));
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /ACCOUNTABILITY_CONTEXT_REQUIRED/.test(x)), r.reasons.join(' | '));
  });

  it('production blocks even when the caller asserts test mode by flag alone', async () => {
    const r = await withoutTestEnv(() => runWith({ testMode: true }));
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /ACCOUNTABILITY_CONTEXT_REQUIRED/.test(x)), r.reasons.join(' | '));
  });

  it('the test-mode environment alone does not override an explicit opt-out', async () => {
    const saved = process.env[TEST_ENV_FLAG];
    process.env[TEST_ENV_FLAG] = '1';
    try {
      const r = await runWith({ testMode: false });
      assert.equal(r.outcome, 'blocked');
      assert.ok(r.reasons.some((x) => /ACCOUNTABILITY_CONTEXT_REQUIRED/.test(x)), r.reasons.join(' | '));
    } finally {
      if (saved === undefined) delete process.env[TEST_ENV_FLAG];
      else process.env[TEST_ENV_FLAG] = saved;
    }
  });

  it('the omission block is persisted as step_blocked in the run ledger', async () => {
    const runId = `p3-omit-${++seq}`;
    const r = await withoutTestEnv(() => runtime.runWorkflow({
      runId,
      text: TEXT,
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => createMockAdapter({}),
      budgets: {}
    }));
    assert.equal(r.outcome, 'blocked');
    const events = fs.readFileSync(path.join(DIR, `${runId}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).ev);
    const blocked = events.filter((e) => e.type === 'step_blocked' && /ACCOUNTABILITY_CONTEXT_REQUIRED/.test(String(e.error)));
    assert.equal(blocked.length, 1);
  });

  it('the test-mode opt-in still accepts a run without accountability context', async () => {
    const r = await runWith({ testMode: true });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
  });
});

describe('Phase 3 item 6 - child-process containment is independent of Node permissions', () => {
  const NODE = process.execPath;
  const PS = ['-NoProfile', '-NonInteractive', '-Command', 'Write-Output CONTAINMENT_PROBE'];

  it('Node --permission without --allow-child-process denies an external executable', () => {
    const r = spawnSync(NODE, ['--permission', '-e', "require('node:child_process').spawnSync('powershell',['-NoProfile','-Command','Write-Output CONTAINMENT_PROBE'])"], { encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.match(`${r.stderr}`, /ERR_ACCESS_DENIED/);
    assert.doesNotMatch(`${r.stdout}`, /CONTAINMENT_PROBE/);
  });

  it('granting --allow-child-process lets PowerShell run outside the Node fs allowlist', { skip: SKIP_WINDOWS }, () => {
    const script = "const{spawnSync}=require('node:child_process');const r=spawnSync('powershell',['-NoProfile','-NonInteractive','-Command','(Get-Content C:/Windows/win.ini -TotalCount 1)'],{encoding:'utf8'});process.stdout.write(String(r.status)+'|'+(r.stdout||'').trim())";
    const r = spawnSync(NODE, ['--permission', '--allow-child-process', `--allow-fs-read=${ROOT}/*`, '-e', script], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^0\|/, r.stdout);
    assert.ok(r.stdout.length > 3, 'child read produced no content');
  });

  it('the Node fs allowlist still denies the same path in-process (control)', { skip: SKIP_WINDOWS }, () => {
    const r = spawnSync(NODE, ['--permission', `--allow-fs-read=${ROOT}/*`, '-e', "try{require('node:fs').readFileSync('C:/Windows/win.ini');console.log('READ_OK')}catch(e){console.log('DENIED '+e.code)}"], { encoding: 'utf8' });
    assert.match(r.stdout, /DENIED ERR_ACCESS_DENIED/);
  });

  it('the suite runner grants --allow-child-process (via the contained launcher), so containment is not provided by Node', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.match(pkg.scripts.test, /run-contained\.js test/);
    const launcher = fs.readFileSync(path.join(ROOT, 'scripts', 'run-contained.js'), 'utf8');
    assert.match(launcher, /--allow-child-process/);
  });

  it('PowerShell spawns are profile-free and verify-integrity self-repairs its module path', () => {
    // Regression (operator-local): `npm test` launched from PowerShell 7
    // spawned 5.1 hosts inheriting a PS7-flavoured PSModulePath, so
    // Microsoft.PowerShell.Utility (Get-FileHash) failed to auto-load and
    // verify-integrity.ps1 died mid-run with empty stdout; a developer
    // profile could also pollute spawn output. Pin deterministic spawns
    // and a self-repairing script so neither depends on the launching shell.
    const files = [
      'test/adversarial-accountability.test.js',
      'test/powershell-accountability.integration.test.js',
      'test/adversarial-recovery.test.js',
      'test/phase3-governance.test.js',
    ];
    for (const f of files) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.match(src, /spawnSync\('powershell', \[\s*'-NoProfile',\s*'-NonInteractive'/, f);
      assert.doesNotMatch(src, /spawnSync\('powershell', \[\s*'-ExecutionPolicy'/, f);
    }
    const ps1 = fs.readFileSync(path.join(ROOT, 'scripts/accountability/verify-integrity.ps1'), 'utf8');
    assert.match(ps1, /Join-Path \$PSHOME 'Modules'/);
    assert.match(ps1, /Microsoft\.PowerShell\.Utility\.psd1/);
    assert.match(ps1, /Import-Module \$utilityManifest -Force/);
    assert.match(ps1, /Import-Module Microsoft\.PowerShell\.Utility -Force/);
  });
});

describe('Phase 3 item 9 - regression coverage for the repaired defects', () => {
  const VERIFY_SCRIPT = path.join(ROOT, 'scripts', 'accountability', 'verify-integrity.ps1');
  const BASELINE_MANIFEST = path.join(ROOT, 'baseline', 'accountability', 'kilo.jsonc.sha256-manifest.json');
  const DUPLICATE_MANIFEST = path.join(ROOT, 'rollbacks', 'kilo-jsonc-repair-20261223-123849', 'kilo.jsonc.sha256-manifest.json.bak');
  // Rebaselined for the GitHub-migration content of the historical ledger
// (see docs/INTEGRITY-SUCCESSOR.md); the pin is over the LF bytes now in git.
  const HISTORICAL_PIN = 'bedec9c42429733b9dfb96ee10e5ee35beef3268b0f0c255f0b3100121cd1733';

  const runVerify = (manifest, ledger = HISTORICAL_LEDGER) => {
    const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', VERIFY_SCRIPT, '-LedgerPath', ledger, '-Mode', 'verify', '-ManifestPath', manifest], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    return { exitCode: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
  };

  it('verification is read-only against the frozen historical ledger', { skip: SKIP_PS_DEFAULTS }, () => {
    const before = sha256File(HISTORICAL_LEDGER);
    assert.equal(before, HISTORICAL_PIN);
    const r = runVerify(BASELINE_MANIFEST);
    assert.equal(r.exitCode, 0, r.stdout);
    assert.equal(sha256File(HISTORICAL_LEDGER), before);
  });

  it('a conflicting duplicate manifest is rejected rather than resolved', { skip: SKIP_PS_DEFAULTS }, () => {
    const before = sha256File(HISTORICAL_LEDGER);
    const r = runVerify(DUPLICATE_MANIFEST);
    assert.equal(r.exitCode, 1);
    assert.match(r.stdout, /AMBIGUOUS/);
    assert.match(r.stdout, /Refusing to select one/);
    assert.equal(sha256File(HISTORICAL_LEDGER), before);
  });

  it('an unanchored verifier registry is rejected', () => {
    const unanchored = verifier.createVerifierRegistry({ trusted: [{ id: 'verifier-independent-01' }] });
    const content = 'artifact-body';
    const binding = verifier.bindVerification({ producerId: 'Builder:s1:1', verifierId: 'verifier-independent-01', evidenceId: 'art-1', evidenceContent: content }).binding;
    const v = verifier.validateVerification({ producerId: 'Builder:s1:1', binding, registry: unanchored, evidenceContent: content });
    assert.equal(v.code, 'UNANCHORED_VERIFIER_REGISTRY');
  });

  it('a registry anchored to the wrong digest is rejected', () => {
    const wrong = verifier.createVerifierRegistry({ trusted: [{ id: 'verifier-independent-01' }], anchor: 'f'.repeat(64) });
    assert.equal(wrong.anchored, false);
  });

  it('a caller-supplied digest is not an independent anchor', () => {
    const trusted = [{ id: 'verifier-independent-01' }];
    const callerSupplied = verifier.createVerifierRegistry({ trusted, anchor: verifier.computeRegistryDigest(trusted) });
    assert.equal(callerSupplied.anchored, false);
    assert.equal(callerSupplied.anchorSource, 'caller-supplied');
    assert.match(callerSupplied.anchorReason, /not an independent anchor/);
  });

  it('the protected anchor file anchors the registry and rejects a mismatched list', () => {
    const anchorPath = path.join(ROOT, 'baseline', 'accountability', 'verifier-registry.anchor.json');
    const loaded = verifier.loadProtectedAnchor(anchorPath);
    assert.equal(loaded.ok, true, loaded.reason);
    const good = verifier.createVerifierRegistry({ trusted: loaded.trusted, anchorPath });
    assert.equal(good.anchored, true);
    assert.equal(good.anchorSource, anchorPath);
    const mismatched = verifier.createVerifierRegistry({ trusted: [{ id: 'someone-else' }], anchorPath });
    assert.equal(mismatched.anchored, false);
    assert.match(mismatched.anchorReason, /does not match/);
  });

  it('a self-inconsistent anchor file is refused', () => {
    const dir = path.join(DIR, 'anchor-inconsistent');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'anchor.json');
    fs.writeFileSync(file, JSON.stringify({ trusted: [{ id: 'verifier-independent-01' }], digest: 'f'.repeat(64) }));
    const loaded = verifier.loadProtectedAnchor(file);
    assert.equal(loaded.ok, false);
    assert.equal(loaded.code, 'ANCHOR_SELF_INCONSISTENT');
  });

  it('identity comparison normalises casing and separators', () => {
    assert.equal(verifier.identitiesMatch('Builder:s1:1', 'builder:s1:1'), true);
    assert.equal(verifier.identitiesMatch('Verifier One', 'verifier-one'), true);
    assert.equal(verifier.identitiesMatch('Builder:s1:1', 'verifier-independent-01'), false);
  });

  it('a producer recorded as a digest still matches its plain verifier identity', () => {
    const digest = crypto.createHash('sha256').update('builder-s1-1').digest('hex');
    assert.equal(verifier.identitiesMatch(digest, 'builder-s1-1'), true);
    const registry = anchoredRegistry([{ id: 'builder-s1-1' }]);
    const content = 'artifact-body';
    const binding = verifier.bindVerification({ producerId: digest, verifierId: 'builder-s1-1', evidenceId: 'art-1', evidenceContent: content }).binding;
    const v = verifier.validateVerification({ producerId: digest, binding, registry, evidenceContent: content });
    assert.equal(v.code, 'SELF_VERIFICATION');
  });

  it('manifest keys are normalised and conflicting duplicates are refused', () => {
    const content = 'artifact-body';
    const hash = crypto.createHash('sha256').update(content).digest('hex');
    const registry = anchoredRegistry([{ id: 'verifier-independent-01' }]);
    const binding = verifier.bindVerification({ producerId: 'Builder:s1:1', verifierId: 'verifier-independent-01', evidenceId: 'C:/evidence/art-1', evidenceContent: content }).binding;
    const ok = verifier.validateVerification({ producerId: 'Builder:s1:1', binding, registry, evidenceContent: content, manifest: { 'C:\\evidence\\art-1': hash } });
    assert.equal(ok.ok, true, ok.reason);
    const conflicting = verifier.validateVerification({ producerId: 'Builder:s1:1', binding, registry, evidenceContent: content, manifest: { 'C:\\evidence\\art-1': hash, 'C:/evidence/art-1': 'f'.repeat(64) } });
    assert.equal(conflicting.code, 'AMBIGUOUS_MANIFEST');
  });

  it('production acceptance requires a protected manifest', () => {
    const registry = anchoredRegistry([{ id: 'verifier-independent-01' }]);
    const content = 'artifact-body';
    const binding = verifier.bindVerification({ producerId: 'Builder:s1:1', verifierId: 'verifier-independent-01', evidenceId: 'art-1', evidenceContent: content }).binding;
    const result = { artifacts: [{ id: 'art-1', content, producedByIdentityHash: 'Builder:s1:1', verification: binding }] };
    const production = verifier.validateStepAccountability({ stepId: 's1', role: 'Builder', producerIdentity: 'Builder:s1:1', result, registry, requireManifest: true });
    assert.equal(production.code, 'MISSING_MANIFEST');
    const testMode = verifier.validateStepAccountability({ stepId: 's1', role: 'Builder', producerIdentity: 'Builder:s1:1', result, registry, requireManifest: false });
    assert.equal(testMode.ok, true, testMode.reason);
  });

  it('the canary probe is an existing command that prints a marker', { skip: SKIP_WINDOWS }, () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'iso', 'kilo-permission-canary.js'), 'utf8');
    assert.match(src, /const COMMAND = 'cmd \/c echo canary-probe-ok'/);
    assert.doesNotMatch(src, /conductor-canary/);
    const r = spawnSync('cmd', ['/c', 'echo', 'canary-probe-ok'], { encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim(), 'canary-probe-ok');
  });
});

describe('Phase 3 item 8 - test mode cannot authorise production dispatch', () => {
  it('the environment flag alone cannot authorise a trusted-source override', () => {
    const saved = process.env[TEST_ENV_FLAG];
    process.env[TEST_ENV_FLAG] = '1';
    try {
      const ctx = resolveAuthorizationContext({ testMode: false, trustedSources: ['test-synthetic-fixture'] });
      assert.equal(ctx.ok, false);
      assert.equal(ctx.mode, 'denied');
    } finally {
      if (saved === undefined) delete process.env[TEST_ENV_FLAG];
      else process.env[TEST_ENV_FLAG] = saved;
    }
  });

  it('test mode still requires a deterministic clock and a non-empty trust list', () => {
    const saved = process.env[TEST_ENV_FLAG];
    process.env[TEST_ENV_FLAG] = '1';
    try {
      assert.equal(resolveAuthorizationContext({ testMode: true, trustedSources: ['x'] }).ok, false);
      assert.equal(resolveAuthorizationContext({ testMode: true, nowMs: Date.now(), trustedSources: [] }).ok, false);
      assert.equal(resolveAuthorizationContext({ testMode: true, nowMs: Date.now(), trustedSources: ['x'] }).ok, true);
    } finally {
      if (saved === undefined) delete process.env[TEST_ENV_FLAG];
      else process.env[TEST_ENV_FLAG] = saved;
    }
  });

  it('test mode does not weaken accountability when a context is supplied', async () => {
    const registry = anchoredRegistry([{ id: 'verifier-independent-01' }]);
    const r = await runtime.runWorkflow({
      runId: 'p3-testmode-weak',
      text: 'implement a small parser function',
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => createMockAdapter({}),
      budgets: {},
      accountability: { verifierRegistry: registry },
      testMode: true
    });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /MISSING_VERIFIER/.test(x)), r.reasons.join(' | '));
  });
});

describe('Phase 3 item 5 - ledger separation', () => {
  it('the historical ledger is preserved byte-for-byte against its pin', () => {
    const manifest = JSON.parse(fs.readFileSync(QUAL_MANIFEST, 'utf8'));
    assert.equal(manifest.scope, 'phase3-qualification');
    assert.equal(manifest.historicalLedger.frozen, true);
    assert.equal(sha256File(HISTORICAL_LEDGER), manifest.historicalLedger.sha256);
    assert.equal(fs.readFileSync(HISTORICAL_LEDGER, 'utf8').split('\n').length - 1, manifest.historicalLedger.lines);
  });

  it('the qualification ledger is a separate file that never absorbs historical entries', () => {
    assert.notEqual(path.resolve(QUAL_LEDGER), path.resolve(HISTORICAL_LEDGER));
    const qual = fs.readFileSync(QUAL_LEDGER, 'utf8');
    assert.match(qual, /phase3-qualification/);
    assert.doesNotMatch(qual, /Verified by:\s*self/i);
    assert.equal(/^###\s*\[/m.test(qual), false);
  });

  it('the gate fails closed on an empty ledger (isolated fixture)', { skip: SKIP_WINDOWS }, () => {
    // The operational qualification ledger is a live artifact: it may legitimately
    // gain entries. The empty-ledger contract is therefore proven against an
    // isolated fixture, not by requiring the operational ledger to stay empty.
    const fixtureDir = path.join(DIR, 'empty-ledger-fixture');
    fs.mkdirSync(fixtureDir, { recursive: true });
    const fixture = path.join(fixtureDir, 'empty-ledger.md');
    fs.writeFileSync(fixture, '# Empty Ledger Fixture\n\nScope: `phase3-qualification`.\n');
    const before = sha256File(QUAL_LEDGER);
    const r = runGate(fixture, ['-AcceptanceCriteriaPath', path.join(ROOT, 'fixtures', 'tasks', 'T4-implementation.md')]);
    assert.equal(r.exitCode, 1);
    assert.match(r.stdout, /EMPTY_LEDGER/);
    assert.equal(sha256File(QUAL_LEDGER), before);
  });

  it('the gate still blocks the historical ledger on self-verification', { skip: SKIP_WINDOWS }, () => {
    const r = runGate(HISTORICAL_LEDGER, ['-AcceptanceCriteriaPath', path.join(ROOT, 'fixtures', 'tasks', 'T4-implementation.md')]);
    assert.equal(r.exitCode, 1);
    assert.match(r.stdout, /SELF_VERIFICATION/);
    assert.match(r.stdout, /COMPLETION BLOCKED/);
  });
});

// Advanced Premium standards (operator directive 2026-12-28; SOP-04 §7):
// every assigned role is held to the premium evidentiary standard by the
// runtime gates, regardless of model tier. This pins the contract-level
// half of that standard for all seven roles so no role can drift below the
// bar (unfrozen contract, unbounded calls, missing output standard, or an
// action outside its SOP) without CI failing. The dispatch-level half
// (policy authorization, accountability binding, evidence contracts,
// reviewer authority) is pinned by items 3-4 above and the adversarial
// suites.
describe('Advanced Premium standards per role', () => {
  const { ROLES, canPerform } = require('../src/core/roles');
  const ROLE_IDS = ['Conductor', 'Scout', 'Architect', 'Builder', 'Security', 'Verifier', 'Reviewer'];
  const PLATFORM_PROHIBITED = ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access'];

  it('every role carries a frozen, bounded, checkable contract', () => {
    assert.deepEqual(Object.keys(ROLES).sort(), [...ROLE_IDS].sort());
    const allOps = new Set(ROLE_IDS.flatMap((id) => ROLES[id].permittedOperations));
    for (const id of ROLE_IDS) {
      const c = ROLES[id];
      assert.ok(Object.isFrozen(c), `${id} contract must be frozen`);
      assert.ok(Object.isFrozen(c.permittedOperations), `${id} permittedOperations must be frozen`);
      assert.ok(Object.isFrozen(c.prohibitedOperations), `${id} prohibitedOperations must be frozen`);
      assert.ok(c.permittedOperations.length > 0, `${id} must declare permitted operations`);
      assert.ok(c.process.length > 0, `${id} must declare an SOP process`);
      assert.ok(c.acceptanceCriteria.length > 0, `${id} must declare acceptance criteria`);
      assert.ok(c.outputContract.resultShape, `${id} must declare an output result shape`);
      assert.ok(c.outputContract.verdictSemantics, `${id} must declare verdict semantics`);
      // Budget discipline is part of the standard: no unbounded role.
      assert.ok(Number.isFinite(c.resourceLimits.maxCalls) && c.resourceLimits.maxCalls > 0,
        `${id} must carry a finite positive maxCalls budget`);
      // Platform escapes are prohibited for every role, premium or not.
      for (const p of PLATFORM_PROHIBITED) {
        assert.ok(c.prohibitedOperations.includes(p), `${id} must prohibit ${p}`);
        assert.equal(canPerform(id, p), false, `${id} must not perform ${p}`);
      }
      // Action confinement: a role may perform exactly its SOP actions.
      for (const op of allOps) {
        assert.equal(canPerform(id, op), c.permittedOperations.includes(op),
          `${id} canPerform(${op}) must match its contract exactly`);
      }
      // Self-dealing is never a permitted operation for any role.
      assert.equal(canPerform(id, 'self_accept'), false, `${id} must not self-accept`);
      assert.equal(canPerform(id, 'self_review'), false, `${id} must not self-review`);
    }
  });

  it('gate-critical authorities are unique to their SOP role', () => {
    const exclusive = {
      authorize: 'Conductor', accept: 'Conductor',
      discover: 'Scout', plan: 'Architect', define_criteria: 'Architect',
      implement_synthetic: 'Builder', verify: 'Verifier', negative_control: 'Verifier',
      review: 'Reviewer', reject: 'Reviewer', evaluate_policy: 'Security',
    };
    for (const [op, owner] of Object.entries(exclusive)) {
      for (const id of ROLE_IDS) {
        assert.equal(canPerform(id, op), id === owner, `only ${owner} may perform ${op} (checked ${id})`);
      }
    }
  });

  it('the directive itself is recorded in the doctrine (SOP-04 §6-7)', () => {
    const doctrine = fs.readFileSync(path.join(ROOT, 'docs/DESIGN-DOCTRINE-AND-SOPS.md'), 'utf8');
    assert.match(doctrine, /Premium blindness is non-negotiable/);
    assert.match(doctrine, /Advanced Premium standards \(operator directive/);
  });

  it('premium feasibility is enforced at planning, before any spend', async () => {
    let seq = 0;
    const run = (overrides = {}) => runtime.runWorkflow({
      runId: `premium-feas-${++seq}`,
      text: 'implement a small parser function',
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => createMockAdapter({ scenarioMap: {} }),
      budgets: {},
      ...overrides,
    });
    fs.rmSync(DIR, { recursive: true, force: true });

    // More Builder lanes than the Builder role budget allows: acceptance
    // is structurally impossible (the role budget is exhausted before the
    // plan completes), so the run blocks at planning with zero dispatches
    // instead of discovering it after spending on earlier lanes. (Workflow
    // steps/calls budget boundaries are deliberately not planning-gated:
    // their exact dispatch-then-stop semantics are pinned by the
    // resource-contract regressions R1-R10.)
    const lanes = Array.from({ length: 11 }, (_, i) => ({ id: `lane-${i}`, scope: `src/lane-${i}` }));
    const tooManyLanes = await run({ lanes });
    assert.equal(tooManyLanes.outcome, 'blocked');
    assert.equal(tooManyLanes.metrics.simulatedExecutionCalls, 0);
    assert.ok(tooManyLanes.reasons.some((r) => /Builder plan needs 11 calls but role budget is 10/.test(r)), tooManyLanes.reasons.join(' | '));

    // Control: a feasible plan passes the planning gate and reaches
    // dispatch (it then stops at the production accountability gate,
    // with calls spent - not at planning, with zero calls).
    const feasible = await run({ budgets: { steps: 50, calls: 100 } });
    assert.ok(feasible.metrics.simulatedExecutionCalls > 0, 'feasible plan must reach dispatch');
    assert.ok(!feasible.reasons.some((r) => r.includes('premium gate')), feasible.reasons.join(' | '));
  });
});
