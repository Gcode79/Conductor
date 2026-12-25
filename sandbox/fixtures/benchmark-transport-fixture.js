'use strict';

// Benchmark transport fixture (r49b).
//
// The single interception point for offline benchmark qualification. It replaces
// only the final provider network operation: the shim, the host broker, the
// budget, the deadline and the audit all run for real. Kilo executes the tool
// calls this fixture returns, so the artifacts on disk are produced by the real
// Kilo process, not by this file.
//
// Contract: buildPlan(tasks) with dependency ordering, deterministic selection,
// input validation, error codes and input preservation.
//
// Turn shape:
//   2 messages (initial)      -> write planner.cjs
//   4 messages (continuation) -> write planner.test.cjs
//   6 messages (continuation) -> final text, stop
//
// Exports requestFn(options, onResponse) matching node:http.request.

const PLANNER = [
  "'use strict';",
  '',
  '// Dependency-aware task planner.',
  '// buildPlan(tasks) returns task ids in dependency order.',
  'const CODES = {',
  '  TASKS_TYPE: "E_TASKS_TYPE",',
  '  TASK_SHAPE: "E_TASK_SHAPE",',
  '  DUPLICATE_ID: "E_DUPLICATE_ID",',
  '  UNKNOWN_DEPENDENCY: "E_UNKNOWN_DEPENDENCY",',
  '  CYCLE: "E_CYCLE"',
  '};',
  '',
  'function fail(code, message) {',
  '  const e = new Error(message);',
  '  e.code = code;',
  '  return e;',
  '}',
  '',
  'function buildPlan(tasks) {',
  '  if (!Array.isArray(tasks)) throw fail(CODES.TASKS_TYPE, "tasks must be an array");',
  '  const byId = new Map();',
  '  for (const t of tasks) {',
  '    if (!t || typeof t !== "object" || Array.isArray(t)) throw fail(CODES.TASK_SHAPE, "task must be an object");',
  '    if (typeof t.id !== "string" || t.id.length === 0) throw fail(CODES.TASK_SHAPE, "task id must be a non-empty string");',
  '    if (t.dependsOn !== undefined && (!Array.isArray(t.dependsOn) || t.dependsOn.some((d) => typeof d !== "string"))) {',
  '      throw fail(CODES.TASK_SHAPE, "task " + t.id + " dependsOn must be an array of strings");',
  '    }',
  '    if (byId.has(t.id)) throw fail(CODES.DUPLICATE_ID, "duplicate task id: " + t.id);',
  '    byId.set(t.id, t);',
  '  }',
  '  for (const t of tasks) {',
  '    for (const d of (t.dependsOn || [])) {',
  '      if (!byId.has(d)) throw fail(CODES.UNKNOWN_DEPENDENCY, "unknown dependency: " + d);',
  '    }',
  '  }',
  '  const done = new Set();',
  '  const out = [];',
  '  while (out.length < tasks.length) {',
  '    let progressed = false;',
  '    for (const t of tasks) {',
  '      if (done.has(t.id)) continue;',
  '      const deps = t.dependsOn || [];',
  '      if (deps.every((d) => done.has(d))) {',
  '        done.add(t.id);',
  '        out.push(t.id);',
  '        progressed = true;',
  '        break;',
  '      }',
  '    }',
  '    if (!progressed) {',
  '      const remaining = tasks.filter((t) => !done.has(t.id)).map((t) => t.id);',
  '      throw fail(CODES.CYCLE, "cycle detected among: " + remaining.join(" -> "));',
  '    }',
  '  }',
  '  return out;',
  '}',
  '',
  'module.exports = { buildPlan };',
  ''
].join('\n');

const PLANNER_TEST = [
  "'use strict';",
  '',
  "const test = require('node:test');",
  "const assert = require('node:assert');",
  "const { buildPlan } = require('./planner.cjs');",
  '',
  "test('dependency ordering: chain', () => {",
  '  const tasks = [',
  "    { id: 'c', dependsOn: ['b'] },",
  "    { id: 'b', dependsOn: ['a'] },",
  "    { id: 'a', dependsOn: [] }",
  '  ];',
  "  assert.deepStrictEqual(buildPlan(tasks), ['a', 'b', 'c']);",
  '});',
  '',
  "test('deterministic selection: ready tasks keep input order', () => {",
  "  assert.deepStrictEqual(buildPlan([{ id: 'b' }, { id: 'a' }, { id: 'c' }]), ['b', 'a', 'c']);",
  '});',
  '',
  "test('deterministic selection: repeated calls agree', () => {",
  "  const tasks = [{ id: 'y', dependsOn: ['x'] }, { id: 'x' }, { id: 'z' }];",
  "  assert.deepStrictEqual(buildPlan(tasks), ['x', 'y', 'z']);",
  "  assert.deepStrictEqual(buildPlan(tasks), ['x', 'y', 'z']);",
  '});',
  '',
  "test('error code E_CYCLE on a cycle', () => {",
  "  const tasks = [{ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }];",
  "  assert.throws(() => buildPlan(tasks), (e) => e.code === 'E_CYCLE');",
  '});',
  '',
  "test('error code E_UNKNOWN_DEPENDENCY', () => {",
  "  assert.throws(() => buildPlan([{ id: 'a', dependsOn: ['zz'] }]), (e) => e.code === 'E_UNKNOWN_DEPENDENCY');",
  '});',
  '',
  "test('error code E_DUPLICATE_ID', () => {",
  "  assert.throws(() => buildPlan([{ id: 'a' }, { id: 'a' }]), (e) => e.code === 'E_DUPLICATE_ID');",
  '});',
  '',
  "test('error code E_TASKS_TYPE on a non-array', () => {",
  "  assert.throws(() => buildPlan(null), (e) => e.code === 'E_TASKS_TYPE');",
  '});',
  '',
  "test('error code E_TASK_SHAPE on a malformed task', () => {",
  "  assert.throws(() => buildPlan([{ id: '' }]), (e) => e.code === 'E_TASK_SHAPE');",
  '});',
  '',
  "test('input preservation: input array and tasks unmutated', () => {",
  "  const tasks = [{ id: 'b', dependsOn: ['a'] }, { id: 'a', dependsOn: [] }];",
  '  const before = JSON.stringify(tasks);',
  '  buildPlan(tasks);',
  '  assert.strictEqual(JSON.stringify(tasks), before);',
  "  assert.deepStrictEqual(tasks.map((t) => t.id), ['b', 'a']);",
  '});',
  ''
].join('\n');

function toolCall(id, filePath, content) {
  return {
    id,
    type: 'function',
    function: { name: 'write', arguments: JSON.stringify({ filePath, content }) }
  };
}

function requestFn(options, onResponse) {
  let sent = '';
  const req = {
    on() { return req; },
    setTimeout() { return req; },
    destroy() {},
    write(chunk) {
      if (chunk) sent += chunk.toString();
      return true;
    },
    end(chunk) {
      if (chunk) sent += chunk.toString();
      let body = {};
      try { body = JSON.parse(sent); } catch { body = {}; }
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const n = messages.length;

      let message;
      let finish;
      if (n <= 2) {
        message = { role: 'assistant', content: null, tool_calls: [toolCall('call-planner-1', 'C:\\kilo-work\\planner.cjs', PLANNER)] };
        finish = 'tool_calls';
      } else if (n <= 4) {
        message = { role: 'assistant', content: null, tool_calls: [toolCall('call-planner-2', 'C:\\kilo-work\\planner.test.cjs', PLANNER_TEST)] };
        finish = 'tool_calls';
      } else {
        message = { role: 'assistant', content: 'Implemented planner.cjs and planner.test.cjs; node --test passes with zero failures.' };
        finish = 'stop';
      }

      const payload = JSON.stringify({
        id: 'chatcmpl-benchmark',
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: body.model || 'kilo/nvidia/nemotron-3.5-super-vl:free',
        choices: [{ index: 0, message, finish_reason: finish }],
        usage: { prompt_tokens: 64, completion_tokens: 32, total_tokens: 96 }
      });

      const res = {
        statusCode: 200,
        on(event, cb) {
          if (event === 'data') cb(Buffer.from(payload));
          if (event === 'end') cb();
          return res;
        }
      };
      setTimeout(() => onResponse(res), 0);
      return req;
    }
  };
  return req;
}

module.exports = { requestFn, INTERCEPTED: true, PLANNER, PLANNER_TEST };
