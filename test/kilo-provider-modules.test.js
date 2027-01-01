'use strict';

// Direct unit tests for the extracted Kilo provider modules
// (defect-free pass, review finding 5): kilo-provider-credential
// (loadCredential fail-closed paths, redact shapes),
// kilo-provider-pricing (evidence + cost + response evaluators), and
// kilo-provider-constants (pinned values). Previously these were covered
// only transitively through kilo-provider-transport, so a refactor could
// weaken credential redaction or pricing fail-closedness while transport
// integration tests stayed green. Fixture files only; no network.

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { loadCredential, redact } = require('../src/harness/kilo-provider-credential');
const {
  evaluateAnonymousPricingEvidence,
  evaluateAnonymousResponse,
  inspectAnonymousCost,
} = require('../src/harness/kilo-provider-pricing');
const C = require('../src/harness/kilo-provider-constants');

const NOW = Date.parse('2027-01-01T12:00:00Z');
const SECRET = 'SECRETKEY1234567'; // 16 chars: at the usability floor
const DIR = path.join(__dirname, 'fixtures', `tmp-kilo-cred-${process.pid}`);

function credentialFile(name, content) {
  const file = path.join(DIR, name);
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
}

before(() => fs.mkdirSync(DIR, { recursive: true }));
after(() => fs.rmSync(DIR, { recursive: true, force: true }));

describe('loadCredential fail-closed paths', () => {
  it('no path supplied -> CREDENTIAL_UNAVAILABLE', () => {
    for (const bad of [undefined, null, '', '   ', 42]) {
      const r = loadCredential(bad, NOW);
      assert.equal(r.ok, false);
      assert.equal(r.code, 'CREDENTIAL_UNAVAILABLE');
      assert.match(r.detail, /no credential path supplied/);
    }
  });

  it('unreadable file -> CREDENTIAL_UNAVAILABLE naming the OS error code', () => {
    const r = loadCredential(path.join(DIR, 'does-not-exist.json'), NOW);
    assert.equal(r.code, 'CREDENTIAL_UNAVAILABLE');
    assert.match(r.detail, /unreadable: ENOENT/);
  });

  it('malformed JSON and non-object stores are refused', () => {
    assert.match(loadCredential(credentialFile('bad.json', '{nope'), NOW).detail, /not JSON/);
    assert.match(loadCredential(credentialFile('arr.json', [1, 2]), NOW).detail, /not an object/);
    assert.match(loadCredential(credentialFile('str.json', '"kilo"'), NOW).detail, /not an object/);
  });

  it('missing, non-object, or array Kilo entry is refused', () => {
    assert.match(loadCredential(credentialFile('none.json', { other: {} }), NOW).detail, /no Kilo credential entry/);
    assert.match(loadCredential(credentialFile('str-entry.json', { kilo: 'token' }), NOW).detail, /no Kilo credential entry/);
    assert.match(loadCredential(credentialFile('arr-entry.json', { kilo: [] }), NOW).detail, /no Kilo credential entry/);
  });

  it('OAuth entries are refused even with a usable key, and the key never leaks into detail', () => {
    const r = loadCredential(credentialFile('oauth.json', { kilo: { type: 'oauth', key: SECRET } }), NOW);
    assert.equal(r.ok, false);
    assert.match(r.detail, /oauth credential refused/);
    assert.ok(!r.detail.includes(SECRET));
  });

  it('unknown credential types are refused', () => {
    const r = loadCredential(credentialFile('basic.json', { kilo: { type: 'basic', key: SECRET } }), NOW);
    assert.match(r.detail, /unsupported Kilo credential type/);
    assert.ok(!r.detail.includes(SECRET));
  });

  it('short or non-string keys are unusable', () => {
    assert.match(loadCredential(credentialFile('short.json', { kilo: { type: 'api', key: 'too-short' } }), NOW).detail, /no usable Kilo API key/);
    assert.match(loadCredential(credentialFile('numkey.json', { kilo: { type: 'api', key: 1234567890123456 } }), NOW).detail, /no usable Kilo API key/);
    assert.match(loadCredential(credentialFile('nokey.json', { kilo: { type: 'api' } }), NOW).detail, /no usable Kilo API key/);
  });

  it('expired or malformed expiry -> CREDENTIAL_EXPIRED; future expiry accepted', () => {
    const expired = loadCredential(credentialFile('exp.json', { kilo: { type: 'api', key: SECRET, expires: NOW - 1 } }), NOW);
    assert.equal(expired.code, 'CREDENTIAL_EXPIRED');
    assert.ok(!expired.detail.includes(SECRET));
    const atNow = loadCredential(credentialFile('expnow.json', { kilo: { type: 'api', key: SECRET, expires: NOW } }), NOW);
    assert.equal(atNow.code, 'CREDENTIAL_EXPIRED', 'expiry at exactly now is already expired');
    const strExp = loadCredential(credentialFile('expstr.json', { kilo: { type: 'api', key: SECRET, expires: 'soon' } }), NOW);
    assert.equal(strExp.code, 'CREDENTIAL_EXPIRED');
    const future = loadCredential(credentialFile('ok-exp.json', { kilo: { type: 'api', key: SECRET, expires: NOW + 60000 } }), NOW);
    assert.deepEqual(future, { ok: true, token: SECRET });
  });

  it('type matching is case/whitespace-insensitive; a valid api entry returns the token only', () => {
    const r = loadCredential(credentialFile('ok.json', { kilo: { type: ' API ', key: SECRET } }), NOW);
    assert.deepEqual(r, { ok: true, token: SECRET });
  });
});

describe('redact', () => {
  it('redacts bearer tokens, JWTs, and known key shapes', () => {
    const bearer = redact('Authorization: Bearer abcdefghijklmnop1234 done');
    assert.ok(bearer.includes('<redacted>'), `bearer token redacted: ${bearer}`);
    assert.ok(!bearer.includes('abcdefghijklmnop1234'));
    const bare = redact('Bearer abcdefghijklmnop1234 done');
    assert.equal(bare, 'Bearer <redacted> done');
    const jwt = redact('token eyJhbGciOiJIUzI1NiJ9.payloadpart.signature end');
    assert.ok(jwt.includes('<redacted-jwt>'));
    assert.ok(!jwt.includes('eyJhbGciOiJIUzI1NiJ9'));
    assert.ok(!redact('k sk-1234567890abcdef x').includes('sk-1234567890abcdef'));
    assert.ok(!redact('k ghp_1234567890abcd x').includes('ghp_'));
    assert.ok(!redact('k github_pat_1234567890abcd x').includes('github_pat_'));
    assert.ok(!redact('k AKIAIOSFODNN7EXAMPLE x').includes('AKIA'));
  });

  it('redacts key=value secrets while preserving the key name', () => {
    assert.equal(redact('api_key=supersecretvalue, next'), 'api_key=<redacted>, next');
    assert.equal(redact('access_token: tokentokentoken end'), 'access_token: <redacted> end');
    assert.equal(redact('Authorization=BearerXYZ123456'), 'Authorization=<redacted>');
  });

  it('leaves clean text and non-strings untouched', () => {
    assert.equal(redact('the quick brown fox'), 'the quick brown fox');
    assert.equal(redact(null), null);
    assert.equal(redact(42), 42);
    const obj = { a: 1 };
    assert.equal(redact(obj), obj);
  });
});

describe('inspectAnonymousCost', () => {
  it('absent or explicit-zero costs pass; null counts as absent', () => {
    assert.deepEqual(inspectAnonymousCost({}), { ok: true });
    assert.deepEqual(inspectAnonymousCost({ cost: 0, cost_microdollars: 0, usage: { cost: 0, total_cost: 0 } }), { ok: true });
    assert.deepEqual(inspectAnonymousCost({ cost: null, usage: { cost: null } }), { ok: true });
  });

  it('nonzero cost anywhere is a financial stop naming the field', () => {
    const r = inspectAnonymousCost({ cost: 0.01 });
    assert.equal(r.ok, false);
    assert.match(r.detail, /nonzero cost reported: cost=0\.01/);
    assert.match(inspectAnonymousCost({ usage: { total_cost: 5 } }).detail, /usage\.total_cost=5/);
    assert.match(inspectAnonymousCost({ costMicrodollars: 3 }).detail, /costMicrodollars=3/);
  });

  it('non-numeric cost is financial ambiguity, never coerced', () => {
    assert.match(inspectAnonymousCost({ cost: '0' }).detail, /cost is not a finite number/);
    assert.match(inspectAnonymousCost({ cost: NaN }).detail, /not a finite number/);
  });
});

describe('evaluateAnonymousPricingEvidence', () => {
  const goodRec = () => ({
    routeId: C.ANONYMOUS_ROUTE_ID,
    providerModelId: C.ANONYMOUS_PROVIDER_MODEL,
    inputPricePerMillion: 0,
    outputPricePerMillion: 0,
  });
  const goodEvidence = (over = {}) => ({
    source: C.ANONYMOUS_PRICING_SOURCE,
    retrievedAt: new Date(NOW - 1000).toISOString(),
    maxAgeMs: 60000,
    models: [goodRec()],
    ...over,
  });
  const ev = (over = {}) => evaluateAnonymousPricingEvidence(goodEvidence(over), { nowMs: NOW });

  it('valid zero-price evidence binds route+model and is eligible=false by design', () => {
    const r = ev();
    assert.equal(r.ok, true);
    assert.equal(r.eligible, false);
    assert.equal(r.scope, 'INPUT_OUTPUT_ONLY');
    assert.equal(r.routeId, C.ANONYMOUS_ROUTE_ID);
  });

  it('missing evidence and untrusted source fail closed', () => {
    assert.equal(evaluateAnonymousPricingEvidence(null, { nowMs: NOW }).code, 'PRICING_EVIDENCE_UNAVAILABLE');
    assert.equal(ev({ source: 'https://example.invalid/models' }).code, 'PRICING_EVIDENCE_UNTRUSTED');
    assert.equal(ev({ source: undefined }).code, 'PRICING_EVIDENCE_UNTRUSTED');
  });

  it('stale, future, and malformed freshness all fail as STALE', () => {
    assert.equal(ev({ retrievedAt: 'garbage' }).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(ev({ maxAgeMs: 0 }).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(ev({ maxAgeMs: '60000' }).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(ev({ retrievedAt: new Date(NOW + 5000).toISOString() }).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(ev({ retrievedAt: new Date(NOW - 120000).toISOString() }).code, 'PRICING_EVIDENCE_STALE');
  });

  it('model list problems are AMBIGUOUS or UNAVAILABLE, and binding must match both ids', () => {
    assert.equal(ev({ models: 'none' }).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    assert.equal(ev({ models: [] }).code, 'PRICING_EVIDENCE_UNAVAILABLE');
    assert.equal(ev({ models: [goodRec(), goodRec()] }).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    assert.equal(ev({ models: [{ ...goodRec(), providerModelId: 'other/model:free' }] }).code, 'PRICING_EVIDENCE_AMBIGUOUS');
  });

  it('missing/non-numeric prices are AMBIGUOUS; nonzero prices are NONZERO; conflicting fields are AMBIGUOUS', () => {
    assert.equal(ev({ models: [{ routeId: C.ANONYMOUS_ROUTE_ID, providerModelId: C.ANONYMOUS_PROVIDER_MODEL }] }).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    assert.equal(ev({ models: [{ ...goodRec(), inputPricePerMillion: 0.5 }] }).code, 'PRICING_EVIDENCE_NONZERO');
    assert.equal(ev({ models: [{ ...goodRec(), outputPricePerMillion: 2 }] }).code, 'PRICING_EVIDENCE_NONZERO');
    assert.equal(ev({ models: [{ ...goodRec(), price: 3 }] }).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    assert.equal(ev({ models: [{ ...goodRec(), costMicrodollars: 0 }] }).ok, true, 'explicit zero alias fields are consistent');
  });
});

describe('evaluateAnonymousResponse', () => {
  const validBody = (over = {}) => JSON.stringify({
    model: C.ANONYMOUS_PROVIDER_MODEL,
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0 },
    choices: [{ message: { content: 'hello', tool_calls: [] } }],
    ...over,
  });

  it('429 quota exhaustion is classified and the detail is redacted', () => {
    const r = evaluateAnonymousResponse(429, '{"error":{"code":"PROMOTION_MODEL_LIMIT_REACHED"}} Bearer SECRETTOKEN123456');
    assert.equal(r.outcome, C.OUTCOME.QUOTA_EXHAUSTED);
    assert.ok(!r.detail.includes('SECRETTOKEN123456'));
    const plain = evaluateAnonymousResponse(429, 'slow down');
    assert.equal(plain.outcome, C.OUTCOME.RATE_LIMITED);
  });

  it('402/401/403/other non-2xx are FAILED with classified detail', () => {
    assert.match(evaluateAnonymousResponse(402, 'pay up').detail, /payment required 402/);
    assert.match(evaluateAnonymousResponse(401, 'no').detail, /authentication refused 401/);
    assert.match(evaluateAnonymousResponse(403, 'no').detail, /authentication refused 403/);
    assert.match(evaluateAnonymousResponse(500, 'boom').detail, /provider status 500/);
    for (const s of [402, 401, 500]) assert.equal(evaluateAnonymousResponse(s, 'x').outcome, C.OUTCOME.FAILED);
  });

  it('unparseable and non-object 2xx bodies are UNKNOWN; error objects are FAILED', () => {
    assert.equal(evaluateAnonymousResponse(200, 'not json').outcome, C.OUTCOME.UNKNOWN);
    assert.equal(evaluateAnonymousResponse(200, '[1,2]').outcome, C.OUTCOME.UNKNOWN);
    const err = evaluateAnonymousResponse(200, '{"error":{"message":"bad"}}');
    assert.equal(err.outcome, C.OUTCOME.FAILED);
    assert.match(err.detail, /error object/);
  });

  it('model mismatch, nonzero cost, BYOK, missing usage, and no choices all fail closed', () => {
    assert.match(evaluateAnonymousResponse(200, validBody({ model: 'other/model' })).detail, /model mismatch/);
    const costBody = JSON.stringify({ model: C.ANONYMOUS_PROVIDER_MODEL, usage: { prompt_tokens: 1, total_tokens: 2, cost: 0.01 }, choices: [{ message: { content: 'x' } }] });
    assert.match(evaluateAnonymousResponse(200, costBody).detail, /nonzero cost/);
    const byokBody = JSON.stringify({ model: C.ANONYMOUS_PROVIDER_MODEL, usage: { prompt_tokens: 1, total_tokens: 2, is_byok: true }, choices: [{ message: { content: 'x' } }] });
    assert.match(evaluateAnonymousResponse(200, byokBody).detail, /BYOK/);
    const noUsage = JSON.stringify({ model: C.ANONYMOUS_PROVIDER_MODEL, choices: [{ message: { content: 'x' } }] });
    assert.match(evaluateAnonymousResponse(200, noUsage).detail, /usage accounting absent/);
    const noChoices = JSON.stringify({ model: C.ANONYMOUS_PROVIDER_MODEL, usage: { prompt_tokens: 1, total_tokens: 2 }, choices: [] });
    assert.match(evaluateAnonymousResponse(200, noChoices).detail, /no choices/);
  });

  it('a fully valid response is CONFIRMED with mapped usage and redacted content', () => {
    const body = JSON.stringify({
      model: C.ANONYMOUS_PROVIDER_MODEL,
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0 },
      choices: [{ message: { content: 'Bearer SECRETTOKEN123456 in content', tool_calls: [{ id: 't1' }] } }],
    });
    const r = evaluateAnonymousResponse(200, body);
    assert.equal(r.outcome, C.OUTCOME.CONFIRMED);
    assert.equal(r.providerConfirmed, true);
    assert.deepEqual(r.usage, { promptTokens: 10, completionTokens: 5, totalTokens: 15 });
    assert.ok(!r.content.includes('SECRETTOKEN123456'));
    assert.equal(r.toolCalls.length, 1);
  });
});

describe('kilo-provider-constants pins', () => {
  it('endpoint, response cap, and route binding are the recorded values', () => {
    assert.equal(C.PINNED_ENDPOINT, 'https://ai-gateway.kilo.ai/api/v1');
    assert.equal(C.MAX_RESPONSE_BYTES, 2 * 1024 * 1024);
    assert.equal(C.ANONYMOUS_ROUTE_ID, 'kilo/nvidia/nemotron-3.5-super-vl:free');
    assert.equal(C.ANONYMOUS_PROVIDER_MODEL, 'nvidia/nemotron-3.5-super-vl:free');
    assert.equal(C.ANONYMOUS_PRICING_SOURCE, 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models');
  });

  it('auth modes and outcome set are closed and frozen', () => {
    assert.deepEqual(C.AUTH_MODES, ['CREDENTIAL', 'ANONYMOUS']);
    assert.ok(Object.isFrozen(C.OUTCOME));
    assert.equal(Object.keys(C.OUTCOME).length, 10);
    assert.equal(C.OUTCOME.CONFIRMED, 'PROVIDER_RESPONSE_CONFIRMED');
    assert.ok(Object.isFrozen(C.ANONYMOUS_FORBIDDEN_FIELDS));
    for (const f of ['token', 'apiKey', 'authorization', 'endpoint', 'headers', 'authPath']) {
      assert.ok(C.ANONYMOUS_FORBIDDEN_FIELDS.includes(f), `forbidden field pinned: ${f}`);
    }
  });
});
