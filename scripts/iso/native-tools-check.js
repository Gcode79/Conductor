'use strict';

// Confound check: does the native profile actually offer tools to the provider?
// Points the same profile at a loopback mock and records the request's tool list.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const BASE = path.resolve(__dirname, '..', '..');
const OUT = path.join(BASE, 'evidence', 'native-qualification-20261223');
const CLI = (() => {
  const dir = path.join(process.env.APPDATA || '', 'rune-opencode.stable', 'cli');
  for (const sub of fs.readdirSync(dir)) {
    const p = path.join(dir, sub, 'opencode-cli.exe');
    if (fs.existsSync(p)) return p;
  }
  throw new Error('cli not found');
})();

const VARIANTS = {
  'as-is': {},
  'no-tools-map': { dropTools: true },
  'no-deny-all': { dropDenyAll: true },
  'no-tools-no-deny': { dropTools: true, dropDenyAll: true }
};

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    let j = {};
    try { j = JSON.parse(body); } catch { /* ignore */ }
    const tools = (j.tools || []).map((t) => t.function?.name).filter(Boolean);
    server.lastTools = tools;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (d, f) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 0, model: 'mock', choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
    res.end(`${chunk({ role: 'assistant', content: 'ok' }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`);
  });
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const results = {};
  for (const [name, v] of Object.entries(VARIANTS)) {
    const home = path.join(BASE, 'session-state', 'iso', 'native', `mock-${name}-${Date.now()}`);
    const workspace = path.join(home, 'workspace');
    fs.mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true });
    fs.mkdirSync(workspace, { recursive: true });
    fs.writeFileSync(path.join(workspace, 'PROMPT.md'), 'noop');
    const config = {
      $schema: 'https://opencode.ai/config.json',
      model: 'mock-local/qwen2.5-coder:7b',
      providers: {
        'mock-local': {
          name: 'mock', package: '@ai-sdk/openai-compatible',
          settings: { baseURL: `http://127.0.0.1:${port}/v1`, apiKey: 'local-no-key' },
          models: { 'qwen2.5-coder:7b': { name: 'q', limit: { context: 16384, input: 12288, output: 4096 } } }
        }
      },
      experimental: { full_codemode: false, codemode_vm: false, codemode_repl: false, codemode_agents: false },
      permissions: [
        { action: 'read', resource: '*', effect: 'allow' },
        { action: 'edit', resource: '*', effect: 'allow' },
        { action: 'write', resource: '*', effect: 'allow' },
        { action: 'shell', resource: 'node *', effect: 'allow' },
        { action: 'shell', resource: '*', effect: 'deny' },
        ...(v.dropDenyAll ? [] : [{ action: '*', resource: '*', effect: 'deny' }])
      ],
      policies: [{ action: 'provider.use', resource: '*', effect: 'deny' }, { action: 'provider.use', resource: 'mock-local', effect: 'allow' }]
    };
    if (!v.dropTools) config.tools = { execute: false, task: false, webfetch: false, websearch: false, patch: false, multiedit: false, todo: false, question: false };
    fs.writeFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify(config, null, 2));
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PATHEXT: process.env.PATHEXT, ComSpec: process.env.ComSpec, TEMP: process.env.TEMP, TMP: process.env.TMP, USERPROFILE: home, HOME: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local'), XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local', 'share') };
    server.lastTools = null;
    const child = spawn(CLI, ['--standalone', 'run', '--format', 'json', '-m', 'mock-local/qwen2.5-coder:7b', '--agent', 'build', 'noop'], { cwd: workspace, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', () => {});
    child.stderr.on('data', () => {});
    const timer = setTimeout(() => spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']), 60000);
    await new Promise((resolve) => child.on('close', resolve));
    clearTimeout(timer);
    results[name] = server.lastTools;
    console.log(name, JSON.stringify(server.lastTools));
  }
  fs.writeFileSync(path.join(OUT, 'mock-request-tools.json'), JSON.stringify(results, null, 2));
  server.close();
});
