'use strict';

// ECC agent canary: does the runtime resolve an ECC specialist agent, and does
// its instruction set reach the provider request? Uses the loopback mock
// provider from permission-canary (no inference, no credentials).

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const BASE = path.resolve(__dirname, '..', '..');
const RUN = `run-${Date.now()}`;
const ISO = path.join(BASE, 'session-state', 'iso', 'agent-canary', RUN);
const OUT = path.join(BASE, 'evidence', 'ecc-agent-canary-20261222');
const CLI = resolveCli();

function resolveCli() {
  const candidates = [
    path.join(process.env.APPDATA || '', 'rune-opencode.stable', 'cli'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'ai.opencode.desktop')
  ];
  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue;
    const direct = path.join(dir, 'opencode-cli.exe');
    if (fs.existsSync(direct)) return direct;
    for (const sub of fs.readdirSync(dir)) {
      const nested = path.join(dir, sub, 'opencode-cli.exe');
      if (fs.existsSync(nested)) return nested;
    }
  }
  throw new Error('opencode-cli.exe not found in known locations');
}
const AGENTS = ['code-reviewer', 'planner', 'build', 'conductor-nonexistent-agent'];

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
      try { j = JSON.parse(body); } catch { /* ignore */ }
      record.requests += 1;
      const system = (j.messages || []).filter((m) => m.role === 'system').map((m) => String(m.content)).join('\n');
      record.systemChars = system.length;
      record.systemHead = system.slice(0, 240);
      record.systemFull = system;
      record.tools = (j.tools || []).map((t) => t.function?.name).filter(Boolean);
      sse(res, { content: 'canary-ok' }, 'stop');
    });
  });
}

function isolatedEnv(home) {
  const env = {};
  for (const key of ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'windir', 'ComSpec', 'SystemDrive', 'TEMP', 'TMP']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return { ...env, USERPROFILE: home, HOME: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local'), XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local', 'share'), XDG_STATE_HOME: path.join(home, '.local', 'state'), XDG_CACHE_HOME: path.join(home, '.cache') };
}

async function runAgent(agent) {
  const home = path.join(ISO, agent);
  const workspace = path.join(home, 'workspace');
  fs.mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true });
  fs.mkdirSync(workspace, { recursive: true });
  // Read-only copy of the real agent definitions, so resolution is tested
  // against the actual ECC agent set rather than an empty profile.
  const realAgents = path.join(process.env.USERPROFILE, '.config', 'opencode', 'agents');
  if (fs.existsSync(realAgents)) {
    fs.cpSync(realAgents, path.join(home, '.config', 'opencode', 'agents'), { recursive: true });
  }
  const record = { requests: 0, systemChars: 0, systemHead: '', tools: [] };
  const server = mockProvider(record);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const config = {
    $schema: 'https://opencode.ai/config.json',
    model: 'canary-mock/canary',
    providers: {
      'canary-mock': {
        name: 'Canary mock',
        package: '@ai-sdk/openai-compatible',
        settings: { baseURL: `http://127.0.0.1:${server.address().port}/v1`, apiKey: 'not-a-secret' },
        models: { canary: { name: 'canary', limit: { context: 32768, output: 1024 } } }
      }
    },
    permissions: [{ action: '*', resource: '*', effect: 'allow' }],
    policies: [{ action: 'provider.use', resource: '*', effect: 'deny' }, { action: 'provider.use', resource: 'canary-mock', effect: 'allow' }],
    skills: { paths: [path.join(process.env.USERPROFILE, 'ECC', 'skills')] }
  };
  fs.writeFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify(config, null, 2));

  const child = spawn(CLI, ['--standalone', 'run', '--format', 'json', '-m', 'canary-mock/canary', '--agent', agent, 'agent canary'],
    { cwd: workspace, env: isolatedEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  const timer = setTimeout(() => spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']), 60000);
  const exitCode = await new Promise((resolve) => {
    child.on('error', (e) => { output += `spawn error: ${e.message}`; resolve(null); });
    child.on('close', resolve);
  });
  clearTimeout(timer);
  server.closeAllConnections();
  server.close();

  const resolved = record.requests > 0;
  const notFound = /agent.*not found|unknown agent|no such agent/i.test(output);
  if (record.systemFull) {
    fs.writeFileSync(path.join(OUT, `${RUN}-${agent}-system.txt`), record.systemFull);
    delete record.systemFull;
  }
  return { agent, resolved, notFound, exitCode, ...record, outputTail: output.replace(/\s+/g, ' ').slice(-300) };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const results = [];
  for (const agent of AGENTS) {
    const r = await runAgent(agent);
    results.push(r);
    console.log(`${agent}: resolved=${r.resolved} notFound=${r.notFound} requests=${r.requests} systemChars=${r.systemChars} tools=${r.tools.length} exit=${r.exitCode}`);
  }
  fs.writeFileSync(path.join(OUT, `${RUN}.json`), JSON.stringify({ results }, null, 2));
}

main();
