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
const path = require('node:path');
const https = require('node:https');
const { sha256Bytes } = require('../core/canonical');

const ROOT = path.resolve(__dirname, '../..');
const {
  PINNED_ENDPOINT,
  MAX_RESPONSE_BYTES,
  CHAT_PATH,
  AUTH_MODES,
  ANONYMOUS_ROUTE_ID,
  ANONYMOUS_PROVIDER_MODEL,
  ANONYMOUS_PRICING_SOURCE,
  ANONYMOUS_FORBIDDEN_FIELDS,
  MODES,
  OUTCOME
} = require('./kilo-provider-constants');
const { loadCredential, redact } = require('./kilo-provider-credential');
const { evaluateAnonymousPricingEvidence, evaluateAnonymousResponse } = require('./kilo-provider-pricing');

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

// Benchmark qualification gate (C-010): route-level exception evaluation
// instead of the r46 exact-payload contract. Inputs are loaded from the
// FIXED evidence paths inside this module when not injected (tests inject
// fixtures); no caller-asserted verdict is ever trusted. The evaluator
// (qualification-exception.js) re-checks registry binding, authorization
// validity + pricing-SHA binding, pricing freshness and limit caps.
function loadBenchmarkGateInputs(nowMs = Date.now()) {
  try {
    const registry = require('./qualification-route-registry').loadQualificationRegistry();
    if (!registry.ok) return { error: registry.code };
    const authorization = require('./qualification-authorization').loadAuthorization({ nowMs });
    let pricingBytes;
    try {
      pricingBytes = fs.readFileSync(path.join(ROOT, 'evidence', 'kilo-anonymous-pricing.json'));
    } catch {
      return { error: 'PRICING_EVIDENCE_UNAVAILABLE' };
    }
    let pricing;
    try {
      pricing = JSON.parse(pricingBytes.toString('utf8'));
    } catch {
      return { error: 'PRICING_EVIDENCE_UNAVAILABLE' };
    }
    return {
      registryRoutes: registry.routes,
      authorization,
      pricing,
      pricingArtifactSha256: sha256Bytes(pricingBytes)
    };
  } catch {
    return { error: 'UNVERIFIED' };
  }
}

function evaluateBenchmarkGate({ req, expectedRunId, nowMs = Date.now(), registryRoutes, authorization, pricing, pricingArtifactSha256, requestedCalls, requestedDeadlineMs } = {}) {
  const deny = (code, detail) => ({ ok: false, code, detail: detail || null, providerContacted: false });
  try {
    if (expectedRunId !== undefined) {
      const auth = require('./qualification-authorization');
      if (typeof expectedRunId !== 'string' || !auth.UUID_V4.test(expectedRunId)) return deny('RUN_ID_MISMATCH');
      if (req && req.runId !== undefined && req.runId !== expectedRunId) return deny('RUN_ID_MISMATCH');
    }
    let routes = registryRoutes;
    let authz = authorization;
    let pricingDoc = pricing;
    let pricingSha = pricingArtifactSha256;
    if (routes === undefined || authz === undefined || pricingDoc === undefined || pricingSha === undefined) {
      const loaded = loadBenchmarkGateInputs(nowMs);
      if (loaded.error) return deny(loaded.error);
      if (routes === undefined) routes = loaded.registryRoutes;
      if (authz === undefined) authz = loaded.authorization;
      if (pricingDoc === undefined) pricingDoc = loaded.pricing;
      if (pricingSha === undefined) pricingSha = loaded.pricingArtifactSha256;
    }
    const verdict = require('./qualification-exception').evaluateQualificationException({
      model: req && req.model,
      registry: routes,
      authorization: authz,
      pricing: pricingDoc,
      pricingArtifactSha256: pricingSha,
      nowMs,
      requestedCalls,
      requestedDeadlineMs
    });
    if (!verdict.ok) return deny(verdict.code, verdict.detail);
    return { ok: true, code: verdict.code, providerContacted: false };
  } catch {
    return deny('UNVERIFIED');
  }
}

// One attempt. Resolves with a closed-set outcome; never throws.
function performDispatch({ req, token, anonymous, endpoint, timeoutMs, remainingMs, allowInsecureLoopback, expectedRunId, qualification, requestFn }) {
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
    //
    // qualification:'benchmark' (C-010 path) substitutes the audited
    // route-level exception evaluation for the r46 exact-payload check:
    // financial bindings (registry route, fresh pricing bound by SHA to the
    // operator authorization, call/deadline caps) are retained; the task
    // contract is enforced by the benchmark broker/shim above this layer.
    // A fixture requestFn still bypasses every gate (component fixture).
    const benchmarkMode = qualification === 'benchmark';
    const gateRequired = benchmarkMode
      ? typeof requestFn !== 'function'
      : (typeof requestFn !== 'function' || qualification === true);
    if (anonymous && gateRequired) {
      const gate = benchmarkMode
        ? evaluateBenchmarkGate({ req, expectedRunId: expectedRunId })
        : require('./anonymous-qualification').preflight(req, { expectedRunId: expectedRunId });
      if (!gate.ok) {
        return finish({ outcome: OUTCOME.DENIED, code: gate.code, detail: benchmarkMode ? 'benchmark qualification withheld' : 'anonymous qualification withheld', providerContacted: false });
      }
    }
    const makeRequest = typeof requestFn === 'function'
      ? requestFn
      : (url.protocol === 'http:' ? require('node:http').request : https.request);
    const request = makeRequest(options, (response) => {
      contacted = true;
      const chunks = [];
      let totalBytes = 0;
      response.on('data', (c) => {
        totalBytes += Buffer.byteLength(c);
        if (totalBytes > MAX_RESPONSE_BYTES) {
          request.destroy();
          finish({
            outcome: OUTCOME.UNKNOWN,
            detail: `provider response exceeds ${MAX_RESPONSE_BYTES} bytes`,
            providerContacted: true,
            providerConfirmed: false
          });
          return;
        }
        chunks.push(c);
      });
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
    qualification: args.qualification === 'benchmark' ? 'benchmark' : (args.qualification === true),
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
  dispatchAnonymous, evaluateBenchmarkGate
};
