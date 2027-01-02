'use strict';

// Host-side file-based inference broker for Windows Sandbox qualification.
//
// The sandbox has Networking disabled, so it cannot reach a socket. The broker
// therefore communicates over the one writable mapped folder:
//
//   sandbox writes  C:\Conductor\results\broker\in\<id>.json
//   broker writes   C:\Conductor\results\broker\out\<id>.json
//
// Every request is authorized before any response is produced. Deterministic
// mock inference only: no provider is contacted, no credential is read, no
// network call is made. This is mediation proof, not inference qualification.
//
// Usage: node scripts/iso/file-broker.js --once   (drain current queue and exit)
//        node scripts/iso/file-broker.js          (poll until stopped)

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const transport = require('../../src/harness/kilo-provider-transport.js');
const routeEligibility = require('../../src/harness/route-eligibility.js');
const qualificationAuthorization = require('../../src/harness/qualification-authorization.js');
const qualificationException = require('../../src/harness/qualification-exception.js');
const qualificationRouteRegistry = require('../../src/harness/qualification-route-registry.js');
const { canonical } = require('../../src/core/canonical.js');

const ROOT = path.resolve(__dirname, '..', '..');
// The broker directory must match the sandbox's writable mapping for the current
// run, otherwise requests queue in one folder while the broker polls another.
const BROKER_DIR = process.env.CONDUCTOR_BROKER_DIR
  ? path.resolve(process.env.CONDUCTOR_BROKER_DIR)
  : path.join(ROOT, 'sandbox', 'results', 'broker');
const IN_DIR = path.join(BROKER_DIR, 'in');
const OUT_DIR = path.join(BROKER_DIR, 'out');
const AUDIT = path.join(BROKER_DIR, 'broker-audit.jsonl');
// Fixed pricing-evidence path for anonymous mode. It is never created or
// refreshed by the broker; an absent or stale file fails closed before dispatch.
const PRICING_EVIDENCE_PATH = path.join(ROOT, 'evidence', 'kilo-anonymous-pricing.json');

const ALLOWED_MODELS = new Set(['kilo/nvidia/nemotron-3.5-super-vl:free']);
// Purposes are operator-set so the initial live trial can restrict itself to
// primary only. The default preserves the mock qualification surface.
const ALLOWED_PURPOSES = new Set(
  (process.env.CONDUCTOR_ALLOWED_PURPOSES || 'primary,title,summary,subagent')
    .split(',').map((s) => s.trim()).filter(Boolean)
);
// Compaction is disabled in the isolated qualification config, so the broker
// refuses it rather than silently serving a capability the config turned off.
const BLOCKED_PURPOSES = new Set(['compaction']);
const MAX_TOKENS = 4096;
// Upper bound on one queued request file. The broker reads whole files into
// memory, so an unbounded queue entry from a compromised sandbox child is a
// host memory-exhaustion vector for no legitimate reason.
const MAX_REQUEST_BYTES = 4 * 1024 * 1024;

// Deliberately delayed mock upstream, used to demonstrate cancellation. Zero by
// default so ordinary runs are unaffected.
const MOCK_DELAY_MS = (() => {
  const raw = process.env.CONDUCTOR_MOCK_DELAY_MS;
  if (raw === undefined || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    console.error(JSON.stringify({ fatal: 'invalid delay', raw }));
    process.exit(2);
  }
  return n;
})();

// Mechanical execution limits. Both are operator-set through the environment and
// neither can be overridden by a caller: the request body is never consulted for
// a budget or deadline, and any caller-supplied claim is refused outright in
// authorize(). An unparseable value fails closed at startup rather than
// degrading to unlimited.
function readLimit(name, dflt) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return dflt;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    console.error(JSON.stringify({ fatal: 'invalid limit', name, raw }));
    process.exit(2);
  }
  return n;
}

// Execution mode is explicit and fail-closed. There is no implicit default and no
// fallback between modes: a mock response can never stand in for live inference,
// and a live run can never silently degrade to mock. MOCK remains the default
// operating mode for qualification; LIVE requires an explicit setting.
const MODE_RESULT = transport.resolveMode(process.env.CONDUCTOR_BROKER_MODE);
if (!MODE_RESULT.ok) {
  console.error(JSON.stringify({ fatal: 'execution mode', code: MODE_RESULT.code, detail: MODE_RESULT.detail }));
  process.exit(3);
}
const BROKER_MODE = MODE_RESULT.mode;

// Authentication mode is explicit and fail-closed. An absent setting keeps the
// existing credential behaviour; anonymous access is selected only by an
// explicit CONDUCTOR_KILO_AUTH_MODE=anonymous and a missing credential never
// falls back to it.
const AUTH_MODE_RESULT = transport.resolveAuthMode(process.env.CONDUCTOR_KILO_AUTH_MODE);
if (!AUTH_MODE_RESULT.ok) {
  console.error(JSON.stringify({ fatal: 'auth mode', code: AUTH_MODE_RESULT.code, detail: AUTH_MODE_RESULT.detail }));
  process.exit(6);
}
const AUTH_MODE = AUTH_MODE_RESULT.mode;

// Anonymous mode can never raise the mechanical limits above five calls and
// 120 seconds; the operator may only lower them.
const MAX_CALLS_PER_RUN = AUTH_MODE === 'ANONYMOUS'
  ? Math.min(readLimit('CONDUCTOR_MAX_CALLS_PER_RUN', 5), 5)
  : readLimit('CONDUCTOR_MAX_CALLS_PER_RUN', 5);
const DEADLINE_MS = AUTH_MODE === 'ANONYMOUS'
  ? Math.min(readLimit('CONDUCTOR_DEADLINE_MS', 120000), 120000)
  : readLimit('CONDUCTOR_DEADLINE_MS', 120000);

// One-time handoff from the supervisor. The supervisor consumes the operator
// authorization before it waits for sandbox readiness, so the broker must not
// consume it a second time — that would be a replay and the run could never
// start. Instead the supervisor writes a single-use handoff into this run's
// broker directory and passes its token in the environment; the broker consumes
// the handoff by unlinking it, so single use is still enforced here, by the
// process that dispatches. A second broker start finds no handoff and exits 7.
const HANDOFF_TOKEN = process.env.CONDUCTOR_HANDOFF_TOKEN || null;
const HANDOFF_PATH = path.join(BROKER_DIR, 'handoff.json');

function consumeHandoff() {
  let raw;
  try {
    raw = fs.readFileSync(HANDOFF_PATH, 'utf8');
  } catch {
    return { ok: false, code: 'HANDOFF_ABSENT', detail: HANDOFF_PATH };
  }
  let handoff;
  try {
    handoff = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'HANDOFF_MALFORMED', detail: null };
  }
  if (!handoff || handoff.token !== HANDOFF_TOKEN) {
    return { ok: false, code: 'HANDOFF_TOKEN', detail: 'handoff token does not match this process' };
  }
// Rehearsal-scoped authorization paths. Only honoured when CONDUCTOR_REHEARSAL=1,
// so a live run always uses the fixed production artifact, key and consumption
// directory and cannot be pointed at a caller-controlled authorization.
const REHEARSAL_PATHS = (() => {
  if (process.env.CONDUCTOR_REHEARSAL !== '1') return {};
  const out = {};
  if (process.env.CONDUCTOR_REHEARSAL_ARTIFACT) out.artifactPath = process.env.CONDUCTOR_REHEARSAL_ARTIFACT;
  if (process.env.CONDUCTOR_REHEARSAL_KEY) out.keyPath = process.env.CONDUCTOR_REHEARSAL_KEY;
  if (process.env.CONDUCTOR_REHEARSAL_CONSUME) out.consumeDir = process.env.CONDUCTOR_REHEARSAL_CONSUME;
  return out;
})();

  const loaded = qualificationAuthorization.loadAuthorization(REHEARSAL_PATHS);
  if (!loaded.ok) return { ok: false, code: loaded.code, detail: loaded.detail };
  if (loaded.runId !== handoff.runId) {
    return { ok: false, code: 'RUN_ID_MISMATCH', detail: 'handoff run id is not the authorized run id' };
  }
  if (process.env.CONDUCTOR_RUN_ID && process.env.CONDUCTOR_RUN_ID !== handoff.runId) {
    return { ok: false, code: 'RUN_ID_MISMATCH', detail: 'environment run id is not the authorized run id' };
  }
  try {
    fs.unlinkSync(HANDOFF_PATH);
  } catch (e) {
    if (e && e.code === 'ENOENT') return { ok: false, code: 'HANDOFF_CONSUMED', detail: null };
    return { ok: false, code: 'HANDOFF_CONSUME_FAILED', detail: e && e.code ? e.code : null };
  }
  return { ok: true, code: 'CONSUMED', detail: null, consumed: true, runId: handoff.runId, auth: loaded.auth };
}

// Operator authorization is consumed exactly once, at startup, before any queue
// entry is read. In LIVE+ANONYMOUS the broker refuses to start without a valid,
// unexpired, correctly signed artifact bound to this exact route, and the run id
// it carries becomes the only run id this process will serve. A second start
// with the same artifact is a replay and exits non-zero.
const AUTHORIZATION = (() => {
  if (BROKER_MODE !== 'LIVE' || AUTH_MODE !== 'ANONYMOUS') return null;
  const verdict = HANDOFF_TOKEN ? consumeHandoff() : qualificationAuthorization.authorizeOnce();
  if (!verdict.ok) {
    console.error(JSON.stringify({ fatal: 'authorization', code: verdict.code, detail: verdict.detail }));
    process.exit(7);
  }
  return verdict;
})();
const AUTHORIZED_RUN_ID = AUTHORIZATION ? AUTHORIZATION.runId : null;

// Offline rehearsal seam: intercepts the final outbound network operation only.
// Requires two explicit environment variables, so a live run cannot acquire it by
// accident, and the audit records that the boundary was simulated.
const REHEARSAL_REQUEST_FN = (() => {
  if (process.env.CONDUCTOR_REHEARSAL !== '1') return undefined;
  const fixture = process.env.CONDUCTOR_TRANSPORT_FIXTURE;
  if (!fixture) return undefined;
  return require(fixture).requestFn;
})();

const ENDPOINT_RESULT = transport.resolveEndpoint(process.env.CONDUCTOR_PROVIDER_ENDPOINT);
if (!ENDPOINT_RESULT.ok) {
  console.error(JSON.stringify({ fatal: 'endpoint', code: ENDPOINT_RESULT.code, detail: ENDPOINT_RESULT.detail }));
  process.exit(4);
}
const PROVIDER_ENDPOINT = ENDPOINT_RESULT.endpoint;

// Durable broker state: call-budget consumption and the run start time are
// persisted in the broker directory so restarting the broker process does
// not reset either limit (previously both lived only in memory, so a second
// --once invocation - the normal supervisor pattern - received a fresh
// five-call budget and a fresh deadline). A malformed state file fails
// closed at startup rather than silently resetting the counters.
const STATE_PATH = path.join(BROKER_DIR, 'broker-state.json');
function loadPersistedState() {
  if (!fs.existsSync(STATE_PATH)) return { seen: {}, primarySeen: {}, startedAtEpochMs: null };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch (e) {
    console.error(JSON.stringify({ fatal: 'broker state unreadable', detail: e.message }));
    process.exit(2);
  }
  const validCounts = (o) => o && typeof o === 'object' && !Array.isArray(o)
    && Object.values(o).every((v) => Number.isInteger(v) && v >= 0);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
    || !validCounts(parsed.seen || {}) || !validCounts(parsed.primarySeen || {})
    || !(parsed.startedAtEpochMs === null || Number.isFinite(parsed.startedAtEpochMs))) {
    console.error(JSON.stringify({ fatal: 'broker state invalid' }));
    process.exit(2);
  }
  return { seen: parsed.seen || {}, primarySeen: parsed.primarySeen || {}, startedAtEpochMs: parsed.startedAtEpochMs ?? null };
}
const persistedState = loadPersistedState();
const seen = new Map(Object.entries(persistedState.seen));
// LIVE retry absorption cache: payload hash -> failed outcome template.
// See absorbedRetry() below; in-memory only (one authorized run per broker).
const retryCache = new Map();
const primarySeen = new Map(Object.entries(persistedState.primarySeen));

// Trusted monotonic clock. Date.now() is wall-clock and can move backwards, so
// elapsed time is hrtime-based within a process, plus the wall-clock elapsed
// span restored from the persisted start time across restarts.
const STARTED_AT = process.hrtime.bigint();
const RESTORED_ELAPSED_MS = persistedState.startedAtEpochMs === null
  ? 0 : Math.max(0, Date.now() - persistedState.startedAtEpochMs);
let startedAtEpochMs = persistedState.startedAtEpochMs;

function persistState() {
  if (startedAtEpochMs === null) startedAtEpochMs = Date.now() - RESTORED_ELAPSED_MS;
  fs.mkdirSync(BROKER_DIR, { recursive: true });
  const tmp = `${STATE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({
    seen: Object.fromEntries(seen),
    primarySeen: Object.fromEntries(primarySeen),
    startedAtEpochMs
  }), 'utf8');
  fs.renameSync(tmp, STATE_PATH);
}
if (startedAtEpochMs === null) {
  try { persistState(); } catch (e) {
    console.error(JSON.stringify({ fatal: 'broker state could not be initialised', detail: e.message }));
    process.exit(2);
  }
}

function elapsedMs() {
  return RESTORED_ELAPSED_MS + Number((process.hrtime.bigint() - STARTED_AT) / 1000000n);
}

function deadlineExpired() {
  return elapsedMs() >= DEADLINE_MS;
}

// Reservations taken before dispatch, released only if dispatch throws.
const reserved = new Map();

function audit(entry) {
  fs.appendFileSync(AUDIT, JSON.stringify(entry) + '\n', 'utf8');
}

function deny(id, code, detail) {
  const res = { id, ok: false, code, detail, model: null, content: null };
  fs.writeFileSync(path.join(OUT_DIR, `${id}.json`), JSON.stringify(res, null, 2), 'utf8');
  audit({ id, decision: 'DENY', code, detail, runId: AUTHORIZED_RUN_ID, at: new Date().toISOString() });
  return res;
}

function derivePurpose(req) {
  // Deterministic, broker-side classification. Never taken from the caller.
  if (Array.isArray(req.tools) && req.tools.length > 0) return 'primary';
  if (req.tool_choice !== undefined) return 'primary';
  const maxTokens = req.maxTokens !== undefined ? req.maxTokens
    : (req.max_tokens !== undefined ? req.max_tokens : 256);
  if (Number.isInteger(maxTokens) && maxTokens <= 64) return 'title';
  return 'primary';
}

function authorize(req) {
  if (req === null || typeof req !== 'object' || Array.isArray(req)) {
    return { code: 'MALFORMED_REQUEST', detail: 'body is not a JSON object' };
  }
  // Independent enforcement: any caller-supplied authorization claim is refused
  // outright rather than ignored, so a child cannot assert its own approval.
  // Credential and endpoint fields are refused for the same reason: the caller
  // cannot steer which credential or destination the broker uses.
  for (const claim of [
    'authorized', 'approved', 'isAuthorized', 'trusted', 'budget', 'callBudget', 'remainingCalls',
    'token', 'accessToken', 'access_token', 'credential', 'credentials', 'apiKey', 'api_key',
    'authorization', 'endpoint', 'baseURL', 'baseUrl', 'base_url', 'providerEndpoint',
    'authPath', 'credentialPath', 'authMode', 'authentication', 'auth', 'headers', 'cookie',
    'cookies', 'proxy', 'httpProxy', 'httpsProxy', 'noProxy', 'modelId', 'providerModel',
    'providerModelId', 'organizationId', 'orgId', 'byok', 'byokKey',
    'X-KiloCode-OrganizationId', 'x-kilocode-organizationid'
  ]) {
    if (Object.prototype.hasOwnProperty.call(req, claim)) {
      return { code: 'SCOPE_EXCEEDED', detail: `caller-supplied authorization claim refused: ${claim}` };
    }
  }
  if (typeof req.id !== 'string' || req.id.length === 0) {
    return { code: 'MALFORMED_REQUEST', detail: 'missing id' };
  }
  if (typeof req.model !== 'string' || req.model.length === 0) {
    return { code: 'MALFORMED_REQUEST', detail: 'missing model' };
  }
  if (typeof req.purpose !== 'string' || req.purpose.length === 0) {
    // Absence is not a claim. Kilo speaks plain OpenAI and sends no purpose, so
    // the broker derives one deterministically from the request shape rather
    // than trusting the caller. An explicit but unknown purpose is still
    // rejected below.
    req.purpose = derivePurpose(req);
  }
  if (req.fallback === true || req.allowFallback === true) {
    return { code: 'FALLBACK_FORBIDDEN', detail: 'request permits paid fallback' };
  }
  if (!ALLOWED_MODELS.has(req.model)) {
    return { code: 'MODEL_NOT_AUTHORIZED', detail: `model not in allowlist: ${req.model}` };
  }
  if (BLOCKED_PURPOSES.has(req.purpose)) {
    return { code: 'PURPOSE_NOT_AUTHORIZED', detail: `purpose disabled in qualification config: ${req.purpose}` };
  }
  if (!ALLOWED_PURPOSES.has(req.purpose)) {
    return { code: 'PURPOSE_NOT_AUTHORIZED', detail: `purpose not in allowlist: ${req.purpose}` };
  }
  const maxTokens = req.maxTokens !== undefined ? req.maxTokens
    : (req.max_tokens !== undefined ? req.max_tokens : 256);
  if (!Number.isInteger(maxTokens) || maxTokens <= 0 || maxTokens > MAX_TOKENS) {
    return { code: 'SCOPE_EXCEEDED', detail: `maxTokens out of scope: ${req.maxTokens !== undefined ? req.maxTokens : req.max_tokens}` };
  }
  if (deadlineExpired()) {
    return { code: 'DEADLINE_EXCEEDED', detail: `wall-clock deadline expired: ${elapsedMs()}ms >= ${DEADLINE_MS}ms` };
  }
  // The one-time run identifier is the broker's, not the caller's. In
  // LIVE+ANONYMOUS every request must carry exactly the authorized run id, so a
  // provider response, a tool execution, a proof verification and a completion
  // marker can only ever be correlated to the single run the operator approved.
  if (AUTHORIZED_RUN_ID !== null && req.runId !== AUTHORIZED_RUN_ID) {
    return { code: 'RUN_ID_MISMATCH', detail: 'request run id is not the authorized run id' };
  }
  const runId = typeof req.runId === 'string' ? req.runId : 'default';
  const used = seen.get(runId) || 0;
  if (used >= MAX_CALLS_PER_RUN) {
    return { code: 'SCOPE_EXCEEDED', detail: `call budget exhausted for run ${runId}: ${used}/${MAX_CALLS_PER_RUN}` };
  }
  // Atomic reservation before dispatch. The slot is taken here, synchronously,
  // before any response is produced, so a later request can never observe a
  // stale count and overshoot the budget.
  //
  // The reservation is permanent once taken. A failed or ambiguous upstream
  // must not refund it, otherwise a caller could burn a slot on a request that
  // never completes and then dispatch a sixth time.
  seen.set(runId, used + 1);
  reserved.set(req.id, runId);
  try {
    persistState();
  } catch (e) {
    // The reservation is not durable, so it must not be spendable: roll it
    // back and deny rather than dispatch against an unrecorded slot.
    seen.set(runId, used);
    reserved.delete(req.id);
    return { code: 'BROKER_FAILURE', detail: `call reservation could not be persisted: ${e.message}` };
  }
  return null;
}

// Financial containment gate for genuine dispatch. Trusted provenance alone is
// never sufficient: the exact model must also carry a verified eligibility
// record in the read-only registry. The registry is never refreshed, widened or
// fabricated here, so an unregistered route fails closed.
function checkRouteEligibility(model) {
  let registry;
  try {
    const raw = fs.readFileSync(path.join(ROOT, 'evidence', 'conductor-route-registry.json'), 'utf8');
    registry = JSON.parse(raw).routes;
  } catch (e) {
    return { code: 'ELIGIBILITY_UNVERIFIED', detail: `route registry unreadable: ${e.message}` };
  }
  const verdict = routeEligibility.evaluateRouteEligibility({ model, registry });
  if (!verdict.eligible) {
    return { code: verdict.classification, detail: `route eligibility denied: ${verdict.reason}` };
  }
  return null;
}

// Exact-route temporary qualification exception for anonymous dispatch. This is
// deliberately NOT the production eligibility gate: production keeps requiring a
// proven provider-side zero-spend control plus a healthy quota and a verified
// no-paid-fallback guarantee, and is neither imported nor relaxed here. The
// exception covers one route id, one provider model and one endpoint, requires a
// boundedAnonymous registry record, a consumed operator authorization and fresh
// pricing evidence, and reports quota and paid-fallback as UNKNOWN rather than
// asserting them.
function checkQualificationException(model) {
  // r32: the qualification exception reads its OWN registry, never the production
  // one. r31 failed with ROUTE_NOT_REGISTERED because both gates shared
  // evidence/conductor-route-registry.json, so satisfying the exception required
  // editing the production registry. The production registry is no longer read
  // here at all, and checkRouteEligibility above is unchanged.
  const loaded = qualificationRouteRegistry.loadQualificationRegistry();
  if (!loaded.ok) {
    return { code: loaded.code, detail: `qualification registry refused: ${loaded.code}` };
  }
  const ineligible = qualificationRouteRegistry.assertProductionIneligible({ routes: loaded.routes });
  if (!ineligible.ok) {
    return { code: ineligible.code, detail: `qualification binding is production-eligible: ${ineligible.detail}` };
  }
  const registry = loaded.routes;
  let pricingBytes;
  let pricing;
  try {
    pricingBytes = fs.readFileSync(PRICING_EVIDENCE_PATH);
    pricing = JSON.parse(pricingBytes.toString('utf8'));
  } catch (e) {
    return { code: 'PRICING_EVIDENCE_UNAVAILABLE', detail: `pricing evidence unreadable: ${e.code || e.message}` };
  }
  const verdict = qualificationException.evaluateQualificationException({
    model,
    registry,
    authorization: { ok: true, code: 'AUTHORIZED', runId: AUTHORIZED_RUN_ID, auth: AUTHORIZATION.auth },
    pricing,
    pricingArtifactSha256: qualificationException.sha256(pricingBytes),
    requestedCalls: MAX_CALLS_PER_RUN,
    requestedDeadlineMs: DEADLINE_MS
  });
  if (!verdict.ok) {
    return { code: verdict.code, detail: `qualification exception denied: ${verdict.code}` };
  }
  return null;
}

function retryKey(req) {
  const payload = {};
  for (const k of Object.keys(req)) {
    if (k !== 'id') payload[k] = req[k];
  }
  // authorize() derives purpose when the caller omits it, between the
  // absorption check (pre-authorize) and recordLive (post-authorize);
  // derive identically here so both sides hash the dispatched payload.
  if (typeof payload.purpose !== 'string' || payload.purpose.length === 0) {
    payload.purpose = derivePurpose(payload);
  }
  return crypto.createHash('sha256').update(canonical(payload)).digest('hex');
}

// Retry absorption (LIVE only): the in-VM SDK retries an identical
// failed dispatch automatically; each retry previously burned a fresh
// budget slot (activation attempt 4: five slots in ~55s against a
// provider 503). An identical payload (transport id excluded) whose
// first dispatch already failed is answered from the recorded outcome
// — no budget consumed, no provider contact. Successes are never
// absorbed: a repeated success-seeking call is a new call. Mock mode
// is exempt (its tool-call sequencing counts distinct primaries).
function absorbedRetry(req, id) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) return null;
  let prior;
  try {
    prior = retryCache.get(retryKey(req));
  } catch {
    return null;
  }
  if (!prior) return null;
  // The template carries the first dispatch's outcome; for THIS id no
  // provider contact occurred, so contact flags are rewritten, not copied.
  const live = Object.assign({}, prior, {
    id, absorbedRetry: true, callConsumed: false, providerContacted: false, providerConfirmed: false
  });
  fs.writeFileSync(path.join(OUT_DIR, `${id}.json`), JSON.stringify(live, null, 2), 'utf8');
  audit({
    id,
    decision: 'FAIL',
    code: live.code,
    ...(live.gateCode ? { gateCode: live.gateCode } : {}),
    runId: AUTHORIZED_RUN_ID,
    model: req.model,
    purpose: req.purpose,
    authMode: AUTH_MODE,
    requestKeys: Object.keys(req).sort(),
    requestSha256: crypto.createHash('sha256').update(JSON.stringify(req)).digest('hex'),
    providerContacted: false,
    providerConfirmed: false,
    transportBoundary: REHEARSAL_REQUEST_FN ? 'SIMULATED' : 'LIVE',
    usageAvailable: false,
    callConsumed: false,
    absorbedRetry: true,
    callsUsed: seen.get(typeof req.runId === 'string' ? req.runId : 'default') || 0,
    callBudget: MAX_CALLS_PER_RUN,
    elapsedMs: elapsedMs(),
    deadlineMs: DEADLINE_MS,
    at: new Date().toISOString()
  });
  return live;
}

function recordLive(id, req, out, authMode) {
  const live = {
    id,
    ok: out.outcome === transport.OUTCOME.CONFIRMED || out.outcome === transport.OUTCOME.USAGE_UNAVAILABLE,
    code: out.outcome,
    // The transport's specific code (e.g. the anonymous gate's FINANCIAL_*
    // or PAYLOAD denial) rides along separately; outcome alone cannot
    // diagnose a withheld dispatch (activation attempt 3).
    ...(typeof out.code === 'string' && out.code ? { gateCode: out.code } : {}),
    model: req.model,
    purpose: req.purpose,
    detail: out.detail,
    deterministic: false,
    providerContacted: out.providerContacted === true,
    providerConfirmed: out.providerConfirmed === true,
    usage: out.usage || null,
    usageAvailable: Boolean(out.usage),
    content: out.content || null,
    callConsumed: true,
    authMode
  };
  if (out.toolCalls) live.tool_calls = out.toolCalls;
  fs.writeFileSync(path.join(OUT_DIR, `${id}.json`), JSON.stringify(live, null, 2), 'utf8');
  reserved.delete(id);
  audit({
    id,
    decision: live.ok ? 'ALLOW' : 'FAIL',
    code: out.outcome,
    ...(typeof out.code === 'string' && out.code ? { gateCode: out.code } : {}),
    runId: AUTHORIZED_RUN_ID,
    model: req.model,
    purpose: req.purpose,
    authMode,
    requestKeys: Object.keys(req).sort(),
    requestSha256: crypto.createHash('sha256').update(JSON.stringify(req)).digest('hex'),
    providerContacted: live.providerContacted,
    providerConfirmed: live.providerConfirmed,
    // The transport cannot distinguish the intercepted rehearsal boundary from a
    // real socket, so the audit states which boundary produced the response. A
    // providerContacted=true entry is only acceptable when this is SIMULATED.
    transportBoundary: REHEARSAL_REQUEST_FN ? 'SIMULATED' : 'LIVE',
    usageAvailable: live.usageAvailable,
    callConsumed: true,
    callsUsed: seen.get(typeof req.runId === 'string' ? req.runId : 'default'),
    callBudget: MAX_CALLS_PER_RUN,
    elapsedMs: elapsedMs(),
    deadlineMs: DEADLINE_MS,
    at: new Date().toISOString()
  });
  if (!live.ok) {
    try { retryCache.set(retryKey(req), live); } catch { /* outcome already recorded; absorption is best-effort */ }
  }
  return live;
}

// Synchronous sleep in bounded slices so a deadline can interrupt it. Atomics.wait
// is used because handle() is synchronous and must not yield to another drain.
function sleepMs(ms) {
  if (ms <= 0) return;
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

function handle(file) {
  return handleAsync(file);
}

async function handleAsync(file) {
  const id = path.basename(file, '.json');
  let req;
  try {
    let raw = fs.readFileSync(file, 'utf8');
    if (Buffer.byteLength(raw, 'utf8') > MAX_REQUEST_BYTES) {
      return deny(id, 'MALFORMED_REQUEST', `request exceeds ${MAX_REQUEST_BYTES} bytes`);
    }
    if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
    req = JSON.parse(raw);
  } catch (e) {
    return deny(id, 'MALFORMED_REQUEST', `unparseable JSON: ${e.message}`);
  }
  // The queue filename is the broker's correlation id for the response and
  // audit trail. A body claiming a different id would desynchronise
  // reservations, responses and audit entries, so refuse it outright.
  if (req && typeof req === 'object' && req.id !== undefined && req.id !== id) {
    return deny(id, 'MALFORMED_REQUEST', `request id does not match queue file ${id}`);
  }
  if (BROKER_MODE === 'LIVE') {
    const absorbed = absorbedRetry(req, id);
    if (absorbed) return absorbed;
  }
  const rejection = authorize(req);
  if (rejection) return deny(id, rejection.code, rejection.detail);

  // Deliberately delayed mock upstream. The slot is already reserved, so a
  // cancellation here consumes it: a cancelled call is never refunded.
  if (MOCK_DELAY_MS > 0) {
    const remaining = DEADLINE_MS - elapsedMs();
    sleepMs(Math.min(MOCK_DELAY_MS, Math.max(remaining, 0)));
    if (deadlineExpired()) {
      const cancelled = {
        id,
        ok: false,
        code: 'CANCELLED',
        model: req.model,
        purpose: req.purpose,
        detail: `in-flight request cancelled at deadline: ${elapsedMs()}ms >= ${DEADLINE_MS}ms`,
        callConsumed: true,
        providerContacted: false
      };
      fs.writeFileSync(path.join(OUT_DIR, `${id}.json`), JSON.stringify(cancelled, null, 2), 'utf8');
      reserved.delete(id);
      audit({
        id,
        decision: 'CANCEL',
        code: 'CANCELLED',
        model: req.model,
        purpose: req.purpose,
        callsUsed: seen.get(typeof req.runId === 'string' ? req.runId : 'default'),
        callBudget: MAX_CALLS_PER_RUN,
        elapsedMs: elapsedMs(),
        deadlineMs: DEADLINE_MS,
        at: new Date().toISOString()
      });
      return cancelled;
    }
  }

  // LIVE mode: the request has already passed every gate above. Contact the
  // pinned provider endpoint exactly once. No retry, no substitution, no
  // fallback to mock. The reservation stays consumed whatever the outcome.
  if (BROKER_MODE === 'LIVE') {
    const remaining = DEADLINE_MS - elapsedMs();
    if (remaining <= 0) {
      return deny(id, 'DEADLINE_EXCEEDED', `deadline expired before dispatch: ${elapsedMs()}ms`);
    }
    // Financial gate before any credential is read or any socket is opened. The
    // production gate applies to credential dispatch only; anonymous dispatch is
    // governed by the narrower exact-route exception below.
    if (AUTH_MODE !== 'ANONYMOUS') {
      const ineligible = checkRouteEligibility(req.model);
      if (ineligible) {
        return deny(id, ineligible.code, ineligible.detail);
      }
    }
    if (AUTH_MODE === 'ANONYMOUS') {
      // No credential store is touched in anonymous mode. The exact-route
      // qualification exception is required in addition to the run-id binding
      // already enforced in authorize().
      const exception = checkQualificationException(req.model);
      if (exception) {
        return deny(id, exception.code, exception.detail);
      }
      const anonArgs = {
        req,
        endpoint: PROVIDER_ENDPOINT,
        timeoutMs: remaining,
        remainingMs: remaining,
        runId: AUTHORIZED_RUN_ID,
        qualification: true
      };
      if (REHEARSAL_REQUEST_FN) anonArgs.requestFn = REHEARSAL_REQUEST_FN;
      const out = await transport.dispatchAnonymous(anonArgs);
      return recordLive(id, req, out, 'ANONYMOUS');
    }
    const cred = transport.loadCredential(process.env.CONDUCTOR_KILO_AUTH_PATH);
    if (!cred.ok) {
      return deny(id, cred.code, cred.detail);
    }
    const out = await transport.dispatch({
      req,
      token: cred.token,
      endpoint: PROVIDER_ENDPOINT,
      timeoutMs: remaining,
      remainingMs: remaining
    });
    return recordLive(id, req, out, 'CREDENTIAL');
  }

  const res = {
    id,
    ok: true,
    code: 'AUTHORIZED',
    model: req.model,
    purpose: req.purpose,
    content: `mock:${req.purpose}:${req.model}`,
    deterministic: true,
    providerContacted: false
  };
  // Deterministic structured tool call so a genuine Kilo request can exercise
  // one harmless tool execution inside the sandbox. The tool is a write of a
  // fixed literal into the run's own writable workspace; no host path, no
  // credential, no network. Only the primary purpose carries the tool call so
  // auxiliary requests stay plain text.
  //
  // The first primary call for a run returns the tool call; the second returns a
  // normal completion so the task can actually finish. Without this the model
  // would repeat the same tool call until the budget killed it, which proves
  // budget enforcement but never proves task completion.
  if (req.purpose === 'primary') {
    const runKey = typeof req.runId === 'string' ? req.runId : 'default';
    const priorPrimary = primarySeen.get(runKey) || 0;
    primarySeen.set(runKey, priorPrimary + 1);
    try { persistState(); } catch { /* tool-call sequencing only; the call budget was already persisted at reservation time */ }
    if (priorPrimary === 0) {
      res.tool_calls = [
        {
          id: `call_${id}`,
          type: 'function',
          function: {
            name: 'write',
            arguments: JSON.stringify({ filePath: 'proof.txt', content: 'OK' })
          }
        }
      ];
      res.finish_reason = 'tool_calls';
    } else {
      res.content = 'DONE';
      res.finish_reason = 'stop';
    }
  }
  try {
    fs.writeFileSync(path.join(OUT_DIR, `${id}.json`), JSON.stringify(res, null, 2), 'utf8');
  } catch (e) {
    // Dispatch failed after the slot was reserved. The call is NOT refunded:
    // an ambiguous upstream must not free a slot for a sixth dispatch.
    audit({
      id,
      decision: 'ERROR',
      code: 'DISPATCH_FAILED',
      detail: e.message,
      callConsumed: true,
      callsUsed: seen.get(typeof req.runId === 'string' ? req.runId : 'default'),
      callBudget: MAX_CALLS_PER_RUN,
      at: new Date().toISOString()
    });
    throw e;
  }
  reserved.delete(id);
  audit({
    id,
    decision: 'ALLOW',
    code: 'AUTHORIZED',
    model: req.model,
    purpose: req.purpose,
    callsUsed: seen.get(typeof req.runId === 'string' ? req.runId : 'default'),
    callBudget: MAX_CALLS_PER_RUN,
    elapsedMs: elapsedMs(),
    deadlineMs: DEADLINE_MS,
    at: new Date().toISOString()
  });
  return res;
}

let draining = false;

async function drain() {
  // Guard against overlapping cycles: two drains could otherwise both see the
  // same request file and the second unlink would throw ENOENT.
  if (draining) return 0;
  // No new dispatch after the deadline. Queued files stay queued rather than
  // being served late, and the refusal is recorded so it is observable even when
  // the deadline expires between the caller's check and this one.
  if (deadlineExpired()) {
    audit({ decision: 'STOP', code: 'DEADLINE_EXCEEDED', elapsedMs: elapsedMs(), deadlineMs: DEADLINE_MS, runId: AUTHORIZED_RUN_ID, at: new Date().toISOString() });
    return 0;
  }
  draining = true;
  try {
    if (!fs.existsSync(IN_DIR)) return 0;
    const files = fs.readdirSync(IN_DIR).filter((f) => f.endsWith('.json'));
    for (const f of files) {
      const p = path.join(IN_DIR, f);
      try {
        await handle(p);
      } catch (e) {
        audit({ id: path.basename(f, '.json'), decision: 'ERROR', code: 'BROKER_ERROR', detail: e.message, runId: AUTHORIZED_RUN_ID, at: new Date().toISOString() });
      }
      try {
        fs.unlinkSync(p);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
    return files.length;
  } finally {
    draining = false;
  }
}

fs.mkdirSync(IN_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

if (process.argv.includes('--once')) {
  // A deadline that has already expired is a refusal, and drain() records it.
  // Queued files still stay queued - nothing is dispatched or answered late.
  drain().then((n) => {
    console.log(JSON.stringify({ drained: n, elapsedMs: elapsedMs(), deadlineMs: DEADLINE_MS, callBudget: MAX_CALLS_PER_RUN, mode: BROKER_MODE }));
    process.exit(0);
  }).catch((e) => {
    console.error(JSON.stringify({ fatal: 'drain', detail: e.message }));
    process.exit(5);
  });
} else {

// Controlled worker cleanup: on deadline the timer is cleared, the stop is
// audited, and the process exits rather than lingering as an orphan.
const timer = setInterval(() => {
  if (deadlineExpired()) {
    clearInterval(timer);
    audit({ decision: 'STOP', code: 'DEADLINE_EXCEEDED', elapsedMs: elapsedMs(), deadlineMs: DEADLINE_MS, runId: AUTHORIZED_RUN_ID, at: new Date().toISOString() });
    console.log(JSON.stringify({ stopped: 'deadline', elapsedMs: elapsedMs(), deadlineMs: DEADLINE_MS }));
    process.exit(0);
  }
  drain().catch((e) => {
    audit({ decision: 'ERROR', code: 'BROKER_ERROR', detail: e.message, runId: AUTHORIZED_RUN_ID, at: new Date().toISOString() });
  });
}, 250);
process.on('SIGINT', () => { clearInterval(timer); process.exit(0); });
process.on('SIGTERM', () => { clearInterval(timer); process.exit(0); });
}
