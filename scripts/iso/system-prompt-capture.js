'use strict';

// Measures the system prompt actually sent for the native qualification profile,
// to explain the 149k-character payload and the stale-context answers.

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

let captured = null;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    let j = {};
    try { j = JSON.parse(body); } catch { /* ignore */ }
    const system = (j.messages || []).filter((m) => m.role === 'system').map((m) => String(m.content)).join('\n');
    captured = { systemChars: system.length, tools: (j.tools || []).map((t) => t.function?.name).filter(Boolean), system };
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (d, f) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 0, model: 'mock', choices: [{ index: 0, delta: d, finish_reason: f }] })}\n\n`;
    res.end(`${chunk({ role: 'assistant', content: 'ok' }, null)}${chunk({}, 'stop')}data: [DONE]\n\n`);
  });
});

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const home = path.join(BASE, 'session-state', 'iso', 'native', `sysprompt-${Date.now()}`);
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
      { action: 'shell', resource: 'node *', effect: 'allow' }
    ],
    policies: [{ action: 'provider.use', resource: '*', effect: 'deny' }, { action: 'provider.use', resource: 'mock-local', effect: 'allow' }],
    agents: {
      builder: {
        description: 'Implements a bounded change.',
        mode: 'primary',
        steps: 12,
        system: 'You are the Builder. Read the task file, make the smallest correct change, then run the test command. Use tools, not prose.',
        permissions: [{ action: 'read', resource: '*', effect: 'allow' }, { action: 'edit', resource: '*', effect: 'allow' }, { action: 'write', resource: '*', effect: 'allow' }, { action: 'shell', resource: 'node *', effect: 'allow' }]
      }
    }
  };
  fs.writeFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify(config, null, 2));
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PATHEXT: process.env.PATHEXT, ComSpec: process.env.ComSpec, TEMP: process.env.TEMP, TMP: process.env.TMP, USERPROFILE: home, HOME: home, APPDATA: path.join(home, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(home, 'AppData', 'Local'), XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local', 'share') };
  const child = spawn(CLI, ['--standalone', 'run', '--format', 'json', '-m', 'mock-local/qwen2.5-coder:7b', '--agent', 'builder', 'Execute the task in PROMPT.md.'], { cwd: workspace, env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', () => {});
  child.stderr.on('data', () => {});
  const timer = setTimeout(() => spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']), 60000);
  await new Promise((resolve) => child.on('close', resolve));
  clearTimeout(timer);
  server.close();
  if (!captured) { console.log('no request captured'); return; }
  fs.writeFileSync(path.join(OUT, 'system-prompt-capture.txt'), captured.system);
  const s = captured.system;
  const marks = ['<identity>', '<instructions>', '<skills>', '<available-skills>', '<tools>', '<environment>', '<agents>', '<rules>', '<policy>', 'checkpoint', 'Stripe', 'stripe'];
  console.log(JSON.stringify({ systemChars: s.length, tools: captured.tools, markers: marks.map((m) => [m, s.indexOf(m)]).filter(([, i]) => i >= 0) }));
  console.log('HEAD:', JSON.stringify(s.slice(0, 300)));
});
