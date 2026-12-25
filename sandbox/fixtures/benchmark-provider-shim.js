'use strict';

// Loopback provider shim for the governed benchmark session.
//
// This is the single interception point for the benchmark rehearsal: it stands in
// for the final provider network operation and nothing else. The real Kilo
// executable runs as a real process, makes real tool calls, writes real files and
// runs a real test; only the provider's HTTP response is scripted here.
//
// Every request is authorized by the Conductor inference broker before a response
// is produced. A denied request is refused with 403 and is never answered, so the
// shim cannot serve a model or purpose the session did not authorize.
//
// Usage: node benchmark-provider-shim.js --port 18099 --decisions <jsonl>
//        --workspace <dir> --route kilo/nvidia/nemotron-3.5-super-vl:free

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const { createBroker } = require(path.join(ROOT, 'src/harness/inference-broker.js'));

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const PORT = Number(arg('--port', '18099'));
const DECISIONS = arg('--decisions', path.join(ROOT, 'sandbox/results/benchmark-shim-decisions.jsonl'));
const WORKSPACE = path.resolve(arg('--workspace', path.join(ROOT, 'sandbox/generated/benchmark-work')));
const ROUTE = arg('--route', 'kilo/nvidia/nemotron-3.5-super-vl:free');
// The OpenAI-compatible client sends no purpose field. Purpose therefore comes
// from trusted shim configuration, never from the caller body, exactly as the
// r25 shim takes the run id from trusted configuration rather than the request.
const PURPOSE = arg('--purpose', 'primary');

const broker = createBroker({ allowedModels: [ROUTE], allowedPurposes: ['primary'] });

const stats = { requests: 0, authorized: 0, denied: 0, providerNetworkOps: 0, scriptedToolCalls: 0 };

function logDecision(entry) {
  try {
    fs.mkdirSync(path.dirname(DECISIONS), { recursive: true });
    fs.appendFileSync(DECISIONS, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch { /* evidence logging must never break mediation */ }
}

const PLANNER = [
  "'use strict';",
  '',
  '// dependency-aware-task-planner: deterministic topological ordering with cycle detection.',
  'function plan(tasks) {',
  '  const byId = new Map(tasks.map((t) => [t.id, t]));',
  '  const state = new Map();',
  '  const order = [];',
  '  function visit(id, trail) {',
  '    if (state.get(id) === "done") return;',
  '    if (state.get(id) === "open") throw new Error(`cycle: ${trail.concat(id).join(" -> ")}`);',
  '    const task = byId.get(id);',
  '    if (!task) throw new Error(`unknown dependency: ${id}`);',
  '    state.set(id, "open");',
  '    for (const dep of task.dependsOn || []) visit(dep, trail.concat(id));',
  '    state.set(id, "done");',
  '    order.push(id);',
  '  }',
  '  for (const t of tasks) visit(t.id, []);',
  '  return order;',
  '}',
  '',
  'module.exports = { plan };',
  ''
].join('\n');

const TEST = [
  "'use strict';",
  "const test = require('node:test');",
  "const assert = require('node:assert');",
  "const { plan } = require('./planner.js');",
  '',
  "test('orders dependencies before dependents', () => {",
  "  assert.deepStrictEqual(plan([{ id: 'b', dependsOn: ['a'] }, { id: 'a' }]), ['a', 'b']);",
  '});',
  '',
  "test('detects a cycle', () => {",
  "  assert.throws(() => plan([{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }]), /cycle/);",
  '});',
  ''
].join('\n');

function toolCallsFor(toolResults) {
  if (toolResults === 0) {
    stats.scriptedToolCalls += 2;
    return [
      { id: 'call_write_planner', type: 'function', function: { name: 'write', arguments: JSON.stringify({ filePath: path.join(WORKSPACE, 'planner.js'), content: PLANNER }) } },
      { id: 'call_write_test', type: 'function', function: { name: 'write', arguments: JSON.stringify({ filePath: path.join(WORKSPACE, 'planner.test.js'), content: TEST }) } }
    ];
  }
  // Two write results, then one bash result. The tool-result message does not
  // carry the command text, so the step is keyed on the result count.
  if (toolResults < 3) {
    stats.scriptedToolCalls += 1;
    return [
      { id: 'call_bash_test', type: 'function', function: { name: 'bash', arguments: JSON.stringify({ command: 'node --test planner.test.js' }) } }
    ];
  }
  return null;
}

function completion(body, toolCalls) {
  const model = (body && body.model) || ROUTE;
  if (toolCalls) {
    return {
      id: 'chatcmpl-benchmark',
      object: 'chat.completion',
      model,
      choices: [{ index: 0, finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls: toolCalls } }],
      usage: { prompt_tokens: 128, completion_tokens: 32, total_tokens: 160 }
    };
  }
  return {
    id: 'chatcmpl-benchmark',
    object: 'chat.completion',
    model,
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'REVIEW: ACCEPT - dependency-aware-task-planner implemented and tested.' } }],
    usage: { prompt_tokens: 160, completion_tokens: 12, total_tokens: 172 }
  };
}

function sseChunks(payload) {
  const base = { id: payload.id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: payload.model };
  const choice = payload.choices[0];
  const delta = choice.message.tool_calls
    ? { role: 'assistant', tool_calls: choice.message.tool_calls.map((c, i) => ({ index: i, ...c })) }
    : { role: 'assistant', content: choice.message.content };
  return [
    { ...base, choices: [{ index: 0, delta, finish_reason: null }] },
    { ...base, choices: [{ index: 0, delta: {}, finish_reason: choice.finish_reason }], usage: payload.usage }
  ];
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    stats.requests += 1;
    let body;
    try { body = raw.length ? JSON.parse(raw) : {}; } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'MALFORMED_REQUEST' }));
      return;
    }

    const model = body.model;
    const purpose = PURPOSE;
    const decision = broker.authorize({ purpose, model });
    logDecision({ at: new Date().toISOString(), model, purpose, purposeSource: 'shim-config', allowed: decision.allowed, rule: decision.rule, messageCount: Array.isArray(body.messages) ? body.messages.length : 0 });

    if (decision.allowed !== true) {
      stats.denied += 1;
      res.writeHead(403, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'BROKER_DENIED', rule: decision.rule }));
      return;
    }
    stats.authorized += 1;

    const messages = Array.isArray(body.messages) ? body.messages : [];
    const toolResults = messages.filter((m) => m && m.role === 'tool').length;
    const payload = completion(body, toolCallsFor(toolResults));

    if (body.stream === true) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      for (const chunk of sseChunks(payload)) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
});

server.listen(PORT, '127.0.0.1', () => {
  process.stdout.write(`benchmark shim listening 127.0.0.1:${PORT} route=${ROUTE}\n`);
});

module.exports = { stats: () => ({ ...stats }) };
