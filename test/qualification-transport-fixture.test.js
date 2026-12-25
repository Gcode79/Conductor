'use strict';

// r44: the intercepted transport boundary must satisfy the same contract as a real
// http.ClientRequest, because the transport writes the payload with request.write()
// and then ends the request. The r37 fixture implemented only end(), so the first
// rehearsal that actually forwarded a request failed every dispatch with
// "request.write is not a function" and audited BROKER_ERROR instead of a decision.

const test = require('node:test');
const assert = require('node:assert');

const fixture = require('../sandbox/fixtures/transport-fixture-r37');

function collect() {
  const seen = [];
  const requestFn = fixture.requestFn;
  const req = requestFn({ host: 'example.invalid', path: '/chat/completions' }, (res) => {
    let text = '';
    res.on('data', (c) => { text += c.toString(); });
    res.on('end', () => seen.push({ status: res.statusCode, body: JSON.parse(text) }));
  });
  return { req, seen };
}

test('the fixture request accepts write() and end() like a ClientRequest', () => {
  const { req, seen } = collect();
  assert.strictEqual(typeof req.write, 'function');
  assert.strictEqual(typeof req.end, 'function');
  assert.strictEqual(typeof req.on, 'function');
  assert.strictEqual(typeof req.setTimeout, 'function');
  assert.strictEqual(typeof req.destroy, 'function');
  req.write(JSON.stringify({ messages: [{ role: 'user', content: 'x' }] }));
  req.end();
  assert.strictEqual(seen.length, 1);
});

test('a payload written with write() is parsed, not lost', () => {
  const { req, seen } = collect();
  req.write(JSON.stringify({ messages: [{ role: 'user', content: 'x' }] }));
  req.end();
  assert.strictEqual(seen[0].status, 200);
  assert.strictEqual(seen[0].body.choices[0].finish_reason, 'tool_calls');
  assert.strictEqual(seen[0].body.choices[0].message.tool_calls[0].function.name, 'write');
});

test('a payload split across write() and end() is still parsed', () => {
  const { req, seen } = collect();
  const payload = JSON.stringify({ messages: [{ role: 'user', content: 'x' }] });
  req.write(payload.slice(0, 10));
  req.end(payload.slice(10));
  assert.strictEqual(seen.length, 1);
  assert.strictEqual(seen[0].body.choices[0].finish_reason, 'tool_calls');
});

test('a tool-result continuation receives the terminating response', () => {
  const { req, seen } = collect();
  req.write(JSON.stringify({
    messages: [
      { role: 'user', content: 'x' },
      { role: 'assistant', content: null, tool_calls: [{ id: 'call_1' }] },
      { role: 'tool', tool_call_id: 'call_1', content: '{}' }
    ]
  }));
  req.end();
  assert.strictEqual(seen[0].body.choices[0].finish_reason, 'stop');
  assert.strictEqual(seen[0].body.choices[0].message.content, 'DONE');
});

test('the fixture never fabricates a proof digest of its own', () => {
  assert.strictEqual(fixture.PROOF_SHA, '565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3');
});
