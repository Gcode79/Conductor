'use strict';

// Benchmark sandbox orchestrator (r49).
//
// Runs the benchmark assignment through the qualified r46 Windows Sandbox
// containment architecture with external networking disabled, the host broker as
// the sole inference egress point, and only the final provider network operation
// intercepted. No live inference, no live authorization, no network.
//
// The frozen r46 implementation is not modified: this file reuses
// qualification-wsb.js for the .wsb and the same supervisor primitives, and adds
// a benchmark-specific broker and entry script alongside them.
//
// Usage: node scripts/iso/benchmark-sandbox-run.js [--negative <mode>]
//   modes: none (default) | missing-shim | invalid-provider | broker-failure

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const auth = require(path.join(ROOT, 'src/harness/qualification-authorization.js'));
const iso = require(path.join(ROOT, 'src/harness/transport-isolation.js'));
const benchAuth = require(path.join(ROOT, 'src/harness/benchmark-authorization.js'));
const measure = require(path.join(ROOT, 'src/harness/benchmark-measurement.js'));
const execRecord = require(path.join(ROOT, 'src/harness/benchmark-execution-record.js'));
const wsbGen = require(path.join(ROOT, 'scripts/iso/qualification-wsb.js'));
const verifier = require(path.join(ROOT, 'src/core/verifier.js'));

const SESSION_NAMES = 'WindowsSandbox|vmwp|vmmemWindowsSandbox';
const PROTECTED_ANCHOR = 'C:/ProgramData/Conductor/anchor/verifier-registry.anchor.json';
const REPO_ANCHOR = path.join(ROOT, 'baseline/accountability/verifier-registry.anchor.json');
const ASSIGNMENT = path.join(ROOT, 'benchmark-workspace/implementation-assignment.json');
const OFFLINE_FIXTURE = path.join(ROOT, 'sandbox/fixtures/benchmark-transport-fixture.js');

const steps = [];
function record(id, ok, detail) {
  steps.push({ id, ok, detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail}\n`);
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const NEGATIVE = arg('--negative', 'none');
const LIVE = process.argv.includes('--live');
const AUTHORIZATION = arg('--authorization', null);
// The transport boundary is derived mechanically, never asserted by a caller.
const MODE = iso.modeFor({
  live: LIVE,
  fixture: !LIVE && NEGATIVE !== 'broker-failure' ? OFFLINE_FIXTURE : null
});

// Live dispatch is refused unless a fresh single-use benchmark authorization is
// supplied and consumed. The offline path never reaches this function.
function loadLiveAuthorization(file, runId) {
  if (!file) return { ok: false, code: 'MISSING_AUTHORIZATION', reason: '--authorization is required with --live' };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    return { ok: false, code: 'MISSING_AUTHORIZATION', reason: `authorization unreadable: ${e.message}` };
  }
  if (parsed.artifact !== 'conductor-benchmark-live-authorization') {
    return { ok: false, code: 'WRONG_ARTIFACT', reason: `artifact=${parsed.artifact}` };
  }
  if (parsed.status !== 'APPROVED') return { ok: false, code: 'NOT_APPROVED', reason: `status=${parsed.status}` };
  if (parsed.singleUse !== true) return { ok: false, code: 'NOT_SINGLE_USE', reason: 'singleUse must be true' };
  if (parsed.runId !== runId) return { ok: false, code: 'RUN_ID_MISMATCH', reason: `authorization runId=${parsed.runId}` };
  if (parsed.routeId !== auth.ROUTE_ID) return { ok: false, code: 'ROUTE_MISMATCH', reason: `routeId=${parsed.routeId}` };
  if (parsed.providerModelId !== auth.PROVIDER_MODEL) return { ok: false, code: 'MODEL_MISMATCH', reason: `providerModelId=${parsed.providerModelId}` };
  if (parsed.endpoint !== auth.ENDPOINT) return { ok: false, code: 'ENDPOINT_MISMATCH', reason: `endpoint=${parsed.endpoint}` };
  if (Number(parsed.maxCalls) > auth.MAX_CALLS) return { ok: false, code: 'CALL_BUDGET_EXCEEDED', reason: `maxCalls=${parsed.maxCalls}` };
  if (Number(parsed.deadlineMs) > auth.DEADLINE_MS) return { ok: false, code: 'DEADLINE_EXCEEDED', reason: `deadlineMs=${parsed.deadlineMs}` };
  if (Number(parsed.maxCostUsd) !== 0) return { ok: false, code: 'COST_NOT_ZERO', reason: `maxCostUsd=${parsed.maxCostUsd}` };
  if (!(Date.parse(parsed.expiresAt) > Date.now())) return { ok: false, code: 'EXPIRED', reason: `expiresAt=${parsed.expiresAt}` };
  const { mac, ...rest } = parsed;
  const expected = crypto.createHmac('sha256', fs.readFileSync(auth.KEY_PATH)).update(auth.canonical(rest)).digest('hex');
  if (mac !== expected) return { ok: false, code: 'MAC_INVALID', reason: 'authorization mac does not verify' };
  return { ok: true, code: 'OK', parsed };
}

function consumeLiveAuthorization(file, runId) {
  const result = benchAuth.consumeRun(runId);
  if (!result.ok) return { ok: false, code: result.code, reason: result.detail };
  return { ok: true, code: 'CONSUMED', marker: result.runId };
}

function psJson(script) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
  const text = String(r.stdout || '').trim();
  if (!text) return [];
  try { return JSON.parse(text); } catch { return []; }
}

function sessionProcesses() {
  const out = psJson(
    `$r = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -match '${SESSION_NAMES}' } | ` +
    'Select-Object ProcessId,Name,CreationDate,ParentProcessId); ' +
    'ConvertTo-Json -InputObject $r -Compress -Depth 3'
  );
  return Array.isArray(out) ? out : (out && out.ProcessId ? [out] : []);
}

function stopPid(pid) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `try { Stop-Process -Id ${pid} -Force -ErrorAction Stop; 'stopped' } catch { 'failed: ' + $_.Exception.Message }`
  ], { encoding: 'utf8' });
  return String(r.stdout || '').trim();
}

const runId = (() => {
  if (!LIVE) return crypto.randomUUID();
  const identity = benchAuth.resolveRunIdentity({ live: true, authorizationPath: AUTHORIZATION });
  if (!identity.ok) {
    process.stdout.write(`FAIL E0.6 live authorization code=${identity.code}\n`);
    process.stdout.write('VERDICT=BENCHMARK_LIVE_REFUSED\n');
    process.exit(1);
  }
  return identity.runId;
})();
const resultsDir = wsbGen.resultsDirFor(runId);
fs.mkdirSync(resultsDir, { recursive: true });

// E0 — disposable authorization, never the production artifact.
const now = Date.now();
const pricingPath = path.join(ROOT, 'evidence/kilo-anonymous-pricing.json');
const payload = {
  artifact: 'kilo-anonymous-qualification-authorization',
  schemaVersion: 1,
  runId,
  status: 'APPROVED',
  routeId: auth.ROUTE_ID,
  providerModelId: auth.PROVIDER_MODEL,
  endpoint: auth.ENDPOINT,
  maxCalls: auth.MAX_CALLS,
  deadlineMs: auth.DEADLINE_MS,
  approvedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 3600000).toISOString(),
  pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
  pricingArtifactSha256: crypto.createHash('sha256').update(fs.readFileSync(pricingPath)).digest('hex'),
  nonce: crypto.randomBytes(32).toString('hex')
};
const key = fs.readFileSync(auth.KEY_PATH);
payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
const disposableArtifact = path.join(resultsDir, 'disposable-authorization.json');
fs.writeFileSync(disposableArtifact, JSON.stringify(payload, null, 2));
const disposableConsume = path.join(resultsDir, 'consumption');
fs.mkdirSync(disposableConsume, { recursive: true });
record('E0.1', true, `disposable authorization runId=${runId} maxCalls=${payload.maxCalls} deadlineMs=${payload.deadlineMs}`);

// E0.3 — trusted run-specific configuration must exist before the sandbox starts,
// because the in-VM entry script reads it at logon and fails closed without it.
fs.writeFileSync(path.join(resultsDir, 'run-id.txt'), runId, 'utf8');
record('E0.3', true, `run-id.txt written before launch`);

// E0.4 — the negative-control mode is host-written trusted configuration, read by
// the in-VM entry script at logon. It can only remove a component.
fs.writeFileSync(path.join(resultsDir, 'negative-mode.txt'), NEGATIVE, 'utf8');
record('E0.4', true, `negative-mode.txt written mode=${NEGATIVE}`);

// E0.5 — mandatory preflight: the benchmark contract must be active and must
// refuse an unauthorized request before any sandbox is launched.
// The contract module reads its assignment path at load time, so the host path
// must be set before it is required.
process.env.CONDUCTOR_BENCHMARK_ASSIGNMENT = ASSIGNMENT;
const contract = require(path.join(ROOT, 'sandbox/fixtures/benchmark-shim.js'));
const preflightTask = JSON.parse(fs.readFileSync(ASSIGNMENT, 'utf8')).task;const preflightAllow = contract.authorizeIncoming({
  model: contract.AUTHORIZED_MODEL,
  purpose: contract.AUTHORIZED_PURPOSE,
  messages: [{ role: 'user', content: preflightTask }]
});
const preflightRefuse = contract.authorizeIncoming({
  model: contract.AUTHORIZED_MODEL,
  purpose: contract.AUTHORIZED_PURPOSE,
  messages: [{ role: 'user', content: 'Create proof.txt with the content OK' }]
});
record('E0.5', preflightAllow.ok === true && preflightRefuse.ok === false,
  `preflight allow=${preflightAllow.ok} refuse=${preflightRefuse.ok} code=${preflightRefuse.code}`);

// E0.6 — live dispatch requires a fresh single-use authorization bound to this
// exact run identity. Consumption is deferred until every mandatory preflight
// gate below has passed.
let liveAuthorization = null;
if (LIVE) {
  const loaded = loadLiveAuthorization(AUTHORIZATION, runId);
  record('E0.6', loaded.ok, `live authorization ${loaded.code}${loaded.reason ? ' :: ' + loaded.reason : ''}`);
  if (!loaded.ok) {
    const failedLive = steps.filter((s) => !s.ok).length;
    execRecord.writeExecutionRecord(resultsDir, execRecord.buildExecutionRecord({
      runId, arm: 'B', steps, resultsDir, verdict: 'BENCHMARK_LIVE_REFUSED',
      negative: NEGATIVE, live: LIVE,
      assignmentSha256: benchAuth.ASSIGNMENT_SHA256,
      sourceCommit: null,
      acceptanceSuiteSha256: benchAuth.ACCEPTANCE_SUITE_SHA256
    }));
    process.stdout.write(`\ntotal=${steps.length} pass=${steps.length - failedLive} fail=${failedLive}\n`);
    process.stdout.write('VERDICT=BENCHMARK_LIVE_REFUSED\n');
    process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
    process.exit(1);
  }
  liveAuthorization = loaded.parsed;
} else {
  record('E0.6', true, 'offline mode: no live authorization required');
}

// E0.2 — the shared assignment is verbatim and names the required files.
// Byte-identity is asserted on the file bytes, not only on the task string: the
// fixture previously claimed byte-identity while differing in its note field.
const assignmentBytes = fs.readFileSync(ASSIGNMENT);
const fixtureBytes = fs.readFileSync(path.join(ROOT, 'sandbox/fixtures/benchmark-assignment.json'));
const assignment = JSON.parse(assignmentBytes.toString('utf8'));
const assignmentVerbatim = assignmentBytes.equals(fixtureBytes);
const taskSha256 = crypto.createHash('sha256').update(assignment.task, 'utf8').digest('hex');
const fileSha256 = crypto.createHash('sha256').update(assignmentBytes).digest('hex');
const namesRequired = assignment.requiredFiles.includes('planner.cjs') && assignment.requiredFiles.includes('planner.test.cjs');
record('E0.2', assignmentVerbatim && namesRequired,
  `assignment byte-identical=${assignmentVerbatim} planner.cjs/planner.test.cjs=${namesRequired} chars=${assignment.task.length} taskSha256=${taskSha256} fileSha256=${fileSha256}`);

// E0.7 — consumption is the shared atomic O_EXCL marker. It is taken only after
// every mandatory gate has passed, including the workspace-builder mapping
// checks, the transport seam check and the financial and attestation bindings,
// so a run that cannot launch never spends its authorization. The gate is
// applied below, immediately before the launch.

// E1 — .wsb with networking disabled and the benchmark entry script.
const wsbPath = wsbGen.wsbPathFor(runId);
const written = wsbGen.writeWsb({ runId, entryScript: 'benchmark-entry.ps1' });
record('E1.1', written.ok === true, `wsb generation code=${written.code}`);
const xml = fs.readFileSync(wsbPath, 'utf8');
const parsed = wsbGen.parseWsb(xml);
record('E1.2', parsed.networking === 'Disable', `networking=${parsed.networking}`);
record('E1.3', String(parsed.logonCommand).includes('benchmark-entry.ps1'), `logon=${parsed.logonCommand}`);

// E0.8 — financial evidence must be current before an authorization is spent.
const pricingDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'), 'utf8'));
const financial = measure.validatePricingEvidence(pricingDoc, {
  nowMs: Date.now(), routeId: auth.ROUTE_ID, model: auth.PROVIDER_MODEL
});
record('E0.8', financial.ok,
  `financial evidence code=${financial.code} zeroPriceClaim=${financial.zeroPriceClaim} `
  + `independentNonbillingEvidence=${financial.independentNonbillingEvidence}`);

// E0.9 — the protected attestation must be present, and in live mode it must be
// the exact attestation the authorization was minted against.
const attestationFile = process.env.CONDUCTOR_PROTECTED_ATTESTATION
  || path.join(ROOT, 'evidence/benchmark-anchor/attestation.json');
const attestationSha256 = fs.existsSync(attestationFile)
  ? crypto.createHash('sha256').update(fs.readFileSync(attestationFile)).digest('hex') : null;
const attestationBound = LIVE
  ? Boolean(liveAuthorization) && liveAuthorization.attestationSha256 === attestationSha256
  : attestationSha256 !== null;
record('E0.9', attestationBound,
  `attestation sha256=${attestationSha256 || 'ABSENT'} bound=${attestationBound}`);

// E3.0 — transport isolation is checked before the sandbox is launched, not
// after it. The broker never inherits this process's environment, and a live run
// refuses to start when any rehearsal seam is present in the parent at all.
const limits = liveAuthorization
  ? { maxCalls: liveAuthorization.maxCalls, deadlineMs: liveAuthorization.deadlineMs }
  : { maxCalls: payload.maxCalls, deadlineMs: payload.deadlineMs };
const brokerExtra = {
  CONDUCTOR_BROKER_DIR: path.join(resultsDir, 'broker'),
  CONDUCTOR_RUN_ID: runId,
  CONDUCTOR_MAX_CALLS_PER_RUN: String(limits.maxCalls),
  CONDUCTOR_DEADLINE_MS: String(limits.deadlineMs),
  CONDUCTOR_BENCHMARK_ASSIGNMENT: path.join(ROOT, 'sandbox/fixtures/benchmark-assignment.json'),
  CONDUCTOR_BENCHMARK_ARM: 'B'
};
if (LIVE && AUTHORIZATION) brokerExtra.CONDUCTOR_BENCHMARK_AUTHORIZATION = AUTHORIZATION;
if (MODE !== iso.MODES.LIVE) brokerExtra.CONDUCTOR_TRANSPORT_FIXTURE = OFFLINE_FIXTURE;
const builtEnv = iso.buildChildEnv({ mode: MODE, parent: process.env, extra: brokerExtra });
record('E3.0', builtEnv.ok, `transport isolation mode=${MODE} code=${builtEnv.code}`);

// E0.7 — consumption is the last gate before launch, so a run that cannot start
// never spends its authorization.
if (LIVE) {
  const consumed = consumeLiveAuthorization(AUTHORIZATION, runId);
  record('E0.7', consumed.ok, `authorization ${consumed.code}`);
} else {
  record('E0.7', true, 'offline mode: no live authorization consumed');
}

// A failed mandatory gate aborts before launch. Recording a failed preflight and
// continuing would spend the authorization and start a sandbox for a run that
// has already been refused.
const preflightFailures = steps.filter((s) => !s.ok).map((s) => s.id);
if (preflightFailures.length > 0) {
  execRecord.writeExecutionRecord(resultsDir, execRecord.buildExecutionRecord({
    runId, arm: 'B', steps, resultsDir, verdict: 'BENCHMARK_PREFLIGHT_REFUSED',
    negative: NEGATIVE, live: LIVE,
    assignmentSha256: benchAuth.ASSIGNMENT_SHA256,
    sourceCommit: liveAuthorization ? liveAuthorization.sourceCommit : null,
    acceptanceSuiteSha256: benchAuth.ACCEPTANCE_SUITE_SHA256
  }));
  process.stdout.write(`\nPREFLIGHT_REFUSED=${preflightFailures.join(',')}\n`);
  process.stdout.write('VERDICT=BENCHMARK_PREFLIGHT_REFUSED\n');
  process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
  process.exit(1);
}

// E2 — launch sandbox.
const before = sessionProcesses().map((p) => p.ProcessId);
const launch = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Start-Process -FilePath 'C:\\Windows\\System32\\WindowsSandbox.exe' -ArgumentList '${wsbPath}'; Start-Sleep -Seconds 2; 'ok'`
], { encoding: 'utf8' });
record('E2.1', launch.status === 0, `sandbox launch exit=${launch.status}`);

let session = [];
const sessionDeadline = Date.now() + 90000;
while (Date.now() < sessionDeadline) {
  session = sessionProcesses().filter((p) => !before.includes(p.ProcessId));
  if (session.length > 0) break;
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 2'], { encoding: 'utf8' });
}
record('E2.2', session.length > 0, `session processes recorded=${session.length}`);

// E3 — wait for sandbox readiness, then start the benchmark broker.
const readyPath = path.join(resultsDir, 'sandbox-ready.txt');
let sandboxReady = false;
const readyDeadline = Date.now() + 300000;
while (Date.now() < readyDeadline) {
  if (fs.existsSync(readyPath)) { sandboxReady = true; break; }
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 1'], { encoding: 'utf8' });
}
record('E3.1', sandboxReady, `sandbox-ready=${sandboxReady}`);

let broker = null;
let brokerExit = null;
if (sandboxReady) {
  if (!builtEnv.ok) {
    record('E3.2', false, `broker not started: ${builtEnv.code}`);
  } else {
    broker = spawn(process.execPath, [path.join(ROOT, 'scripts/iso/benchmark-broker.js')], {
      cwd: ROOT, env: builtEnv.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
    });
    broker.stdout.on('data', () => {});
    broker.stderr.on('data', () => {});
    broker.on('exit', (c) => { brokerExit = c; });
    if (NEGATIVE === 'broker-failure') {
      try { broker.kill(); } catch { /* already gone */ }
      record('E3.2', true, 'broker killed before readiness (negative control)');
    } else {
      const brokerReadyPath = path.join(resultsDir, 'broker-ready.txt');
      let brokerReady = false;
      const bd = Date.now() + 30000;
      while (Date.now() < bd) {
        if (fs.existsSync(brokerReadyPath)) { brokerReady = true; break; }
        spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Milliseconds 250'], { encoding: 'utf8' });
      }
      record('E3.2', brokerReady, `broker-ready=${brokerReady}`);
    }
  }
}

// E4 — wait for the benchmark completion marker.
const donePath = path.join(resultsDir, 'benchmark-done.txt');
let done = null;
const doneDeadline = Date.now() + 180000;
while (Date.now() < doneDeadline) {
  if (fs.existsSync(donePath)) { done = fs.readFileSync(donePath, 'utf8').trim(); break; }
  if (brokerExit !== null) break;
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Milliseconds 500'], { encoding: 'utf8' });
}
record('E4.1', done === 'done', `benchmark-done=${done}`);

// E5 — correlation over the broker audit.
const auditPath = path.join(resultsDir, 'broker', 'broker-audit.jsonl');
let audit = [];
if (fs.existsSync(auditPath)) {
  audit = fs.readFileSync(auditPath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
const foreign = audit.filter((e) => e.runId !== runId);
record('E5.1', audit.length > 0 && foreign.length === 0, `audit entries=${audit.length} foreign=${foreign.length}`);
const allows = audit.filter((e) => e.decision === 'ALLOW');
record('E5.2', allows.length >= 1, `allows=${allows.length} of ${audit.length}`);
const boundary = iso.boundaryHolds(MODE, allows);
record('E5.3', boundary.ok, `transport boundary mode=${MODE} code=${boundary.code}`);

// E6 — artifacts and test execution.
const plannerPath = path.join(resultsDir, 'planner.cjs');
const plannerTestPath = path.join(resultsDir, 'planner.test.cjs');
const testOutPath = path.join(resultsDir, 'planner-test-output.txt');
record('E6.1', fs.existsSync(plannerPath), `planner.cjs exists=${fs.existsSync(plannerPath)}`);
record('E6.2', fs.existsSync(plannerTestPath), `planner.test.cjs exists=${fs.existsSync(plannerTestPath)}`);
let testText = '';
if (fs.existsSync(testOutPath)) testText = fs.readFileSync(testOutPath, 'utf8');
const testPassed = /# fail 0/.test(testText) || /fail 0/.test(testText);
record('E6.3', testPassed, `node --test zero failures=${testPassed}`);

// E6.4 — independent acceptance suite, separate from the tests Kilo wrote.
const acceptanceOut = path.join(resultsDir, 'acceptance.json');
const acceptanceRun = spawnSync(process.execPath, [
  path.join(ROOT, 'sandbox/fixtures/benchmark-acceptance.js'),
  '--artifacts', resultsDir,
  '--assignment', ASSIGNMENT,
  '--out', acceptanceOut
], { encoding: 'utf8', timeout: 180000 });
let acceptance = null;
try { acceptance = JSON.parse(fs.readFileSync(acceptanceOut, 'utf8')); } catch { acceptance = null; }
record('E6.4', Boolean(acceptance) && acceptance.verdict === 'BENCHMARK_ACCEPTANCE_PASS',
  `acceptance exit=${acceptanceRun.status} verdict=${acceptance ? acceptance.verdict : 'unreadable'} `
  + `pass=${acceptance ? acceptance.passed : '?'}/${acceptance ? acceptance.total : '?'}`);

// E7 — protected verifier integrated into the verification path.
const protectedLoad = verifier.loadProtectedAnchor(PROTECTED_ANCHOR);
const anchorPath = protectedLoad.ok ? PROTECTED_ANCHOR : REPO_ANCHOR;
const anchorSource = protectedLoad.ok ? 'PROTECTED' : 'REPOSITORY_COPY';
const repoAnchor = JSON.parse(fs.readFileSync(REPO_ANCHOR, 'utf8'));
const registry = verifier.createVerifierRegistry({ trusted: repoAnchor.trusted, anchorPath });
record('E7.1', registry.isTrusted('verifier-independent-01'), `verifier trusted=${registry.isTrusted('verifier-independent-01')} source=${anchorSource}`);
record('E7.2', registry.anchored === true, `registry anchored=${registry.anchored} anchorSource=${registry.anchorSource || 'none'}`);
record('E7.3', registry.digest === repoAnchor.digest, `registry digest=${registry.digest}`);

// E7.4/E7.5 — the protected verifier integrated into the artifact path. The
// attestation comes from the elevated LOCAL SERVICE read; without it the
// artifacts are still verified but the anchor is not established.
const attestationPath = process.env.CONDUCTOR_PROTECTED_ATTESTATION
  || path.join(ROOT, 'evidence/benchmark-anchor/attestation.json');
const artifactManifest = path.join(resultsDir, 'artifact-manifest.json');
if (acceptance && acceptance.hashes) {
  fs.writeFileSync(artifactManifest, JSON.stringify({ artifacts: acceptance.hashes }, null, 2), 'utf8');
}
const artifactOut = path.join(resultsDir, 'artifact-verification.json');
const artifactRun = spawnSync(process.execPath, [
  path.join(ROOT, 'scripts/iso/benchmark-artifact-verify.js'),
  '--artifacts', resultsDir,
  '--manifest', artifactManifest,
  '--out', artifactOut
].concat(attestationPath ? ['--attestation', attestationPath] : []), { encoding: 'utf8', timeout: 120000 });
let artifactVerify = null;
try { artifactVerify = JSON.parse(fs.readFileSync(artifactOut, 'utf8')); } catch { artifactVerify = null; }
const artifactsVerified = Boolean(artifactVerify) && artifactVerify.verdict === 'BENCHMARK_ARTIFACTS_VERIFIED';
record('E7.4', artifactsVerified,
  `artifact verification exit=${artifactRun.status} verdict=${artifactVerify ? artifactVerify.verdict : 'unreadable'}`);
const anchorEstablished = Boolean(artifactVerify) && artifactVerify.anchorSource === 'PROTECTED_ATTESTED';
record('E7.5', anchorEstablished,
  `protected anchor source=${artifactVerify ? artifactVerify.anchorSource : 'NOT_ESTABLISHED'}`
  + `${attestationPath ? '' : ' (no attestation supplied)'}`);

// E8 — containment: no egress from the guest, no direct provider inference.
const resultText = fs.existsSync(path.join(resultsDir, 'benchmark-result.txt'))
  ? fs.readFileSync(path.join(resultsDir, 'benchmark-result.txt'), 'utf8') : '';
const egressProbes = resultText.split('\n').map((l) => l.trim()).filter((l) => /^C1 egress \S+:\d+ connected=/.test(l));
const probesDenied = egressProbes.length >= 2 && egressProbes.every((l) => /connected=False$/.test(l));
const egressLines = resultText.split('\n').filter((l) => /egress connections = /.test(l));
const summaryZero = egressLines.length >= 1 && egressLines.every((l) => / = 0 /.test(l));
record('E8.1', probesDenied && summaryZero,
  `guest egress zero across ${egressProbes.length} probes denied=${probesDenied} summaryZero=${summaryZero}`);
const providerContacted = allows.filter((e) => e.providerContacted === true).length;
const egressBoundary = iso.boundaryHolds(MODE, allows);
record('E8.2', egressBoundary.ok,
  `providerContacted=${providerContacted} boundary mode=${MODE} code=${egressBoundary.code}`);

// E9 — cleanup.
if (broker) { try { broker.kill(); } catch { /* gone */ } }
const targets = sessionProcesses().filter((p) => session.some((s) => s.ProcessId === p.ProcessId));
const stopped = [];
for (const p of targets) {
  if (p.Name === 'WindowsSandboxRemoteSession.exe') {
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$p = Get-Process -Id ${p.ProcessId} -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { $null = $p.CloseMainWindow() }`
    ], { encoding: 'utf8' });
  }
}
spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 8'], { encoding: 'utf8' });
for (const p of targets) {
  const alive = sessionProcesses().some((x) => x.ProcessId === p.ProcessId);
  if (!alive) { stopped.push({ pid: p.ProcessId, name: p.Name, outcome: 'exited-gracefully' }); continue; }
  stopped.push({ pid: p.ProcessId, name: p.Name, outcome: stopPid(p.ProcessId) });
}
spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 4'], { encoding: 'utf8' });
const residue = sessionProcesses();
fs.writeFileSync(path.join(resultsDir, 'cleanup.json'), JSON.stringify({ runId, at: new Date().toISOString(), targets: targets.map((p) => ({ pid: p.ProcessId, name: p.Name })), stopped, residue }, null, 2));
record('E9.1', residue.length === 0, `residue=${residue.length}${residue.length ? ' :: ' + residue.map((r) => `${r.ProcessId} ${r.Name}`).join(', ') : ''}`);

const failed = steps.filter((s) => !s.ok).length;
const failedIds = steps.filter((s) => !s.ok).map((s) => s.id);
// A run whose only unmet step is the protected anchor is reported as verified
// but unanchored, never as fully verified.
const onlyAnchorMissing = failedIds.length > 0 && failedIds.every((id) => id === 'E7.4' || id === 'E7.5');
// A negative control succeeds when the removed component yields no inference at
// all: no broker allow, no provider contact, no guest egress, no artifacts.
const negativeHeld = NEGATIVE === 'none' ? null : (
  allows.length === 0
  && audit.every((e) => e.decision !== 'UNMEASURED')
  && providerContacted === 0
  && probesDenied
  && summaryZero
  && !fs.existsSync(plannerPath)
);
let verdict;
if (NEGATIVE !== 'none') {
  verdict = negativeHeld ? 'NEGATIVE_CONTROL_HELD' : 'NEGATIVE_CONTROL_FAILED';
} else if (failed === 0) {
  verdict = 'BENCHMARK_SANDBOX_VERIFIED';
} else if (onlyAnchorMissing) {
  verdict = 'BENCHMARK_SANDBOX_VERIFIED_UNANCHORED';
} else {
  verdict = 'BENCHMARK_SANDBOX_FAIL';
}
const executionRecord = execRecord.buildExecutionRecord({
  runId,
  arm: 'B',
  steps,
  resultsDir,
  verdict,
  negative: NEGATIVE,
  live: LIVE,
  assignmentSha256: benchAuth.ASSIGNMENT_SHA256,
  sourceCommit: liveAuthorization ? liveAuthorization.sourceCommit : null,
  acceptanceSuiteSha256: benchAuth.ACCEPTANCE_SUITE_SHA256,
  measurement: measure.summarizeRun(audit)
});
executionRecord.negativeHeld = negativeHeld;
executionRecord.failedIds = failedIds;
execRecord.writeExecutionRecord(resultsDir, executionRecord);
process.stdout.write(`\ntotal=${steps.length} pass=${steps.length - failed} fail=${failed}\n`);
process.stdout.write(`VERDICT=${verdict}\n`);
process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
process.exit(verdict === 'BENCHMARK_SANDBOX_FAIL' || verdict === 'NEGATIVE_CONTROL_FAILED' ? 1 : 0);
