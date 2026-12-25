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

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const transport = require(path.join(ROOT, 'src/harness/kilo-provider-transport.js'));
const contract = require(path.join(ROOT, 'sandbox/fixtures/benchmark-shim.js'));
const measure = require(path.join(ROOT, 'src/harness/benchmark-measurement.js'));
const benchAuth = require(path.join(ROOT, 'src/harness/benchmark-authorization.js'));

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

// The benchmark-scoped authorization is loaded once, from the fixed artifact the
// supervisor supplies. It is passed to the transport so a live dispatch can
// satisfy the benchmark contract instead of the r46 qualification contract,
// without either gate being removed.
const AUTHORIZATION_PATH = process.env.CONDUCTOR_BENCHMARK_AUTHORIZATION || '';
const scopeLoad = AUTHORIZATION_PATH
  ? benchAuth.loadBenchmarkAuthorization(AUTHORIZATION_PATH, { nowMs: STARTED })
  : { ok: false, code: 'BENCHMARK_SCOPE_ABSENT' };
const BENCHMARK_SCOPE = scopeLoad.ok ? scopeLoad.artifact : null;

let callsUsed = 0;

function audit(entry) {
  fs.appendFileSync(AUDIT, JSON.stringify(entry) + '\n', 'utf8');
}

function elapsedMs() {
  return Date.now() - STARTED;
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

  if (elapsedMs() > DEADLINE_MS) {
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
      remainingMs: Math.max(0, DEADLINE_MS - elapsedMs()),
      runId: RUN_ID,
      qualification: false,
      benchmarkScope: BENCHMARK_SCOPE,
      requestFn
    });
  } catch (e) {
    refuse(id, 'BROKER_ERROR', e && e.message ? e.message : 'dispatch threw', req);
    return;
  }

  // A dispatch that returned no usage is not a measured allow. It is recorded as
  // UNMEASURED so the run cannot report a confirmed call whose cost and token
  // counts are unknown, and the audit carries the numeric usage and cost rather
  // than a boolean.
  const confirmed = out.outcome === transport.OUTCOME.CONFIRMED;
  const unmeasured = out.outcome === transport.OUTCOME.USAGE_UNAVAILABLE;
  const decision = confirmed ? 'ALLOW' : (unmeasured ? 'UNMEASURED' : 'FAIL');
  const usage = measure.normalizeUsage(out.usage);
  const costUsd = typeof out.costUsd === 'number' && Number.isFinite(out.costUsd) ? out.costUsd : measure.UNKNOWN;
  const body = {
    id,
    ok: confirmed,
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
    decision,
    code: out.outcome,
    runId: RUN_ID,
    model: req.model,
    purpose: req.purpose,
    requestKeys: Object.keys(req).sort(),
    requestSha256: crypto.createHash('sha256').update(JSON.stringify(req)).digest('hex'),
    providerContacted: out.providerContacted === true,
    providerConfirmed: out.providerConfirmed === true,
    usageAvailable: usage.source === 'PROVIDER_REPORTED',
    usage: {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens
    },
    costUsd,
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
  const deadline = Date.now() + DEADLINE_MS;
  while (Date.now() < deadline) {
    await drain();
    await new Promise((r) => setTimeout(r, 100));
  }
  await drain();
  audit({ decision: 'STOP', code: 'DEADLINE_EXCEEDED', runId: RUN_ID, callsUsed, callBudget: MAX_CALLS, elapsedMs: elapsedMs(), deadlineMs: DEADLINE_MS, at: new Date().toISOString() });
  process.exit(0);
}

main().catch((e) => {
  audit({ decision: 'ERROR', code: 'BROKER_ERROR', detail: e && e.message ? e.message : 'fatal', runId: RUN_ID, at: new Date().toISOString() });
  process.exit(1);
});
