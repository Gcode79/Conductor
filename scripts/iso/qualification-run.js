'use strict';

// Supervisor for one authorized anonymous qualification run.
//
// Responsibilities, in the order they must happen:
//   1. consume the operator authorization exactly once (single use, replay refused)
//   2. allocate a fresh results directory named after the authorized run id and
//      refuse to proceed if it already holds proof files, completion markers or
//      queue contents
//   3. start the host broker with a sanitized environment
//   4. correlate provider responses, tool execution, proof verification and
//      completion against the same one-time run identifier
//   5. stop the broker in a finally block, including on timeout, launch failure
//      and incomplete execution
//
// Nothing here dispatches inference by itself and nothing here can widen a limit:
// the broker remains the sole authority for model, budget, deadline and provider
// dispatch.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const authorization = require('../../src/harness/qualification-authorization');
const qualificationRouteRegistry = require('../../src/harness/qualification-route-registry');
const qualificationException = require('../../src/harness/qualification-exception');
const transport = require('../../src/harness/kilo-provider-transport');
const anonymousQualification = require('../../src/harness/anonymous-qualification');

const ROOT = path.resolve(__dirname, '../..');
const RESULTS_ROOT = path.join(ROOT, 'sandbox', 'results');

// Only these variables survive into the broker process. Everything else is
// dropped, so a credential, proxy or endpoint override in the operator's shell
// cannot reach the broker by inheritance.
const ENV_ALLOW = Object.freeze([
  'PATH', 'PATHEXT', 'SystemRoot', 'SYSTEMROOT', 'windir', 'WINDIR', 'COMSPEC',
  'TEMP', 'TMP', 'SystemDrive', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE',
  'OS', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'ALLUSERSPROFILE',
  'PUBLIC', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH',
  'USERNAME', 'COMPUTERNAME', 'USERDOMAIN',
  // Offline rehearsal seam. Both must be set for the broker to intercept the
  // outbound boundary; neither is set by any live entry point.
  'CONDUCTOR_REHEARSAL', 'CONDUCTOR_TRANSPORT_FIXTURE',
  'CONDUCTOR_REHEARSAL_ARTIFACT', 'CONDUCTOR_REHEARSAL_KEY', 'CONDUCTOR_REHEARSAL_CONSUME'
]);

const SECRET_PATTERN = /(API_KEY|APIKEY|_TOKEN|TOKEN$|SECRET|PASSWORD|PASSWD|CREDENTIAL|_AUTH$|AUTH_PATH|PROXY)/i;

const PROOF_NAME = 'proof.txt';
const DONE_NAME = 'live-anonymous-done.txt';
const RUN_ID_NAME = 'run-id.txt';
const HANDOFF_NAME = 'handoff.json';
const SANDBOX_READY_NAME = 'sandbox-ready.txt';
const BROKER_READY_NAME = 'broker-ready.txt';
const QUEUE_DIRS = ['in', 'out'];

function fail(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function sanitizeEnv(env) {
  const out = {};
  const dropped = [];
  for (const [name, value] of Object.entries(env || {})) {
    if (SECRET_PATTERN.test(name)) { dropped.push(name); continue; }
    if (!ENV_ALLOW.includes(name)) { dropped.push(name); continue; }
    out[name] = value;
  }
  return { env: out, dropped: dropped.sort() };
}

function resultsDirFor(runId, resultsRoot = RESULTS_ROOT) {
  if (typeof runId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(runId)) {
    return null;
  }
  return path.join(resultsRoot, `run-${runId}`);
}

// A run may only start in a directory that holds nothing from an earlier run.
// An existing directory is acceptable only when it is completely empty; a
// pre-existing proof file, completion marker or queue entry is a hard refusal,
// because it would make the evidence ambiguous about which run produced it.
function assertFreshResultsDir(dir) {
  if (typeof dir !== 'string' || dir.length === 0) return fail('RESULTS_DIR_INVALID');
  if (!fs.existsSync(dir)) return { ok: true, code: 'FRESH', detail: null };
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch (e) {
    return fail('RESULTS_DIR_UNREADABLE', e.code || e.message);
  }
  if (entries.length > 0) return fail('RESULTS_DIR_NOT_EMPTY', entries.sort().join(','));
  return { ok: true, code: 'FRESH', detail: null };
}

function prepareResultsDir(dir, runId) {
  const fresh = assertFreshResultsDir(dir);
  if (!fresh.ok) return fresh;
  fs.mkdirSync(dir, { recursive: true });
  for (const q of QUEUE_DIRS) fs.mkdirSync(path.join(dir, 'broker', q), { recursive: true });
  // Trusted run-specific configuration. The in-VM shim reads this file and
  // stamps the run id on every forwarded request, so authorization identity
  // never comes from a caller body.
  if (typeof runId === 'string' && runId.length > 0) {
    fs.writeFileSync(path.join(dir, RUN_ID_NAME), runId, 'utf8');
  }
  return { ok: true, code: 'PREPARED', detail: null };
}

// Single-use handoff: the supervisor has already consumed the authorization, so
// the broker consumes this instead of consuming the authorization again. Written
// with O_EXCL so a pre-existing handoff is a hard refusal, never an overwrite.
function writeHandoff(dir, runId, token) {
  const p = path.join(dir, 'broker', HANDOFF_NAME);
  let handle;
  try {
    handle = fs.openSync(p, 'wx');
  } catch (e) {
    return fail('HANDOFF_EXISTS', e && e.code ? e.code : null);
  }
  try {
    fs.writeSync(handle, JSON.stringify({ runId, token }));
  } finally {
    fs.closeSync(handle);
  }
  return { ok: true, code: 'HANDOFF_WRITTEN', detail: null };
}

// Bounded wait for a marker file. Returns true when the file appears, false on
// timeout or when the child exits first. The wait is NOT part of the broker's
// 120-second window: it happens before the broker is spawned.
function waitForFile(file, timeoutMs, child) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return true;
    if (child && child.exitCode !== null) return false;
    const until = Date.now() + 100;
    while (Date.now() < until) { /* spin */ }
  }
  return fs.existsSync(file);
}

function readAudit(auditPath) {
  if (!fs.existsSync(auditPath)) return [];
  const out = [];
  for (const line of fs.readFileSync(auditPath, 'utf8').split(/\r?\n/)) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { out.push({ unparseable: true }); }
  }
  return out;
}

// Every piece of evidence must carry the same one-time run identifier. A single
// entry without it, or with a different one, fails the correlation.
function verifyCorrelation({ runId, auditPath, proofPath, donePath }) {
  const audit = readAudit(auditPath);
  if (audit.length === 0) return fail('CORRELATION_NO_AUDIT');
  const foreign = audit.filter(e => e.runId !== runId);
  if (foreign.length > 0) return fail('CORRELATION_RUN_ID', `${foreign.length} of ${audit.length} entries`);
  const unparseable = audit.filter(e => e.unparseable === true);
  if (unparseable.length > 0) return fail('CORRELATION_UNPARSEABLE', String(unparseable.length));

  if (!fs.existsSync(donePath)) return fail('COMPLETION_MARKER_ABSENT');
  const done = fs.readFileSync(donePath, 'utf8').trim();
  if (done !== 'done') return fail('COMPLETION_MARKER_INCOMPLETE', done);

  if (!fs.existsSync(proofPath)) return fail('PROOF_ABSENT');
  const proof = fs.readFileSync(proofPath, 'utf8').trim();
  if (proof !== 'OK') return fail('PROOF_CONTENT', proof.slice(0, 32));

  return { ok: true, code: 'CORRELATED', detail: null, entries: audit.length };
}

function processAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
  } catch (e) {
    return !(e && e.code === 'ESRCH');
  }
  // POSIX: a terminated-but-unreaped child is a zombie and still answers
  // kill(pid, 0); /proc state 'Z' means dead. Best-effort (Linux) — on
  // Windows there is no zombie state and the probe above suffices.
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const state = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0];
    if (state === 'Z') return false;
  } catch { /* no /proc (non-Linux): the probe result stands */ }
  return true;
}

function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return true;
  // Liveness is probed by pid, not only via exitCode/signalCode: the spin
  // waits below block the event loop, so libuv cannot deliver the
  // child-exit completion during the spin and exitCode stays null even
  // after the process has died. process.kill(pid, 0) is a synchronous
  // syscall and observes the death during the spin. (Live defect:
  // activation attempt 3 reported BROKER_SURVIVED for a broker that
  // SIGTERM had in fact terminated.)
  const pid = child.pid;
  const gone = () =>
    child.exitCode !== null || child.signalCode !== null || !processAlive(pid);
  try { child.kill(); } catch { /* already gone */ }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (gone()) return true;
    const until = Date.now() + 50;
    while (Date.now() < until) { /* spin */ }
  }
  try { child.kill('SIGKILL'); } catch { /* already gone */ }
  const killDeadline = Date.now() + 3000;
  while (Date.now() < killDeadline) {
    if (gone()) return true;
    const until = Date.now() + 50;
    while (Date.now() < until) { /* spin */ }
  }
  return gone();
}

// Preflight. Every mandatory prerequisite is verified BEFORE the authorization is
// consumed, before the broker is spawned and before Windows Sandbox is launched.
// r31 consumed the authorization and only then discovered ROUTE_NOT_REGISTERED, so
// a single structural defect burned the one authorized attempt. A preflight
// refusal now costs nothing: no marker is written and the authorization stays
// usable.
function runPreflight({
  nowMs = Date.now(),
  artifactPath,
  keyPath,
  consumeDir,
  pricingPath = path.join(ROOT, 'evidence', 'kilo-anonymous-pricing.json'),
  brokerScript = path.join(ROOT, 'scripts', 'iso', 'file-broker.js'),
  nodePath = process.execPath,
  resultsRoot = RESULTS_ROOT
} = {}) {
  const checks = [];
  const stop = (code, detail) => ({ ok: false, code, detail: detail || null, checks });

  // 1. qualification route registry: present, exact, not widened
  const registry = qualificationRouteRegistry.loadQualificationRegistry();
  checks.push({ id: 'PF1', ok: registry.ok, code: registry.code });
  if (!registry.ok) return stop(registry.code, registry.detail);

  // 2. the qualification binding must not be production-eligible
  const ineligible = qualificationRouteRegistry.assertProductionIneligible({ routes: registry.routes, nowMs });
  checks.push({ id: 'PF2', ok: ineligible.ok, code: ineligible.code });
  if (!ineligible.ok) return stop(ineligible.code, ineligible.detail);

  // 3. pricing evidence: present, parseable, fresh, bound to the exact route
  let pricingBytes;
  let pricing;
  try {
    pricingBytes = fs.readFileSync(pricingPath);
    pricing = JSON.parse(pricingBytes.toString('utf8'));
  } catch (e) {
    checks.push({ id: 'PF3', ok: false, code: 'PRICING_EVIDENCE_UNAVAILABLE' });
    return stop('PRICING_EVIDENCE_UNAVAILABLE', e.code || e.message);
  }
  const pricingVerdict = transport.evaluateAnonymousPricingEvidence(pricing, { nowMs });
  checks.push({ id: 'PF3', ok: pricingVerdict.ok, code: pricingVerdict.ok ? 'PRICING_FRESH' : pricingVerdict.code });
  if (!pricingVerdict.ok) return stop(pricingVerdict.code, pricingVerdict.detail);

  // 4. authorization: valid and unconsumed, checked WITHOUT consuming
  const loaded = authorization.loadAuthorization({ nowMs, artifactPath, keyPath });
  checks.push({ id: 'PF4', ok: loaded.ok, code: loaded.code });
  if (!loaded.ok) return stop(loaded.code, loaded.detail);

  // 5. pricing artifact hash must match the authorization binding
  const pricingSha = crypto.createHash('sha256').update(pricingBytes).digest('hex');
  const bound = loaded.auth && loaded.auth.pricingArtifactSha256 === pricingSha;
  checks.push({ id: 'PF5', ok: bound, code: bound ? 'PRICING_BOUND' : 'AUTHORIZATION_PRICING_BINDING' });
  if (!bound) return stop('AUTHORIZATION_PRICING_BINDING', pricingSha);

  // 6. no consumption marker may already exist for this run id
  const dir = consumeDir || authorization.CONSUME_DIR;
  const marker = path.join(dir, `${loaded.runId}.json`);
  const unconsumed = !fs.existsSync(marker);
  checks.push({ id: 'PF6', ok: unconsumed, code: unconsumed ? 'UNCONSUMED' : 'AUTHORIZATION_ALREADY_CONSUMED' });
  if (!unconsumed) return stop('AUTHORIZATION_ALREADY_CONSUMED', marker);

  // 7. the full exception path must grant, offline, before anything is spawned
  const exceptionVerdict = qualificationException.evaluateQualificationException({
    model: qualificationRouteRegistry.ROUTE_ID,
    registry: registry.routes,
    authorization: loaded,
    pricing,
    pricingArtifactSha256: pricingSha,
    nowMs,
    requestedCalls: authorization.MAX_CALLS,
    requestedDeadlineMs: authorization.DEADLINE_MS
  });
  checks.push({ id: 'PF7', ok: exceptionVerdict.ok, code: exceptionVerdict.code });
  if (!exceptionVerdict.ok) return stop(exceptionVerdict.code, exceptionVerdict.detail);

  // 8. runtime dependencies and a fresh results directory. A permission-restricted
  // stat (the suite runs under --permission) is not evidence of absence, so it is
  // treated as present; a genuinely missing dependency still fails here.
  const present = (p) => {
    try {
      return fs.existsSync(p);
    } catch (e) {
      return e && (e.code === 'ERR_ACCESS_DENIED' || e.code === 'EACCES' || e.code === 'EPERM');
    }
  };
  const deps = present(brokerScript) && present(nodePath);
  checks.push({ id: 'PF8', ok: deps, code: deps ? 'DEPENDENCIES_PRESENT' : 'DEPENDENCY_MISSING' });
  if (!deps) return stop('DEPENDENCY_MISSING', brokerScript);

  const resultsDir = resultsDirFor(loaded.runId, resultsRoot);
  const fresh = assertFreshResultsDir(resultsDir);
  checks.push({ id: 'PF9', ok: fresh.ok, code: fresh.code });
  if (!fresh.ok) return stop(fresh.code, fresh.detail);

  // 10. financial-control evidence freshness. The broker's anonymous gate
  // re-checks this evidence at dispatch time; an expired document reaching
  // dispatch burns the authorization at the gate (activation attempt 3:
  // FINANCIAL_EVIDENCE_EXPIRED after consumption). Checking here makes
  // expiry a free pre-consume refusal. Appended as PF10 so the PF1-PF9
  // numbering in recorded activation evidence stays stable.
  const financial = anonymousQualification.inspectFinancialControl(
    registry.record && registry.record.financialControl, nowMs);
  checks.push({ id: 'PF10', ok: financial.ok, code: financial.ok ? 'FINANCIAL_CONTROL_ESTABLISHED' : financial.code });
  if (!financial.ok) return stop(financial.code, financial.detail || null);

  return {
    ok: true,
    code: 'PREFLIGHT_OK',
    detail: null,
    runId: loaded.runId,
    resultsDir,
    pricingSha256: pricingSha,
    exception: exceptionVerdict,
    checks
  };
}

function runQualification({
  nowMs = Date.now(),
  artifactPath,
  keyPath,
  consumeDir,
  brokerScript = path.join(ROOT, 'scripts', 'iso', 'file-broker.js'),
  nodePath = process.execPath,
  env = process.env,
  completionTimeoutMs = authorization.DEADLINE_MS,
  readinessTimeoutMs = 0,
  waitForFileImpl = waitForFile,
  resultsRoot = RESULTS_ROOT,
  spawnImpl = spawn,
  preflightImpl = runPreflight,
  skipPreflight = false,
  mockTransport = false
} = {}) {
  // Preflight is mandatory for every live entry point. A bypass is permitted only
  // when the caller declares an isolated mock transport that cannot reach a live
  // provider; any other bypass attempt is refused before consumption.
  if (skipPreflight && mockTransport !== true) {
    return {
      ok: false,
      code: 'PREFLIGHT_BYPASS_REFUSED',
      detail: 'preflight may be skipped only for an isolated mock transport',
      runId: null
    };
  }
  // Preflight runs BEFORE consumption. A structural defect stops here with the
  // authorization untouched, instead of burning the attempt as r31 did.
  if (!skipPreflight) {
    const pre = preflightImpl({ nowMs, artifactPath, keyPath, consumeDir, brokerScript, nodePath, resultsRoot });
    if (!pre.ok) {
      return { ok: false, code: pre.code, detail: pre.detail, runId: pre.runId || null, preflight: pre.checks };
    }
  }

  const auth = authorization.authorizeOnce({ nowMs, artifactPath, keyPath, consumeDir });
  if (!auth.ok) return { ok: false, code: auth.code, detail: auth.detail, runId: null };

  const runId = auth.runId;
  const dir = resultsDirFor(runId, resultsRoot);
  if (!dir) return { ok: false, code: 'RESULTS_DIR_INVALID', detail: null, runId };

  const prepared = prepareResultsDir(dir, runId);
  if (!prepared.ok) return { ok: false, code: prepared.code, detail: prepared.detail, runId };

  // Sandbox readiness is established BEFORE the broker's authorized window
  // starts. The broker's 120-second deadline is measured from its own spawn, so
  // waiting here costs the window nothing and the deadline is neither extended
  // nor weakened. readinessTimeoutMs is 0 by default (no sandbox wait) and is set
  // by the CLI for a real run.
  const wallStart = Date.now();
  if (readinessTimeoutMs > 0) {
    const ready = waitForFileImpl(path.join(dir, SANDBOX_READY_NAME), readinessTimeoutMs, null);
    if (!ready) {
      return { ok: false, code: 'SANDBOX_NOT_READY', detail: `${readinessTimeoutMs}ms`, runId, resultsDir: dir };
    }
  }

  // Authorization expiration is preserved across the readiness wait: the artifact
  // is re-validated with the clock advanced by the time actually spent waiting.
  const elapsed = Date.now() - wallStart;
  const revalidated = authorization.loadAuthorization({ nowMs: nowMs + elapsed, artifactPath, keyPath });
  if (!revalidated.ok) {
    return { ok: false, code: revalidated.code, detail: revalidated.detail, runId, resultsDir: dir };
  }
  if (revalidated.runId !== runId) {
    return { ok: false, code: 'AUTHORIZATION_RUN_ID', detail: null, runId, resultsDir: dir };
  }

  const handoffToken = crypto.randomBytes(16).toString('hex');
  const handoff = writeHandoff(dir, runId, handoffToken);
  if (!handoff.ok) return { ok: false, code: handoff.code, detail: handoff.detail, runId, resultsDir: dir };

  const sanitized = sanitizeEnv(env);
  const brokerEnv = Object.assign({}, sanitized.env, {
    CONDUCTOR_BROKER_DIR: path.join(dir, 'broker'),
    CONDUCTOR_RUN_ID: runId,
    CONDUCTOR_HANDOFF_TOKEN: handoffToken,
    CONDUCTOR_BROKER_MODE: 'LIVE',
    CONDUCTOR_KILO_AUTH_MODE: 'anonymous',
    CONDUCTOR_ALLOWED_PURPOSES: 'primary',
    CONDUCTOR_MAX_CALLS_PER_RUN: String(authorization.MAX_CALLS),
    CONDUCTOR_DEADLINE_MS: String(authorization.DEADLINE_MS)
  });

  let broker = null;
  let launched = false;
  try {
    broker = spawnImpl(nodePath, [brokerScript], {
      cwd: ROOT,
      env: brokerEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    launched = true;
    broker.stdout.on('data', () => {});
    broker.stderr.on('data', () => {});

    // The broker has consumed its handoff and is draining the queue. Only now
    // does the in-VM entry proceed to the Kilo run, so the 120-second window
    // covers the inference, not the sandbox boot.
    fs.writeFileSync(path.join(dir, BROKER_READY_NAME), 'ready', 'utf8');

    const donePath = path.join(dir, DONE_NAME);
    const deadline = Date.now() + completionTimeoutMs;
    while (Date.now() < deadline) {
      if (fs.existsSync(donePath)) break;
      if (broker.exitCode !== null) break;
      const until = Date.now() + 100;
      while (Date.now() < until) { /* spin */ }
    }

    const correlation = verifyCorrelation({
      runId,
      auditPath: path.join(dir, 'broker', 'broker-audit.jsonl'),
      proofPath: path.join(dir, PROOF_NAME),
      donePath
    });
    const result = correlation.ok
      ? { ok: true, code: 'CORRELATED', detail: null, runId, resultsDir: dir, entries: correlation.entries }
      : { ok: false, code: correlation.code, detail: correlation.detail, runId, resultsDir: dir };
    result.droppedEnv = sanitized.dropped;
    return result;
  } catch (e) {
    return { ok: false, code: 'LAUNCH_FAILED', detail: e && e.message ? e.message : String(e), runId, resultsDir: dir };
  } finally {
    const stopped = stopProcess(broker);
    if (launched && !stopped) {
      // Cleanup failure is reported, never swallowed: a surviving broker would
      // keep the queue open past the authorized run.
      process.stderr.write(JSON.stringify({ cleanup: 'BROKER_SURVIVED', runId }) + '\n');
    }
  }
}

module.exports = {
  RESULTS_ROOT,
  ENV_ALLOW,
  PROOF_NAME,
  DONE_NAME,
  RUN_ID_NAME,
  HANDOFF_NAME,
  SANDBOX_READY_NAME,
  BROKER_READY_NAME,
  QUEUE_DIRS,
  runPreflight,
  sanitizeEnv,
  resultsDirFor,
  assertFreshResultsDir,
  prepareResultsDir,
  writeHandoff,
  waitForFile,
  verifyCorrelation,
  processAlive,
  stopProcess,
  runQualification
};
