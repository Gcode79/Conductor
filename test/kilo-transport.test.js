// Kilo provider transport: offline verification.
//
// No socket is opened and no remote provider is contacted. The test runner runs
// under Node's permission model, which denies socket bind, so dispatch() is
// exercised through an injected request function that returns canned responses.
// The broker cases spawn the real broker with --once, which needs no socket.
//
// Each negative control asserts the closed-set outcome code and that no provider
// contact was reported.

const { describe, it } = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const transport = require('../src/harness/kilo-provider-transport.js');

const ROOT = path.join(__dirname, '..');
const BROKER = path.join(ROOT, 'scripts', 'iso', 'file-broker.js');
const LOOPBACK = 'http://127.0.0.1:9';

// Builds a fake request function. `mode` selects the canned provider behaviour.
function fakeRequest(mode) {
  return (options, onResponse) => {
    const req = new EventEmitter();
    req.write = () => {};
    req.destroy = () => {};
    req.end = () => {
      setImmediate(() => {
        if (mode === 'error') {
          req.emit('error', Object.assign(new Error('boom'), { code: 'ECONNREFUSED' }));
          return;
        }
        if (mode === 'timeout') {
          req.emit('timeout');
          return;
        }
        if (mode === 'timeoutAfterContact') {
          const res = new EventEmitter();
          res.statusCode = 200;
          res.headers = {};
          onResponse(res);
          req.emit('timeout');
          return;
        }
        const res = new EventEmitter();
        const statusMap = { redirect: 302, status500: 500, rate429: 429, quota429: 429, status402: 402 };
        res.statusCode = statusMap[mode] || 200;
        res.headers = {};
        onResponse(res);
        setImmediate(() => {
          if (mode === 'redirect') {
            res.emit('data', Buffer.from(''));
            res.emit('end');
            return;
          }
          if (mode === 'status500') {
            res.emit('data', Buffer.from(JSON.stringify({ error: 'upstream failed' })));
            res.emit('end');
            return;
          }
          if (mode === 'rate429') {
            res.emit('data', Buffer.from(JSON.stringify({ error_type: 'rate_limit_exceeded', message: 'Too many requests' })));
            res.emit('end');
            return;
          }
          if (mode === 'quota429') {
            res.emit('data', Buffer.from(JSON.stringify({ error: { code: 'PROMOTION_MODEL_LIMIT_REACHED', message: 'free allowance exhausted' } })));
            res.emit('end');
            return;
          }
          if (mode === 'status402') {
            res.emit('data', Buffer.from(JSON.stringify({ error: { title: 'Low Credit Warning!' }, error_type: 'usage_limit_exceeded' })));
            res.emit('end');
            return;
          }
          if (mode === 'garbage') {
            res.emit('data', Buffer.from('not json'));
            res.emit('end');
            return;
          }
          if (mode === 'nousage') {
            res.emit('data', Buffer.from(JSON.stringify({ choices: [{ message: { content: 'ok' } }] })));
            res.emit('end');
            return;
          }
          if (mode === 'anonOk') {
            res.emit('data', Buffer.from(JSON.stringify({
              model: transport.ANONYMOUS_PROVIDER_MODEL,
              choices: [{ message: { content: 'anon-fixture' } }],
              usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14, cost_microdollars: 0 }
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonWrongModel') {
            res.emit('data', Buffer.from(JSON.stringify({
              model: 'nvidia/nemotron-3.5-super-vl',
              choices: [{ message: { content: 'substituted' } }],
              usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14 }
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonMissingModel') {
            res.emit('data', Buffer.from(JSON.stringify({
              choices: [{ message: { content: 'no model' } }],
              usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14 }
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonNonzeroCost') {
            res.emit('data', Buffer.from(JSON.stringify({
              model: transport.ANONYMOUS_PROVIDER_MODEL,
              choices: [{ message: { content: 'billed' } }],
              usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14, cost_microdollars: 250 }
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonStringCost') {
            res.emit('data', Buffer.from(JSON.stringify({
              model: transport.ANONYMOUS_PROVIDER_MODEL,
              choices: [{ message: { content: 'ambiguous' } }],
              usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14, cost: '0' }
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonNoUsage') {
            res.emit('data', Buffer.from(JSON.stringify({
              model: transport.ANONYMOUS_PROVIDER_MODEL,
              choices: [{ message: { content: 'no usage' } }]
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonByok') {
            res.emit('data', Buffer.from(JSON.stringify({
              model: transport.ANONYMOUS_PROVIDER_MODEL,
              choices: [{ message: { content: 'byok' } }],
              usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14, is_byok: true }
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonNoChoices') {
            res.emit('data', Buffer.from(JSON.stringify({
              model: transport.ANONYMOUS_PROVIDER_MODEL,
              choices: [],
              usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14 }
            })));
            res.emit('end');
            return;
          }
          if (mode === 'anonErrorObject') {
            res.emit('data', Buffer.from(JSON.stringify({ error: { message: 'unexpected' } })));
            res.emit('end');
            return;
          }
          res.emit('data', Buffer.from(JSON.stringify({
            choices: [{ message: { content: 'fixture', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'write', arguments: '{}' } }] } }],
            usage: { prompt_tokens: 11, completion_tokens: 3, total_tokens: 14 }
          })));
          res.emit('end');
        });
      });
    };
    return req;
  };
}

function tmpdir() {
  // The suite runs under Node's permission model, which allows fs writes only
  // under the Conductor root, so scratch dirs live there rather than in os.tmpdir().
  const base = path.join(ROOT, 'session-state', 'iso', 'kilo-transport-tmp');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, 'run-'));
}

function writeFixture(dir, name, obj) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, JSON.stringify(obj), 'utf8');
  return p;
}

function captureRequest(mode, capture) {
  const inner = fakeRequest(mode);
  return (options, onResponse) => {
    capture.options = options;
    const req = inner(options, onResponse);
    const write = req.write;
    req.write = (chunk) => {
      capture.payload = String(chunk);
      return write.call(req, chunk);
    };
    return req;
  };
}

// Test-only preload hook for the broker child. It injects a fixture route
// registry (the frozen registry is never modified) and, when asked, wraps the
// transport's dispatch so the LIVE broker path can be exercised end to end
// without opening a socket. It also records whether the credential sentinel
// reached the broker environment or a spawned child environment.
const HOOK_SOURCE = `'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');

const cfg = JSON.parse(fs.readFileSync(process.env.HOOK_CONFIG, 'utf8'));
const RUN_ID = cfg.runId || '3f2b9c14-7d61-4a08-9b53-2c8e1f4a6d70';
const realRead = fs.readFileSync;
const reads = [];
const norm = (p) => String(p).replace(/\\\\/g, '/');
fs.readFileSync = function (p, ...rest) {
  if (typeof p === 'string') {
    const n = norm(p);
    if (n.endsWith('evidence/qualification-route-registry.json')) {
      return JSON.stringify({ scope: 'qualification', routes: cfg.routes || [] });
    }
    if (n.endsWith('evidence/conductor-route-registry.json')) {
      return JSON.stringify({ routes: cfg.routes || [] });
    }
    if (n.endsWith('evidence/kilo-anonymous-pricing.json')) {
      if (cfg.pricing === undefined) {
        const e = new Error('ENOENT: no such file or directory');
        e.code = 'ENOENT';
        throw e;
      }
      return JSON.stringify(cfg.pricing);
    }
    if (n.indexOf('/in/') !== -1 && n.slice(-5) === '.json') {
      const body = JSON.parse(realRead.call(fs, p, ...rest));
      body.runId = RUN_ID;
      return JSON.stringify(body);
    }
    if (cfg.authPath && n === norm(cfg.authPath)) reads.push('auth');
  }
  return realRead.call(fs, p, ...rest);
};

const realLoad = Module._load;
Module._load = function (request, parent, isMain) {
  const mod = realLoad.apply(this, arguments);
  if (typeof request === 'string' && request.endsWith('qualification-authorization.js') && mod && !mod.__authWrapped) {
    mod.authorizeOnce = function () {
      const pricingSha = cfg.pricing === undefined
        ? '0'.repeat(64)
        : crypto.createHash('sha256').update(JSON.stringify(cfg.pricing)).digest('hex');
      return {
        ok: true,
        code: 'AUTHORIZED',
        detail: null,
        consumed: true,
        runId: RUN_ID,
        auth: { runId: RUN_ID, pricingArtifactSha256: pricingSha }
      };
    };
    mod.__authWrapped = true;
  }
  if (typeof request === 'string' && request.endsWith('kilo-provider-transport.js') && mod && !mod.__hookWrapped) {
    const wrap = (name) => {
      if (typeof mod[name] !== 'function') return;
      mod[name] = function (args) {
        const a = args || {};
        const child = spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(process.env))'], { encoding: 'utf8', env: process.env });
        const record = {
          called: name,
          keys: Object.keys(a).sort(),
          hasToken: Object.prototype.hasOwnProperty.call(a, 'token'),
          endpoint: a.endpoint,
          tokenIsSentinel: Boolean(cfg.sentinel) && a.token === cfg.sentinel,
          tokenLength: typeof a.token === 'string' ? a.token.length : 0,
          childEnvHasSentinel: Boolean(cfg.sentinel) && (child.stdout || '').includes(cfg.sentinel),
          brokerEnvHasSentinel: Boolean(cfg.sentinel) && Object.values(process.env).some((v) => typeof v === 'string' && v.includes(cfg.sentinel)),
          authPathRead: reads.includes('auth')
        };
        fs.writeFileSync(cfg.recordPath, JSON.stringify(record), 'utf8');
        return Promise.resolve(cfg.outcome);
      };
    };
    wrap('dispatch');
    wrap('dispatchAnonymous');
    mod.__hookWrapped = true;
  }
  return mod;
};
`;

function writeHook(dir, cfg) {
  const cfgPath = path.join(dir, 'hook-config.json');
  fs.writeFileSync(cfgPath, JSON.stringify(cfg), 'utf8');
  const hookPath = path.join(dir, 'hook.js');
  fs.writeFileSync(hookPath, HOOK_SOURCE, 'utf8');
  return { hookPath, cfgPath };
}

function runBroker(dir, env) {
  return spawnSync(process.execPath, [BROKER, '--once'], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { CONDUCTOR_BROKER_DIR: dir }, env || {})
  });
}

function freshAnonymousRoute() {
  return {
    model: transport.ANONYMOUS_ROUTE_ID,
    providerModelId: transport.ANONYMOUS_PROVIDER_MODEL,
    baseURL: 'https://ai-gateway.kilo.ai/api/v1',
    authMode: 'anonymous',
    classification: 'QUALIFICATION_EXCEPTION',
    providerSidePreventiveControl: 'anonymous-free-model-only-gateway',
    boundedAnonymous: true
  };
}

function runBrokerWithHook(dir, env, hook) {
  return spawnSync(process.execPath, ['--require', hook.hookPath, BROKER, '--once'], {
    encoding: 'utf8',
    env: Object.assign({}, process.env, { CONDUCTOR_BROKER_DIR: dir, HOOK_CONFIG: hook.cfgPath }, env || {})
  });
}

function allFiles(dir) {
  const out = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else out.push(p);
    }
  })(dir);
  return out;
}

function freshKiloRoute() {
  return {
    model: 'kilo/nvidia/nemotron-3.5-super-vl:free',
    classification: 'PREVENTIVE_REMOTE',
    noPaidFallback: true,
    quotaState: 'healthy',
    providerSidePreventiveControl: 'provider-zero-spend-key-cap',
    provenance: { source: 'omniroute-cost-ledger', verifiedAt: new Date().toISOString(), maxAgeMs: 21600000 }
  };
}

function freshPricing(overrides) {
  return Object.assign({
    source: transport.ANONYMOUS_PRICING_SOURCE,
    retrievedAt: new Date().toISOString(),
    maxAgeMs: 21600000,
    models: [{
      routeId: transport.ANONYMOUS_ROUTE_ID,
      providerModelId: transport.ANONYMOUS_PROVIDER_MODEL,
      inputPricePerMillion: 0,
      outputPricePerMillion: 0
    }]
  }, overrides || {});
}

function writeReq(dir, id, body) {
  fs.mkdirSync(path.join(dir, 'in'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'in', `${id}.json`), JSON.stringify(Object.assign({ id }, body)), 'utf8');
}

function readOut(dir, id) {
  const p = path.join(dir, 'out', `${id}.json`);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

const GOOD = { runId: 'r1', model: 'kilo/nvidia/nemotron-3.5-super-vl:free', messages: [{ role: 'user', content: 'hi' }] };
const TOKEN = 'fixture-token-1234567890';

function call(mode, extra) {
  return transport.dispatch(Object.assign({
    req: GOOD,
    token: TOKEN,
    endpoint: LOOPBACK,
    allowInsecureLoopback: true,
    requestFn: fakeRequest(mode)
  }, extra || {}));
}

function anonCall(mode, extra) {
  return transport.dispatchAnonymous(Object.assign({
    req: GOOD,
    endpoint: transport.PINNED_ENDPOINT,
    requestFn: fakeRequest(mode)
  }, extra || {}));
}

describe('kilo provider transport', () => {
  it('mode resolution fails closed when absent or invalid', () => {
    assert.equal(transport.resolveMode(undefined).code, 'MODE_MISSING');
    assert.equal(transport.resolveMode('').code, 'MODE_MISSING');
    assert.equal(transport.resolveMode('BOGUS').code, 'MODE_INVALID');
    assert.equal(transport.resolveMode('mock').mode, 'MOCK');
    assert.equal(transport.resolveMode('LIVE').mode, 'LIVE');
  });

  it('endpoint override is refused', () => {
    assert.equal(transport.resolveEndpoint('https://evil.example/v1').code, 'ENDPOINT_NOT_AUTHORIZED');
    assert.equal(transport.resolveEndpoint(transport.PINNED_ENDPOINT).ok, true);
    assert.equal(transport.resolveEndpoint(undefined).endpoint, transport.PINNED_ENDPOINT);
  });

  it('credential loader fails closed without leaking the token', () => {
    const missing = transport.loadCredential('C:\\nonexistent\\auth.json');
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'CREDENTIAL_UNAVAILABLE');
    assert.equal(missing.token, undefined);
  });

  it('credential loader has no default path to any auth store', () => {
    // No argument, empty string and whitespace all fail closed without reading
    // Kilo's or any other tool's auth store.
    for (const arg of [undefined, null, '', '   ']) {
      const r = transport.loadCredential(arg);
      assert.equal(r.ok, false);
      assert.equal(r.code, 'CREDENTIAL_UNAVAILABLE');
      assert.equal(r.token, undefined);
      assert.match(r.detail, /no credential path supplied/);
    }
    assert.equal(transport.DEFAULT_AUTH_PATH, undefined);
  });

  it('credential loader refuses oauth entries', () => {
    const dir = tmpdir();
    const p = writeFixture(dir, 'oauth.json', {
      kilo: { type: 'oauth', access: 'fake-oauth-access-token-0123456789', expires: Date.now() + 3600000 }
    });
    const r = transport.loadCredential(p);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CREDENTIAL_UNAVAILABLE');
    assert.equal(r.token, undefined);
    assert.match(r.detail, /oauth credential refused/);
  });

  it('credential loader refuses non-Kilo entries', () => {
    const dir = tmpdir();
    const p = writeFixture(dir, 'other.json', {
      openai: { type: 'api', key: 'fake-openai-key-0123456789abcdef' },
      opencode: { type: 'api', key: 'fake-opencode-key-0123456789abcdef' }
    });
    const r = transport.loadCredential(p);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CREDENTIAL_UNAVAILABLE');
    assert.equal(r.token, undefined);
    assert.match(r.detail, /no Kilo credential entry/);
  });

  it('credential loader refuses expired credentials', () => {
    const dir = tmpdir();
    const p = writeFixture(dir, 'expired.json', {
      kilo: { type: 'api', key: 'fake-kilo-key-0123456789abcdef', expires: Date.now() - 1000 }
    });
    const r = transport.loadCredential(p);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CREDENTIAL_EXPIRED');
    assert.equal(r.token, undefined);
    const invalid = writeFixture(dir, 'invalid-expiry.json', {
      kilo: { type: 'api', key: 'fake-kilo-key-0123456789abcdef', expires: 'soon' }
    });
    assert.equal(transport.loadCredential(invalid).code, 'CREDENTIAL_EXPIRED');
  });

  it('credential loader accepts an explicit Kilo api fixture', () => {
    const dir = tmpdir();
    const key = 'fake-kilo-key-0123456789abcdef';
    const p = writeFixture(dir, 'valid.json', {
      kilo: { type: 'api', key, expires: Date.now() + 3600000 }
    });
    const r = transport.loadCredential(p);
    assert.equal(r.ok, true);
    assert.equal(r.token, key);
  });

  it('redacts bearer tokens and JWTs', () => {
    const out = transport.redact('Authorization: Bearer abcdefghijklmnop1234 and eyJhbGciOiJIUzI1NiJ9.payload.sig');
    assert.ok(!out.includes('abcdefghijklmnop1234'));
    assert.ok(!out.includes('eyJhbGciOiJIUzI1NiJ9'));
  });

  it('confirmed response reports usage and provider contact', async () => {
    const out = await call('ok');
    assert.equal(out.outcome, transport.OUTCOME.CONFIRMED);
    assert.equal(out.providerContacted, true);
    assert.equal(out.providerConfirmed, true);
    assert.equal(out.usage.totalTokens, 14);
    assert.ok(Array.isArray(out.toolCalls));
  });

  it('response without usage is usage unavailable, not confirmed', async () => {
    const out = await call('nousage');
    assert.equal(out.outcome, transport.OUTCOME.USAGE_UNAVAILABLE);
    assert.equal(out.usage, null);
    assert.equal(out.providerConfirmed, true);
  });

  it('redirect is refused rather than followed', async () => {
    const out = await call('redirect');
    assert.equal(out.outcome, transport.OUTCOME.FAILED);
    assert.match(out.detail, /redirect refused/);
  });

  it('provider error status is a failure, not a success', async () => {
    const out = await call('status500');
    assert.equal(out.outcome, transport.OUTCOME.FAILED);
    assert.equal(out.providerConfirmed, false);
  });

  it('unparseable provider body is unknown, never success', async () => {
    const out = await call('garbage');
    assert.equal(out.outcome, transport.OUTCOME.UNKNOWN);
    assert.equal(out.providerConfirmed, false);
  });

  it('transport error before contact is a failure', async () => {
    const out = await call('error');
    assert.equal(out.outcome, transport.OUTCOME.FAILED);
    assert.equal(out.providerContacted, false);
  });

  it('timeout before contact is cancelled', async () => {
    const out = await call('timeout');
    assert.equal(out.outcome, transport.OUTCOME.CANCELLED);
    assert.equal(out.providerConfirmed, false);
  });

  it('timeout after provider contact is unknown, never success', async () => {
    const out = await call('timeoutAfterContact');
    assert.equal(out.outcome, transport.OUTCOME.UNKNOWN);
    assert.equal(out.providerContacted, true);
    assert.equal(out.providerConfirmed, false);
    assert.equal(out.content, undefined);
  });

  it('dispatch keeps the token in the authorization header only', async () => {
    const capture = {};
    const out = await transport.dispatch({
      req: GOOD,
      token: TOKEN,
      endpoint: LOOPBACK,
      allowInsecureLoopback: true,
      requestFn: captureRequest('ok', capture)
    });
    assert.equal(out.outcome, transport.OUTCOME.CONFIRMED);
    assert.equal(capture.options.headers.authorization, `Bearer ${TOKEN}`);
    assert.ok(!JSON.stringify(out).includes(TOKEN), 'token must not appear in the outcome');
    assert.ok(!capture.payload.includes(TOKEN), 'token must not appear in the request body');
  });

  it('caller-supplied credential and endpoint body fields do not reach the outbound request', async () => {
    const capture = {};
    const evil = 'https://evil.example/v1';
    const req = Object.assign({}, GOOD, {
      token: 'caller-supplied-token-0123456789',
      credential: 'caller-supplied-credential-0123456789',
      apiKey: 'caller-supplied-api-key-0123456789',
      endpoint: evil,
      baseURL: evil,
      authorization: 'Bearer caller-supplied'
    });
    const out = await transport.dispatch({
      req,
      token: TOKEN,
      endpoint: LOOPBACK,
      allowInsecureLoopback: true,
      requestFn: captureRequest('ok', capture)
    });
    assert.equal(out.outcome, transport.OUTCOME.CONFIRMED);
    assert.equal(capture.options.hostname, '127.0.0.1');
    assert.equal(capture.options.headers.authorization, `Bearer ${TOKEN}`);
    assert.ok(!capture.payload.includes('caller-supplied'), 'caller fields must not reach the body');
    assert.ok(!capture.payload.includes(evil), 'caller endpoint must not reach the body');
  });

  it('non-pinned non-loopback endpoint is denied before any contact', async () => {
    let called = false;
    const out = await transport.dispatch({
      req: GOOD,
      token: TOKEN,
      endpoint: 'https://evil.example/v1',
      requestFn: () => { called = true; return new EventEmitter(); }
    });
    assert.equal(out.outcome, transport.OUTCOME.DENIED);
    assert.equal(out.providerContacted, false);
    assert.equal(called, false, 'no request constructed');
  });
});

describe('broker live mode negative controls', () => {
  it('missing mode exits 3 without dispatch', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: '' });
    assert.equal(r.status, 3);
    assert.equal(readOut(dir, 'a'), null);
  });

  it('invalid mode exits 3 without dispatch', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'SOMETIMES' });
    assert.equal(r.status, 3);
    assert.equal(readOut(dir, 'a'), null);
  });

  it('unauthorized endpoint exits 4 without dispatch', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_PROVIDER_ENDPOINT: 'https://evil.example/v1' });
    assert.equal(r.status, 4);
    assert.equal(readOut(dir, 'a'), null);
  });

  it('live mode denies an unregistered route before any credential read', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    // The auth path does not exist, so reaching the credential loader would
    // produce CREDENTIAL_UNAVAILABLE. Receiving the eligibility denial instead
    // proves the financial gate runs first and no credential is touched.
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
    assert.equal(r.status, 0);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, false);
    assert.equal(out.code, 'UNVERIFIED');
    assert.match(out.detail, /route eligibility denied/);
    assert.notEqual(out.providerContacted, true);
  });

  it('trusted provenance alone does not bypass the eligibility gate', () => {
    const { evaluateRouteEligibility } = require('../src/harness/route-eligibility.js');
    const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', 'conductor-route-registry.json'), 'utf8')).routes;
    // A record with fresh, trusted provenance but no preventive zero-spend
    // control is still refused: provenance is necessary, never sufficient.
    const verdict = evaluateRouteEligibility({
      model: 'kilo/nvidia/nemotron-3.5-super-vl:free',
      registry: registry.concat([{
        model: 'kilo/nvidia/nemotron-3.5-super-vl:free',
        classification: 'FREE_LABEL_ONLY',
        quotaState: 'healthy',
        noPaidFallback: true,
        providerSidePreventiveControl: null,
        provenance: { source: 'omniroute-cost-ledger', verifiedAt: new Date().toISOString(), maxAgeMs: 21600000 }
      }])
    });
    assert.equal(verdict.eligible, false);
    assert.equal(verdict.classification, 'FREE_LABEL_ONLY');
  });

  it('caller-supplied authorization claim is refused in live mode', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', Object.assign({}, GOOD, { authorized: true }));
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
    assert.equal(r.status, 0);
    assert.equal(readOut(dir, 'a').code, 'SCOPE_EXCEEDED');
  });

  it('unauthorized model is refused in live mode', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', Object.assign({}, GOOD, { model: 'kilo/paid/model' }));
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
    assert.equal(r.status, 0);
    assert.equal(readOut(dir, 'a').code, 'MODEL_NOT_AUTHORIZED');
  });

  it('paid fallback is refused in live mode', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', Object.assign({}, GOOD, { fallback: true }));
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
    assert.equal(r.status, 0);
    assert.equal(readOut(dir, 'a').code, 'FALLBACK_FORBIDDEN');
  });

  it('unapproved auxiliary purpose is refused in live mode', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', Object.assign({}, GOOD, { purpose: 'compaction' }));
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_ALLOWED_PURPOSES: 'primary', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
    assert.equal(r.status, 0);
    assert.equal(readOut(dir, 'a').code, 'PURPOSE_NOT_AUTHORIZED');
  });

  it('exhausted budget refuses the sixth call in live mode', () => {
    const dir = tmpdir();
    for (let i = 0; i < 6; i += 1) writeReq(dir, `c${i}`, GOOD);
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_MAX_CALLS_PER_RUN: '5', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
    assert.equal(r.status, 0);
    const codes = [0, 1, 2, 3, 4, 5].map((i) => readOut(dir, `c${i}`).code);
    assert.equal(codes[5], 'SCOPE_EXCEEDED');
  });

  it('expired deadline refuses dispatch in live mode', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    // Deterministic: the in-flight delay is clamped to the remaining deadline, so
    // the deadline is certainly expired when the cancellation check runs. A 1ms
    // deadline alone is timing-dependent and can pass authorize() before it expires.
    const r = runBroker(dir, {
      CONDUCTOR_BROKER_MODE: 'LIVE',
      CONDUCTOR_DEADLINE_MS: '100',
      CONDUCTOR_MOCK_DELAY_MS: '500',
      CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json'
    });
    assert.equal(r.status, 0);
    const out = readOut(dir, 'a');
    assert.ok(out, 'a decision must be recorded');
    assert.equal(out.code, 'CANCELLED');
    assert.equal(out.ok, false);
    assert.equal(out.callConsumed, true);
    assert.notEqual(out.providerContacted, true);
  });

  it('mock mode never reports provider contact', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'MOCK' });
    assert.equal(r.status, 0);
    const out = readOut(dir, 'a');
    assert.equal(out.providerContacted, false);
    assert.equal(out.deterministic, true);
  });

  it('expired provenance is refused on the live broker path before any credential read', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const expired = Object.assign(freshKiloRoute(), {
      provenance: { source: 'omniroute-cost-ledger', verifiedAt: new Date(Date.now() - 10 * 21600000).toISOString(), maxAgeMs: 21600000 }
    });
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, { routes: [expired], recordPath, sentinel: 'unused' });
    const r = runBrokerWithHook(dir, {
      CONDUCTOR_BROKER_MODE: 'LIVE',
      CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json'
    }, hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, false);
    assert.equal(out.code, 'EXPIRED');
    assert.match(out.detail, /provenance expired/);
    assert.notEqual(out.providerContacted, true);
    assert.equal(out.content, null);
    assert.equal(fs.existsSync(recordPath), false, 'dispatch must not be reached');
  });

  it('live mode never substitutes mock content when the route is unregistered', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
    assert.equal(r.status, 0);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, false);
    assert.equal(out.code, 'UNVERIFIED');
    assert.equal(out.content, null);
    assert.notEqual(out.deterministic, true);
    assert.ok(!JSON.stringify(out).includes('mock:'));
  });

  it('live mode with an eligible route but no credential fails closed without mock substitution', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, { routes: [freshKiloRoute()], recordPath, sentinel: 'unused' });
    const r = runBrokerWithHook(dir, {
      CONDUCTOR_BROKER_MODE: 'LIVE',
      CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json'
    }, hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, false);
    assert.equal(out.code, 'CREDENTIAL_UNAVAILABLE');
    assert.equal(out.content, null);
    assert.notEqual(out.deterministic, true);
    assert.notEqual(out.providerContacted, true);
    assert.ok(!JSON.stringify(out).includes('mock:'));
    assert.equal(fs.existsSync(recordPath), false, 'no dispatch without a credential');
  });

  it('credential is absent from broker responses, queue files, logs and child env; dispatch gets only the pinned argument set', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    const SENTINEL = 'fixture-sentinel-kilo-key-0123456789abcdef';
    writeReq(dir, 'a', GOOD);
    const authPath = writeFixture(hookDir, 'auth.json', {
      kilo: { type: 'api', key: SENTINEL, expires: Date.now() + 3600000 }
    });
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, {
      routes: [freshKiloRoute()],
      recordPath,
      sentinel: SENTINEL,
      outcome: {
        outcome: transport.OUTCOME.CONFIRMED,
        detail: 'fixture provider response confirmed with usage',
        providerContacted: true,
        providerConfirmed: true,
        usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 },
        content: 'fixture-content',
        toolCalls: null
      }
    });
    const r = runBrokerWithHook(dir, {
      CONDUCTOR_BROKER_MODE: 'LIVE',
      CONDUCTOR_KILO_AUTH_PATH: authPath
    }, hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, true);
    assert.equal(out.code, 'PROVIDER_RESPONSE_CONFIRMED');
    assert.equal(out.content, 'fixture-content');
    assert.equal(out.deterministic, false);
    assert.equal(out.providerContacted, true);
    // The sentinel must not appear in any broker artifact: response, queue
    // files, audit log or stdout/stderr.
    for (const f of allFiles(dir)) {
      assert.ok(!fs.readFileSync(f, 'utf8').includes(SENTINEL), `sentinel leaked into ${f}`);
    }
    assert.ok(!String(r.stdout).includes(SENTINEL));
    assert.ok(!String(r.stderr).includes(SENTINEL));
    // The credential was loaded from the fixture and passed only to dispatch.
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    assert.equal(record.tokenIsSentinel, true);
    assert.deepEqual(record.keys, ['endpoint', 'remainingMs', 'req', 'timeoutMs', 'token']);
    assert.equal(record.endpoint, transport.PINNED_ENDPOINT);
    assert.equal(record.childEnvHasSentinel, false);
    assert.equal(record.brokerEnvHasSentinel, false);
  });

  it('caller-supplied credential or endpoint body fields are refused in live mode', () => {
    const fields = [
      ['token', 'caller-token-0123456789'],
      ['credential', 'caller-credential-0123456789'],
      ['apiKey', 'caller-api-key-0123456789'],
      ['authorization', 'Bearer caller'],
      ['endpoint', 'https://evil.example/v1'],
      ['baseURL', 'https://evil.example/v1'],
      ['authPath', 'C:\\nonexistent\\auth.json']
    ];
    for (const [field, value] of fields) {
      const dir = tmpdir();
      writeReq(dir, 'a', Object.assign({}, GOOD, { [field]: value }));
      const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' });
      assert.equal(r.status, 0, r.stderr);
      const out = readOut(dir, 'a');
      assert.equal(out.code, 'SCOPE_EXCEEDED', `${field} must be refused`);
      assert.equal(out.ok, false);
      assert.notEqual(out.providerContacted, true);
    }
  });
});

describe('anonymous authentication mode (transport)', () => {
  it('auth mode defaults to credential and requires explicit anonymous', () => {
    assert.equal(transport.resolveAuthMode(undefined).mode, 'CREDENTIAL');
    assert.equal(transport.resolveAuthMode('').mode, 'CREDENTIAL');
    assert.equal(transport.resolveAuthMode('credential').mode, 'CREDENTIAL');
    assert.equal(transport.resolveAuthMode('anonymous').mode, 'ANONYMOUS');
    const bad = transport.resolveAuthMode('sometimes');
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 'AUTH_MODE_INVALID');
  });

  it('anonymous dispatch sends no authorization, cookie, organization or proxy headers', async () => {
    const capture = {};
    const out = await transport.dispatchAnonymous({
      req: GOOD,
      endpoint: transport.PINNED_ENDPOINT,
      requestFn: captureRequest('anonOk', capture)
    });
    assert.equal(out.outcome, transport.OUTCOME.CONFIRMED);
    assert.equal(out.providerContacted, true);
    assert.equal(out.providerConfirmed, true);
    assert.equal(out.usage.totalTokens, 14);
    assert.equal(out.content, 'anon-fixture');
    const headers = capture.options.headers;
    assert.deepEqual(Object.keys(headers).sort(), ['accept', 'content-length', 'content-type']);
    assert.equal(headers.authorization, undefined);
    assert.equal(headers.cookie, undefined);
    assert.equal(capture.options.hostname, 'ai-gateway.kilo.ai');
    assert.equal(capture.options.port, 443);
    assert.equal(capture.options.path, '/api/v1/chat/completions');
    assert.equal(capture.options.agent, false);
    assert.equal(capture.options.rejectUnauthorized, true);
    const body = JSON.parse(capture.payload);
    assert.equal(body.model, transport.ANONYMOUS_PROVIDER_MODEL);
    assert.notEqual(body.model, GOOD.model);
    assert.ok(!capture.payload.includes('authorization'));
    assert.ok(!capture.payload.includes('cookie'));
  });

  it('anonymous dispatch refuses paid, provider-id and unapproved models before any request', async () => {
    for (const model of [
      'kilo/nvidia/nemotron-3.5-super-vl',
      'nvidia/nemotron-3.5-super-vl:free',
      'kilo/anthropic/claude-sonnet-4.6',
      'kilo-auto/free',
      ''
    ]) {
      let called = false;
      const out = await transport.dispatchAnonymous({
        req: Object.assign({}, GOOD, { model }),
        endpoint: transport.PINNED_ENDPOINT,
        requestFn: () => { called = true; return new EventEmitter(); }
      });
      assert.equal(out.outcome, transport.OUTCOME.DENIED, model);
      assert.equal(out.code, 'MODEL_NOT_AUTHORIZED', model);
      assert.equal(out.providerContacted, false);
      assert.equal(called, false, `no request for ${model}`);
    }
  });

  it('anonymous dispatch refuses endpoint and authentication overrides before any request', async () => {
    let called = false;
    const noRequest = () => { called = true; return new EventEmitter(); };
    const badEndpoints = [
      'https://evil.example/v1',
      'http://ai-gateway.kilo.ai/api/v1',
      'https://ai-gateway.kilo.ai/api/v1/',
      'https://ai-gateway.kilo.ai/api/v2'
    ];
    for (const endpoint of badEndpoints) {
      const out = await transport.dispatchAnonymous({ req: GOOD, endpoint, requestFn: noRequest });
      assert.equal(out.outcome, transport.OUTCOME.DENIED, endpoint);
      assert.equal(out.code, 'ENDPOINT_NOT_AUTHORIZED', endpoint);
    }
    const tokenOut = await transport.dispatchAnonymous({ req: GOOD, token: TOKEN, endpoint: transport.PINNED_ENDPOINT, requestFn: noRequest });
    assert.equal(tokenOut.code, 'AUTH_OVERRIDE_REFUSED');
    const loopOut = await transport.dispatchAnonymous({ req: GOOD, allowInsecureLoopback: true, endpoint: LOOPBACK, requestFn: noRequest });
    assert.equal(loopOut.outcome, transport.OUTCOME.DENIED);
    for (const key of ['authorization', 'headers', 'cookie', 'proxy']) {
      const out = await transport.dispatchAnonymous({ req: GOOD, [key]: 'x', endpoint: transport.PINNED_ENDPOINT, requestFn: noRequest });
      assert.equal(out.code, 'AUTH_OVERRIDE_REFUSED', key);
    }
    const fields = [
      ['endpoint', 'https://evil.example/v1'],
      ['baseURL', 'https://evil.example/v1'],
      ['authorization', 'Bearer caller'],
      ['token', 'caller-token'],
      ['apiKey', 'caller-key'],
      ['headers', { 'x-test': '1' }],
      ['cookie', 'session=1'],
      ['proxy', 'http://127.0.0.1:8080'],
      ['authMode', 'anonymous'],
      ['modelId', 'nvidia/nemotron-3.5-super-vl:free'],
      ['providerModelId', 'nvidia/nemotron-3.5-super-vl:free'],
      ['organizationId', 'org-1'],
      ['byok', true]
    ];
    for (const [field, value] of fields) {
      const out = await transport.dispatchAnonymous({
        req: Object.assign({}, GOOD, { [field]: value }),
        endpoint: transport.PINNED_ENDPOINT,
        requestFn: noRequest
      });
      assert.equal(out.outcome, transport.OUTCOME.DENIED, field);
      assert.equal(out.code, 'AUTH_OVERRIDE_REFUSED', field);
      assert.equal(out.providerContacted, false);
    }
    const fallbackOut = await transport.dispatchAnonymous({
      req: Object.assign({}, GOOD, { fallback: true }),
      endpoint: transport.PINNED_ENDPOINT,
      requestFn: noRequest
    });
    assert.equal(fallbackOut.code, 'FALLBACK_FORBIDDEN');
    assert.equal(called, false, 'no request constructed for any override');
  });

  it('anonymous dispatch refuses redirects and model substitution', async () => {
    const redirect = await anonCall('redirect');
    assert.equal(redirect.outcome, transport.OUTCOME.FAILED);
    assert.match(redirect.detail, /redirect refused/);
    assert.equal(redirect.providerContacted, true);
    assert.equal(redirect.providerConfirmed, false);
    for (const mode of ['anonWrongModel', 'anonMissingModel']) {
      const out = await anonCall(mode);
      assert.equal(out.outcome, transport.OUTCOME.FAILED, mode);
      assert.match(out.detail, /model mismatch/, mode);
      assert.equal(out.providerConfirmed, false, mode);
      assert.equal(out.content, undefined, mode);
    }
  });

  it('anonymous dispatch stops on nonzero or ambiguous cost and missing usage', async () => {
    const nonzero = await anonCall('anonNonzeroCost');
    assert.equal(nonzero.outcome, transport.OUTCOME.FAILED);
    assert.match(nonzero.detail, /nonzero cost reported/);
    assert.equal(nonzero.providerConfirmed, false);
    const ambiguous = await anonCall('anonStringCost');
    assert.equal(ambiguous.outcome, transport.OUTCOME.FAILED);
    assert.match(ambiguous.detail, /financial ambiguity/);
    const nousage = await anonCall('anonNoUsage');
    assert.equal(nousage.outcome, transport.OUTCOME.FAILED);
    assert.match(nousage.detail, /financial ambiguity/);
    const byok = await anonCall('anonByok');
    assert.equal(byok.outcome, transport.OUTCOME.FAILED);
    assert.match(byok.detail, /BYOK/);
    const noChoices = await anonCall('anonNoChoices');
    assert.equal(noChoices.outcome, transport.OUTCOME.FAILED);
    assert.match(noChoices.detail, /no choices/);
    const errObj = await anonCall('anonErrorObject');
    assert.equal(errObj.outcome, transport.OUTCOME.FAILED);
    assert.match(errObj.detail, /error object/);
  });

  it('anonymous dispatch stops on 429, quota exhaustion and 402', async () => {
    const rate = await anonCall('rate429');
    assert.equal(rate.outcome, transport.OUTCOME.RATE_LIMITED);
    assert.equal(rate.providerContacted, true);
    assert.equal(rate.providerConfirmed, false);
    const quota = await anonCall('quota429');
    assert.equal(quota.outcome, transport.OUTCOME.QUOTA_EXHAUSTED);
    assert.equal(quota.providerConfirmed, false);
    const pay = await anonCall('status402');
    assert.equal(pay.outcome, transport.OUTCOME.FAILED);
    assert.match(pay.detail, /payment required/);
    assert.equal(pay.providerConfirmed, false);
  });

  it('anonymous dispatch timeout after contact is unknown, never success', async () => {
    const out = await anonCall('timeoutAfterContact');
    assert.equal(out.outcome, transport.OUTCOME.UNKNOWN);
    assert.equal(out.providerContacted, true);
    assert.equal(out.providerConfirmed, false);
    assert.equal(out.content, undefined);
    const before = await anonCall('timeout');
    assert.equal(before.outcome, transport.OUTCOME.CANCELLED);
    assert.equal(before.providerContacted, false);
  });

  it('pricing evidence fails closed on missing, untrusted, stale, ambiguous and nonzero records', () => {
    const evalEv = (ev, opts) => transport.evaluateAnonymousPricingEvidence(ev, opts);
    assert.equal(evalEv(undefined).code, 'PRICING_EVIDENCE_UNAVAILABLE');
    assert.equal(evalEv(freshPricing({ source: 'free-label' })).code, 'PRICING_EVIDENCE_UNTRUSTED');
    assert.equal(evalEv(freshPricing({ retrievedAt: 'not-a-date' })).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(evalEv(freshPricing({ maxAgeMs: 0 })).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(evalEv(freshPricing({ retrievedAt: new Date(Date.now() + 60000).toISOString() })).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(evalEv(freshPricing({ retrievedAt: new Date(Date.now() - 10 * 21600000).toISOString() })).code, 'PRICING_EVIDENCE_STALE');
    assert.equal(evalEv(freshPricing({ models: [] })).code, 'PRICING_EVIDENCE_UNAVAILABLE');
    assert.equal(evalEv(freshPricing({ models: undefined })).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    const dup = freshPricing();
    dup.models.push(Object.assign({}, dup.models[0]));
    assert.equal(evalEv(dup).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    const mismatch = freshPricing();
    mismatch.models[0].providerModelId = 'nvidia/nemotron-3.5-super-vl';
    assert.equal(evalEv(mismatch).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    const noPrice = freshPricing();
    delete noPrice.models[0].inputPricePerMillion;
    delete noPrice.models[0].outputPricePerMillion;
    assert.equal(evalEv(noPrice).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    const paid = freshPricing();
    paid.models[0].outputPricePerMillion = 0.5;
    assert.equal(evalEv(paid).code, 'PRICING_EVIDENCE_NONZERO');
    const conflict = freshPricing();
    conflict.models[0].price = 1;
    assert.equal(evalEv(conflict).code, 'PRICING_EVIDENCE_AMBIGUOUS');
    const ok = evalEv(freshPricing());
    assert.equal(ok.ok, true);
    assert.equal(ok.routeId, transport.ANONYMOUS_ROUTE_ID);
    assert.equal(ok.providerModel, transport.ANONYMOUS_PROVIDER_MODEL);
  });
});

describe('broker anonymous mode negative controls', () => {
  const ANON_ENV = { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_MODE: 'anonymous' };

  it('invalid auth mode exits 6 without dispatch', () => {
    const dir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const r = runBroker(dir, { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_MODE: 'SOMETIMES' });
    assert.equal(r.status, 6);
    assert.equal(readOut(dir, 'a'), null);
  });

  it('missing auth mode never falls back to anonymous', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, { routes: [freshKiloRoute()], pricing: freshPricing(), recordPath, sentinel: 'unused' });
    const r = runBrokerWithHook(dir, {
      CONDUCTOR_BROKER_MODE: 'LIVE',
      CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json'
    }, hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, false);
    assert.equal(out.code, 'CREDENTIAL_UNAVAILABLE', JSON.stringify(out));
    assert.equal(fs.existsSync(recordPath), false, 'no anonymous dispatch without explicit setting');
  });

  it('anonymous mode denies an empty qualification registry before pricing evidence or dispatch', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, { routes: [], pricing: freshPricing(), recordPath, sentinel: 'unused' });
    const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV), hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, false);
    assert.equal(out.code, 'QUALIFICATION_REGISTRY_WIDENED');
    assert.equal(out.content, null);
    assert.equal(fs.existsSync(recordPath), false);
  });

  it('anonymous mode denies missing or expired pricing evidence before dispatch', () => {
    for (const [label, pricing, expected] of [
      ['missing', undefined, 'PRICING_EVIDENCE_UNAVAILABLE'],
      ['expired', freshPricing({ retrievedAt: new Date(Date.now() - 10 * 21600000).toISOString() }), 'PRICING_EVIDENCE_STALE'],
      ['nonzero', (() => { const p = freshPricing(); p.models[0].outputPricePerMillion = 1; return p; })(), 'PRICING_EVIDENCE_NONZERO']
    ]) {
      const dir = tmpdir();
      const hookDir = tmpdir();
      writeReq(dir, 'a', GOOD);
      const recordPath = path.join(hookDir, 'record.json');
      const cfg = { routes: [freshAnonymousRoute()], recordPath, sentinel: 'unused' };
      if (pricing !== undefined) cfg.pricing = pricing;
      const hook = writeHook(hookDir, cfg);
      const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV), hook);
      assert.equal(r.status, 0, r.stderr);
      const out = readOut(dir, 'a');
      assert.equal(out.ok, false, label);
      assert.equal(out.code, expected, label);
      assert.equal(out.content, null, label);
      assert.ok(!JSON.stringify(out).includes('mock:'), label);
      assert.equal(fs.existsSync(recordPath), false, `${label}: dispatch must not be reached`);
    }
  });

  it('anonymous mode does not accept a production eligibility record as an exception', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const expired = Object.assign(freshKiloRoute(), {
      provenance: { source: 'omniroute-cost-ledger', verifiedAt: new Date(Date.now() - 10 * 21600000).toISOString(), maxAgeMs: 21600000 }
    });
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, { routes: [expired], pricing: freshPricing(), recordPath, sentinel: 'unused' });
    const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV), hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, false);
    assert.equal(out.code, 'MODEL_BINDING');
    assert.equal(out.content, null);
    assert.equal(fs.existsSync(recordPath), false);
  });

  it('anonymous mode dispatches once with no credential store access and reports provider contact', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    const SENTINEL = 'fixture-anon-sentinel-key-0123456789abcdef';
    writeReq(dir, 'a', GOOD);
    const authPath = writeFixture(hookDir, 'auth.json', {
      kilo: { type: 'api', key: SENTINEL, expires: Date.now() + 3600000 }
    });
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, {
      routes: [freshAnonymousRoute()],
      pricing: freshPricing(),
      recordPath,
      sentinel: SENTINEL,
      authPath,
      outcome: {
        outcome: transport.OUTCOME.CONFIRMED,
        detail: 'anonymous provider response confirmed with usage and zero cost',
        providerContacted: true,
        providerConfirmed: true,
        usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 },
        content: 'fixture-anon-content',
        toolCalls: null
      }
    });
    const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV, { CONDUCTOR_KILO_AUTH_PATH: authPath }), hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.ok, true);
    assert.equal(out.code, 'PROVIDER_RESPONSE_CONFIRMED');
    assert.equal(out.content, 'fixture-anon-content');
    assert.equal(out.deterministic, false);
    assert.equal(out.providerContacted, true);
    assert.equal(out.providerConfirmed, true);
    assert.equal(out.authMode, 'ANONYMOUS');
    for (const f of allFiles(dir)) {
      assert.ok(!fs.readFileSync(f, 'utf8').includes(SENTINEL), `sentinel leaked into ${f}`);
    }
    assert.ok(!String(r.stdout).includes(SENTINEL));
    assert.ok(!String(r.stderr).includes(SENTINEL));
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    assert.equal(record.called, 'dispatchAnonymous');
    assert.deepEqual(record.keys, ['endpoint', 'qualification', 'remainingMs', 'req', 'runId', 'timeoutMs']);
    assert.equal(record.hasToken, false);
    assert.equal(record.endpoint, transport.PINNED_ENDPOINT);
    assert.equal(record.authPathRead, false, 'credential store must not be read in anonymous mode');
    assert.equal(record.childEnvHasSentinel, false);
    assert.equal(record.brokerEnvHasSentinel, false);
  });

  it('anonymous mode keeps the five-call budget even if the operator raises it', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    for (let i = 0; i < 6; i += 1) writeReq(dir, `c${i}`, GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, {
      routes: [freshAnonymousRoute()],
      pricing: freshPricing(),
      recordPath,
      sentinel: 'unused',
      outcome: {
        outcome: transport.OUTCOME.CONFIRMED,
        detail: 'fixture',
        providerContacted: true,
        providerConfirmed: true,
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        content: 'fixture',
        toolCalls: null
      }
    });
    const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV, { CONDUCTOR_MAX_CALLS_PER_RUN: '10' }), hook);
    assert.equal(r.status, 0, r.stderr);
    const codes = [0, 1, 2, 3, 4, 5].map((i) => readOut(dir, `c${i}`).code);
    assert.equal(codes[5], 'SCOPE_EXCEEDED');
  });

  it('anonymous mode deadline refuses dispatch', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, { routes: [freshAnonymousRoute()], pricing: freshPricing(), recordPath, sentinel: 'unused' });
    const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV, {
      CONDUCTOR_DEADLINE_MS: '100',
      CONDUCTOR_MOCK_DELAY_MS: '500'
    }), hook);
    assert.equal(r.status, 0, r.stderr);
    const out = readOut(dir, 'a');
    assert.equal(out.code, 'CANCELLED');
    assert.equal(out.ok, false);
    assert.equal(out.callConsumed, true);
    assert.notEqual(out.providerContacted, true);
    assert.equal(fs.existsSync(recordPath), false);
  });

  it('anonymous mode stops on quota exhaustion and 429 without mock substitution', () => {
    for (const [outcome, expected] of [
      [transport.OUTCOME.QUOTA_EXHAUSTED, 'PROVIDER_QUOTA_EXHAUSTED'],
      [transport.OUTCOME.RATE_LIMITED, 'PROVIDER_RATE_LIMITED']
    ]) {
      const dir = tmpdir();
      const hookDir = tmpdir();
      writeReq(dir, 'a', GOOD);
      const recordPath = path.join(hookDir, 'record.json');
      const hook = writeHook(hookDir, {
        routes: [freshAnonymousRoute()],
        pricing: freshPricing(),
        recordPath,
        sentinel: 'unused',
        outcome: { outcome, detail: 'fixture stop', providerContacted: true, providerConfirmed: false }
      });
      const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV), hook);
      assert.equal(r.status, 0, r.stderr);
      const out = readOut(dir, 'a');
      assert.equal(out.ok, false, expected);
      assert.equal(out.code, expected);
      assert.equal(out.content, null);
      assert.equal(out.providerContacted, true);
      assert.equal(out.providerConfirmed, false);
      assert.ok(!JSON.stringify(out).includes('mock:'));
    }
  });

  it('anonymous mode rejects caller-supplied auth and endpoint override fields', () => {
    const fields = [
      ['authMode', 'anonymous'],
      ['authentication', 'none'],
      ['headers', { 'x-test': '1' }],
      ['cookie', 'session=1'],
      ['proxy', 'http://127.0.0.1:8080'],
      ['modelId', 'nvidia/nemotron-3.5-super-vl:free'],
      ['providerModelId', 'nvidia/nemotron-3.5-super-vl:free'],
      ['organizationId', 'org-1'],
      ['byok', true],
      ['endpoint', 'https://evil.example/v1']
    ];
    for (const [field, value] of fields) {
      const dir = tmpdir();
      const hookDir = tmpdir();
      writeReq(dir, 'a', Object.assign({}, GOOD, { [field]: value }));
      const hook = writeHook(hookDir, { routes: [freshAnonymousRoute()], pricing: freshPricing(), recordPath: path.join(hookDir, 'record.json'), sentinel: 'unused' });
      const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV, { CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' }), hook);
      assert.equal(r.status, 0, r.stderr);
      const out = readOut(dir, 'a');
      assert.equal(out.code, 'SCOPE_EXCEEDED', field);
      assert.equal(out.ok, false, field);
      assert.notEqual(out.providerContacted, true, field);
    }
  });

  it('anonymous mode refuses the paid variant and the provider-only model id', () => {
    for (const model of ['kilo/nvidia/nemotron-3.5-super-vl', 'nvidia/nemotron-3.5-super-vl:free']) {
      const dir = tmpdir();
      const hookDir = tmpdir();
      writeReq(dir, 'a', Object.assign({}, GOOD, { model }));
      const hook = writeHook(hookDir, { routes: [freshAnonymousRoute()], pricing: freshPricing(), recordPath: path.join(hookDir, 'record.json'), sentinel: 'unused' });
      const r = runBrokerWithHook(dir, Object.assign({}, ANON_ENV, { CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json' }), hook);
      assert.equal(r.status, 0, r.stderr);
      const out = readOut(dir, 'a');
      assert.equal(out.code, 'MODEL_NOT_AUTHORIZED', model);
      assert.equal(out.ok, false);
      assert.notEqual(out.providerContacted, true);
    }
  });

  it('mock mode remains distinct from the anonymous provider-contact path', () => {
    const mockDir = tmpdir();
    writeReq(mockDir, 'a', GOOD);
    const mockRun = runBroker(mockDir, { CONDUCTOR_BROKER_MODE: 'MOCK' });
    assert.equal(mockRun.status, 0, mockRun.stderr);
    const mockOut = readOut(mockDir, 'a');
    assert.equal(mockOut.providerContacted, false);
    assert.equal(mockOut.deterministic, true);
    assert.match(mockOut.content, /^mock:/);

    const anonDir = tmpdir();
    const hookDir = tmpdir();
    writeReq(anonDir, 'a', GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, {
      routes: [freshAnonymousRoute()],
      pricing: freshPricing(),
      recordPath,
      sentinel: 'unused',
      outcome: {
        outcome: transport.OUTCOME.CONFIRMED,
        detail: 'fixture',
        providerContacted: true,
        providerConfirmed: true,
        usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
        content: 'fixture-anon-content',
        toolCalls: null
      }
    });
    const anonRun = runBrokerWithHook(anonDir, Object.assign({}, ANON_ENV), hook);
    assert.equal(anonRun.status, 0, anonRun.stderr);
    const anonOut = readOut(anonDir, 'a');
    assert.equal(anonOut.providerContacted, true);
    assert.equal(anonOut.deterministic, false);
    assert.equal(anonOut.authMode, 'ANONYMOUS');
    assert.ok(!String(anonOut.content).startsWith('mock:'));
  });
});

describe('LIVE retry absorption (activation attempt 4)', () => {
  const ABSORB_ENV = { CONDUCTOR_BROKER_MODE: 'LIVE', CONDUCTOR_KILO_AUTH_MODE: 'anonymous' };

  function readAudit(dir) {
    const p = path.join(dir, 'broker-audit.jsonl');
    if (!fs.existsSync(p)) return [];
    return fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  }

  it('an identical retry of a failed dispatch is absorbed: no budget, no provider contact', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    writeReq(dir, 'b', GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, {
      routes: [freshAnonymousRoute()],
      pricing: freshPricing(),
      recordPath,
      sentinel: 'unused',
      outcome: { outcome: transport.OUTCOME.FAILED, detail: 'fixture provider 503', providerContacted: true, providerConfirmed: false }
    });
    const r = runBrokerWithHook(dir, ABSORB_ENV, hook);
    assert.equal(r.status, 0, r.stderr);
    const a = readOut(dir, 'a');
    const b = readOut(dir, 'b');
    assert.equal(a.ok, false);
    assert.equal(a.code, 'PROVIDER_FAILED');
    assert.equal(a.callConsumed, true);
    assert.equal(a.providerContacted, true);
    assert.equal(b.absorbedRetry, true);
    assert.equal(b.callConsumed, false, 'absorbed retry must not burn budget');
    assert.equal(b.providerContacted, false, 'absorbed retry must not contact the provider');
    assert.equal(b.code, 'PROVIDER_FAILED');
    assert.equal(b.ok, false);
    const audit = readAudit(dir);
    assert.equal(audit.filter((e) => e.providerContacted === true).length, 1, 'provider contacted exactly once');
    const absorbed = audit.find((e) => e.absorbedRetry === true);
    assert.ok(absorbed);
    assert.equal(absorbed.callsUsed, 1, 'budget counter unchanged by the absorbed retry');
  });

  it('a repeated success-seeking call is a new call, never absorbed', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    writeReq(dir, 'b', GOOD);
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, {
      routes: [freshAnonymousRoute()],
      pricing: freshPricing(),
      recordPath,
      sentinel: 'unused',
      outcome: {
        outcome: transport.OUTCOME.CONFIRMED,
        detail: 'fixture provider response confirmed with usage',
        providerContacted: true,
        providerConfirmed: true,
        usage: { promptTokens: 5, completionTokens: 2, totalTokens: 7 },
        content: 'fixture-content',
        toolCalls: null
      }
    });
    const r = runBrokerWithHook(dir, ABSORB_ENV, hook);
    assert.equal(r.status, 0, r.stderr);
    const a = readOut(dir, 'a');
    const b = readOut(dir, 'b');
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(b.absorbedRetry, undefined);
    assert.equal(b.callConsumed, true);
    assert.equal(readAudit(dir).filter((e) => e.providerContacted === true).length, 2, 'both calls dispatched');
  });

  it('a different payload after a failure dispatches normally', () => {
    const dir = tmpdir();
    const hookDir = tmpdir();
    writeReq(dir, 'a', GOOD);
    writeReq(dir, 'b', Object.assign({}, GOOD, { messages: [{ role: 'user', content: 'a different prompt' }] }));
    const recordPath = path.join(hookDir, 'record.json');
    const hook = writeHook(hookDir, {
      routes: [freshAnonymousRoute()],
      pricing: freshPricing(),
      recordPath,
      sentinel: 'unused',
      outcome: { outcome: transport.OUTCOME.FAILED, detail: 'fixture provider 503', providerContacted: true, providerConfirmed: false }
    });
    const r = runBrokerWithHook(dir, ABSORB_ENV, hook);
    assert.equal(r.status, 0, r.stderr);
    const b = readOut(dir, 'b');
    assert.equal(b.absorbedRetry, undefined);
    assert.equal(b.callConsumed, true);
    assert.equal(b.providerContacted, true);
    assert.equal(readAudit(dir).filter((e) => e.providerContacted === true).length, 2, 'distinct payload dispatched again');
  });
});

describe('benchmark qualification mode (transport)', () => {
  const GATE_RUN = '11111111-2222-4333-8444-555555555555';
  const GATE_SHA = 'a'.repeat(64);

  function gateInputs(over = {}) {
    return Object.assign({
      req: { model: transport.ANONYMOUS_ROUTE_ID, runId: GATE_RUN },
      expectedRunId: GATE_RUN,
      registryRoutes: [freshAnonymousRoute()],
      authorization: { ok: true, runId: GATE_RUN, auth: { runId: GATE_RUN, pricingArtifactSha256: GATE_SHA } },
      pricing: freshPricing(),
      pricingArtifactSha256: GATE_SHA
    }, over);
  }

  it('benchmark gate grants a correctly bound exception (route/pricing/authorization)', () => {
    const r = transport.evaluateBenchmarkGate(gateInputs());
    assert.equal(r.ok, true);
    assert.equal(r.code, 'EXEMPTION_GRANTED');
    assert.equal(r.providerContacted, false);
  });

  it('benchmark gate denies run-id mismatch and malformed expected run id', () => {
    const wrong = transport.evaluateBenchmarkGate(gateInputs({
      req: { model: transport.ANONYMOUS_ROUTE_ID, runId: '99999999-2222-4333-8444-555555555555' }
    }));
    assert.equal(wrong.ok, false);
    assert.equal(wrong.code, 'RUN_ID_MISMATCH');
    const malformed = transport.evaluateBenchmarkGate(gateInputs({ expectedRunId: 'not-a-uuid' }));
    assert.equal(malformed.code, 'RUN_ID_MISMATCH');
  });

  it('benchmark gate denies failed authorization, pricing binding break, wrong route, escalation', () => {
    assert.equal(
      transport.evaluateBenchmarkGate(gateInputs({ authorization: { ok: false, code: 'AUTHORIZATION_EXPIRED' } })).code,
      'AUTHORIZATION_EXPIRED');
    assert.equal(
      transport.evaluateBenchmarkGate(gateInputs({ pricingArtifactSha256: 'b'.repeat(64) })).code,
      'AUTHORIZATION_PRICING_BINDING');
    assert.equal(
      transport.evaluateBenchmarkGate(gateInputs({ req: { model: 'kilo/nvidia/other:free', runId: GATE_RUN } })).code,
      'ROUTE_NOT_EXEMPT');
    assert.equal(
      transport.evaluateBenchmarkGate(gateInputs({ requestedCalls: 6 })).code,
      'LIMIT_ESCALATION');
  });

  it('fixture dispatch still bypasses every gate in benchmark mode (component fixture)', async () => {
    const baseline = await anonCall('ok');
    const benchmark = await anonCall('ok', { qualification: 'benchmark' });
    assert.equal(benchmark.outcome, baseline.outcome);
    assert.notEqual(benchmark.outcome, transport.OUTCOME.DENIED);
    assert.equal(benchmark.providerContacted, baseline.providerContacted);
  });

  it('r46 exact-payload gate still applies in default mode (no bypass via benchmark flag absence)', async () => {
    // A benchmark-shaped payload (planner task, no r46 tools) with no
    // fixture and no benchmark mode must still be denied by the r46 gate
    // before any network contact. dispatchAnonymous coerces unknown
    // qualification values to the default path.
    const out = await transport.dispatchAnonymous({
      req: { model: transport.ANONYMOUS_ROUTE_ID, runId: GATE_RUN, messages: [{ role: 'user', content: 'hi' }] },
      endpoint: transport.PINNED_ENDPOINT,
      runId: GATE_RUN,
      qualification: 'not-a-mode',
      timeoutMs: 100
    });
    assert.equal(out.outcome, transport.OUTCOME.DENIED);
    assert.equal(out.providerContacted, false);
  });
});
