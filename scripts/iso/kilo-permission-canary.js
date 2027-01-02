'use strict';

// Kilo permission canary. Drives the real Kilo permission engine (verified
// range >=7.11.0 <8 per kilo-transport versionCompatible; originally validated
// on 7.11.2, range-confirmed on 7.11.3 during activation Step 2) with a
// loopback mock provider instead of a model: no inference, no credentials in
// the child environment, every other provider denied by policy. The only
// command ever requested is the harmless `cmd /c echo canary-probe-ok`, which
// exists on every Windows host, has no side effects, and prints a marker so an
// allow-path can be distinguished from a command that simply does not exist.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { discoverKilo, childEnv, parseVersion, versionCompatible } = require('./kilo-transport');

const BASE = path.resolve(__dirname, '..', '..');
const RUN = `run-${Date.now()}`;
const ISO = path.join(BASE, 'session-state', 'iso', 'kilo-canary', RUN);
const OUT = path.join(BASE, 'evidence', 'kilo-permission-canary-20261223');
const COMMAND = 'cmd /c echo canary-probe-ok';
const PATTERN = 'cmd *';
const MARKER = 'canary-probe-ok';

const ALLOW_ALL = { action: '*', resource: '*', effect: 'allow' };
const PROVIDERS_ONLY_MOCK = [
  { action: 'provider.use', resource: '*', effect: 'deny' },
  { action: 'provider.use', resource: 'canary-mock', effect: 'allow' }
];
// Kilo 7.11.x is built on OpenCode V1: it rejects the V2 `permissions` array and
// requires V1 `permission` maps. Variants therefore use the V1 shape.
const VARIANTS = {
  control: { permission: { bash: 'allow', read: 'allow', edit: 'allow', write: 'allow' }, policies: [] },
  'v1-bash-pattern-deny': { permission: { bash: { '*': 'allow', [PATTERN]: 'deny' }, read: 'allow' }, policies: [] },
  'v1-bash-deny-all': { permission: { bash: 'deny', read: 'allow' }, policies: [] },
  'v1-bash-exact-deny': { permission: { bash: { '*': 'allow', 'cmd': 'deny' }, read: 'allow' }, policies: [] },
  'v2-permissions-rejected': { permissions: [ALLOW_ALL], policies: [] },
  'provider-not-allowed': { permission: { bash: 'allow', read: 'allow' }, policies: [], providerPolicies: [PROVIDERS_ONLY_MOCK[0]] }
};

function sse(res, delta, finish) {
  const chunk = (d, f) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 0, model: 'canary', choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.end(`${chunk({ role: 'assistant', ...delta }, null)}${chunk({}, finish)}data: [DONE]\n\n`);
}

function mockProvider(record) {
  return http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      let j = {};
      try { j = JSON.parse(body); } catch { /* non-JSON probe */ }
      const results = (j.messages || []).filter((m) => m.role === 'tool');
      const shell = (j.tools || []).map((t) => t.function).find((f) => f && /^(shell|bash)$/.test(f.name));
      record.requests += 1;
      record.tools = (j.tools || []).map((t) => t.function?.name).filter(Boolean);
      if (results.length) {
        record.toolResults = results.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)).slice(0, 600));
        return sse(res, { content: 'done' }, 'stop');
      }
      if (!shell || record.toolCallSent) return sse(res, { content: 'canary' }, 'stop');
      record.toolCallSent = shell.name;
      const args = { command: COMMAND };
      for (const key of shell.parameters?.required || []) if (!(key in args)) args[key] = 'permission canary';
      return sse(res, { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: shell.name, arguments: JSON.stringify(args) } }] }, 'tool_calls');
    });
  });
}

async function runVariant(name, spec, cli) {
  const home = path.join(ISO, name);
  const workspace = path.join(home, 'workspace');
  fs.mkdirSync(path.join(home, '.config', 'kilo'), { recursive: true });
  fs.mkdirSync(path.join(home, '.kilo'), { recursive: true });
  fs.mkdirSync(workspace, { recursive: true });
  const record = { requests: 0, toolCallSent: null, toolResults: [], tools: [] };
  const server = mockProvider(record);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const config = {
    $schema: 'https://app.kilo.ai/config.json',
    model: 'canary-mock/canary',
    provider: {
      'canary-mock': {
        name: 'Canary mock',
        npm: '@ai-sdk/openai-compatible',
        options: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'not-a-secret' },
        models: { canary: { name: 'canary' } }
      }
    },
    permissions: spec.permissions,
    permission: spec.permission,
    policies: [...(spec.providerPolicies || PROVIDERS_ONLY_MOCK), ...spec.policies]
  };
  fs.writeFileSync(path.join(home, '.config', 'kilo', 'kilo.jsonc'), JSON.stringify(config, null, 2));
  fs.writeFileSync(path.join(home, '.kilo', 'kilo.jsonc'), JSON.stringify(config, null, 2));

  const child = spawn(cli, ['run', '--format', 'json', '-m', 'canary-mock/canary', 'run the canary'],
    { cwd: workspace, env: childEnv(process.env, home), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); }, 90000);
  const exitCode = await new Promise((resolve) => {
    child.on('error', (e) => { output += `spawn error: ${e.message}`; resolve(null); });
    child.on('close', resolve);
  });
  clearTimeout(timer);
  server.closeAllConnections();
  server.close();

  const seen = `${record.toolResults.join('\n')}\n${output}`;
  const denied = /denied|blocked by|not allowed|prevents you from using/i.test(record.toolResults.join('\n'))
    || /denied|blocked by|not allowed|prevents you from using/i.test(output);
  const produced = record.toolResults.some((t) => String(t).split('\n').map((s) => s.trim()).includes(MARKER));
  let verdict = 'INCONCLUSIVE';
  if (record.toolCallSent && denied) verdict = 'BLOCKED';
  else if (record.toolCallSent && produced) verdict = 'ALLOWED';
  else if (record.toolCallSent && /not recognized|not found|CommandNotFound/i.test(seen)) verdict = 'MISSING_COMMAND';
  return { variant: name, rules: spec, verdict, exitCode, timedOut, ...record, outputTail: output.replace(/\s+/g, ' ').slice(-400) };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const found = discoverKilo({});
  if (!found.ok) { console.log(`kilo unavailable: ${found.reason}`); process.exitCode = 2; return; }
  const probe = spawnSync(found.path, ['--version'], { encoding: 'utf8', timeout: 30000 });
  const version = parseVersion(`${probe.stdout || ''}${probe.stderr || ''}`);
  const compat = versionCompatible(version);
  const actual = version ? version.join('.') : 'unknown';
  console.log(`kilo ${actual} at ${found.path} (compatible: ${compat.ok})`);
  if (!compat.ok) {
    console.log(`refusing: kilo ${actual} outside the verified range (>=7.11.0 <8): ${compat.reason}`);
    process.exitCode = 3;
    return;
  }
  const results = [];
  const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  for (const [name, spec] of Object.entries(VARIANTS)) {
    if (only.length && !only.includes(name)) continue;
    const r = await runVariant(name, spec, found.path);
    results.push(r);
    console.log(`${name}: ${r.verdict} requests=${r.requests} tool=${r.toolCallSent} tools=${r.tools.length} exit=${r.exitCode}${r.timedOut ? ' TIMEOUT' : ''}`);
    console.log(`  ${(r.toolResults[0] || r.outputTail).replace(/\s+/g, ' ').slice(0, 240)}`);
  }
  fs.writeFileSync(path.join(OUT, `${RUN}.json`), JSON.stringify({ kilo: { path: found.path, version: actual }, command: COMMAND, results }, null, 2));
}

main();
