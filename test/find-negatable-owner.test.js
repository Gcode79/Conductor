'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  expandTemplates,
  expandEnvObject,
  classifyServer,
  findNegatablePaths,
  extractJsonRpcMessage,
} = require('../scripts/find-negatable-owner.js');

describe('findNegatablePaths', () => {
  it('finds a top-level property negatable key', () => {
    const schema = { type: 'object', properties: { limit: { type: 'integer', negatable: true } } };
    assert.deepEqual(findNegatablePaths(schema), ['inputSchema.properties.limit.negatable']);
  });

  it('finds deeply nested and multiple hits, including inside arrays', () => {
    const schema = {
      type: 'object',
      properties: {
        a: { type: 'object', properties: { deep: { type: 'boolean', negatable: false } } },
        b: { anyOf: [{ type: 'string', negatable: true }] },
      },
    };
    assert.deepEqual(findNegatablePaths(schema), [
      'inputSchema.properties.a.properties.deep.negatable',
      'inputSchema.properties.b.anyOf[0].negatable',
    ]);
  });

  it('is case-insensitive on the key and returns [] for clean schemas', () => {
    assert.deepEqual(findNegatablePaths({ properties: { x: { Negatable: 1 } } }), ['inputSchema.properties.x.Negatable']);
    assert.deepEqual(findNegatablePaths({ type: 'object', properties: { q: { type: 'string', description: 'negatable things' } } }), []);
    assert.deepEqual(findNegatablePaths(null), []);
    assert.deepEqual(findNegatablePaths(undefined), []);
  });
});

describe('expandTemplates', () => {
  it('expands {env:X}, ${env:X} and ${X} from process.env', () => {
    process.env.CONDUCTOR_TEST_TOKEN_XYZ = 'sekrit';
    try {
      assert.equal(expandTemplates('Bearer {env:CONDUCTOR_TEST_TOKEN_XYZ}'), 'Bearer sekrit');
      assert.equal(expandTemplates('${env:CONDUCTOR_TEST_TOKEN_XYZ}'), 'sekrit');
      assert.equal(expandTemplates('${CONDUCTOR_TEST_TOKEN_XYZ}'), 'sekrit');
      assert.equal(expandTemplates('{env:CONDUCTOR_TEST_MISSING_XYZ}'), '');
      assert.equal(expandTemplates('no templates'), 'no templates');
      assert.equal(expandTemplates(42), 42);
    } finally {
      delete process.env.CONDUCTOR_TEST_TOKEN_XYZ;
    }
  });

  it('expandEnvObject expands every value', () => {
    process.env.CONDUCTOR_TEST_TOKEN_XYZ = 'sekrit';
    try {
      assert.deepEqual(expandEnvObject({ A: '{env:CONDUCTOR_TEST_TOKEN_XYZ}', B: 'plain', C: 7 }), { A: 'sekrit', B: 'plain', C: '7' });
      assert.deepEqual(expandEnvObject(null), {});
    } finally {
      delete process.env.CONDUCTOR_TEST_TOKEN_XYZ;
    }
  });
});

describe('classifyServer', () => {
  it('classifies remote, local, disabled and unknown entries', () => {
    assert.equal(classifyServer({ url: 'https://example.invalid/mcp' }), 'remote');
    assert.equal(classifyServer({ type: 'remote', url: 'https://example.invalid/mcp', enabled: true }), 'remote');
    assert.equal(classifyServer({ type: 'local', command: ['node', 'srv.js'] }), 'local');
    assert.equal(classifyServer({ command: 'node srv.js' }), 'local');
    assert.equal(classifyServer({ url: 'https://example.invalid/mcp', enabled: false }), 'disabled');
    assert.equal(classifyServer({}), 'unknown');
    assert.equal(classifyServer(null), 'unknown');
    assert.equal(classifyServer('nope'), 'unknown');
  });
});

describe('extractJsonRpcMessage', () => {
  it('extracts from plain JSON bodies', () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 7, result: { ok: true } });
    assert.deepEqual(extractJsonRpcMessage(body, 7), { jsonrpc: '2.0', id: 7, result: { ok: true } });
    assert.equal(extractJsonRpcMessage(body, 8), null);
  });

  it('extracts from SSE data lines and batch arrays', () => {
    const sse = 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{}}\n\ndata: {"jsonrpc":"2.0","id":2,"result":{"tools":[]}}\n\n';
    assert.equal(extractJsonRpcMessage(sse, 2).result.tools.length, 0);
    assert.equal(extractJsonRpcMessage(sse, 99), null);
    const batch = JSON.stringify([{ jsonrpc: '2.0', id: 1, result: {} }, { jsonrpc: '2.0', id: 3, result: { x: 1 } }]);
    assert.equal(extractJsonRpcMessage(batch, 3).result.x, 1);
    assert.equal(extractJsonRpcMessage('', 1), null);
    assert.equal(extractJsonRpcMessage('garbage', 1), null);
  });
});
