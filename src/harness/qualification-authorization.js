'use strict';

// Operator authorization for one bounded anonymous qualification run.
//
// The artifact is authenticated with an HMAC keyed by a file the operator
// provisions at a FIXED path. No path is ever taken from the request, so a
// caller cannot point the loader at an artifact or key it controls.
//
// Consumption is atomic and single-use: the first successful consume creates a
// marker with O_EXCL. A second attempt for the same runId is a replay and is
// refused. Nothing here dispatches inference; it only answers "may this exact
// run proceed, once".

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const ARTIFACT_PATH = path.join(ROOT, 'evidence', 'kilo-anonymous-qualification-authorization.json');
const KEY_PATH = path.join(ROOT, 'evidence', 'qualification-authorization.key');
const CONSUME_DIR = path.join(ROOT, 'evidence', 'qualification-consumption');

const ROUTE_ID = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const PROVIDER_MODEL = 'nvidia/nemotron-3.5-super-vl:free';
const ENDPOINT = 'https://ai-gateway.kilo.ai/api/v1';
const MAX_CALLS = 5;
const DEADLINE_MS = 120000;

const REQUIRED_KEYS = Object.freeze([
  'artifact', 'schemaVersion', 'runId', 'status', 'routeId', 'providerModelId',
  'endpoint', 'maxCalls', 'deadlineMs', 'approvedAt', 'expiresAt',
  'pricingArtifact', 'pricingArtifactSha256', 'nonce', 'mac'
]);

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const HEX64 = /^[0-9a-f]{64}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null, consumed: false };
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function parseStrictDate(value) {
  if (typeof value !== 'string' || !ISO_UTC.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function validateShape(auth) {
  if (!auth || typeof auth !== 'object' || Array.isArray(auth)) return 'AUTHORIZATION_MALFORMED';
  const keys = Object.keys(auth).sort();
  const required = [...REQUIRED_KEYS].sort();
  if (keys.length !== required.length || keys.some((k, i) => k !== required[i])) return 'AUTHORIZATION_SCHEMA';
  if (auth.artifact !== 'kilo-anonymous-qualification-authorization') return 'AUTHORIZATION_SCHEMA';
  if (auth.schemaVersion !== 1) return 'AUTHORIZATION_SCHEMA';
  if (auth.status !== 'APPROVED') return 'AUTHORIZATION_STATUS';
  if (typeof auth.runId !== 'string' || !UUID_V4.test(auth.runId)) return 'AUTHORIZATION_RUN_ID';
  if (auth.routeId !== ROUTE_ID) return 'AUTHORIZATION_ROUTE';
  if (auth.providerModelId !== PROVIDER_MODEL) return 'AUTHORIZATION_MODEL';
  if (auth.endpoint !== ENDPOINT) return 'AUTHORIZATION_ENDPOINT';
  if (auth.maxCalls !== MAX_CALLS) return 'AUTHORIZATION_LIMITS';
  if (auth.deadlineMs !== DEADLINE_MS) return 'AUTHORIZATION_LIMITS';
  if (typeof auth.pricingArtifact !== 'string' || auth.pricingArtifact !== 'evidence/kilo-anonymous-pricing.json') {
    return 'AUTHORIZATION_PRICING_PATH';
  }
  if (typeof auth.pricingArtifactSha256 !== 'string' || !HEX64.test(auth.pricingArtifactSha256)) {
    return 'AUTHORIZATION_PRICING_HASH';
  }
  if (typeof auth.nonce !== 'string' || !HEX64.test(auth.nonce)) return 'AUTHORIZATION_NONCE';
  if (typeof auth.mac !== 'string' || !HEX64.test(auth.mac)) return 'AUTHORIZATION_MAC';
  return null;
}

function verifyMac(auth, keyBytes) {
  const { mac, ...rest } = auth;
  const expected = crypto.createHmac('sha256', keyBytes).update(canonical(rest)).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(mac, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function loadAuthorization({ nowMs = Date.now(), artifactPath = ARTIFACT_PATH, keyPath = KEY_PATH } = {}) {
  let keyBytes;
  try {
    keyBytes = fs.readFileSync(keyPath);
  } catch {
    return deny('AUTHORIZATION_KEY_UNAVAILABLE');
  }
  if (keyBytes.length < 32) return deny('AUTHORIZATION_KEY_WEAK');

  let raw;
  try {
    raw = fs.readFileSync(artifactPath, 'utf8');
  } catch {
    return deny('AUTHORIZATION_ABSENT');
  }

  let auth;
  try {
    auth = JSON.parse(raw);
  } catch {
    return deny('AUTHORIZATION_MALFORMED');
  }

  const shape = validateShape(auth);
  if (shape) return deny(shape);

  if (!verifyMac(auth, keyBytes)) return deny('AUTHORIZATION_MAC');

  const approvedAt = parseStrictDate(auth.approvedAt);
  const expiresAt = parseStrictDate(auth.expiresAt);
  if (approvedAt === null || expiresAt === null) return deny('AUTHORIZATION_DATE');
  if (expiresAt <= approvedAt) return deny('AUTHORIZATION_DATE');
  if (!Number.isSafeInteger(nowMs)) return deny('AUTHORIZATION_DATE');
  if (nowMs < approvedAt) return deny('AUTHORIZATION_NOT_YET_VALID');
  if (nowMs >= expiresAt) return deny('AUTHORIZATION_EXPIRED');

  return { ok: true, code: 'AUTHORIZED', detail: null, consumed: false, runId: auth.runId, auth };
}

function consume(runId, { consumeDir = CONSUME_DIR, nowMs = Date.now(), objectiveSha256 = null } = {}) {
  if (typeof runId !== 'string' || !UUID_V4.test(runId)) return deny('AUTHORIZATION_RUN_ID');
  if (objectiveSha256 !== null && (typeof objectiveSha256 !== 'string' || !HEX64.test(objectiveSha256))) {
    return deny('AUTHORIZATION_OBJECTIVE');
  }
  fs.mkdirSync(consumeDir, { recursive: true });
  const marker = path.join(consumeDir, `${runId}.json`);
  let handle;
  try {
    handle = fs.openSync(marker, 'wx');
  } catch (e) {
    if (e && e.code === 'EEXIST') return deny('AUTHORIZATION_REPLAY');
    return deny('AUTHORIZATION_CONSUME_FAILED');
  }
  try {
    const payload = { runId, consumedAt: new Date(nowMs).toISOString() };
    if (objectiveSha256 !== null) payload.objectiveSha256 = objectiveSha256;
    fs.writeSync(handle, JSON.stringify(payload));
    // Durability is best effort: Node's permission model disables fsync, and the
    // single-use guarantee rests on the O_EXCL marker existing, not on the flush.
    try { fs.fsyncSync(handle); } catch (e) {
      if (!e || e.code !== 'ERR_ACCESS_DENIED') throw e;
    }
  } finally {
    fs.closeSync(handle);
  }
  return { ok: true, code: 'CONSUMED', detail: null, consumed: true, runId };
}

function authorizeOnce(opts = {}) {
  const loaded = loadAuthorization(opts);
  if (!loaded.ok) return loaded;
  return consume(loaded.runId, opts);
}

// Read-only consumption state. The executor must prove a run was consumed
// through the governed path without consuming anything itself, so this never
// creates or mutates a marker.
function readConsumption(runId, { consumeDir = CONSUME_DIR } = {}) {
  if (typeof runId !== 'string' || !UUID_V4.test(runId)) return deny('AUTHORIZATION_RUN_ID');
  let raw;
  try {
    raw = fs.readFileSync(path.join(consumeDir, `${runId}.json`), 'utf8');
  } catch {
    return deny('AUTHORIZATION_NOT_CONSUMED');
  }
  let marker;
  try {
    marker = JSON.parse(raw);
  } catch {
    return deny('AUTHORIZATION_MARKER_MALFORMED');
  }
  if (!marker || marker.runId !== runId) return deny('AUTHORIZATION_MARKER_MISMATCH');
  return { ok: true, code: 'CONSUMED', detail: null, consumed: true, runId, marker };
}

module.exports = {
  ARTIFACT_PATH,
  KEY_PATH,
  CONSUME_DIR,
  ROUTE_ID,
  PROVIDER_MODEL,
  ENDPOINT,
  MAX_CALLS,
  DEADLINE_MS,
  REQUIRED_KEYS,
  canonical,
  parseStrictDate,
  validateShape,
  loadAuthorization,
  consume,
  readConsumption,
  authorizeOnce
};
