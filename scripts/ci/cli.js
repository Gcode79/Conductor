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
const roots = require('./benchmark-roots');
const closure = require('./dependency-closure');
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
  if (pin.mode === 'historical' || pin.mode === 'superseded') {
    // A historical freeze is an immutable record of what was accepted, and a
    // superseded proposal is a preserved record of what was proposed and then
    // replaced. Both are checked for byte-identity, entry count and path
    // inventory only; neither is compared to the working tree.
    const digest = freeze.sha256(manifestText);
    const parsed = JSON.parse(manifestText);
    const files = parsed.files || {};
    const errors = [];
    if (digest !== pin.sha256) errors.push(`${pin.mode} freeze manifest digest mismatch: ${digest}`);
    if (Object.keys(files).length !== pin.entries) {
      errors.push(`${pin.mode} freeze entry count mismatch: ${Object.keys(files).length}`);
    }
    const actual = Object.keys(files).sort();
    const expected = [...pin.paths].sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) errors.push(`${pin.mode} freeze path inventory mismatch`);
    console.log(`${name} freeze entries=${Object.keys(files).length} checked=0 digest=${digest}`);
    if (errors.length > 0) fail(errors);
    const label = pin.mode === 'historical'
      ? 'historical record byte-identical, inventory complete, not compared to the working tree'
      : 'superseded proposal byte-identical, preserved and not compared to the working tree';
    console.log(`${name} freeze OK: ${label}`);
    return;
  }
  if (pin.mode === 'proposed') {
    // A proposed successor is a reviewed scope awaiting explicit operator
    // approval. Its bytes are verified so drift is detected, but it is never
    // reported as accepted and it never authorizes a change to a frozen file.
    const proposed = freeze.validateFreeze({
      manifestText,
      expected: pin,
      readFile: (p) => fs.readFileSync(abs(p)),
      exists: (p) => fs.existsSync(abs(p))
    });
    console.log(`${name} freeze entries=${proposed.stats.entries} checked=${proposed.stats.checked} digest=${proposed.stats.digest}`);
    if (!proposed.ok) fail(proposed.errors);
    console.log(`${name} freeze PROPOSED_NOT_ACCEPTED: bytes verified, awaiting explicit operator approval`);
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
  if (!p) return null;
  const file = path.isAbsolute(p) ? p : abs(p);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function benchmark() {
  const summary = process.env.GITHUB_STEP_SUMMARY;
  const emit = (s) => {
    console.log(s);
    if (summary) fs.appendFileSync(summary, `${s}\n`);
  };

  // Roots come from the declared inventory, resolved against the checkout rather
  // than the process working directory. A missing or unreadable root is reported
  // instead of silently skipped, and a run reachable from two roots is counted
  // once.
  const discovered = roots.enumerateRuns({ root: ROOT });
  if (!discovered.ok) {
    for (const e of discovered.errors) emit(`::error::${e}`);
    emit('BENCHMARK_EVIDENCE=UNAVAILABLE');
    emit('BENCHMARK_ACCEPTANCE=NOT_EVALUATED');
    process.exit(1);
  }
  for (const r of discovered.roots) {
    const nested = r.nested ? ` nested-in=${r.nestedIn}` : '';
    emit(`BENCHMARK_ROOT ${r.id} arm=${r.arm} status=${r.status}${nested} path=${r.rel}`);
  }
  for (const d of discovered.duplicates) {
    emit(`::warning::duplicate run ${d.runId} in ${d.rootId} already counted in ${d.firstRootId}`);
  }
  if (discovered.present === 0) {
    emit('BENCHMARK_EVIDENCE=UNAVAILABLE');
    emit('BENCHMARK_ACCEPTANCE=NOT_EVALUATED');
    emit('reason: neither declared results root is present in this checkout (generated output, gitignored)');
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

  // A supplied manifest or expected inventory is trusted only when its bytes
  // match a digest supplied independently of the file. Location alone never
  // lifts the STRUCTURE_ONLY cap.
  const manifestPath = process.env.CONDUCTOR_BENCHMARK_MANIFEST;
  const manifestTrust = evidence.resolveTrustedInput({
    path: manifestPath,
    expectedSha256: process.env.CONDUCTOR_BENCHMARK_MANIFEST_SHA256,
    root: ROOT,
    readFile: (p) => fs.readFileSync(p),
    realpath: (p) => fs.realpathSync(p)
  });
  const manifest = manifestTrust.ok ? readJsonIfPresent(manifestPath) : null;
  const manifestSource = manifestTrust.source;
  const expectedPath = process.env.CONDUCTOR_BENCHMARK_EXPECTED;
  const expectedTrust = evidence.resolveTrustedInput({
    path: expectedPath,
    expectedSha256: process.env.CONDUCTOR_BENCHMARK_EXPECTED_SHA256,
    root: ROOT,
    readFile: (p) => fs.readFileSync(p),
    realpath: (p) => fs.realpathSync(p)
  });
  const expectedDoc = expectedTrust.ok ? readJsonIfPresent(expectedPath) : null;
  const expectedRuns = expectedDoc && Array.isArray(expectedDoc.runs) ? expectedDoc.runs : undefined;
  const expectedByRun = new Map((expectedRuns || []).map((r) => [r.runId, r]));

  const runs = [];
  for (const run of discovered.runs) {
    const runRoot = run.dir;
    const file = path.join(runRoot, 'benchmark-execution.json');
    if (!fs.existsSync(file)) {
      // A run directory without an execution record is reconciled, not skipped.
      const missing = evidence.classifyBenchmarkEvidence({ record: null });
      runs.push({ ...missing, runId: run.runId, arm: run.arm, rootId: run.rootId });
      emit(`${run.runId} arm=${run.arm} integrity=${missing.integrity} containment=${missing.containment} acceptance=${missing.acceptance}`);
      continue;
    }
    let record = null;
    try {
      record = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      record = null;
    }
    const result = evidence.classifyBenchmarkEvidence({
      record,
      // Every artifact read is confined to the run directory by its resolved
      // real path, so a symlink or junction cannot escape the run root.
      readArtifact: (p) => {
        const contained = evidence.containedRealPath(runRoot, p, (x) => fs.realpathSync(x));
        if (!contained.ok) throw new Error(contained.code);
        return fs.readFileSync(path.join(runRoot, p));
      },
      registry,
      manifest,
      manifestTrust,
      expected: expectedByRun.get(record && record.runId)
    });
    runs.push({ ...result, runId: result.runId || run.runId, rootId: run.rootId });
    emit(`${run.runId} arm=${run.arm} integrity=${result.integrity} containment=${result.containment} acceptance=${result.acceptance} provenance=${result.provenance}`);
    for (const e of result.errors) emit(`  ${e}`);
  }

  const aggregate = evidence.validateBenchmarkEvidenceSet({ runs, expectedRuns });
  let acceptance = aggregate.acceptanceOutcome;
  // A containment failure fails the run, so the emitted acceptance line must not
  // read PASS on a run whose control proved the containment was breached.
  if (aggregate.outcome === evidence.FAIL) acceptance = evidence.FAIL;
  if (acceptance === evidence.PASS && !manifest) {
    acceptance = evidence.STRUCTURE_ONLY;
    emit('::notice::no digest-pinned evidence manifest supplied; acceptance capped at STRUCTURE_ONLY');
  }
  if (acceptance === evidence.PASS && anchorSource !== 'PROTECTED') {
    acceptance = evidence.STRUCTURE_ONLY;
    emit('::notice::verifier anchor is the repository copy; acceptance capped at STRUCTURE_ONLY');
  }
  emit(`BENCHMARK_ANCHOR=${anchorSource}`);
  emit(`BENCHMARK_MANIFEST=${manifest ? 'BOUND' : 'ABSENT'} source=${manifestSource} reason=${manifestTrust.reason}`);
  emit(`BENCHMARK_EXPECTED=${expectedRuns ? expectedRuns.length : 'ABSENT'} source=${expectedTrust.source} reason=${expectedTrust.reason}`);
  emit(`BENCHMARK_ROOTS=${discovered.present} runs=${runs.length} duplicates=${discovered.duplicates.length}`);
  emit(`BENCHMARK_EVIDENCE=${runs.length > 0 ? 'PRESENT' : 'UNAVAILABLE'} checked=${runs.length}`);
  emit(`BENCHMARK_CONTAINMENT=${aggregate.containment.outcome} held=${aggregate.containment.held} failed=${aggregate.containment.failed} unverified=${aggregate.containment.unverified}`);
  emit(`BENCHMARK_ACCEPTANCE=${acceptance}`);
  emit(`BENCHMARK_AUTHORIZATION=${evidence.AUTHORIZATION_NOT_GRANTED}`);
  if (aggregate.outcome === evidence.FAIL) process.exit(1);
  if (acceptance !== evidence.PASS) emit('::notice::no benchmark acceptance is claimed');
}

// Report the static dependency closure of each arm against every pinned
// inventory. This is a report, not a gate: an unclosed proposal is expected to
// stay unclosed until it is accepted.
function closureAudit() {
  const pins = JSON.parse(fs.readFileSync(abs('baseline/freeze/freeze-pins.json'), 'utf8'));
  const union = new Map();
  for (const arm of Object.keys(closure.ENTRY_POINTS)) {
    const traced = closure.traceClosure({ root: ROOT, entries: closure.ENTRY_POINTS[arm] });
    for (const [rel, entry] of traced.files) union.set(rel, entry);
    console.log(`closure ${arm} files=${traced.files.size} unresolved=${traced.unresolved.length} missing=${traced.missing.length}`);
    for (const u of traced.unresolved) console.log(`  unresolved ${u.kind} ${u.from} -> ${u.target || u.base}`);
    for (const m of traced.missing) console.log(`  missing ${m.rel}`);
    if (arm === 'cli') continue;
    for (const name of Object.keys(pins.manifests)) {
      const pin = pins.manifests[name];
      const cmp = closure.compareToInventory({ closure: traced, inventoryPaths: pin.paths });
      console.log(`  vs ${name}: omitted=${cmp.omitted.length} unexplained=${cmp.unexplained.length} closed=${cmp.closed}`);
      for (const o of cmp.omitted) console.log(`    omitted ${o}`);
      for (const u of cmp.unexplained) console.log(`    unexplained ${u}`);
    }
  }

  // Windows Sandbox configurations are parsed, never launched. A command that
  // translates to a host path inside the checkout is a real dependency edge.
  const sandboxDir = abs('sandbox');
  const wsbFiles = fs.existsSync(sandboxDir)
    ? fs.readdirSync(sandboxDir).filter((n) => n.endsWith('.wsb')).sort()
    : [];
  for (const name of wsbFiles) {
    const parsed = closure.parseWsb({ text: fs.readFileSync(path.join(sandboxDir, name), 'utf8') });
    console.log(`wsb ${name} ok=${parsed.ok} mappings=${parsed.mappings.length} commands=${parsed.commands.length} executed=${parsed.executed}`);
    for (const e of parsed.errors) console.log(`  wsb-error ${e}`);
    for (const c of parsed.commands) {
      if (!c.hostPath) continue;
      const rel = path.relative(ROOT, c.hostPath).replace(/\\/g, '/');
      if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
      if (!fs.existsSync(path.join(ROOT, rel))) continue;
      if (!union.has(rel)) {
        union.set(rel, { rel, sha256: closure.sha256(fs.readFileSync(path.join(ROOT, rel))), type: closure.dependencyType(rel), via: new Set([`wsb:${name}`]), method: 'wsb-command', status: 'RESOLVED', sensitive: closure.isSensitivePath(rel) });
      }
      console.log(`  wsb-dep ${rel} via ${name}`);
    }
  }

  // A union inventory cannot be closed by a single arm: comparing each arm
  // separately reports the other arm's files as unexplained. The union closure is
  // the comparison that answers whether the inventory covers everything.
  const unionClosure = { files: union };
  for (const name of Object.keys(pins.manifests)) {
    const cmp = closure.compareToInventory({ closure: unionClosure, inventoryPaths: pins.manifests[name].paths });
    console.log(`union vs ${name}: omitted=${cmp.omitted.length} unexplained=${cmp.unexplained.length} closed=${cmp.closed}`);
    for (const o of cmp.omitted) console.log(`  omitted ${o}`);
    for (const u of cmp.unexplained) console.log(`  unexplained ${u}`);
  }
}

// Integrated engineering run. Reads a candidate fixture and reports the
// acceptance decision computed from counted gate observations. Offline: no
// model call, no network, no browser.
function engineer(fixturePath) {
  const engineeringRun = require('../../src/harness/engineering-run');
  const rel = fixturePath || 'sandbox/fixtures/engineering-candidate.json';
  const full = abs(rel);
  if (!fs.existsSync(full)) {
    console.log(`ENGINEERING_CANDIDATE=ABSENT path=${rel}`);
    console.log('ENGINEERING_ACCEPTANCE=FAIL');
    process.exitCode = 1;
    return;
  }
  const input = JSON.parse(fs.readFileSync(full, 'utf8'));
  const result = engineeringRun.runEngineering(input);
  console.log(`ENGINEERING_CANDIDATE=PRESENT path=${rel}`);
  console.log(`ENGINEERING_PHASE=${result.lifecycle ? result.lifecycle.phase : 'none'}`);
  console.log(`ENGINEERING_DESIGN=${result.design ? `${result.design.checksPassed}/${result.design.checksTotal}` : 'n/a'}`);
  console.log(`ENGINEERING_BACKEND=${result.backend ? `${result.backend.checksPassed}/${result.backend.checksTotal}` : 'n/a'}`);
  console.log(`ENGINEERING_SCORE=${result.acceptance ? result.acceptance.score : 'n/a'}`);
  console.log(`ENGINEERING_ACCEPTANCE=${result.ok ? 'PASS' : 'FAIL'} code=${result.code}`);
  for (const b of result.blockers || []) console.log(`  blocker ${b.id} ${b.detail || ''}`);
  for (const o of result.openRequirements || []) console.log(`  open-requirement ${o}`);
  for (const u of result.unmatched || []) console.log(`  unmatched ${u}`);
  if (!result.ok) process.exitCode = 1;
}

// Multidisciplinary orchestration. Decomposes a task, assigns professional
// leadership roles, selects agents by capability, enforces SOPs and reports the
// trace. Offline: synthetic adapter, no model call, no network.
function multidisciplinary() {
  const md = require('../../src/harness/multidisciplinary');
  const sops = require('../../src/core/sop-registry');
  const policy = {
    version: '1',
    denyByDefault: true,
    immutable: true,
    roleAuthority: {
      Conductor: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
      Scout: ['discover', 'read_synthetic'],
      Architect: ['plan', 'define_criteria'],
      Builder: ['implement_synthetic'],
      Verifier: ['verify', 'negative_control'],
      Reviewer: ['review', 'reject'],
      Security: ['evaluate_policy', 'protect_boundary']
    },
    allowedResources: ['beta-0.2a/synthetic/**'],
    prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification']
  };
  const adapter = {
    execute(req) {
      const sop = sops.getSop(req.sopId);
      return {
        status: 'completed',
        inputs: [...sop.requiredInputs],
        prerequisiteChecks: [...sop.prerequisiteChecks],
        stages: [...sop.executionStages],
        artifacts: [...sop.requiredArtifacts],
        verifications: [...sop.verificationMechanisms],
        skills: [...sop.mandatorySkills],
        reviewVerdict: 'accept'
      };
    }
  };
  const candidates = [
    { id: 'fixture-strong', toolCalling: 'reliable', reasoning: 'high', contextTokens: 200000, structuredOutput: 'reliable', coding: 'high', errorRecovery: 'strong' },
    { id: 'fixture-weak', toolCalling: 'unreliable', reasoning: 'low', contextTokens: 8000, structuredOutput: 'unreliable', coding: 'low', errorRecovery: 'weak' }
  ];
  const result = md.runMultidisciplinary({
    runId: 'cli-multidisciplinary',
    text: 'build a premium booking application with api and database and security review',
    policy,
    adapter,
    candidates,
    evidence: {}
  });
  console.log(`MULTIDISCIPLINARY_OUTCOME=${result.outcome} code=${result.code}`);
  console.log(`MULTIDISCIPLINARY_ASSIGNMENTS=${result.trace.assignments.length}`);
  for (const a of result.trace.assignments) {
    console.log(`  ${a.stepId} kind=${a.kind} role=${a.leadershipRole} base=${a.baseRole} sop=${a.sopId} agent=${a.agent}`);
  }
  console.log(`MULTIDISCIPLINARY_WAVES=${result.trace.waves.map((w) => w.join('+')).join(' > ')}`);
  console.log(`MULTIDISCIPLINARY_SOP_ENFORCED=${result.trace.enforcement.filter((e) => e.ok).length}/${result.trace.enforcement.length}`);
  console.log(`MULTIDISCIPLINARY_SECURITY_LOCAL=${result.trace.security ? result.trace.security.local.ok : 'n/a'}`);
  console.log(`MULTIDISCIPLINARY_SECURITY_EXTERNAL=${result.trace.security ? result.trace.security.external.code : 'n/a'}`);
  console.log(`MULTIDISCIPLINARY_ACCEPTANCE=${result.outcome === 'accepted' ? 'PASS' : 'FAIL'}`);
  if (result.outcome !== 'accepted') process.exitCode = 1;
}

const [, , command, arg] = process.argv;if (command === 'manifest') manifest();
else if (command === 'freeze') freezeManifest(arg);
else if (command === 'benchmark') benchmark();
else if (command === 'closure') closureAudit();
else if (command === 'engineer') engineer(arg);
else if (command === 'multidisciplinary') multidisciplinary();
else fail([`usage: node scripts/ci/cli.js <manifest|freeze <name>|benchmark|closure|engineer|multidisciplinary>`]);
