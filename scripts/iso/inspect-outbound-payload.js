'use strict';

// Offline outbound-payload inspector (r21 preflight).
//
// Purpose: show EXACTLY what bytes would leave the host for one anonymous
// primary dispatch, so a reviewer can decide whether any confidential content
// is present. It performs no network I/O: the transport's injectable request
// function captures the serialized payload and returns a synthetic response.
//
// Usage: node --permission --allow-fs-read=<root>/* --allow-fs-write=<root>/* \
//          scripts/iso/inspect-outbound-payload.js
//
// Writes evidence/kilo-outbound-payload-inspection-<stamp>.json

const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const transport = require('../../src/harness/kilo-provider-transport.js');

const ROOT = path.resolve(__dirname, '..', '..');

const qualification = require('../../src/harness/anonymous-qualification');
const REQ = qualification.initialRequest();

function captureDispatch() {
  const captured = { payload: null, headers: null, options: null };
  const requestFn = (options, cb) => {
    captured.options = {
      method: options.method,
      hostname: options.hostname,
      port: options.port,
      path: options.path,
      agent: options.agent,
      rejectUnauthorized: options.rejectUnauthorized,
      timeout: options.timeout
    };
    captured.headers = Object.assign({}, options.headers);
    const req = new EventEmitter();
    req.write = (chunk) => { captured.payload = chunk; };
    req.end = () => {
      setImmediate(() => {
        const res = new EventEmitter();
        res.statusCode = 200;
        cb(res);
        res.emit('data', Buffer.from(JSON.stringify({
          id: 'synthetic',
          model: transport.ANONYMOUS_PROVIDER_MODEL,
          choices: [{ index: 0, message: { role: 'assistant', content: 'DONE' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
        })));
        res.emit('end');
      });
    };
    req.destroy = () => {};
    return req;
  };
  return { captured, requestFn };
}

async function main() {
  const { captured, requestFn } = captureDispatch();
  const result = await transport.dispatchAnonymous({
    req: REQ,
    timeoutMs: 5000,
    remainingMs: 5000,
    requestFn
  });

  const payload = captured.payload;
  const parsed = JSON.parse(payload);
  const headerNames = Object.keys(captured.headers).sort();

  // Confidentiality scan over the exact payload bytes.
  const scanTargets = [
    ['bearer token', /Bearer\s+[A-Za-z0-9._~+/=-]{8,}/i],
    ['jwt', /\beyJ[A-Za-z0-9._~+/=-]{16,}/],
    ['api key assignment', /(api[_-]?key|apikey)\s*[:=]\s*\S{8,}/i],
    ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ['windows user path', /[A-Za-z]:\\\\?Users\\\\?[^"\\]+/i],
    ['unix home path', /\/home\/[A-Za-z0-9._-]+/],
    ['email address', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/],
    ['organization id header', /X-KiloCode-OrganizationId/i],
    ['cookie', /\bcookie\b/i],
    ['authorization header', /\bauthorization\b/i]
  ];
  const findings = scanTargets.map(([label, re]) => ({
    label,
    matched: re.test(payload),
    match: (payload.match(re) || [null])[0]
  }));

  const evidence = {
    artifact: 'kilo-outbound-payload-inspection',
    schemaVersion: 1,
    status: 'UNAPPROVED',
    producedAt: new Date().toISOString(),
    commercialPositioning: 'Intelligence is supplied by the model. Reliability is engineered into Conductor.',
    method: 'transport.dispatchAnonymous with an injected request function; no socket opened, no DNS, no provider contact',
    dispatchOutcome: 'OFFLINE_CAPTURE_ONLY',
    qualified: false,
    providerContacted: false,
    gate: qualification.preflight(REQ),
    pricingReview: qualification.inspectEvidence(),
    destination: captured.options,
    requestHeadersSent: captured.headers,
    requestHeaderNames: headerNames,
    authorizationHeaderPresent: Object.prototype.hasOwnProperty.call(captured.headers, 'authorization'),
    cookieHeaderPresent: Object.prototype.hasOwnProperty.call(captured.headers, 'cookie'),
    payloadBytes: Buffer.byteLength(payload),
    payloadSha256: require('node:crypto').createHash('sha256').update(payload).digest('hex'),
    payloadFieldOrder: Object.keys(parsed),
    payloadModel: parsed.model,
    payloadStream: parsed.stream,
    payloadMaxTokens: parsed.max_tokens,
    payloadToolChoice: parsed.tool_choice,
    payloadMessageCount: parsed.messages.length,
    payloadMessageRoles: parsed.messages.map((m) => m.role),
    payloadToolSchemaCount: Array.isArray(parsed.tools) ? parsed.tools.length : 0,
    payloadToolNames: Array.isArray(parsed.tools) ? parsed.tools.map((t) => t.function && t.function.name) : [],
    payloadToolResultCount: parsed.messages.filter((m) => m.role === 'tool').length,
    payloadSystemMessagePresent: parsed.messages.some((m) => m.role === 'system'),
    payloadVerbatim: parsed,
    confidentialityScan: findings,
    confidentialityVerdict: findings.some((f) => f.matched) ? 'REVIEW_REQUIRED' : 'NO_CONFIDENTIAL_MARKERS_FOUND',
    note: 'A marker scan is not a proof of non-confidentiality. It reports what the payload contains; the reviewer decides whether that content is acceptable to leave the host.'
  };

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, 'Z');
  const out = path.join(ROOT, 'evidence', `kilo-outbound-payload-inspection-${stamp}.json`);
  fs.writeFileSync(out, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({
    out,
    outcome: evidence.dispatchOutcome,
    payloadBytes: evidence.payloadBytes,
    payloadSha256: evidence.payloadSha256,
    headers: headerNames,
    verdict: evidence.confidentialityVerdict
  }, null, 2));
}

main().catch((e) => {
  console.error(JSON.stringify({ fatal: e && e.message }));
  process.exit(1);
});
