'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { sanitizeRequestBody, createProxyServer, createPaceGate, parseArgs } = require('../scripts/dialect-proxy.js');

describe('sanitizeRequestBody', () => {
  it('strips extension keys from OpenAI-style tool parameters with tool attribution', () => {
    const body = {
      model: 'gemini-3.1-flash-lite',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [
        { type: 'function', function: { name: 'zapier_action', parameters: { type: 'object', properties: { limit: { type: 'integer', negatable: true }, q: { type: 'string' } } } } },
        { type: 'function', function: { name: 'clean_tool', parameters: { type: 'object', properties: { a: { type: 'string' } } } } },
      ],
    };
    const { body: out, stripped } = sanitizeRequestBody(body);
    assert.deepEqual(stripped, [{ tool: 'zapier_action', path: 'parameters.properties.limit.negatable' }]);
    assert.equal(out.tools[0].function.parameters.properties.limit.negatable, undefined);
    assert.equal(out.tools[0].function.parameters.properties.q.type, 'string');
    assert.deepEqual(out.tools[1], body.tools[1]);
    assert.equal(body.tools[0].function.parameters.properties.limit.negatable, true, 'input untouched');
    assert.equal(out.model, body.model);
  });

  it('handles Gemini-style tool.parameters and missing tools', () => {
    const geminiStyle = { tools: [{ name: 't1', parameters: { type: 'object', properties: { x: { type: 'number', bogusKey: 1 } } } }] };
    const r1 = sanitizeRequestBody(geminiStyle);
    assert.deepEqual(r1.stripped, [{ tool: 't1', path: 'parameters.properties.x.bogusKey' }]);
    assert.equal(r1.body.tools[0].parameters.properties.x.bogusKey, undefined);

    assert.deepEqual(sanitizeRequestBody({ messages: [] }).stripped, []);
    assert.deepEqual(sanitizeRequestBody(null), { body: null, stripped: [] });
    assert.deepEqual(sanitizeRequestBody('text').stripped, []);
  });

  it('keeps risk-tier keys for downstream conversion', () => {
    const body = { tools: [{ function: { name: 't', parameters: { type: 'object', additionalProperties: false } } }] };
    const { body: out, stripped } = sanitizeRequestBody(body);
    assert.deepEqual(stripped, []);
    assert.equal(out.tools[0].function.parameters.additionalProperties, false);
  });
});

function listenOnEphemeral(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

function postJson(port, obj) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(obj);
    const req = http.request({ host: '127.0.0.1', port, path: '/v1/chat/completions', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, (res) => {
      let s = '';
      res.on('data', (d) => { s += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: s }));
    });
    req.on('error', reject);
    req.end(data);
  });
}

describe('createPaceGate', () => {
  it('reserves FIFO slots paceMs apart and reports only positive waits', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
    try {
      const waits = [];
      const acquire = createPaceGate(1000, (w) => waits.push(w));
      let firstResolved = false;
      let secondResolved = false;
      const p1 = acquire().then(() => { firstResolved = true; });
      const p2 = acquire().then(() => { secondResolved = true; });
      const p3 = acquire();
      assert.deepEqual(waits, [1000, 2000]);
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(firstResolved, true, 'first slot is immediate');
      assert.equal(secondResolved, false, 'second slot still waiting');
      t.mock.timers.tick(1000);
      await Promise.resolve();
      await Promise.resolve();
      assert.equal(secondResolved, true, 'second slot releases at its boundary');
      t.mock.timers.tick(1000);
      await Promise.all([p1, p2, p3]);
    } finally {
      t.mock.timers.reset();
    }
  });

  it('passes through immediately when pacing is off', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
    try {
      const acquire = createPaceGate(0, () => assert.fail('onPace must not fire when pace is 0'));
      assert.equal(await acquire(), 0);
      assert.equal(await createPaceGate(-5)(), 0);
    } finally {
      t.mock.timers.reset();
    }
  });
});

describe('dialect-proxy pacing', () => {
  it('spaces forwarded request starts by at least paceMs (FIFO slots, bodies intact)', { skip: process.permission ? 'suite runs under --permission without --allow-net' : false }, async () => {
    const arrivals = [];
    const upstream = http.createServer((req, res) => {
      let data = '';
      req.on('data', (d) => { data += d; });
      req.on('end', () => {
        arrivals.push({ at: Date.now(), idx: JSON.parse(data).idx });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(data);
      });
    });
    const waits = [];
    let proxy = null;
    try {
      const upstreamPort = await listenOnEphemeral(upstream);
      proxy = createProxyServer({ upstream: `http://127.0.0.1:${upstreamPort}`, paceMs: 180, onPace: (w) => waits.push(w) });
      const proxyPort = await listenOnEphemeral(proxy);
      const results = await Promise.all([0, 1, 2].map((idx) => postJson(proxyPort, { idx })));
      assert.deepEqual(results.map((r) => r.status), [200, 200, 200]);
      assert.equal(arrivals.length, 3);
      assert.deepEqual(arrivals.map((a) => a.idx).sort(), [0, 1, 2], 'all bodies forwarded intact');
      for (let i = 1; i < arrivals.length; i++) {
        const gap = arrivals[i].at - arrivals[i - 1].at;
        assert.ok(gap >= 120, `upstream arrival gap ${i} = ${gap}ms < 120ms floor for paceMs=180`);
      }
      assert.ok(waits.length >= 1 && waits.every((w) => w > 0), 'positive waits reported via onPace');
    } finally {
      if (proxy) await closeServer(proxy);
      await closeServer(upstream);
    }
  });
});

describe('dialect-proxy parseArgs', () => {
  it('defaults and overrides', () => {
    const a = parseArgs([]);
    assert.equal(a.port, 20129);
    assert.equal(a.upstream, 'http://127.0.0.1:20128');
    assert.equal(a.paceMs, 0);
    const b = parseArgs(['--port', '30129', '--upstream', 'http://127.0.0.1:9999', '--pace-ms', '20000']);
    assert.equal(b.port, 30129);
    assert.equal(b.upstream, 'http://127.0.0.1:9999');
    assert.equal(b.paceMs, 20000);
  });
});
