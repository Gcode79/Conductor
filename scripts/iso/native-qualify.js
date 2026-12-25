'use strict';

// Native-tool qualification: isolated profile with Code Mode disabled and a
// minimal tool surface. Runs a real local model through `opencode run` and
// classifies the result from the event stream. Text that looks like a tool call
// is never counted as execution.

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const BASE = path.resolve(__dirname, '..', '..');
const OUT = path.join(BASE, 'evidence', 'native-qualification-20261223');
const RUN = `run-${Date.now()}`;
const ISO = path.join(BASE, 'session-state', 'iso', 'native', RUN);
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
  throw new Error('opencode-cli.exe not found');
}

// Code Mode off, and only the tools each specialist needs.
const CODEMODE_OFF = {
  full_codemode: false,
  codemode_vm: false,
  codemode_repl: false,
  codemode_agents: false
};
const TOOLS_OFF = {
  execute: false, task: false, webfetch: false, websearch: false,
  patch: false, multiedit: false, todo: false, question: false
};
const AGENTS = {
  builder: {
    description: 'Implements a bounded change in the workspace.',
    mode: 'primary',
    steps: 12,
    system: 'You are the Builder. Read the task file, make the smallest correct change, then run the test command. Use tools, not prose. Finish with one line: BUILDER: DONE <what changed>.',
    permissions: [
      { action: 'read', resource: '*', effect: 'allow' },
      { action: 'edit', resource: '*', effect: 'allow' },
      { action: 'write', resource: '*', effect: 'allow' },
      { action: 'shell', resource: 'node --test *', effect: 'allow' },
      { action: 'shell', resource: 'node *', effect: 'allow' }
    ]
  },
  reviewer: {
    description: 'Reviews the workspace change against the task.',
    mode: 'primary',
    steps: 6,
    system: 'You are the Reviewer. Read the task file and the changed source. Reply with exactly one line: REVIEW: ACCEPT or REVIEW: REJECT <reason>. Do not edit files.',
    permissions: [
      { action: 'read', resource: '*', effect: 'allow' },
      { action: 'shell', resource: 'node --test *', effect: 'allow' }
    ]
  }
};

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

function writeProfile(home, { provider, model, baseURL, codemode }) {
  fs.mkdirSync(path.join(home, '.config', 'opencode'), { recursive: true });
  const config = {
    $schema: 'https://opencode.ai/config.json',
    model: `${provider}/${model}`,
    providers: {
      [provider]: {
        name: provider,
        package: '@ai-sdk/openai-compatible',
        settings: { baseURL, apiKey: 'local-no-key' },
        models: { [model]: { name: model, limit: { context: 16384, input: 12288, output: 4096 } } }
      }
    },
    experimental: codemode ? {} : CODEMODE_OFF,
    tools: TOOLS_OFF,
    skills: { paths: [] },
    permissions: [
      { action: 'read', resource: '*', effect: 'allow' },
      { action: 'edit', resource: '*', effect: 'allow' },
      { action: 'write', resource: '*', effect: 'allow' },
      { action: 'shell', resource: 'node *', effect: 'allow' }
    ],
    policies: [
      { action: 'provider.use', resource: '*', effect: 'deny' },
      { action: 'provider.use', resource: provider, effect: 'allow' }
    ],
    agents: AGENTS
  };
  fs.writeFileSync(path.join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify(config, null, 2));
  return config;
}

function parseEvents(raw) {
  const events = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try { events.push(JSON.parse(line)); } catch { /* non-JSON line */ }
  }
  return events;
}

function classify(events) {
  const toolUse = events.filter((e) => e.type === 'tool_use');
  const tools = toolUse.map((e) => e.part?.tool).filter(Boolean);
  const text = events.filter((e) => e.type === 'text').map((e) => e.part?.text || '').join('\n');
  const tokens = events.filter((e) => e.type === 'step_finish')
    .reduce((a, e) => a + (e.part?.tokens?.input || 0) + (e.part?.tokens?.output || 0), 0);
  const jsonAsText = /"name"\s*:\s*"(execute|read|edit|write|shell)"\s*,\s*"arguments"/.test(text);
  return {
    toolCalls: toolUse.length,
    tools: [...new Set(tools)],
    nativeExecution: toolUse.length > 0 && !tools.includes('execute'),
    codeModeUsed: tools.includes('execute'),
    jsonAsText,
    tokens,
    textTail: text.slice(-300)
  };
}

async function runAgent({ model, provider, baseURL, agent, message, deadlineMs = 240000, codemode = false }) {
  const home = path.join(ISO, `${model.replace(/[^a-z0-9.]/gi, '_')}-${agent}${codemode ? '-codemode' : ''}`);
  const workspace = path.join(home, 'workspace');
  fs.mkdirSync(workspace, { recursive: true });
  writeProfile(home, { provider, model, baseURL, codemode });
  fs.copyFileSync(path.join(BASE, 'fixtures', 'tasks', 'T4-implementation.md'), path.join(workspace, 'PROMPT.md'));
  fs.mkdirSync(path.join(workspace, 'src'), { recursive: true });
  fs.writeFileSync(path.join(workspace, 'src', 'clamp.js'), 'function clamp(v, lo, hi) {\n  return Math.min(Math.max(v, lo), hi + 1);\n}\nmodule.exports = { clamp };\n');
  fs.mkdirSync(path.join(workspace, 'test'), { recursive: true });
  fs.writeFileSync(path.join(workspace, 'test', 'clamp.test.js'), "const assert = require('node:assert');\nconst { test } = require('node:test');\nconst { clamp } = require('../src/clamp');\ntest('clamp(10, 0, 10) returns 10', () => { assert.equal(clamp(10, 0, 10), 10); });\n");

  const child = spawn(CLI, ['--standalone', 'run', '--format', 'json', '-m', `${provider}/${model}`, '--agent', agent, message],
    { cwd: workspace, env: isolatedEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
  let raw = '';
  child.stdout.on('data', (d) => { raw += d; });
  child.stderr.on('data', (d) => { raw += d; });
  let killed = null;
  const timer = setTimeout(() => {
    killed = `deadline ${deadlineMs}ms exceeded`;
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
  }, deadlineMs);
  const exitCode = await new Promise((resolve) => {
    child.on('error', (e) => { raw += `spawn error: ${e.message}`; resolve(null); });
    child.on('close', resolve);
  });
  clearTimeout(timer);
  const events = parseEvents(raw);
  const verdict = classify(events);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `${RUN}-${model.replace(/[^a-z0-9.]/gi, '_')}-${agent}${codemode ? '-codemode' : ''}.jsonl`), raw);
  return { model, agent, codemode, exitCode, killed, ...verdict, workspace, rawTail: raw.slice(-400) };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const model = process.argv[2] || 'qwen2.5-coder:7b';
  const agent = process.argv[3] || 'builder';
  const codemode = process.argv.includes('--codemode');
  const r = await runAgent({
    model, provider: 'ollama-local', baseURL: 'http://127.0.0.1:11434/v1',
    agent, codemode,
    message: 'Execute the task in PROMPT.md. Use your tools.'
  });
  fs.writeFileSync(path.join(OUT, `${RUN}-${model.replace(/[^a-z0-9.]/gi, '_')}-${agent}${codemode ? '-codemode' : ''}.json`), JSON.stringify(r, null, 2));
  console.log(JSON.stringify({ model: r.model, agent: r.agent, codemode: r.codemode, exit: r.exitCode, killed: r.killed, calls: r.toolCalls, tools: r.tools, native: r.nativeExecution, jsonAsText: r.jsonAsText, tokens: r.tokens }));
}

main();
