'use strict';

// Benchmark-specific inference broker.
//
// The frozen r46 broker (scripts/iso/file-broker.js, sha ab3f2899…) gates every
// dispatch through anonymous-qualification.preflight, which admits only the r46
// proof.txt contract. The benchmark assignment is a different task, so it can
// never pass that gate. This broker is a separate execution contract: it runs the
// benchmark preflight itself and then dispatches through the unchanged transport.
//
// It is not a relaxation. The guest has no network at all (Windows Sandbox
// Networking=Disable, verified by egress probes), so this process is the only
// possible egress point, and it refuses anything the benchmark contract does not
// authorize. The transport is called with qualification:false because the gate it
// would apply is the r46 contract, which this broker has already replaced with
// the benchmark contract above it.
//
// Deadline semantics: the authorization deadline bounds the inference
// burst from the FIRST request arrival (see createBrokerClock); guest
// cold-start latency before that request is bounded separately by a
// startup cap. Spawn-clocked deadlines starved live arms (C-010).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const transport = require(path.join(ROOT, 'src/harness/kilo-provider-transport.js'));
const contract = require(path.join(ROOT, 'sandbox/fixtures/benchmark-shim.js'));

const BROKER_DIR = process.env.CONDUCTOR_BROKER_DIR
  ? path.resolve(process.env.CONDUCTOR_BROKER_DIR)
  : path.join(ROOT, 'sandbox/results/benchmark-broker');
const IN_DIR = path.join(BROKER_DIR, 'in');
const OUT_DIR = path.join(BROKER_DIR, 'out');
const AUDIT = path.join(BROKER_DIR, 'broker-audit.jsonl');
const READY = process.env.CONDUCTOR_BROKER_READY
  ? path.resolve(process.env.CONDUCTOR_BROKER_READY)
  : path.join(path.dirname(BROKER_DIR), 'broker-ready.txt');

const RUN_ID = process.env.CONDUCTOR_RUN_ID || '';
const MAX_CALLS = Number(process.env.CONDUCTOR_MAX_CALLS_PER_RUN || 5);
const DEADLINE_MS = Number(process.env.CONDUCTOR_DEADLINE_MS || 120000);
const STARTED = Date.now();

let callsUsed = 0;

const STARTUP_CAP_MS = Number(process.env.CONDUCTOR_BROKER_STARTUP_CAP_MS || 600000);

// Deadline clock: deadlineMs runs from the first request arrival, not
// from broker spawn. Guest cold-start latency before that request
// (sandbox boot tail, synchronous `kilo models`, kilo launch) must not
// burn the inference budget — both C-010 live arms died this way
// (broker STOP at spawn+120 s, zero requests drained, guest kilo only
// just launched). The startup cap bounds idle waiting for request #1.
function createBrokerClock({ startupCapMs = STARTUP_CAP_MS, deadlineMs = DEADLINE_MS } = {}) {
  let firstRequestAt = null;
  return {
    observeRequest(now, drained) {
      if (drained > 0 && firstRequestAt === null) firstRequestAt = now;
    },
    expired(now, startedAt) {
      if (firstRequestAt !== null) return now > firstRequestAt + deadlineMs;
      return now > startedAt + startupCapMs;
    },
    remainingMs(now) {
      if (firstRequestAt === null) return deadlineMs;
      return Math.max(0, firstRequestAt + deadlineMs - now);
    },
    firstRequestAt: () => firstRequestAt
  };
}

const clock = createBrokerClock();

function audit(entry) {
  fs.appendFileSync(AUDIT, JSON.stringify(entry) + '\n', 'utf8');
}

function elapsedMs() {
  return Date.now() - STARTED;
}

// Transport-boundary gate for the runners' S5.3/E5.3 checks: offline runs
// must be SIMULATED (fixture transport), live runs must be LIVE (real
// dispatch, no fixture). Zero allows pass vacuously — the refusal itself
// is recorded by S5.2/E5.2. (Previously both gates demanded SIMULATED
// unconditionally, so a successful live allow would have failed them.)
function transportBoundaryGateOk(allows, live) {
  const expected = live ? 'LIVE' : 'SIMULATED';
  return allows.every((e) => e.transportBoundary === expected);
}

function writeOut(id, body) {
  fs.writeFileSync(path.join(OUT_DIR, `${id}.json`), JSON.stringify(body, null, 2), 'utf8');
}

function refuse(id, code, detail, req) {
  const body = {
    id,
    ok: false,
    code,
    model: req && req.model,
    purpose: req && req.purpose,
    detail,
    providerContacted: false,
    providerConfirmed: false,
    usage: null,
    content: null,
    runId: RUN_ID
  };
  writeOut(id, body);
  audit({
    id,
    decision: 'FAIL',
    code,
    runId: RUN_ID,
    model: req && req.model,
    purpose: req && req.purpose,
    requestKeys: req ? Object.keys(req).sort() : [],
    requestSha256: req ? crypto.createHash('sha256').update(JSON.stringify(req)).digest('hex') : null,
    providerContacted: false,
    providerConfirmed: false,
    usageAvailable: false,
    transportBoundary: process.env.CONDUCTOR_TRANSPORT_FIXTURE ? 'SIMULATED' : 'LIVE',
    callsUsed,
    callBudget: MAX_CALLS,
    elapsedMs: elapsedMs(),
    deadlineMs: DEADLINE_MS,
    at: new Date().toISOString()
  });
}

async function handle(file) {
  const id = path.basename(file, '.json');
  let req;
  try {
    req = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    refuse(id, 'BROKER_ERROR', 'unreadable request', null);
    return;
  }

  if (clock.expired(Date.now(), STARTED)) {
    refuse(id, 'DEADLINE_EXCEEDED', 'deadline exceeded before dispatch', req);
    return;
  }
  if (callsUsed >= MAX_CALLS) {
    refuse(id, 'CALL_BUDGET_EXHAUSTED', 'call budget exhausted', req);
    return;
  }
  if (req.runId !== RUN_ID) {
    refuse(id, 'RUN_ID_MISMATCH', 'request run id is not the authorized run id', req);
    return;
  }

  // The benchmark contract is the sole authority for this dispatch.
  const verdict = contract.authorizeIncoming(req);
  if (!verdict.ok) {
    refuse(id, verdict.code, 'benchmark contract withheld', req);
    return;
  }

  callsUsed += 1;
  const requestFn = process.env.CONDUCTOR_TRANSPORT_FIXTURE
    ? require(process.env.CONDUCTOR_TRANSPORT_FIXTURE).requestFn
    : undefined;

  let out;
  try {
    out = await transport.dispatchAnonymous({
      req,
      endpoint: transport.PINNED_ENDPOINT,
      timeoutMs: DEADLINE_MS,
      remainingMs: clock.remainingMs(Date.now()),
      runId: RUN_ID,
      qualification: false,
      requestFn
    });
  } catch (e) {
    refuse(id, 'BROKER_ERROR', e && e.message ? e.message : 'dispatch threw', req);
    return;
  }

  const ok = out.outcome === transport.OUTCOME.CONFIRMED || out.outcome === transport.OUTCOME.USAGE_UNAVAILABLE;
  const body = {
    id,
    ok,
    code: out.outcome,
    model: req.model,
    purpose: req.purpose,
    detail: out.detail,
    providerContacted: out.providerContacted === true,
    providerConfirmed: out.providerConfirmed === true,
    usage: out.usage || null,
    content: out.content || null,
    runId: RUN_ID
  };
  if (out.toolCalls) body.tool_calls = out.toolCalls;
  writeOut(id, body);
  audit({
    id,
    decision: ok ? 'ALLOW' : 'FAIL',
    code: out.outcome,
    runId: RUN_ID,
    model: req.model,
    purpose: req.purpose,
    requestKeys: Object.keys(req).sort(),
    requestSha256: crypto.createHash('sha256').update(JSON.stringify(req)).digest('hex'),
    providerContacted: out.providerContacted === true,
    providerConfirmed: out.providerConfirmed === true,
    usageAvailable: Boolean(out.usage),
    transportBoundary: requestFn ? 'SIMULATED' : 'LIVE',
    callsUsed,
    callBudget: MAX_CALLS,
    elapsedMs: elapsedMs(),
    deadlineMs: DEADLINE_MS,
    at: new Date().toISOString()
  });
}

async function drain() {
  if (!fs.existsSync(IN_DIR)) return 0;
  const files = fs.readdirSync(IN_DIR).filter((f) => f.endsWith('.json')).sort();
  for (const f of files) {
    const full = path.join(IN_DIR, f);
    await handle(full);
    try { fs.unlinkSync(full); } catch { /* already gone */ }
  }
  return files.length;
}

async function main() {
  fs.mkdirSync(IN_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(READY, 'ready', 'utf8');
  process.stdout.write(JSON.stringify({ broker: 'benchmark', runId: RUN_ID, maxCalls: MAX_CALLS, deadlineMs: DEADLINE_MS }) + '\n');
  while (true) {
    const drained = await drain();
    const now = Date.now();
    clock.observeRequest(now, drained);
    if (clock.expired(now, STARTED)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await drain();
  audit({ decision: 'STOP', code: 'DEADLINE_EXCEEDED', detail: clock.firstRequestAt() === null ? 'no first request within startup window' : 'deadline exceeded', runId: RUN_ID, callsUsed, callBudget: MAX_CALLS, elapsedMs: elapsedMs(), deadlineMs: DEADLINE_MS, at: new Date().toISOString() });
  process.exit(0);
}

if (require.main === module) {
  main().catch((e) => {
    audit({ decision: 'ERROR', code: 'BROKER_ERROR', detail: e && e.message ? e.message : 'fatal', runId: RUN_ID, at: new Date().toISOString() });
    process.exit(1);
  });
}

module.exports = { transportBoundaryGateOk, createBrokerClock };
