'use strict';

// Route preflight for live benchmark runs (codifies the F-10 gate from
// docs/PREMIUM-QUALIFICATION.md, 2026-12-31): before spending an attempt,
// prove the model route actually answers with ONE minimal inference
// request. Eight F-09 attempts died pre-dispatch on provider cooldown —
// each burning ~225 s inside Kilo's internal retries before surfacing
// the error, and each recorded as a MISSION_FAIL that proved nothing.
// A 20 s preflight attributable failure (ROUTE_COOLDOWN /
// ROUTE_UNREACHABLE / ROUTE_AUTH / ...) replaces that: zero dispatches,
// seconds spent, cause named.
//
// Resolution reads the same provider config the runner provisions into
// the scratch Kilo home: fragment options.baseURL/apiKey (with
// `{env:NAME}` interpolation), falling back to the copied auth.json
// key, falling back to the OpenRouter API base. The benchmark route is
// Kilo -> OpenRouter API/free router directly; local OmniRoute state is
// not in this path and is never consulted.

const fs = require('node:fs');
const path = require('node:path');

function interpolateEnv(value, env = process.env) {
  if (typeof value !== 'string') return value;
  const m = value.match(/^\{env:([A-Za-z_][A-Za-z0-9_]*)\}$/);
  return m ? (env[m[1]] ?? null) : value;
}

function resolveRouteProbeTarget({ providerConfig, model, provisionedDirs = [], env = process.env, readFileSync = fs.readFileSync } = {}) {
  const providerId = String(model || '').split('/')[0];
  const fragment = (providerConfig && providerConfig.provider && providerConfig.provider[providerId]) || null;
  const options = (fragment && fragment.options) || {};
  const baseUrl = interpolateEnv(options.baseURL || options.baseUrl || null, env) || 'https://openrouter.ai/api/v1';
  let apiKey = interpolateEnv(options.apiKey ?? null, env);
  if (!apiKey) {
    for (const dir of provisionedDirs) {
      try {
        const auth = JSON.parse(readFileSync(path.join(dir, 'auth.json'), 'utf8'));
        const entry = auth[providerId];
        const key = entry && (entry.key || entry.access);
        if (key) { apiKey = interpolateEnv(key, env); break; }
      } catch { /* try next dir */ }
    }
  }
  if (!apiKey) {
    const e = new Error(`route preflight unconfigured: no API key resolvable for provider "${providerId}" (fragment options.apiKey or provisioned auth.json)`);
    e.code = 'ROUTE_PREFLIGHT_UNCONFIGURED';
    throw e;
  }
  const modelStr = String(model || '');
  const slash = modelStr.indexOf('/');
  const modelId = slash >= 0 ? modelStr.slice(slash + 1) : modelStr;
  return { baseUrl: String(baseUrl).replace(/\/+$/, ''), apiKey: String(apiKey), modelId, providerId };
}

// Only a short snippet of the probe body is ever classified (<=300
// chars), so cap the buffered body: an unbounded or slow-drip
// provider response must not hang or OOM the preflight. The caller's
// abort timer stays armed across the read (it previously cleared
// before the body was read, leaving the read untimeouted).
const MAX_PROBE_BODY_BYTES = 256 * 1024;

async function readCappedText(res, maxBytes) {
  const reader = res && res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
  if (!reader) {
    // Injected/fake fetch implementations without streams: text() is
    // the only surface available; slice after the fact.
    return String((await res.text()) || '').slice(0, maxBytes);
  }
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const before = total;
    total += value.byteLength;
    chunks.push(total <= maxBytes ? value : value.subarray(0, Math.max(0, maxBytes - before)));
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* already terminal */ }
      break;
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function probeRoute({ fetchImpl, baseUrl, apiKey, modelId, timeoutMs = 20000 } = {}) {
  const f = fetchImpl || globalThis.fetch;
  if (typeof f !== 'function') {
    return { ok: false, code: 'ROUTE_UNREACHABLE', status: null, detail: 'no fetch implementation available (Node >= 18 required)', latencyMs: 0 };
  }
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await f(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: modelId, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    const aborted = (e && e.name === 'AbortError') || ctrl.signal.aborted;
    return { ok: false, code: aborted ? 'ROUTE_TIMEOUT' : 'ROUTE_UNREACHABLE', status: null, detail: String((e && e.message) || e).slice(0, 300), latencyMs: Date.now() - started };
  }
  let body = '';
  try { body = await readCappedText(res, MAX_PROBE_BODY_BYTES); } catch { /* status still usable */ }
  clearTimeout(timer);
  const snippet = String(body || '').slice(0, 300);
  if (res.ok) return { ok: true, code: 'ROUTE_OK', status: res.status, detail: null, latencyMs: Date.now() - started };
  let code = `ROUTE_HTTP_${res.status}`;
  if (res.status === 429) code = /cool|rate|quota|limit/i.test(snippet) ? 'ROUTE_COOLDOWN' : 'ROUTE_RATE_LIMITED';
  else if (res.status === 401 || res.status === 403) code = 'ROUTE_AUTH';
  else if (res.status === 404) code = 'ROUTE_MODEL_NOT_FOUND';
  return { ok: false, code, status: res.status, detail: snippet, latencyMs: Date.now() - started };
}

module.exports = { resolveRouteProbeTarget, probeRoute, interpolateEnv, MAX_PROBE_BODY_BYTES };
