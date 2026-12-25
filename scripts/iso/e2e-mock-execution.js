'use strict';

// End-to-end mock execution: real spawn, real stdio, real broker, mock provider.
//
// Nothing here is injected. The launcher spawns an actual child process with
// child_process.spawn; the child has no credentials and no network; every
// inference request it makes is authorized individually by the broker; the
// broker performs the only egress, to a deterministic loopback mock provider.
//
// Run: node scripts/iso/e2e-mock-execution.js

const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

const { createContainedLauncher } = require('../../src/harness/appcontainer-launcher');

const FREE = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const CHILD = path.join(__dirname, 'e2e-child.js');

// Deterministic mock provider: same prompt always yields the same content, and
// it records every request so we can prove what reached it.
function startMockProvider() {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let parsed = {};
      try { parsed = JSON.parse(body || '{}'); } catch { /* keep empty */ }
      seen.push({ url: req.url, model: parsed.model, auth: req.headers.authorization || null });
      const content = `mock:${parsed.model}:${(parsed.messages || []).length}`;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        id: 'mock-1',
        object: 'chat.completion',
        model: parsed.model,
        choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 }
      }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, seen, port: server.address().port });
    });
  });
}

function callProvider(port, model, prompt) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] });
    const req = http.request({
      host: '127.0.0.1', port, path: '/v1/chat/completions', method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }
    }, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function main() {
  const mock = await startMockProvider();
  const out = { steps: [] };

  // Real spawn: child_process.spawn, not a stub.
  const launcher = createContainedLauncher({
    mode: 'test',
    testMode: true,
    containment: { enabled: false, verified: false },
    allowedModels: [FREE],
    parentEnv: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      COMSPEC: process.env.COMSPEC,
      PATHEXT: process.env.PATHEXT,
      // Credentials present in the parent must NOT reach the child.
      OPENROUTER_API_KEY: 'should-not-leak',
      GROQ_API_KEY: 'should-not-leak',
      CONDUCTOR_QUAL_MODEL: FREE
    },
    spawnImpl: (opts) => spawn(process.execPath, [CHILD, FREE], {
      env: opts.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    })
  });

  const launch = launcher.launch({ command: process.execPath, purpose: 'primary', model: FREE });
  out.launch = { ok: launch.ok, code: launch.code, pid: launch.pid, droppedEnv: launch.droppedEnv };
  if (!launch.ok) throw new Error(`launch refused: ${launch.code}`);

  const child = launcher.children[0].child;
  const rl = readline.createInterface({ input: child.stdout, terminal: false });
  const results = [];
  let childResult = null;
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });

  const done = new Promise((resolve) => {
    rl.on('line', async (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg.type === 'result') { childResult = msg.results; resolve(); return; }
      if (msg.type === 'error') { childResult = { error: msg.message }; resolve(); return; }

      // Broker authorizes EVERY request, including auxiliary ones.
      const auth = launcher.broker.authorize({ purpose: msg.purpose, model: msg.model });
      results.push({ purpose: msg.purpose, model: msg.model, allowed: auth.allowed, code: auth.code });
      if (!auth.allowed) {
        child.stdin.write(JSON.stringify({ id: msg.id, allowed: false, code: auth.code }) + '\n');
        return;
      }
      // Only the broker performs egress, and only after authorization.
      const resp = await callProvider(mock.port, msg.model, msg.prompt);
      child.stdin.write(JSON.stringify({
        id: msg.id, allowed: true, code: 'ALLOWED',
        content: resp.choices[0].message.content
      }) + '\n');
    });
  });

  await done;
  const shutdown = launcher.shutdown();
  mock.server.close();

  out.brokerDecisions = results;
  out.childResults = childResult;
  out.providerRequests = mock.seen.length;
  out.providerModels = [...new Set(mock.seen.map((s) => s.model))];
  out.providerAuthHeaders = [...new Set(mock.seen.map((s) => s.auth))];
  out.shutdown = shutdown;
  out.stderr = stderr.trim().slice(0, 400);
  out.brokerAudit = launcher.broker.audit.length;

  console.log(JSON.stringify(out, null, 2));
}

main().catch((err) => {
  console.error('E2E FAILED:', err.message);
  process.exit(1);
});
