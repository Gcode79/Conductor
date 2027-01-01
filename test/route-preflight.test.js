'use strict';

// Route preflight gate (scripts/iso/route-preflight.js, F-10 codified):
// a live premium attempt must prove its provider route answers BEFORE
// any dispatch — eight F-09 attempts burned ~225 s each inside Kilo
// retries against a cooling route and were recorded as MISSION_FAIL
// proving nothing. The gate fails in seconds, zero dispatches, with
// the cause attributed (ROUTE_COOLDOWN / ROUTE_UNREACHABLE / ...).

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolveRouteProbeTarget, probeRoute, interpolateEnv } = require('../scripts/iso/route-preflight');

const RUNNER = path.join(__dirname, '..', 'scripts', 'iso', 'premium-qualification-run.js');

describe('route-preflight: target resolution', () => {
  it('resolves baseURL + literal key from the provider fragment', () => {
    const t = resolveRouteProbeTarget({
      providerConfig: { provider: { testprov: { options: { baseURL: 'http://127.0.0.1:9/v1/', apiKey: 'sekret' } } } },
      model: 'testprov/test-model:free',
      env: {},
    });
    assert.equal(t.baseUrl, 'http://127.0.0.1:9/v1');
    assert.equal(t.apiKey, 'sekret');
    assert.equal(t.modelId, 'test-model:free');
    assert.equal(t.providerId, 'testprov');
  });

  it('interpolates {env:NAME} keys and falls back to provisioned auth.json', () => {
    const viaEnv = resolveRouteProbeTarget({
      providerConfig: { provider: { testprov: { options: { apiKey: '{env:RP_TEST_KEY}' } } } },
      model: 'testprov/m',
      env: { RP_TEST_KEY: 'from-env' },
    });
    assert.equal(viaEnv.apiKey, 'from-env');
    assert.equal(viaEnv.baseUrl, 'https://openrouter.ai/api/v1');

    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-rp-auth-'));
    try {
      fs.writeFileSync(path.join(dir, 'auth.json'), JSON.stringify({ testprov: { type: 'api', key: 'from-auth' } }));
      const viaAuth = resolveRouteProbeTarget({ providerConfig: null, model: 'testprov/m', provisionedDirs: [dir], env: {} });
      assert.equal(viaAuth.apiKey, 'from-auth');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(interpolateEnv('{env:NOPE_XYZ}', {}), null);
    assert.equal(interpolateEnv('literal', {}), 'literal');
  });

  it('unresolvable key fails closed as ROUTE_PREFLIGHT_UNCONFIGURED', () => {
    assert.throws(
      () => resolveRouteProbeTarget({ providerConfig: null, model: 'testprov/m', env: {} }),
      (e) => e.code === 'ROUTE_PREFLIGHT_UNCONFIGURED',
    );
  });
});

describe('route-preflight: resolution defaults', () => {
  it('fragment without options defaults the base URL; missing env key falls back to auth.json', () => {
    const dir = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-rp-auth2-'));
    try {
      fs.writeFileSync(path.join(dir, 'auth.json'), JSON.stringify({ testprov: { type: 'api', key: 'auth-key' } }));
      const noOptions = resolveRouteProbeTarget({
        providerConfig: { provider: { testprov: {} } },
        model: 'testprov/m', provisionedDirs: [dir], env: {},
      });
      assert.equal(noOptions.baseUrl, 'https://openrouter.ai/api/v1');
      assert.equal(noOptions.apiKey, 'auth-key');
      const missingEnv = resolveRouteProbeTarget({
        providerConfig: { provider: { testprov: { options: { apiKey: '{env:RP_DEFINITELY_MISSING}' } } } },
        model: 'testprov/m', provisionedDirs: [dir], env: {},
      });
      assert.equal(missingEnv.apiKey, 'auth-key');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('route-preflight: probe', () => {
  const target = { baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'k', modelId: 'm' };

  it('200 → ROUTE_OK', async () => {
    const r = await probeRoute({ ...target, fetchImpl: async () => ({ ok: true, status: 200, text: async () => '{}' }) });
    assert.equal(r.ok, true);
    assert.equal(r.code, 'ROUTE_OK');
  });

  it('429 cooldown body → ROUTE_COOLDOWN (the F-09 signature)', async () => {
    const r = await probeRoute({
      ...target,
      fetchImpl: async () => ({ ok: false, status: 429, text: async () => '{"error":{"message":"All credentials for model m are cooling down","code":"model_cooldown"}}' }),
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'ROUTE_COOLDOWN');
    assert.equal(r.status, 429);
  });

  it('network throw → ROUTE_UNREACHABLE; abort → ROUTE_TIMEOUT', async () => {
    const down = await probeRoute({ ...target, fetchImpl: async () => { throw new TypeError('fetch failed'); } });
    assert.equal(down.code, 'ROUTE_UNREACHABLE');
    const abortErr = new Error('aborted'); abortErr.name = 'AbortError';
    const slow = await probeRoute({ ...target, fetchImpl: async () => { throw abortErr; } });
    assert.equal(slow.code, 'ROUTE_TIMEOUT');
  });

  it('status mapping: auth / not-found / generic HTTP / plain rate-limit', async () => {
    const fake = (status, body) => async () => ({ ok: false, status, text: async () => body });
    assert.equal((await probeRoute({ ...target, fetchImpl: fake(401, '{"error":"bad key"}') })).code, 'ROUTE_AUTH');
    assert.equal((await probeRoute({ ...target, fetchImpl: fake(403, 'forbidden') })).code, 'ROUTE_AUTH');
    assert.equal((await probeRoute({ ...target, fetchImpl: fake(404, '{"error":"model not found"}') })).code, 'ROUTE_MODEL_NOT_FOUND');
    assert.equal((await probeRoute({ ...target, fetchImpl: fake(500, 'boom') })).code, 'ROUTE_HTTP_500');
    assert.equal((await probeRoute({ ...target, fetchImpl: fake(429, 'slow down') })).code, 'ROUTE_RATE_LIMITED');
  });
});

describe('route-preflight: runner integration (stub provider, no Kilo)', () => {
  let server;
  let port;
  let tmp;
  let unavailable = null;
  before(async () => {
    tmp = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-rp-run-'));
    server = http.createServer((req, res) => {
      res.writeHead(429, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'All credentials for model test-model are cooling down', code: 'model_cooldown' } }));
    });
    // Absorb permission-model listen errors even if they arrive after
    // the race below settles (else uncaughtException fails the file).
    server.on('error', () => {});
    // The contained battery runs under --permission without --allow-net:
    // listen may be denied or never call back. Degrade loudly instead
    // of hanging the suite (unit tests above cover the probe contract;
    // this integration path asserts whenever the environment permits).
    // Never call listen when the permission model denies net — the
    // async denial would surface as an uncaughtException after settling.
    const netAllowed = (typeof process.permission?.has === 'function') ? process.permission.has('net') : true;
    if (!netAllowed) {
      unavailable = 'permission model denies net (--allow-net absent in contained battery)';
    } else try {
      await Promise.race([
        new Promise((resolve, reject) => {
          server.once('error', reject);
          server.listen(0, '127.0.0.1', resolve);
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('listen timed out after 5s')), 5000)),
      ]);
      port = server.address().port;
    } catch (e) {
      unavailable = `stub listen unavailable in this environment (${e.message})`;
    }
  });
  after(async () => {
    if (server && server.listening) {
      await Promise.race([
        new Promise((resolve) => server.close(resolve)),
        new Promise((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('cooling route fails fast at stage=preflight with zero dispatches (no ledger entry)', (t) => {
    if (unavailable) { t.diagnostic(`integration env-limited: ${unavailable}; unit tests cover the probe contract`); return; }
    const frag = path.join(tmp, 'frag.json');
    fs.writeFileSync(frag, JSON.stringify({
      provider: {
        testprov: {
          npm: '@ai-sdk/openai-compatible',
          options: { baseURL: `http://127.0.0.1:${port}/v1`, apiKey: 'test-key' },
          models: { 'test-model': { name: 'Test' } },
        },
      },
    }));
    const results = path.join(tmp, 'results.jsonl');
    const r = spawnSync(process.execPath, [
      RUNNER, '--mission', 'js-money-rounding', '--model', 'testprov/test-model',
      '--provider-config', frag, '--home', path.join(tmp, 'home'),
      '--workspace', path.join(tmp, 'ws'), '--results', results,
    ], { encoding: 'utf8', timeout: 120000, env: { ...process.env, CONDUCTOR_PREFLIGHT_TIMEOUT_MS: '8000' } });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const diag = JSON.parse(String(r.stderr).trim().split('\n').pop());
    assert.equal(diag.stage, 'preflight');
    assert.equal(fs.existsSync(results), false, 'preflight failure must not append a mission ledger entry');
    if (diag.code === 'ROUTE_COOLDOWN') {
      assert.match(String(diag.detail || ''), /cooling down/);
    } else {
      // Some sandboxes block child->loopback TCP: the gate still fired
      // pre-dispatch with attribution; the cooldown-content contract is
      // asserted by the unit tests above and on real-loopback CI.
      t.diagnostic(`loopback stub unreachable in this environment (code=${diag.code}); gate contract (stage/exit/no-ledger) asserted, cooldown content covered by unit tests`);
      assert.ok(['ROUTE_TIMEOUT', 'ROUTE_UNREACHABLE'].includes(diag.code), `unexpected preflight code ${diag.code}`);
    }
  });

  it('--skip-preflight is accepted by the CLI parser (explicit bypass)', async () => {
    const { parseArgs } = require('../scripts/iso/premium-qualification-run');
    const args = parseArgs(['--mission', 'js-money-rounding', '--model', 'testprov/test-model', '--skip-preflight']);
    assert.equal(args.skipPreflight, true);
    const dflt = parseArgs(['--mission', 'js-money-rounding', '--model', 'testprov/test-model']);
    assert.equal(dflt.skipPreflight, false);
  });
});

describe('route-preflight: capped body read (audit pass 2027-01-01)', () => {
  const enc = new TextEncoder();

  it('oversized streaming body is truncated; status still classified from the snippet', async () => {
    const big = enc.encode('x'.repeat(1024 * 1024));
    let sent = false;
    const fetchImpl = async () => ({
      ok: false,
      status: 429,
      body: {
        getReader: () => ({
          read: async () => {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: big };
          },
          cancel: async () => {},
        }),
      },
      text: async () => { throw new Error('text() must not be called when a stream is present'); },
    });
    const r = await probeRoute({ fetchImpl, baseUrl: 'http://x/v1', apiKey: 'k', modelId: 'm' });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'ROUTE_RATE_LIMITED');
    assert.ok(r.detail.length > 0 && r.detail.length <= 300, `detail snippet bounded, got ${r.detail.length}`);
  });

  it('slow-drip body is bounded by the probe timeout (timer stays armed across the read)', async () => {
    const fetchImpl = async (_url, opts) => ({
      ok: false,
      status: 503,
      body: {
        getReader: () => ({
          read: () => new Promise((_, reject) => {
            opts.signal.addEventListener('abort', () => {
              const e = new Error('aborted');
              e.name = 'AbortError';
              reject(e);
            });
          }),
          cancel: async () => {},
        }),
      },
      text: async () => '',
    });
    const started = Date.now();
    const r = await probeRoute({ fetchImpl, baseUrl: 'http://x/v1', apiKey: 'k', modelId: 'm', timeoutMs: 120 });
    assert.ok(Date.now() - started < 5000, 'must not hang on a never-ending body');
    assert.equal(r.code, 'ROUTE_HTTP_503');
  });
});
