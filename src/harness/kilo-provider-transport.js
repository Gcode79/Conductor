// Kilo provider transport: the ONLY module permitted to contact a provider.
//
// Isolated deliberately. Authorization, financial policy and call accounting stay
// in the broker; this module does one thing - turn an already-authorized request
// into exactly one outbound HTTPS call to the pinned gateway endpoint, and report
// precisely what happened.
//
// Rules enforced here:
//   - endpoint is pinned; a caller cannot override it, and redirects are refused
//   - the credential is read at call time from an explicitly supplied path and
//     is never logged, never placed in the child environment, never written to
//     a queue file or response artifact
//   - there is no default credential path: no tool's auth store is read unless
//     the caller names it, only a non-OAuth entry explicitly named "kilo" is
//     accepted, and an expired credential is refused
//   - exactly one attempt; no retry, no model substitution, no fallback
//   - the outcome is one of a closed set, and "unknown" is never reported as
//     success
//
// No network call happens unless dispatch() is called with mode LIVE.

const fs = require('node:fs');
const https = require('node:https');

const PINNED_ENDPOINT = 'https://ai-gateway.kilo.ai/api/v1';
const CHAT_PATH = '/chat/completions';

// Explicit authentication modes. CREDENTIAL is the existing behaviour and the
// default when no mode is set; ANONYMOUS is selected only by an explicit
// operator setting and never as a fallback from a missing credential.
const AUTH_MODES = Object.freeze(['CREDENTIAL', 'ANONYMOUS']);

// The Conductor route id and the provider's model id are distinct. Anonymous
// mode binds this exact pair; the route id is what the broker allowlists and the
// provider model id is the only value ever placed in the outbound request body.
const ANONYMOUS_ROUTE_ID = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const ANONYMOUS_PROVIDER_MODEL = 'nvidia/nemotron-3.5-super-vl:free';

// Pricing evidence must come from the official unauthenticated catalog endpoint
// documented at https://kilo.ai/docs/gateway/models-and-providers. The ':free'
// suffix alone is never accepted as pricing evidence.
const ANONYMOUS_PRICING_SOURCE = 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models';

// Caller-supplied fields that would steer authentication, destination, headers
// or model binding. Refused outright in anonymous mode.
const ANONYMOUS_FORBIDDEN_FIELDS = Object.freeze([
  'authorized', 'approved', 'isAuthorized', 'trusted', 'budget', 'callBudget', 'remainingCalls',
  'token', 'accessToken', 'access_token', 'credential', 'credentials', 'apiKey', 'api_key',
  'authorization', 'endpoint', 'baseURL', 'baseUrl', 'base_url', 'providerEndpoint',
  'authPath', 'credentialPath', 'authMode', 'authentication', 'auth', 'headers', 'cookie',
  'cookies', 'proxy', 'httpProxy', 'httpsProxy', 'noProxy', 'modelId', 'providerModel',
  'providerModelId', 'organizationId', 'orgId', 'byok', 'byokKey',
  'X-KiloCode-OrganizationId', 'x-kilocode-organizationid'
]);

const MODES = Object.freeze(['MOCK', 'LIVE']);

// Closed set of outcomes. Anything not listed here is a programming error.
const OUTCOME = Object.freeze({
  MOCK: 'MOCK_RESPONSE',
  DENIED: 'DENIED_BEFORE_DISPATCH',
  CONTACTED: 'PROVIDER_CONTACTED',
  CONFIRMED: 'PROVIDER_RESPONSE_CONFIRMED',
  USAGE_UNAVAILABLE: 'PROVIDER_USAGE_UNAVAILABLE',
  FAILED: 'PROVIDER_FAILED',
  UNKNOWN: 'PROVIDER_OUTCOME_UNKNOWN',
  CANCELLED: 'PROVIDER_CANCELLED',
  RATE_LIMITED: 'PROVIDER_RATE_LIMITED',
  QUOTA_EXHAUSTED: 'PROVIDER_QUOTA_EXHAUSTED'
});

// Fail closed: an absent, empty or unrecognised mode is not a default.
function resolveMode(raw) {
  if (typeof raw !== 'string' || raw.length === 0) {
    return { ok: false, code: 'MODE_MISSING', detail: 'CONDUCTOR_BROKER_MODE is not set' };
  }
  const mode = raw.trim().toUpperCase();
  if (!MODES.includes(mode)) {
    return { ok: false, code: 'MODE_INVALID', detail: `unrecognised mode "${raw}"` };
  }
  return { ok: true, mode };
}

// Authentication mode resolution. An absent setting keeps the existing
// credential behaviour; anonymous access is never inferred from a missing
// credential. An unrecognised value fails closed.
function resolveAuthMode(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, mode: 'CREDENTIAL' };
  }
  const mode = String(raw).trim().toUpperCase();
  if (!AUTH_MODES.includes(mode)) {
    return { ok: false, code: 'AUTH_MODE_INVALID', detail: `unrecognised auth mode "${raw}"` };
  }
  return { ok: true, mode };
}

// Exact approved model binding for anonymous mode. Only the Conductor route id
// is accepted; the provider model id alone is not a route id and is refused.
function resolveAnonymousModel(model) {
  if (model === ANONYMOUS_ROUTE_ID) {
    return { ok: true, routeId: ANONYMOUS_ROUTE_ID, providerModel: ANONYMOUS_PROVIDER_MODEL };
  }
  return {
    ok: false,
    code: 'MODEL_NOT_AUTHORIZED',
    detail: `anonymous mode only permits ${ANONYMOUS_ROUTE_ID}`
  };
}

// Pricing evidence validation. Fail closed on missing, untrusted, stale,
// ambiguous or nonzero evidence. A ':free' suffix is never sufficient on its
// own: the record must bind both ids and carry explicit zero input and output
// prices from the official catalog.
function evaluateAnonymousPricingEvidence(evidence, opts = {}) {
  const routeId = opts.routeId || ANONYMOUS_ROUTE_ID;
  const providerModel = opts.providerModel || ANONYMOUS_PROVIDER_MODEL;
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const fail = (code, detail) => ({ ok: false, code, detail });

  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return fail('PRICING_EVIDENCE_UNAVAILABLE', 'pricing evidence missing');
  }
  if (evidence.source !== ANONYMOUS_PRICING_SOURCE) {
    return fail('PRICING_EVIDENCE_UNTRUSTED', `pricing evidence source is not the official catalog: ${String(evidence.source)}`);
  }
  const retrievedAt = Date.parse(evidence.retrievedAt);
  if (!Number.isFinite(retrievedAt)) {
    return fail('PRICING_EVIDENCE_STALE', 'pricing evidence retrievedAt is not a valid timestamp');
  }
  if (!Number.isFinite(evidence.maxAgeMs) || evidence.maxAgeMs <= 0) {
    return fail('PRICING_EVIDENCE_STALE', 'pricing evidence maxAgeMs missing or invalid');
  }
  const age = nowMs - retrievedAt;
  if (age < 0) {
    return fail('PRICING_EVIDENCE_STALE', 'pricing evidence retrievedAt is in the future');
  }
  if (age > evidence.maxAgeMs) {
    return fail('PRICING_EVIDENCE_STALE', `pricing evidence expired: age ${Math.round(age / 1000)}s exceeds maxAgeMs ${Math.round(evidence.maxAgeMs / 1000)}s`);
  }
  if (!Array.isArray(evidence.models)) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'pricing evidence has no model list');
  }
  const matches = evidence.models.filter((m) => m && (m.routeId === routeId || m.providerModelId === providerModel));
  if (matches.length === 0) {
    return fail('PRICING_EVIDENCE_UNAVAILABLE', `no pricing evidence for ${routeId}`);
  }
  if (matches.length > 1) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'conflicting pricing evidence records');
  }
  const rec = matches[0];
  if (rec.routeId !== routeId || rec.providerModelId !== providerModel) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'pricing evidence model binding mismatch');
  }
  const inPrice = rec.inputPricePerMillion;
  const outPrice = rec.outputPricePerMillion;
  if (typeof inPrice !== 'number' || !Number.isFinite(inPrice)
    || typeof outPrice !== 'number' || !Number.isFinite(outPrice)) {
    return fail('PRICING_EVIDENCE_AMBIGUOUS', 'pricing evidence is missing numeric input/output prices');
  }
  if (inPrice !== 0 || outPrice !== 0) {
    return fail('PRICING_EVIDENCE_NONZERO', `pricing evidence reports nonzero price: input=${inPrice} output=${outPrice}`);
  }
  for (const key of ['inputPrice', 'outputPrice', 'price', 'cost', 'costMicrodollars']) {
    if (rec[key] !== undefined && rec[key] !== 0) {
      return fail('PRICING_EVIDENCE_AMBIGUOUS', `pricing evidence has conflicting field ${key}=${String(rec[key])}`);
    }
  }
  return { ok: true, eligible: false, scope: 'INPUT_OUTPUT_ONLY', routeId, providerModel, retrievedAt: evidence.retrievedAt };
}

// Endpoint pinning. A caller-supplied endpoint is refused rather than ignored.
function resolveEndpoint(requested) {
  if (requested === undefined || requested === null) {
    return { ok: true, endpoint: PINNED_ENDPOINT };
  }
  if (typeof requested !== 'string' || requested.trim().replace(/\/+$/, '') !== PINNED_ENDPOINT) {
    return { ok: false, code: 'ENDPOINT_NOT_AUTHORIZED', detail: 'endpoint override refused' };
  }
  return { ok: true, endpoint: PINNED_ENDPOINT };
}

// Reads the bearer token at call time from an explicitly supplied credential
// file. Returns the token to the caller only; it is never logged and never
// serialised into any artifact.
//
// Fail closed: there is no default path to Kilo's or any other tool's auth
// store, and no credential is invented or provisioned here. Only a top-level
// entry explicitly named "kilo" is considered, its type must be "api" (an
// OAuth entry is never accepted), and an expiry, when present, must be in the
// future. No documented sanctioned Kilo credential interface exists, so LIVE
// without an explicitly supplied fixture path returns CREDENTIAL_UNAVAILABLE.
function loadCredential(authPath, nowMs) {
  if (typeof authPath !== 'string' || authPath.trim().length === 0) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'no credential path supplied' };
  }
  let raw;
  try {
    raw = fs.readFileSync(authPath, 'utf8');
  } catch (e) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: `credential store unreadable: ${e.code || 'error'}` };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'credential store is not JSON' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'credential store is not an object' };
  }
  const entry = parsed.kilo;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'no Kilo credential entry' };
  }
  const type = typeof entry.type === 'string' ? entry.type.trim().toLowerCase() : '';
  if (type === 'oauth') {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'oauth credential refused' };
  }
  if (type !== 'api') {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'unsupported Kilo credential type' };
  }
  const token = typeof entry.key === 'string' ? entry.key : null;
  if (!token || token.length < 16) {
    return { ok: false, code: 'CREDENTIAL_UNAVAILABLE', detail: 'no usable Kilo API key' };
  }
  if (entry.expires !== undefined && entry.expires !== null) {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (typeof entry.expires !== 'number' || !Number.isFinite(entry.expires) || entry.expires <= now) {
      return { ok: false, code: 'CREDENTIAL_EXPIRED', detail: 'Kilo credential expired' };
    }
  }
  return { ok: true, token };
}

// Redacts anything that looks like a bearer token from a string before it can
// reach a log, an audit line or a response artifact.
function redact(text) {
  if (typeof text !== 'string') return text;
  return text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer <redacted>')
    .replace(/\beyJ[A-Za-z0-9._~+/=-]{16,}/g, '<redacted-jwt>');
}

function buildBody(req) {
  const body = {
    model: req.model,
    messages: Array.isArray(req.messages) ? req.messages : [],
    stream: false
  };
  if (req.tools !== undefined) body.tools = req.tools;
  if (req.tool_choice !== undefined) body.tool_choice = req.tool_choice;
  const maxTokens = req.maxTokens !== undefined ? req.maxTokens : req.max_tokens;
  if (maxTokens !== undefined) body.max_tokens = maxTokens;
  return body;
}

function findAnonymousOverride(req) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) return null;
  for (const field of ANONYMOUS_FORBIDDEN_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(req, field)) return field;
  }
  return null;
}

// Any cost field present in an anonymous response must be a finite number equal
// to zero. A nonzero or non-numeric cost is a financial stop.
function inspectAnonymousCost(parsed) {
  const candidates = [];
  const push = (label, value) => {
    if (value !== undefined && value !== null) candidates.push([label, value]);
  };
  push('cost', parsed.cost);
  push('cost_microdollars', parsed.cost_microdollars);
  push('costMicrodollars', parsed.costMicrodollars);
  if (parsed.usage && typeof parsed.usage === 'object') {
    push('usage.cost', parsed.usage.cost);
    push('usage.cost_microdollars', parsed.usage.cost_microdollars);
    push('usage.costMicrodollars', parsed.usage.costMicrodollars);
    push('usage.total_cost', parsed.usage.total_cost);
  }
  for (const [label, value] of candidates) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { ok: false, detail: `financial ambiguity: ${label} is not a finite number` };
    }
    if (value !== 0) {
      return { ok: false, detail: `nonzero cost reported: ${label}=${value}` };
    }
  }
  return { ok: true };
}

// Anonymous response validation. Stricter than credential mode: the response
// must name the exact bound provider model, must carry usage accounting, must
// not report BYOK or nonzero cost, and must not be a quota/rate-limit stop.
function evaluateAnonymousResponse(status, text) {
  const base = { providerContacted: true, providerConfirmed: false };
  if (status === 429) {
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* non-JSON body */ }
    const errCode = parsed && parsed.error && typeof parsed.error === 'object'
      ? parsed.error.code
      : (parsed && parsed.error_type);
    const quota = errCode === 'PROMOTION_MODEL_LIMIT_REACHED'
      || /PROMOTION_MODEL_LIMIT_REACHED|quota/i.test(text);
    return Object.assign(base, {
      outcome: quota ? OUTCOME.QUOTA_EXHAUSTED : OUTCOME.RATE_LIMITED,
      detail: redact(`provider rate limited (429${quota ? ', quota exhausted' : ''}): ${text.slice(0, 200)}`)
    });
  }
  if (status < 200 || status >= 300) {
    const label = status === 402
      ? 'payment required'
      : (status === 401 || status === 403 ? 'authentication refused' : 'provider status');
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: redact(`${label} ${status}: ${text.slice(0, 200)}`)
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return Object.assign(base, { outcome: OUTCOME.UNKNOWN, detail: 'provider returned unparseable body' });
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return Object.assign(base, { outcome: OUTCOME.UNKNOWN, detail: 'provider returned non-object body' });
  }
  if (parsed.error !== undefined) {
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: redact(`provider returned an error object: ${text.slice(0, 200)}`)
    });
  }
  if (parsed.model !== ANONYMOUS_PROVIDER_MODEL) {
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: `unexpected response: model mismatch (expected ${ANONYMOUS_PROVIDER_MODEL}, got ${String(parsed.model)})`
    });
  }
  const cost = inspectAnonymousCost(parsed);
  if (!cost.ok) {
    return Object.assign(base, { outcome: OUTCOME.FAILED, detail: cost.detail });
  }
  const usage = parsed.usage;
  if (usage && usage.is_byok === true) {
    return Object.assign(base, { outcome: OUTCOME.FAILED, detail: 'unexpected response: BYOK reported on an anonymous request' });
  }
  const hasUsage = usage && typeof usage === 'object'
    && Number.isFinite(usage.prompt_tokens)
    && (Number.isFinite(usage.total_tokens) || Number.isFinite(usage.completion_tokens));
  if (!hasUsage) {
    return Object.assign(base, {
      outcome: OUTCOME.FAILED,
      detail: 'financial ambiguity: usage accounting absent from provider response'
    });
  }
  if (!Array.isArray(parsed.choices) || parsed.choices.length === 0) {
    return Object.assign(base, { outcome: OUTCOME.FAILED, detail: 'unexpected response: no choices' });
  }
  const choice = parsed.choices[0];
  const message = choice && choice.message ? choice.message : null;
  return Object.assign(base, {
    outcome: OUTCOME.CONFIRMED,
    detail: 'anonymous response with usage; no nonzero cost observed',
    providerConfirmed: true,
    usage: {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      totalTokens: usage.total_tokens
    },
    content: message && typeof message.content === 'string' ? redact(message.content) : null,
    toolCalls: message && Array.isArray(message.tool_calls) ? message.tool_calls : null
  });
}

// One attempt. Resolves with a closed-set outcome; never throws.
function performDispatch({ req, token, anonymous, endpoint, timeoutMs, remainingMs, allowInsecureLoopback, expectedRunId, qualification, requestFn, benchmarkScope }) {
  return new Promise((resolve) => {
    const budget = Math.max(1, Math.min(timeoutMs || 30000, remainingMs || 30000));
    let settled = false;
    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    let binding = null;
    if (anonymous) {
      // Anonymous mode: exact endpoint pinning, no credential, no loopback
      // fixture, no caller-supplied override, exact approved model binding.
      if (endpoint !== undefined && endpoint !== null && endpoint !== PINNED_ENDPOINT) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: 'ENDPOINT_NOT_AUTHORIZED',
          detail: 'anonymous mode requires the exact pinned HTTPS endpoint',
          providerContacted: false
        });
      }
      if (token !== undefined && token !== null) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: 'AUTH_OVERRIDE_REFUSED',
          detail: 'anonymous mode refuses a credential',
          providerContacted: false
        });
      }
      if (allowInsecureLoopback === true) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: 'ENDPOINT_NOT_AUTHORIZED',
          detail: 'anonymous mode does not permit loopback fixtures',
          providerContacted: false
        });
      }
      const override = findAnonymousOverride(req);
      if (override) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: 'AUTH_OVERRIDE_REFUSED',
          detail: `caller-supplied override refused: ${override}`,
          providerContacted: false
        });
      }
      if (req && (req.fallback === true || req.allowFallback === true)) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: 'FALLBACK_FORBIDDEN',
          detail: 'request permits paid fallback',
          providerContacted: false
        });
      }
      binding = resolveAnonymousModel(req && req.model);
      if (!binding.ok) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: binding.code,
          detail: binding.detail,
          providerContacted: false
        });
      }
    }

    let url;
    try {
      url = new URL((anonymous ? PINNED_ENDPOINT : (endpoint || PINNED_ENDPOINT)) + CHAT_PATH);
    } catch {
      return finish({ outcome: OUTCOME.FAILED, detail: 'endpoint unparseable', providerContacted: false });
    }

    // Endpoint guard. The pinned gateway is always allowed. Anything else is
    // refused unless the caller explicitly opted into an insecure loopback
    // fixture, which only the offline tests do. A production caller cannot reach
    // an arbitrary host through this function.
    const isPinned = url.origin === new URL(PINNED_ENDPOINT).origin;
    if (anonymous) {
      if (!isPinned || url.protocol !== 'https:'
        || url.pathname !== new URL(PINNED_ENDPOINT).pathname + CHAT_PATH) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: 'ENDPOINT_NOT_AUTHORIZED',
          detail: 'anonymous mode requires the exact pinned HTTPS endpoint',
          providerContacted: false
        });
      }
    } else {
      const isLoopbackFixture = allowInsecureLoopback === true
        && url.protocol === 'http:'
        && (url.hostname === '127.0.0.1' || url.hostname === 'localhost');
      if (!isPinned && !isLoopbackFixture) {
        return finish({
          outcome: OUTCOME.DENIED,
          code: 'ENDPOINT_NOT_AUTHORIZED',
          detail: 'endpoint is neither the pinned gateway nor an authorized loopback fixture',
          providerContacted: false
        });
      }
    }

    const bodyReq = anonymous ? Object.assign({}, req, { model: binding.providerModel }) : req;
    const payload = JSON.stringify(buildBody(bodyReq));
    const headers = {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(payload)
    };
    if (!anonymous) headers.authorization = `Bearer ${token}`;
    headers.accept = 'application/json';
    const options = {
      method: 'POST',
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname,
      headers,
      timeout: budget
    };
    if (anonymous) {
      // No inherited agent, proxy or ambient headers: a fresh non-keepalive
      // connection with TLS verification explicitly enabled.
      options.agent = false;
      options.rejectUnauthorized = true;
    }

    let contacted = false;
    // The qualification gate is mandatory for real dispatch and for every
    // dispatch that declares itself part of the qualification path, including
    // the rehearsal seam. The flag can only add the gate, never remove it: an
    // injected fixture request function with no qualification flag is a
    // component fixture that cannot reach the provider.
    const gateRequired = typeof requestFn !== 'function' || qualification === true || Boolean(benchmarkScope);
    if (anonymous && gateRequired) {
      // The r46 qualification gate is unchanged and remains the default. A
      // benchmark dispatch may instead satisfy an explicitly supplied
      // benchmark-scoped authorization, but only when that artifact authenticates
      // against the fixed operator key, is already consumed through the shared
      // atomic marker, still reconciles with the pricing, source, freeze,
      // attestation and readiness bytes on disk, and binds the request actually
      // being sent. Shape validation alone is not authorization. It is never
      // honoured for a dispatch that declares itself part of the qualification
      // path, and any failure falls through to the r46 gate rather than around it.
      const scoped = benchmarkScope && qualification !== true
        ? require('./benchmark-authorization').authorizeDispatch(benchmarkScope, {
          runId: expectedRunId,
          request: req
        })
        : { ok: false, code: 'BENCHMARK_SCOPE_ABSENT' };
      if (scoped.ok !== true) {
        const gate = require('./anonymous-qualification').preflight(req, { expectedRunId: expectedRunId });
        if (!gate.ok) {
          return finish({
            outcome: OUTCOME.DENIED,
            code: gate.code,
            detail: `anonymous qualification withheld (benchmark scope ${scoped.code})`,
            providerContacted: false
          });
        }
      }
    }
    const makeRequest = typeof requestFn === 'function'
      ? requestFn
      : (url.protocol === 'http:' ? require('node:http').request : https.request);
    const request = makeRequest(options, (response) => {
      contacted = true;
      const chunks = [];
      response.on('data', (c) => chunks.push(c));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        const status = response.statusCode;
        if (status >= 300 && status < 400) {
          return finish({
            outcome: OUTCOME.FAILED,
            detail: `redirect refused (${status})`,
            providerContacted: true,
            providerConfirmed: false
          });
        }
        if (anonymous) {
          return finish(evaluateAnonymousResponse(status, text));
        }
        if (status < 200 || status >= 300) {
          return finish({
            outcome: OUTCOME.FAILED,
            detail: redact(`provider status ${status}: ${text.slice(0, 200)}`),
            providerContacted: true,
            providerConfirmed: false
          });
        }
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          return finish({
            outcome: OUTCOME.UNKNOWN,
            detail: 'provider returned unparseable body',
            providerContacted: true,
            providerConfirmed: false
          });
        }
        const usage = parsed && parsed.usage;
        const hasUsage = usage && typeof usage === 'object'
          && (Number.isFinite(usage.prompt_tokens) || Number.isFinite(usage.total_tokens));
        const choice = parsed && Array.isArray(parsed.choices) ? parsed.choices[0] : null;
        const message = choice && choice.message ? choice.message : null;
        return finish({
          outcome: hasUsage ? OUTCOME.CONFIRMED : OUTCOME.USAGE_UNAVAILABLE,
          detail: hasUsage ? 'provider response confirmed with usage' : 'provider response confirmed, usage absent',
          providerContacted: true,
          providerConfirmed: true,
          usage: hasUsage ? {
            promptTokens: usage.prompt_tokens,
            completionTokens: usage.completion_tokens,
            totalTokens: usage.total_tokens
          } : null,
          content: message && typeof message.content === 'string' ? redact(message.content) : null,
          toolCalls: message && Array.isArray(message.tool_calls) ? message.tool_calls : null
        });
      });
    });

    request.on('timeout', () => {
      request.destroy();
      finish({
        outcome: contacted ? OUTCOME.UNKNOWN : OUTCOME.CANCELLED,
        detail: `timeout after ${budget}ms`,
        providerContacted: contacted,
        providerConfirmed: false
      });
    });
    request.on('error', (e) => {
      finish({
        outcome: contacted ? OUTCOME.UNKNOWN : OUTCOME.FAILED,
        detail: redact(`transport error: ${e.code || e.message}`),
        providerContacted: contacted,
        providerConfirmed: false
      });
    });

    request.write(payload);
    request.end();
  });
}

function dispatch({ req, token, endpoint, timeoutMs, remainingMs, allowInsecureLoopback, requestFn }) {
  return performDispatch({ req, token, anonymous: false, endpoint, timeoutMs, remainingMs, allowInsecureLoopback, requestFn });
}

// Anonymous dispatch: no credential argument is accepted. Any attempt to pass
// one, or to opt into a loopback fixture, is refused before a request exists.
function dispatchAnonymous(args = {}) {
  const refused = (code, detail) => Promise.resolve({
    outcome: OUTCOME.DENIED,
    code,
    detail,
    providerContacted: false
  });
  if (args.token !== undefined && args.token !== null) {
    return refused('AUTH_OVERRIDE_REFUSED', 'anonymous mode refuses a credential');
  }
  if (args.allowInsecureLoopback === true) {
    return refused('ENDPOINT_NOT_AUTHORIZED', 'anonymous mode does not permit loopback fixtures');
  }
  for (const key of ['authorization', 'headers', 'cookie', 'cookies', 'proxy']) {
    if (Object.prototype.hasOwnProperty.call(args, key)) {
      return refused('AUTH_OVERRIDE_REFUSED', `caller-supplied override refused: ${key}`);
    }
  }
  return performDispatch({
    req: args.req,
    token: undefined,
    anonymous: true,
    endpoint: args.endpoint,
    timeoutMs: args.timeoutMs,
    remainingMs: args.remainingMs,
    expectedRunId: args.runId,
    qualification: args.qualification === true,
    benchmarkScope: args.benchmarkScope,
    requestFn: args.requestFn
  });
}

module.exports = {
  PINNED_ENDPOINT,
  MODES,
  AUTH_MODES,
  ANONYMOUS_ROUTE_ID,
  ANONYMOUS_PROVIDER_MODEL,
  ANONYMOUS_PRICING_SOURCE,
  OUTCOME,
  resolveMode,
  resolveAuthMode,
  resolveEndpoint,
  resolveAnonymousModel,
  evaluateAnonymousPricingEvidence,
  evaluateAnonymousResponse,
  loadCredential,
  redact,
  dispatch,
  dispatchAnonymous
};
