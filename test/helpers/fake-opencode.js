'use strict';

// Deterministic subprocess fixture reproducing the OpenCode process interface
// for the live transport: spawn(cmd, args, opts) -> child with stdout/stderr
// EventEmitters, close events, kill() and error events.
//
// Each script entry describes one child process in dispatch order:
//   { events: [jsonl objects], code: 0, delayMs: 0, hang: false, spawnError: null }
// The returned function records every invocation (cmd, args, opts) so tests can
// assert the working directory, the fixed short message and the call count.

const { EventEmitter } = require('node:events');

function createFakeSpawn(scripts) {
  const record = [];
  const children = new Map();
  let n = 0;
  const spawnImpl = (cmd, argv, opts) => {
    n += 1;
    record.push({ cmd, argv, opts, index: n });
    if (cmd === 'taskkill') {
      // Reproduce the OS effect: the targeted process tree closes.
      const pidIdx = argv.indexOf('/PID');
      const target = pidIdx >= 0 ? children.get(Number(argv[pidIdx + 1])) : null;
      setImmediate(() => { if (target) target.emit('close', null); });
      const tk = new EventEmitter();
      tk.stdout = new EventEmitter(); tk.stderr = new EventEmitter(); tk.kill = () => {};
      return tk;
    }
    const script = scripts[n - 1] || scripts[scripts.length - 1] || { events: [], code: 0 };
    const child = new EventEmitter();
    child.pid = 1000 + n;
    children.set(child.pid, child);
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.killedBy = null;
    let closed = false;
    const close = (code) => { if (!closed) { closed = true; child.emit('close', code); } };
    child.kill = () => { child.killedBy = 'kill'; setTimeout(() => close(null), 5); };
    setTimeout(() => {
      if (script.spawnError) { child.emit('error', new Error(script.spawnError)); return; }
      for (const e of script.events || []) child.stdout.emit('data', JSON.stringify(e) + '\n');
      if (!script.hang) close(script.code !== undefined ? script.code : 0);
    }, script.delayMs ?? 0);
    return child;
  };
  spawnImpl.record = record;
  return spawnImpl;
}

// Event fixtures (same shape as the recorded OpenCode JSONL interface).
const EVENTS = {
  successWithTests: [
    { type: 'step_start', timestamp: 1000 },
    { type: 'tool_use', timestamp: 1500, part: { tool: 'shell', state: { status: 'completed', input: { command: 'node --test test/' }, output: 'pass 3\nfail 0' } } },
    { type: 'text', timestamp: 2000, part: { type: 'text', text: 'All 3 tests pass.' } },
    { type: 'step_finish', timestamp: 2100, part: { cost: 0, tokens: { input: 120, output: 30 } } }
  ],
  reviewerAccept: [
    { type: 'step_start', timestamp: 1000 },
    { type: 'text', timestamp: 2000, part: { type: 'text', text: 'REVIEW: ACCEPT - candidate meets all acceptance criteria.' } },
    { type: 'step_finish', timestamp: 2100, part: { cost: 0, tokens: { input: 80, output: 20 } } }
  ],
  reviewerSilent: [
    { type: 'step_start', timestamp: 1000 },
    { type: 'text', timestamp: 2000, part: { type: 'text', text: 'Looks acceptable.' } },
    { type: 'step_finish', timestamp: 2100, part: { cost: 0, tokens: { input: 80, output: 20 } } }
  ],
  noCost: [
    { type: 'step_start', timestamp: 1000 },
    { type: 'text', timestamp: 2000, part: { type: 'text', text: 'done' } },
    { type: 'step_finish', timestamp: 2100, part: { tokens: { input: 10, output: 5 } } }
  ],
  hugeTokens: [
    { type: 'step_start', timestamp: 1000 },
    { type: 'step_finish', timestamp: 2100, part: { cost: 0, tokens: { input: 900000, output: 900000 } } }
  ],
  paid: [
    { type: 'step_start', timestamp: 1000 },
    { type: 'step_finish', timestamp: 2100, part: { cost: 0.01, tokens: { input: 10, output: 5 } } }
  ]
};

module.exports = { createFakeSpawn, EVENTS };
