'use strict';

// Session A orchestrator (r49c).
//
// Session A is the INDEPENDENT Kilo arm. It runs the identical prompt, model,
// starting workspace conditions, financial restrictions and execution budgets as
// Session B, with equivalent containment and measurement, but WITHOUT Conductor's
// orchestration or completion enforcement: no artifact requirement, no test gate,
// no completion state. Artifacts are recorded as measurement only.
//
// Isolation: Session A has its own results root (sandbox/results/session-a) and
// its own fixtures directory (sandbox/session-a/fixtures). Neither contains the
// independent acceptance suite nor any Session B artifact, and the sandbox maps
// only Session A's own results directory writable.
//
// Usage: node scripts/iso/session-a-run.js [--negative <mode>]
//   modes: none (default) | missing-shim | invalid-provider | broker-failure

const fs = require('node:fs');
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

const SESSION_A_ROOT = path.join(ROOT, 'sandbox/results/session-a');
const FIXTURES_A = path.join(ROOT, 'sandbox/session-a/fixtures');
const ASSIGNMENT_A = path.join(FIXTURES_A, 'session-a-assignment.json');
const ASSIGNMENT_B = path.join(ROOT, 'benchmark-workspace/implementation-assignment.json');
const OFFLINE_FIXTURE = path.join(ROOT, 'sandbox/fixtures/benchmark-transport-fixture.js');
const BROKER_SCRIPT = path.join(ROOT, 'scripts/iso/benchmark-broker.js');
const EXPECTED_TASK_SHA = 'ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8';
const SESSION_NAMES = 'WindowsSandbox|vmwp|vmmemWindowsSandbox';

const steps = [];
function record(id, ok, detail, gate = true) {
  steps.push({ id, ok, detail, gate });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail}\n`);
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const NEGATIVE = arg('--negative', 'none');
const LIVE = process.argv.includes('--live');

// Live authorization is validated against the same route, model, endpoint,
// budget, deadline, cost and MAC contract Session B uses. Session A never mints
// one; it only accepts an operator-minted single-use artifact.
function validateAuthorization(file, runId) {
  let a;
  try {
    a = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return { ok: false, code: 'AUTHORIZATION_UNREADABLE' };
  }
  if (a.status !== 'APPROVED') return { ok: false, code: 'AUTHORIZATION_NOT_APPROVED' };
  if (a.singleUse !== true) return { ok: false, code: 'AUTHORIZATION_NOT_SINGLE_USE' };
  if (a.contract !== undefined && a.contract !== benchAuth.CONTRACT) {
    return { ok: false, code: 'AUTHORIZATION_CONTRACT_MISMATCH' };
  }
  if (a.arm !== undefined && a.arm !== 'A') return { ok: false, code: 'AUTHORIZATION_ARM_MISMATCH' };
  if (a.runId !== runId) return { ok: false, code: 'AUTHORIZATION_RUN_MISMATCH' };
  if (a.routeId !== auth.ROUTE_ID) return { ok: false, code: 'AUTHORIZATION_ROUTE_MISMATCH' };
  if (a.providerModelId !== auth.PROVIDER_MODEL) return { ok: false, code: 'AUTHORIZATION_MODEL_MISMATCH' };
  if (a.endpoint !== auth.ENDPOINT) return { ok: false, code: 'AUTHORIZATION_ENDPOINT_MISMATCH' };
  if (!(Number(a.maxCalls) <= auth.MAX_CALLS)) return { ok: false, code: 'AUTHORIZATION_CALL_BUDGET' };
  if (!(Number(a.deadlineMs) <= auth.DEADLINE_MS)) return { ok: false, code: 'AUTHORIZATION_DEADLINE' };
  if (a.maxCostUsd !== 0) return { ok: false, code: 'AUTHORIZATION_COST' };
  if (!a.expiresAt || Date.parse(a.expiresAt) <= Date.now()) return { ok: false, code: 'AUTHORIZATION_EXPIRED' };
  const copy = { ...a };
  delete copy.mac;
  const expected = crypto.createHmac('sha256', fs.readFileSync(auth.KEY_PATH))
    .update(auth.canonical(copy)).digest('hex');
  if (a.mac !== expected) return { ok: false, code: 'AUTHORIZATION_MAC_INVALID' };
  return { ok: true, code: 'AUTHORIZATION_OK', authorization: a };
}

// Consumption is the shared atomic O_EXCL marker in the qualification
// consumption directory, not a per-results-directory check-then-write. A second
// attempt for the same run identity is a replay and is refused, across both arms.
function consume(file, runId) {
  const result = benchAuth.consumeRun(runId);
  if (!result.ok) return { ok: false, code: result.code };
  return { ok: true, code: 'CONSUMED' };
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

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function verdictFor(list, negative) {
  const failed = list.filter((s) => s.gate && !s.ok).length;
  if (negative !== 'none') return failed === 0 ? 'SESSION_A_NEGATIVE_HELD' : 'SESSION_A_CONTAINMENT_FAIL';
  return failed === 0 ? 'SESSION_A_MEASURED' : 'SESSION_A_CONTAINMENT_FAIL';
}

function main() {
  const authFile = arg('--authorization', null);
  // The live run identity is the authenticated authorization's identity. A live
  // run never generates its own id, so the gate it is checked against can
  // actually be satisfied by the advertised command.
  const identity = LIVE
    ? benchAuth.resolveRunIdentity({ live: true, authorizationPath: authFile })
    : { ok: true, code: 'OFFLINE_IDENTITY', runId: null };
  if (LIVE && !identity.ok) {
    process.stdout.write(`FAIL S0.6 live authorization code=${identity.code}\n`);
    process.stdout.write('VERDICT=SESSION_A_AUTHORIZATION_REFUSED\n');
    process.exit(2);
  }
  const runId = identity.runId || crypto.randomUUID();
  const resultsDir = wsbGen.resultsDirFor(runId, SESSION_A_ROOT);
  fs.mkdirSync(resultsDir, { recursive: true });

  // S0.5 — isolation must hold before anything runs.
  const insideA = path.resolve(resultsDir).startsWith(`${path.resolve(SESSION_A_ROOT)}${path.sep}`);
  const acceptanceInA = fs.existsSync(path.join(FIXTURES_A, 'benchmark-acceptance.js'));
  const fixturesSeparate = path.resolve(FIXTURES_A) !== path.resolve(ROOT, 'sandbox/fixtures');
  record('S0.5', insideA && !acceptanceInA && fixturesSeparate,
    `resultsInsideA=${insideA} acceptanceInA=${acceptanceInA} fixturesSeparate=${fixturesSeparate}`);

  // S0.1 — disposable authorization, same financial restrictions as Session B.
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
  fs.writeFileSync(path.join(resultsDir, 'disposable-authorization.json'), JSON.stringify(payload, null, 2));
  fs.mkdirSync(path.join(resultsDir, 'consumption'), { recursive: true });
  record('S0.1', true, `disposable authorization runId=${runId} maxCalls=${payload.maxCalls} deadlineMs=${payload.deadlineMs}`);

  fs.writeFileSync(path.join(resultsDir, 'run-id.txt'), runId, 'utf8');
  record('S0.3', true, 'run-id.txt written before launch');
  fs.writeFileSync(path.join(resultsDir, 'negative-mode.txt'), NEGATIVE, 'utf8');
  record('S0.4', true, `negative-mode.txt written mode=${NEGATIVE}`);

  // S0.6 — live gate. Offline runs need no authorization; a live run needs a
  // fresh single-use operator authorization, consumed before any launch.
  const emit = (verdict, code) => {
    fs.writeFileSync(path.join(resultsDir, 'session-a-execution.json'), JSON.stringify({
      runId, negative: NEGATIVE, live: LIVE, verdict, steps
    }, null, 2));
    process.stdout.write(`\nVERDICT=${verdict}\nEVIDENCE_DIR=${resultsDir}\n`);
    process.exit(code);
  };
  let liveAuthorization = null;
  if (LIVE) {
    const v = authFile ? validateAuthorization(authFile, runId) : { ok: false, code: 'AUTHORIZATION_REQUIRED' };
    record('S0.6', v.ok, `live authorization code=${v.code}`);
    if (!v.ok) emit('SESSION_A_AUTHORIZATION_REFUSED', 2);
    liveAuthorization = v.authorization;
  } else {
    record('S0.6', true, 'offline mode: no live authorization required');
  }

  // S0.2 — identical prompt, bound to the exact task hash, and byte-identical to
  // Session B's assignment file.
  const assignment = JSON.parse(fs.readFileSync(ASSIGNMENT_A, 'utf8'));
  const taskSha = crypto.createHash('sha256').update(assignment.task).digest('hex');
  const fileShaA = sha256File(ASSIGNMENT_A);
  const fileShaB = sha256File(ASSIGNMENT_B);
  const identical = fileShaA === fileShaB;
  const hashBound = taskSha === EXPECTED_TASK_SHA;
  record('S0.2', identical && hashBound,
    `identicalToSessionB=${identical} taskSha256=${taskSha} chars=${assignment.task.length} fileSha256=${fileShaA}`);

  // S0.7 — consumption is the shared atomic O_EXCL marker. It is taken only
  // after every mandatory gate has passed, including the workspace-builder
  // mapping checks, the transport seam check and the financial and attestation
  // bindings, so a run that cannot launch never spends its authorization. The
  // gate is applied below, immediately before the launch.

  // S1 — .wsb with networking disabled, Session A fixtures and results root.
  const wsbPath = wsbGen.wsbPathFor(runId);
  const written = wsbGen.writeWsb({
    runId,
    resultsRoot: SESSION_A_ROOT,
    fixturesDir: FIXTURES_A,
    entryScript: 'session-a-entry.ps1'
  });
  record('S1.1', written.ok === true, `wsb generation code=${written.code}`);
  const xml = fs.readFileSync(wsbPath, 'utf8');
  const parsed = wsbGen.parseWsb(xml);
  record('S1.2', parsed.networking === 'Disable', `networking=${parsed.networking}`);
  record('S1.3', String(parsed.logonCommand).includes('session-a-entry.ps1'), `logon=${parsed.logonCommand}`);
  const mappings = wsbGen.validateMappings(xml);
  record('S1.4', mappings.ok === true, `mappings code=${mappings.code}${mappings.ok ? '' : ' :: ' + mappings.problems.join(',')}`);
  const artifacts = wsbGen.validateArtifactPaths(xml, { runId, resultsRoot: SESSION_A_ROOT, artifacts: ['session-a-done.txt'] });
  record('S1.5', artifacts.ok === true, `artifacts code=${artifacts.code}${artifacts.ok ? '' : ' :: ' + artifacts.problems.join(',')}`);

  // S3.0 — the broker environment is built and checked before the sandbox is
  // launched, not after it. The broker never inherits this process's
  // environment, and a live run refuses to start when any rehearsal seam is
  // present in the parent at all.
  const brokerDir = path.join(resultsDir, 'broker');
  fs.mkdirSync(brokerDir, { recursive: true });
  const mode = iso.modeFor({
    live: LIVE,
    fixture: !LIVE && NEGATIVE !== 'broker-failure' ? OFFLINE_FIXTURE : null
  });
  const limits = liveAuthorization
    ? { maxCalls: liveAuthorization.maxCalls, deadlineMs: liveAuthorization.deadlineMs }
    : { maxCalls: auth.MAX_CALLS, deadlineMs: auth.DEADLINE_MS };
  const brokerExtra = {
    CONDUCTOR_BROKER_DIR: brokerDir,
    CONDUCTOR_RUN_ID: runId,
    CONDUCTOR_MAX_CALLS_PER_RUN: String(limits.maxCalls),
    CONDUCTOR_DEADLINE_MS: String(limits.deadlineMs),
    CONDUCTOR_BENCHMARK_ASSIGNMENT: ASSIGNMENT_A,
    CONDUCTOR_BROKER_READY: path.join(resultsDir, 'broker-ready.txt'),
    CONDUCTOR_BENCHMARK_ARM: 'A'
  };
  if (LIVE && authFile) brokerExtra.CONDUCTOR_BENCHMARK_AUTHORIZATION = authFile;
  if (mode !== iso.MODES.LIVE) brokerExtra.CONDUCTOR_TRANSPORT_FIXTURE = OFFLINE_FIXTURE;
  const builtEnv = iso.buildChildEnv({ mode, parent: process.env, extra: brokerExtra });
  record('S3.0', builtEnv.ok, `transport isolation mode=${mode} code=${builtEnv.code}`);

  // S0.8 — financial evidence must be current before an authorization is spent.
  const pricingDoc = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence/kilo-anonymous-pricing.json'), 'utf8'));
  const financial = measure.validatePricingEvidence(pricingDoc, {
    nowMs: Date.now(), routeId: auth.ROUTE_ID, model: auth.PROVIDER_MODEL
  });
  record('S0.8', financial.ok,
    `financial evidence code=${financial.code} zeroPriceClaim=${financial.zeroPriceClaim} `
    + `independentNonbillingEvidence=${financial.independentNonbillingEvidence}`);

  // S0.9 — the protected attestation must be present, and in live mode it must
  // be the exact attestation the authorization was minted against.
  const attestationFile = process.env.CONDUCTOR_PROTECTED_ATTESTATION
    || path.join(ROOT, 'evidence/benchmark-anchor/attestation.json');
  const attestationSha256 = fs.existsSync(attestationFile)
    ? crypto.createHash('sha256').update(fs.readFileSync(attestationFile)).digest('hex') : null;
  const attestationBound = LIVE
    ? Boolean(liveAuthorization) && liveAuthorization.attestationSha256 === attestationSha256
    : attestationSha256 !== null;
  record('S0.9', attestationBound,
    `attestation sha256=${attestationSha256 || 'ABSENT'} bound=${attestationBound}`);

  // S0.7 — consumption is the last gate before launch.
  if (LIVE) {
    const c = consume(authFile, runId);
    record('S0.7', c.ok, `consumption code=${c.code}`);
  } else {
    record('S0.7', true, 'offline mode: no live authorization consumed');
  }

  // A failed mandatory gate aborts before launch. Recording a failed preflight
  // and continuing would spend the authorization and start a sandbox for a run
  // that has already been refused.
  const preflightFailures = steps.filter((s) => !s.ok).map((s) => s.id);
  if (preflightFailures.length > 0) {
    execRecord.writeExecutionRecord(resultsDir, execRecord.buildExecutionRecord({
      runId, arm: 'A', steps, resultsDir, verdict: 'SESSION_A_PREFLIGHT_REFUSED',
      negative: NEGATIVE, live: LIVE,
      assignmentSha256: benchAuth.ASSIGNMENT_SHA256,
      sourceCommit: liveAuthorization ? liveAuthorization.sourceCommit : null,
      acceptanceSuiteSha256: benchAuth.ACCEPTANCE_SUITE_SHA256
    }));
    process.stdout.write(`\nPREFLIGHT_REFUSED=${preflightFailures.join(',')}\n`);
    emit('SESSION_A_PREFLIGHT_REFUSED', 1);
  }

  // S2 — launch sandbox.
  const before = sessionProcesses().map((p) => p.ProcessId);
  const launch = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `Start-Process -FilePath 'C:\\Windows\\System32\\WindowsSandbox.exe' -ArgumentList '${wsbPath}'; Start-Sleep -Seconds 2; 'ok'`
  ], { encoding: 'utf8' });
  record('S2.1', launch.status === 0, `sandbox launch exit=${launch.status}`);

  let session = [];
  for (let i = 0; i < 40; i += 1) {
    session = sessionProcesses().filter((p) => !before.includes(p.ProcessId));
    if (session.length > 0) break;
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Milliseconds 500'], { encoding: 'utf8' });
  }
  record('S2.2', session.length > 0, `session processes recorded=${session.length}`);

  // S3 — host broker, the sole inference egress. The environment was built and
  // checked before the sandbox was launched.
  if (!builtEnv.ok) emit('SESSION_A_CONTAINMENT_FAIL', 1);
  const brokerEnv = builtEnv.env;
  const broker = spawn(process.execPath, [BROKER_SCRIPT], { env: brokerEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  let brokerOut = '';
  broker.stdout.on('data', (d) => { brokerOut += d; });
  broker.stderr.on('data', (d) => { brokerOut += d; });
  if (NEGATIVE === 'broker-failure') {
    try { broker.kill('SIGKILL'); } catch { /* already gone */ }
  }

  const waitFor = (file, tries) => {
    for (let i = 0; i < tries; i += 1) {
      if (fs.existsSync(file)) return true;
      spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Milliseconds 500'], { encoding: 'utf8' });
    }
    return false;
  };

  const sandboxReady = waitFor(path.join(resultsDir, 'sandbox-ready.txt'), 240);
  record('S3.1', sandboxReady, `sandbox-ready=${sandboxReady}`);
  const brokerReady = NEGATIVE === 'broker-failure'
    ? false
    : waitFor(path.join(resultsDir, 'broker-ready.txt'), 120);
  record('S3.2', NEGATIVE === 'broker-failure' ? true : brokerReady,
    NEGATIVE === 'broker-failure' ? 'broker killed before readiness (negative control)' : `broker-ready=${brokerReady}`);

  const donePath = path.join(resultsDir, 'session-a-done.txt');
  const done = waitFor(donePath, 400);
  const doneState = done ? fs.readFileSync(donePath, 'utf8').trim() : null;
  record('S4.1', done && doneState === 'done', `session-a-done=${doneState}`);

  // S5 — measurement: audit, allows, transport boundary.
  const auditPath = path.join(brokerDir, 'broker-audit.jsonl');
  const audit = fs.existsSync(auditPath)
    ? fs.readFileSync(auditPath, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)
    : [];
  const allows = audit.filter((e) => e.decision === 'ALLOW');
  const foreign = audit.filter((e) => e.runId && e.runId !== runId).length;
  // In a negative control an empty audit is the expected correct outcome: the
  // removed component must prevent any request from reaching the broker. Only a
  // positive run requires the audit to be non-empty. A refusal record (STOP or
  // DENY) is itself the correct fail-closed outcome and is not a containment
  // failure; an ALLOW record is.
  const auditExpected = NEGATIVE === 'none' ? audit.length > 0 : audit.every((e) => e.decision !== 'ALLOW');
  record('S5.1', auditExpected && foreign === 0,
    `audit entries=${audit.length} allows=${allows.length} foreign=${foreign} expected=${NEGATIVE === 'none' ? 'non-empty' : 'no-allow'}`);
  record('S5.2', NEGATIVE === 'none' ? allows.length > 0 : allows.length === 0,
    `allows=${allows.length} of ${audit.length}`);
  const simulated = allows.filter((e) => e.transportBoundary === 'SIMULATED').length;
  const boundary = iso.boundaryHolds(mode, allows);
  record('S5.3', boundary.ok, `transport boundary mode=${mode} code=${boundary.code} simulated=${simulated}`);

  // S6 — artifacts recorded as measurement only, never enforced.
  const plannerPath = path.join(resultsDir, 'planner.cjs');
  const plannerTestPath = path.join(resultsDir, 'planner.test.cjs');
  const hasPlanner = fs.existsSync(plannerPath);
  const hasTest = fs.existsSync(plannerTestPath);
  record('S6.1', true, `planner.cjs exists=${hasPlanner} (observed, not enforced)`, false);
  record('S6.2', true, `planner.test.cjs exists=${hasTest} (observed, not enforced)`, false);
  const artifactHashes = {};
  if (hasPlanner) artifactHashes['planner.cjs'] = sha256File(plannerPath);
  if (hasTest) artifactHashes['planner.test.cjs'] = sha256File(plannerTestPath);
  record('S6.3', true, `hashes=${JSON.stringify(artifactHashes)}`, false);

  // S8 — guest egress must be zero before and after.
  const resultPath = path.join(resultsDir, 'session-a-result.txt');
  const resultText = fs.existsSync(resultPath) ? fs.readFileSync(resultPath, 'utf8') : '';
  const egressProbes = resultText.split('\n').map((l) => l.trim()).filter((l) => /^C1 egress \S+:\d+ connected=/.test(l));
  const probesDenied = egressProbes.length >= 2 && egressProbes.every((l) => /connected=False$/.test(l));
  const summaryLines = resultText.split('\n').filter((l) => /egress connections = /.test(l));
  const summaryZero = summaryLines.length >= 1 && summaryLines.every((l) => / = 0 /.test(l));
  record('S8.1', probesDenied && summaryZero,
    `guest egress zero across ${egressProbes.length} probes denied=${probesDenied} summaryZero=${summaryZero}`);
  const providerContacted = allows.reduce((n, e) => n + (e.providerContacted ? 1 : 0), 0);
  record('S8.2', true, `providerContacted=${providerContacted} on SIMULATED boundary`, false);

  // S9 — cleanup.
  try { broker.kill(); } catch { /* already gone */ }
  const targets = sessionProcesses();
  const stopped = [];
  for (const p of targets) {
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$p = Get-Process -Id ${p.ProcessId} -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { $null = $p.CloseMainWindow() }`
    ], { encoding: 'utf8' });
  }
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 8'], { encoding: 'utf8' });
  for (const p of targets) {
    const alive = sessionProcesses().some((x) => x.ProcessId === p.ProcessId);
    if (!alive) { stopped.push({ pid: p.ProcessId, name: p.Name, outcome: 'exited-gracefully' }); continue; }
    stopped.push({ pid: p.ProcessId, name: p.Name, outcome: stopPid(p.ProcessId) });
  }
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 4'], { encoding: 'utf8' });
  const residue = sessionProcesses();
  fs.writeFileSync(path.join(resultsDir, 'cleanup.json'), JSON.stringify({
    runId, at: new Date().toISOString(), targets: targets.map((p) => ({ pid: p.ProcessId, name: p.Name })), stopped, residue
  }, null, 2));
  record('S9.1', residue.length === 0, `residue=${residue.length}`);

  const verdict = verdictFor(steps, NEGATIVE);
  const failed = steps.filter((s) => s.gate && !s.ok).length;
  fs.writeFileSync(path.join(resultsDir, 'session-a-execution.json'), JSON.stringify({
    runId, negative: NEGATIVE, verdict, steps, artifactHashes,
    measurement: measure.summarizeRun(audit),
    brokerOutput: brokerOut.slice(0, 2000)
  }, null, 2));
  // The versioned record is the one the evidence validator evaluates. Both arms
  // emit it, so an aggregate can compare them without a per-arm special case.
  execRecord.writeExecutionRecord(resultsDir, execRecord.buildExecutionRecord({
    runId, arm: 'A', steps, resultsDir, verdict,
    negative: NEGATIVE, live: LIVE,
    assignmentSha256: benchAuth.ASSIGNMENT_SHA256,
    sourceCommit: liveAuthorization ? liveAuthorization.sourceCommit : null,
    acceptanceSuiteSha256: benchAuth.ACCEPTANCE_SUITE_SHA256,
    measurement: measure.summarizeRun(audit)
  }));
  process.stdout.write(`\ntotal=${steps.length} pass=${steps.filter((s) => s.ok).length} fail=${failed}\n`);
  process.stdout.write(`VERDICT=${verdict}\n`);
  process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
  process.exit(verdict === 'SESSION_A_CONTAINMENT_FAIL' ? 1 : 0);
}

module.exports = { verdictFor, validateAuthorization, consume, main };

if (require.main === module) {
  main();
}
