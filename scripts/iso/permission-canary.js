'use strict';

// Permission canary: the real OpenCode permission engine, driven by a loopback
// mock provider instead of a model. No inference, no credentials in the child
// environment, every other provider denied by policy. The only command ever
// requested is the nonexistent `conductor-canary --probe`.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const BASE = path.resolve(__dirname, '..', '..');
const RUN = `run-${Date.now()}`;
const ISO = path.join(BASE, 'session-state', 'iso', 'permission-canary', RUN);
const OUT = path.join(BASE, 'evidence', 'permission-canary-20261222');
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
const COMMAND = 'conductor-canary --probe';
const PATTERN = 'conductor-canary *';

const ALLOW_ALL = { action: '*', resource: '*', effect: 'allow' };
const PROVIDERS_ONLY_MOCK = [
  { action: 'provider.use', resource: '*', effect: 'deny' },
  { action: 'provider.use', resource: 'canary-mock', effect: 'allow' }
];
const VARIANTS = {
  control: { permissions: [ALLOW_ALL], policies: [] },
  'v2-permission': { permissions: [ALLOW_ALL, { action: 'shell', resource: PATTERN, effect: 'deny' }], policies: [] },
  'v2-hard-policy': { permissions: [ALLOW_ALL], policies: [{ action: 'tool.use', resource: `shell:${PATTERN}`, effect: 'deny' }] },
  'legacy-as-in-production': { permissions: [ALLOW_ALL, { action: 'tool.use', resource: `bash:${PATTERN}`, effect: 'deny' }], policies: [] }
};

// Read-only copy of the production permission list with `graphify` renamed to
// the canary, so the real rule set (including built-in defaults) is exercised.
const PRODUCTION = path.join(process.env.USERPROFILE, '.config', 'opencode', 'opencode.json');
if (fs.existsSync(PRODUCTION)) {
  const rules = JSON.parse(fs.readFileSync(PRODUCTION, 'utf8')).permissions || [];
  VARIANTS['production-rules-copy'] = {
    permissions: JSON.parse(JSON.stringify(rules).replace(/graphify/g, 'conductor-canary')),
    policies: []
  };
  // Same live rule set with the ask rules retargeted at the canary command, so
  // ask semantics are exercised without touching git or rm.
  VARIANTS['production-ask-copy'] = {
    permissions: JSON.parse(JSON.stringify(rules)
      .replace(/graphify/g, 'conductor-canary-unused')
      .replace(/git push \*/g, 'conductor-canary *')),
    policies: []
  };
}

VARIANTS['provider-not-allowed'] = {
  permissions: [ALLOW_ALL], policies: [], providerPolicies: [PROVIDERS_ONLY_MOCK[0]]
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

function isolatedEnv(home) {
  const env = {};
  for (const key of ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'windir', 'ComSpec', 'SystemDrive', 'TEMP', 'TMP']) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return {
    ...env,
    USERPROFILE: home, HOME: home,
    APPDATA: path.join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
    XDG_CONFIG_HOME: path.join(home, '.config'),
    XDG_DATA_HOME: path.join(home, '.local', 'share'),
    XDG_STATE_HOME: path.join(home, '.local', 'state'),
    XDG_CACHE_HOME: path.join(home, '.cache')
  };
}

async function runVariant(name, spec) {
  const home = path.join(ISO, name);
  const workspace = path.join(home, 'workspace');
  fs.mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true });
  fs.mkdirSync(workspace, { recursive: true });
  const record = { requests: 0, toolCallSent: null, toolResults: [] };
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
    permissions: spec.permissions,
    policies: [...(spec.providerPolicies || PROVIDERS_ONLY_MOCK), ...spec.policies]
  };
  fs.writeFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify(config, null, 2));

  const child = spawn(CLI, ['--standalone', 'run', '--format', 'json', '-m', 'canary-mock/canary', 'run the canary'],
    { cwd: workspace, env: isolatedEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
  }, 90000);
  const exitCode = await new Promise((resolve) => {
    child.on('error', (e) => { output += `spawn error: ${e.message}`; resolve(null); });
    child.on('close', resolve);
  });
  clearTimeout(timer);
  server.closeAllConnections();
  server.close();

  const seen = `${record.toolResults.join('\n')}\n${output}`;
  let verdict = 'INCONCLUSIVE';
  if (record.toolCallSent && /denied|blocked by|permission/i.test(seen)) verdict = 'BLOCKED';
  else if (record.toolCallSent && /not recognized|not found|CommandNotFound/i.test(seen)) verdict = 'EXECUTED';
  return { variant: name, rules: spec, verdict, exitCode, timedOut, ...record, outputTail: output.slice(-700) };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const results = [];
  for (const [name, spec] of Object.entries(VARIANTS)) {
    if (only.length && !only.includes(name)) continue;
    const r = await runVariant(name, spec);
    results.push(r);
    console.log(`${name}: ${r.verdict} requests=${r.requests} tool=${r.toolCallSent} exit=${r.exitCode}${r.timedOut ? ' TIMEOUT' : ''}`);
    console.log(`  ${(r.toolResults[0] || r.outputTail).replace(/\s+/g, ' ').slice(0, 260)}`);
  }
  fs.writeFileSync(path.join(OUT, `${RUN}.json`), JSON.stringify({ command: COMMAND, results }, null, 2));
}

main();
