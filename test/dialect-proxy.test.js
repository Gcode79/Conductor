'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeRequestBody, parseArgs } = require('../scripts/dialect-proxy.js');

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

describe('dialect-proxy parseArgs', () => {
  it('defaults and overrides', () => {
    const a = parseArgs([]);
    assert.equal(a.port, 20129);
    assert.equal(a.upstream, 'http://127.0.0.1:20128');
    const b = parseArgs(['--port', '30129', '--upstream', 'http://127.0.0.1:9999']);
    assert.equal(b.port, 30129);
    assert.equal(b.upstream, 'http://127.0.0.1:9999');
  });
});
