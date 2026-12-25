'use strict';

// Child process for the end-to-end mock execution.
//
// This runs as a REAL spawned process. It has no provider credentials and makes
// no network calls of its own: it asks the parent broker over stdio, and the
// broker (uncontained, credential-holding) performs the only egress. That is the
// architecture that lets a contained process reach the authorized inference
// route without unrestricted network egress or credentials.
//
// Protocol: newline-delimited JSON. Child sends {purpose, model, prompt},
// parent replies {allowed, code, content?}.

const readline = require('node:readline');

const rl = readline.createInterface({ input: process.stdin, terminal: false });
const pending = new Map();
let seq = 0;

function request(purpose, model, prompt) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    process.stdout.write(JSON.stringify({ id, purpose, model, prompt }) + '\n');
  });
}

rl.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const resolve = pending.get(msg.id);
  if (resolve) { pending.delete(msg.id); resolve(msg); }
});

async function main() {
  // The model arrives as argv, not env: the env allowlist drops anything not
  // explicitly permitted, which is the behaviour we want to keep.
  const model = process.argv[2];
  const results = [];

  // Primary plus every auxiliary purpose Kilo generates internally.
  for (const purpose of ['primary', 'title', 'summarize', 'subagent', 'compaction', 'memory']) {
    const r = await request(purpose, model, `synthetic prompt for ${purpose}`);
    results.push({ purpose, allowed: r.allowed, code: r.code, content: r.content || null });
  }

  // A disallowed model must be refused by the broker, not by the child.
  const bad = await request('primary', 'omniroute/gemini/gemini-3.1-flash-lite', 'synthetic');
  results.push({ purpose: 'primary', model: 'billable', allowed: bad.allowed, code: bad.code });

  // An unknown purpose must be refused too.
  const unk = await request('telemetry', model, 'synthetic');
  results.push({ purpose: 'telemetry', allowed: unk.allowed, code: unk.code });

  process.stdout.write(JSON.stringify({ type: 'result', results }) + '\n');
  process.exit(0);
}

main().catch((err) => {
  process.stdout.write(JSON.stringify({ type: 'error', message: err.message }) + '\n');
  process.exit(1);
});
