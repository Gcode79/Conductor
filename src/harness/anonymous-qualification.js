'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { evaluateRouteEligibility } = require('./route-eligibility');
const transport = require('./kilo-provider-transport');
const qualificationRegistry = require('./qualification-route-registry');
const root = path.resolve(__dirname, '../..');
const route = transport.ANONYMOUS_ROUTE_ID;
const model = transport.ANONYMOUS_PROVIDER_MODEL;
const catalog = 'evidence/kilo-anonymous-catalog-20261224T100952Z';
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const pins = Object.freeze({
  [`${catalog}.json`]: '13ead69604d6685f16717bdaf90baa49850efe6917357ac1a0ee184951476ff4',
  [`${catalog}.derived.json`]: '68379fbe54975cd702022c430b6aa7ae6f31178ede9d37054d640fc3de12391d',
  'evidence/kilo-cloud-security-20261224.md': '112a6d38acee55a58befc8aca77737c4e6e20fa559fb98a2d80228eceb31c66e',
  'docs/CHECKPOINT-0.2B-r20.md': '18790bbdea9fb346dba40c4cfa562df8e16dd0b3217f1bb93ec3b42a03ed3bbc'
});

function inspectEvidence(now = Date.now(), read = name => fs.readFileSync(path.join(root, name))) {
  const files = {};
  for (const [name, digest] of Object.entries(pins)) {
    const bytes = read(name);
    if (sha256(bytes) !== digest) throw new Error('EVIDENCE_INTEGRITY');
    files[name] = bytes.toString('utf8');
  }
  const { request, response, status } = JSON.parse(files[`${catalog}.derived.json`]);
  const source = `kilo-catalog:${request.method} ${request.url}`;
  if (source !== transport.ANONYMOUS_PRICING_SOURCE || response.httpStatus !== 200 || request.redirectsFollowed !== 0
    || request.credentialsUsed || request.cookieHeaderSent || request.authorizationHeaderSent
    || response.sha256 !== pins[`${catalog}.json`] || response.rawArtifact !== `${catalog}.json`) throw new Error('SOURCE');
  const matches = JSON.parse(files[response.rawArtifact]).data.filter(entry => entry.id === model);
  if (matches.length !== 1 || route !== `kilo/${model}` || matches[0].isFree !== true) throw new Error('MODEL');
  const { pricing } = matches[0];
  if (pricing.prompt !== '0' || pricing.completion !== '0' || Object.values(pricing).some(v => v !== '0')) throw new Error('PRICE');
  const unknown = ['input_cache_read', 'input_cache_write', 'request', 'image', 'web_search', 'internal_reasoning', 'discount']
    .filter(key => !Object.hasOwn(pricing, key));
  const maxAgeMs = 21600000;
  const expires = Date.parse(request.startUtc) - response.ageHeaderSeconds * 1000 + maxAgeMs;
  const fresh = Number.isSafeInteger(now) && now >= Date.parse(request.endUtc) && now < expires;
  const anonymousOnly = files['evidence/kilo-cloud-security-20261224.md'].includes('Anonymous access applies only to eligible free models.');
  const nonbilling = files['docs/CHECKPOINT-0.2B-r20.md'].includes('Models tagged with `:free` have zero cost -- usage is tracked but not billed');
  return { source, route, model, status, pins, pricing, unknown, anonymousOnly, nonbilling,
    retrievedAt: request.startUtc, completedAt: request.endUtc, cacheAgeSeconds: response.ageHeaderSeconds,
    maxAgeMs, expiresAt: new Date(expires).toISOString(), fresh, quotaState: 'UNKNOWN', paidFallback: 'UNKNOWN' };
}

// Qualification-scoped financial control. The anonymous boundary is a preventive
// control of a different kind from the three production controls: there is no
// billing identity in the request at all, so no charge can attach to it. That is
// stronger than a key cap, and it is only valid for this exact route, only with
// fresh hash-bound provider evidence, and only inside the qualification scope.
const FINANCIAL_CONTROL = 'anonymous-no-billing-identity';
const FINANCIAL_DETERMINATIONS = Object.freeze([
  'modelNonbillable',
  'billableCannotProceed',
  'noBillingIdentity',
  'quotaExhaustionNoCharge',
  'noPaidFallbackOrSubstitution',
  'noAdditionalBillingComponents'
]);

function inspectFinancialControl(control, now = Date.now()) {
  let bytes;
  try {
    bytes = fs.readFileSync(path.join(root, control.evidenceArtifact));
  } catch {
    return { ok: false, code: 'FINANCIAL_EVIDENCE_UNAVAILABLE' };
  }
  if (sha256(bytes) !== control.evidenceSha256) return { ok: false, code: 'FINANCIAL_EVIDENCE_INTEGRITY' };
  let doc;
  try {
    doc = JSON.parse(bytes.toString('utf8'));
  } catch {
    return { ok: false, code: 'FINANCIAL_EVIDENCE_INVALID' };
  }
  if (doc.routeId !== route || doc.providerModelId !== model || doc.endpoint !== transport.PINNED_ENDPOINT
    || doc.authorizedExpenditure !== '0.00' || doc.authMode !== 'anonymous') {
    return { ok: false, code: 'FINANCIAL_EVIDENCE_BINDING' };
  }
  const retrieved = Date.parse(doc.retrievedAt);
  const maxAgeMs = doc.maxAgeMs;
  if (!Number.isSafeInteger(retrieved) || !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0) {
    return { ok: false, code: 'FINANCIAL_EVIDENCE_INVALID' };
  }
  const age = now - retrieved;
  if (age < 0) return { ok: false, code: 'FINANCIAL_EVIDENCE_FUTURE_DATED' };
  if (age >= maxAgeMs) return { ok: false, code: 'FINANCIAL_EVIDENCE_EXPIRED' };
  for (const key of FINANCIAL_DETERMINATIONS) {
    const d = doc.determinations && doc.determinations[key];
    if (!d || typeof d !== 'object') return { ok: false, code: `FINANCIAL_EVIDENCE_INCOMPLETE:${key}` };
    if (d.status !== 'ESTABLISHED') return { ok: false, code: `FINANCIAL_EVIDENCE_UNESTABLISHED:${key}` };
    if (!Array.isArray(d.basis) || d.basis.length === 0) return { ok: false, code: `FINANCIAL_EVIDENCE_INCOMPLETE:${key}` };
  }
  return { ok: true, code: 'FINANCIAL_CONTROL_ESTABLISHED', detail: { retrievedAt: doc.retrievedAt, maxAgeMs, ageMs: age } };
}

// Deny-by-default. Every failure returns a denial with a specific code. The gate
// is permanent: it is not removed, it is made satisfiable by evidence. It reads
// only the qualification registry and can never authorize production inference,
// which assertProductionIneligible() proves mechanically on every call.
function preflight(req, options = {}) {
  const deny = code => ({ ok: false, code, providerContacted: false });
  try {
    const registry = qualificationRegistry.loadQualificationRegistry();
    if (!registry.ok) return deny(registry.code);
    const ineligible = qualificationRegistry.assertProductionIneligible({ routes: registry.routes });
    if (!ineligible.ok) return deny(ineligible.code);
    const record = registry.record;
    const control = record.financialControl;
    if (!control || typeof control !== 'object') return deny('FINANCIAL_CONTROL_ABSENT');
    if (control.controlType !== FINANCIAL_CONTROL) return deny('FINANCIAL_CONTROL_BINDING');
    if (control.routeId !== route || control.providerModelId !== model || control.endpoint !== transport.PINNED_ENDPOINT) {
      return deny('FINANCIAL_CONTROL_BINDING');
    }
    if (control.authorizedExpenditure !== '0.00') return deny('FINANCIAL_CONTROL_BINDING');
    const evidence = inspectFinancialControl(control, Number.isFinite(options.nowMs) ? options.nowMs : Date.now());
    if (!evidence.ok) return deny(evidence.code);
    const envelope = splitEnvelope(req);
    if (!envelope.ok) return deny(envelope.code);
    if (options.expectedRunId !== undefined) {
      if (typeof options.expectedRunId !== 'string' || !UUID_V4.test(options.expectedRunId)) return deny('RUN_ID_MISMATCH');
      if (req && req.runId !== undefined && req.runId !== options.expectedRunId) return deny('RUN_ID_MISMATCH');
    }
    if (!isAuthorizedPayload(envelope.payload)) return deny('PAYLOAD');
    return { ok: true, code: 'FINANCIAL_CONTROL_ESTABLISHED', providerContacted: false, control: control.controlType, evidence: evidence.detail };  } catch {
    return deny('UNVERIFIED');
  }
}

function initialRequest() {
  return {
    model: route, purpose: 'primary', max_tokens: 256,
    messages: [
      { role: 'system', content: 'Use write exactly once. Wait for the verified result before replying DONE.' },
      { role: 'user', content: 'Create proof.txt containing exactly OK with no newline.' }
    ],
    tools: [{ type: 'function', function: {
      name: 'write', parameters: {
        type: 'object', additionalProperties: false, required: ['filePath', 'content'],
        properties: { filePath: { type: 'string', enum: ['C:\\kilo-work\\proof.txt'] }, content: { type: 'string', enum: ['OK'] } }
      }
    } }],
    tool_choice: { type: 'function', function: { name: 'write' } }
  };
}

// Trusted transport metadata is not part of the model inference payload. The shim
// adds `id` (request correlation) and `runId` (authorization identity) when it
// forwards a caller body; both are validated here as an envelope and then removed
// before the payload is compared against the authorized contract. Stripping them
// does not relax exact-payload validation: any other unexpected field still fails,
// and a foreign run id or malformed correlation id is refused outright.
const TRANSPORT_METADATA = Object.freeze(['id', 'runId']);
const CORRELATION_ID = /^[A-Za-z0-9_-]{1,100}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function splitEnvelope(req) {
  if (!req || typeof req !== 'object' || Array.isArray(req)) return { ok: false, code: 'PAYLOAD' };
  const payload = {};
  for (const key of Object.keys(req)) {
    if (!TRANSPORT_METADATA.includes(key)) payload[key] = req[key];
  }
  if (req.id !== undefined && (typeof req.id !== 'string' || !CORRELATION_ID.test(req.id))) {
    return { ok: false, code: 'CORRELATION_ID' };
  }
  if (req.runId !== undefined && (typeof req.runId !== 'string' || !UUID_V4.test(req.runId))) {
    return { ok: false, code: 'RUN_ID_MISMATCH' };
  }
  return { ok: true, payload };
}

// The authorized continuation after a verified tool result. The tool call id is
// model-generated, so the shape is validated structurally rather than by literal
// equality, while every other element must match the authorized contract exactly.
function continuationRequest(first, call, result) {
  return {
    model: route, purpose: 'primary', max_tokens: 256,
    messages: [...first.messages, { role: 'assistant', content: null, tool_calls: [call] }, result]
  };
}

function isAuthorizedPayload(payload) {
  const first = initialRequest();
  if (isDeepStrictEqual(payload, first)) return true;
  if (!payload || !Array.isArray(payload.messages) || payload.messages.length !== 4) return false;
  const { messages } = payload;
  if (!isDeepStrictEqual(messages[0], first.messages[0])) return false;
  if (!isDeepStrictEqual(messages[1], first.messages[1])) return false;
  const assistant = messages[2];
  if (!assistant || assistant.role !== 'assistant' || assistant.content !== null) return false;
  if (!Array.isArray(assistant.tool_calls) || assistant.tool_calls.length !== 1) return false;
  const [call] = assistant.tool_calls;
  const tool = messages[3];
  if (!tool || tool.role !== 'tool' || tool.tool_call_id !== call.id) return false;
  let proof;
  try { proof = JSON.parse(tool.content); } catch { return false; }
  if (!proof || proof.path !== 'proof.txt' || proof.bytes !== 2
    || proof.sha256 !== '565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3') return false;
  return isDeepStrictEqual(payload, continuationRequest(first, call, tool));
}

function validateCall(call) {
  if (typeof call?.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(call.id)
    || typeof call.function?.arguments !== 'string'
    || !isDeepStrictEqual(call, { id: call.id, type: 'function', function: { name: 'write', arguments: call.function.arguments } })) {
    throw new Error('INVALID_TOOL_REQUEST');
  }
  let args;
  try { args = JSON.parse(call.function.arguments); } catch { throw new Error('INVALID_TOOL_REQUEST'); }
  if (!isDeepStrictEqual(args, { filePath: 'C:\\kilo-work\\proof.txt', content: 'OK' })) {
    throw new Error('INVALID_TOOL_REQUEST');
  }
}

function verifyProof(dir) {
  const file = path.join(dir, 'proof.txt');
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size !== 2 || !isDeepStrictEqual(fs.readdirSync(dir), ['proof.txt'])) throw new Error('PROOF_TYPE');
  const bytes = fs.readFileSync(file);
  const hash = sha256(bytes);
  if (!bytes.equals(Buffer.from('OK')) || hash !== '565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3') throw new Error('PROOF_CONTENT');
  return { path: 'proof.txt', bytes: bytes.length, sha256: hash };
}

function validateReply({ status, body }, reason) {
  const parsed = JSON.parse(body);
  const response = transport.evaluateAnonymousResponse(status, body);
  if (!response.providerConfirmed || status !== 200) throw new Error(response.outcome);
  const u = parsed.usage;
  if (![u.prompt_tokens, u.completion_tokens, u.total_tokens].every(n => Number.isSafeInteger(n) && n >= 0)
    || u.total_tokens !== u.prompt_tokens + u.completion_tokens || u.cost !== 0) throw new Error('ACCOUNTING');
  function checkCharges(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if ((/cost|price|charge|billing/i.test(key) && item !== 0) || (/quota|fallback|byok|error/i.test(key) && item !== false)) throw new Error('FINANCIAL_AMBIGUITY');
      checkCharges(item);
    }
  }
  checkCharges(parsed);
  const [choice] = parsed.choices;
  if (parsed.choices.length !== 1 || choice.finish_reason !== reason || choice.message?.role !== 'assistant') throw new Error('UNEXPECTED_REPLY');
  return choice.message;
}

function replayOffline(replies, writeProof, { maxCalls = 5, deadlineMs = 120000 } = {}) {
  if (![maxCalls, deadlineMs].every(n => Number.isSafeInteger(n) && n > 0) || maxCalls > 5 || deadlineMs > 120000) throw new Error('LIMIT');
  const deadline = performance.now() + deadlineMs;
  const remaining = () => {
    const ms = Math.floor(deadline - performance.now());
    if (ms < 1) throw new Error('DEADLINE');
    return ms;
  };
  const requests = [];
  function exchange(request, reason) {
    remaining();
    if (requests.length >= maxCalls) throw new Error('LIMIT');
    requests.push(request);
    const message = validateReply(replies[requests.length - 1], reason);
    remaining();
    return message;
  }
  const dir = fs.mkdtempSync(path.join(root, 'proof-'));
  try {
    if (fs.readdirSync(dir).length) throw new Error('NOT_EMPTY');
    const first = initialRequest();
    const assistant = exchange(first, 'tool_calls');
    if (assistant.content != null || !Array.isArray(assistant.tool_calls) || assistant.tool_calls.length !== 1) throw new Error('ONE_CALL_REQUIRED');
    const [call] = assistant.tool_calls;
    validateCall(call);
    writeProof(dir, remaining());
    const proof = verifyProof(dir);
    const result = { role: 'tool', tool_call_id: call.id, content: JSON.stringify(proof) };
    const final = exchange(continuationRequest(first, call, result), 'stop');
    if (!isDeepStrictEqual(final, { role: 'assistant', content: 'DONE' })) throw new Error('FINAL_RESPONSE');
    remaining();
    return { mode: 'OFFLINE_REPLAY', qualified: false, providerContacted: false, requests, proof, final };
  } finally {
    try { fs.unlinkSync(path.join(dir, 'proof.txt')); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    fs.rmdirSync(dir);
  }
}

module.exports = { inspectEvidence, inspectFinancialControl, preflight, initialRequest, splitEnvelope, isAuthorizedPayload, continuationRequest, replayOffline, verifyProof, FINANCIAL_CONTROL, FINANCIAL_DETERMINATIONS };
