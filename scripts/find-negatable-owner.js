'use strict';

// find-negatable-owner.js — identify, WITHOUT any provider call, which MCP
// tool schema carries the `negatable` key that Gemini rejected in retry10
// ('tools[0].function_declarations[352].parameters.properties[2].value').
//
// Method: read the operator Kilo config, and for every enabled MCP server
// speak just enough MCP to run `initialize` + `tools/list`:
//   - local servers  -> spawn command, NDJSON over stdio
//   - remote servers -> POST JSON-RPC (streamable HTTP), session-aware
// Then deep-search every tool's inputSchema for a `negatable` key and
// print server + tool + JSON path. Also prints each server's cumulative
// (MCP-only, config-order) tool index range; Kilo's own builtin tools are
// interleaved in the real payload, so the range containing 352 is a hint —
// the direct schema hit is definitive.
//
// Safety: read-only. Prints server names, kinds, tool counts, tool names,
// and schema paths only. Config env values / headers / URLs are used
// internally (with {env:VAR} expansion) and NEVER printed; per-server
// failures are reported as short generic errors.
//
// Usage (operator machine, repo root):
//   node scripts/find-negatable-owner.js
//   node scripts/find-negatable-owner.js --config <kilo.jsonc> [--timeout-ms 90000]
//
// Paste the output back. The owning server/tool from a HIT line drives the
// targeted patch (strip `negatable` at the source, or disable just that
// server during combined runs if it is hosted remotely).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { stripJsonc } = require('./diagnose-negatable-tool.js');

const DEFAULT_TIMEOUT_MS = 60000;
const PROTOCOL_VERSION = '2024-11-05';

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in test/find-negatable-owner.test.js)
// ---------------------------------------------------------------------------

// Expand OpenCode-style {env:NAME} / ${NAME} templates from process.env.
// Unknown names expand to ''. Internal use only — never logged.
function expandTemplates(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(/\$\{env:([A-Za-z0-9_]+)\}/g, (_m, name) => process.env[name] ?? '')
    .replace(/\{env:([A-Za-z0-9_]+)\}/g, (_m, name) => process.env[name] ?? '')
    .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_m, name) => process.env[name] ?? '');
}

function expandEnvObject(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) out[k] = expandTemplates(String(v));
  return out;
}

// Classify one config mcp entry: 'remote' | 'local' | 'disabled' | 'unknown'.
function classifyServer(entry) {
  if (!entry || typeof entry !== 'object') return 'unknown';
  if (entry.enabled === false) return 'disabled';
  if (typeof entry.url === 'string' && entry.url) return 'remote';
  if (entry.command) return 'local';
  if (entry.type === 'remote') return 'remote';
  if (entry.type === 'local') return 'local';
  return 'unknown';
}

// Deep-search a schema object for `negatable` keys (case-insensitive).
// Returns dotted paths rooted at rootName, e.g.
// 'inputSchema.properties.limit.negatable'.
function findNegatablePaths(value, rootName = 'inputSchema') {
  const hits = [];
  const walk = (node, p) => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${p}[${i}]`));
      return;
    }
    if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        const childPath = `${p}.${k}`;
        if (k.toLowerCase() === 'negatable') hits.push(childPath);
        walk(v, childPath);
      }
    }
  };
  walk(value, rootName);
  return hits;
}

// Extract the JSON-RPC message with the given id from a response body that
// may be plain JSON or an SSE stream of `data:` lines.
function extractJsonRpcMessage(text, id) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const byId = (msg) => msg && typeof msg === 'object' && msg.id === id;
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.find(byId) || null;
    return byId(parsed) ? parsed : null;
  } catch { /* fall through to SSE parsing */ }
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t.startsWith('data:')) continue;
    const payload = t.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const msg = JSON.parse(payload);
      if (byId(msg)) return msg;
      if (Array.isArray(msg)) { const hit = msg.find(byId); if (hit) return hit; }
    } catch { /* keep scanning */ }
  }
  return null;
}

// ---------------------------------------------------------------------------
// MCP clients (tools/list only)
// ---------------------------------------------------------------------------

function quoteWin(arg) {
  const s = String(arg);
  return /[\s"&|<>^]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}

function listToolsStdio(entry, timeoutMs) {
  return new Promise((resolve, reject) => {
    const cmdArr = Array.isArray(entry.command) ? entry.command : [String(entry.command)];
    const [bin, ...args] = cmdArr.map((c) => expandTemplates(String(c)));
    const env = { ...process.env, ...expandEnvObject(entry.environment || entry.env || {}) };
    const useShell = process.platform === 'win32';
    const child = spawn(useShell ? quoteWin(bin) : bin, useShell ? args.map(quoteWin).join(' ') : args, {
      env,
      cwd: entry.cwd ? expandTemplates(String(entry.cwd)) : undefined,
      shell: useShell,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stderr.on('data', () => {}); // drain; contents never printed (may hold secrets)

    let settled = false;
    const pending = new Map();
    let buffer = '';
    let nextId = 1;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; try { child.kill(); } catch { /* noop */ } reject(new Error(`timeout after ${timeoutMs}ms`)); }
    }, timeoutMs);

    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill(); } catch { /* noop */ }
      fn(val);
    };

    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg && typeof msg === 'object' && msg.id !== undefined && pending.has(msg.id)) {
          const { resolve: res } = pending.get(msg.id);
          pending.delete(msg.id);
          res(msg);
        }
      }
    });
    child.on('error', (err) => finish(reject, new Error(`spawn failed (${err.code || err.message})`)));

    const request = (method, params) => new Promise((res, rej) => {
      const id = nextId++;
      pending.set(id, { resolve: res, reject: rej });
      try {
        child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
      } catch (err) {
        pending.delete(id);
        rej(err);
      }
    });
    const notify = (method) => {
      try { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n'); } catch { /* noop */ }
    };

    (async () => {
      const tools = [];
      const init = await request('initialize', {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'conductor-find-negatable', version: '1.0.0' },
      });
      if (init.error) throw new Error(`initialize RPC error ${init.error.code}`);
      notify('notifications/initialized');
      let cursor;
      for (let page = 0; page < 50; page++) {
        const msg = await request('tools/list', cursor ? { cursor } : {});
        if (msg.error) throw new Error(`tools/list RPC error ${msg.error.code}`);
        const result = msg.result || {};
        if (Array.isArray(result.tools)) tools.push(...result.tools);
        cursor = result.nextCursor;
        if (!cursor) break;
      }
      finish(resolve, tools);
    })().catch((err) => finish(reject, err));
  });
}

async function listToolsRemote(entry, timeoutMs) {
  const url = expandTemplates(String(entry.url));
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  for (const [k, v] of Object.entries(entry.headers || {})) headers[k] = expandTemplates(String(v));

  let sessionId = null;
  let negotiated = null;

  const rpc = async (method, params, isNotification = false) => {
    const payload = { jsonrpc: '2.0', method, params: params ?? {} };
    if (!isNotification) payload.id = Math.floor(Math.random() * 1e9);
    const h = { ...headers };
    if (sessionId) h['Mcp-Session-Id'] = sessionId;
    if (negotiated) h['MCP-Protocol-Version'] = negotiated;
    const res = await fetch(url, {
      method: 'POST',
      headers: h,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (method === 'initialize') {
      sessionId = res.headers.get('mcp-session-id') || sessionId;
    }
    const text = await res.text();
    if (isNotification) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const msg = extractJsonRpcMessage(text, payload.id);
    if (!msg) throw new Error('unparseable response');
    if (msg.error) throw new Error(`RPC error ${msg.error.code}: ${String(msg.error.message || '').slice(0, 120)}`);
    return msg.result;
  };

  const init = await rpc('initialize', {
    protocolVersion: PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: 'conductor-find-negatable', version: '1.0.0' },
  });
  negotiated = (init && init.protocolVersion) || PROTOCOL_VERSION;
  await rpc('notifications/initialized', undefined, true);

  const tools = [];
  let cursor;
  for (let page = 0; page < 50; page++) {
    const result = await rpc('tools/list', cursor ? { cursor } : {});
    if (result && Array.isArray(result.tools)) tools.push(...result.tools);
    cursor = result && result.nextCursor;
    if (!cursor) break;
  }
  return tools;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = { config: null, timeoutMs: DEFAULT_TIMEOUT_MS, help: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config' && argv[i + 1]) args.config = argv[++i];
    else if (argv[i] === '--timeout-ms' && argv[i + 1]) args.timeoutMs = Number(argv[++i]) || DEFAULT_TIMEOUT_MS;
    else if (argv[i] === '--help' || argv[i] === '-h') args.help = true;
    else { console.error(`unknown argument: ${argv[i]}`); args.help = true; }
  }
  return args;
}

function defaultConfigCandidates() {
  return [
    path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc'),
    path.join(os.homedir(), '.kilo', 'kilo.jsonc'),
  ];
}

function loadMcpSection(configPath) {
  const raw = fs.readFileSync(configPath, 'utf8');
  const cfg = JSON.parse(stripJsonc(raw));
  return (cfg && cfg.mcp && typeof cfg.mcp === 'object') ? cfg.mcp : {};
}

function shortError(err) {
  const msg = String((err && err.message) || err).replace(/\s+/g, ' ').slice(0, 200);
  return msg;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('usage: node scripts/find-negatable-owner.js [--config <kilo.jsonc>] [--timeout-ms <ms>]');
    return 0;
  }
  const configPath = args.config || defaultConfigCandidates().find((p) => fs.existsSync(p)) || defaultConfigCandidates()[0];
  let mcp;
  try {
    mcp = loadMcpSection(configPath);
  } catch (err) {
    console.log(`CONFIG_UNREADABLE: ${configPath} (${shortError(err)})`);
    return 1;
  }
  const names = Object.keys(mcp);
  console.log(`CONFIG: ${configPath}`);
  console.log(`MCP_SERVERS_CONFIGURED: ${names.length}`);

  let cumulative = 0;
  let totalHits = 0;
  let enumerated = 0;
  for (const name of names) {
    const entry = mcp[name];
    const kind = classifyServer(entry);
    if (kind === 'disabled') {
      console.log(`SERVER ${name} KIND disabled SKIPPED`);
      continue;
    }
    if (kind === 'unknown') {
      console.log(`SERVER ${name} KIND unknown ERROR no url/command recognized`);
      continue;
    }
    console.log(`QUERYING ${name} (${kind}) ...`);
    let tools;
    try {
      tools = kind === 'remote' ? await listToolsRemote(entry, args.timeoutMs) : await listToolsStdio(entry, args.timeoutMs);
    } catch (err) {
      console.log(`SERVER ${name} KIND ${kind} ERROR ${shortError(err)}`);
      continue;
    }
    enumerated++;
    const start = cumulative;
    cumulative += tools.length;
    const end = cumulative - 1;
    console.log(`SERVER ${name} KIND ${kind} TOOLS ${tools.length} MCP_RANGE ${start}-${end}${start <= 352 && 352 <= end ? ' CONTAINS_352_HINT' : ''}`);
    tools.forEach((tool, i) => {
      const paths = findNegatablePaths(tool && tool.inputSchema);
      for (const p of paths) {
        totalHits++;
        console.log(`HIT server=${name} tool=${tool && tool.name} indexInServer=${i} mcpCumulativeIndex=${start + i} path=${p}`);
      }
    });
  }

  console.log(`\nTOTAL_MCP_TOOLS_ENUMERATED: ${cumulative} (servers enumerated: ${enumerated}/${names.length})`);
  console.log(`NEGATABLE_HITS: ${totalHits}`);
  if (totalHits > 0) {
    console.log('NEXT: patch the HIT tool schema at its source (or disable that server for');
    console.log('combined runs if hosted remotely), verify MCP intact, then retry11.');
  } else if (enumerated === 0) {
    console.log('NEXT: no server enumerated - check per-server ERROR lines above (auth/timeout);');
    console.log('re-run with --timeout-ms 120000, or fall back to bisecting servers via config.');
  } else {
    console.log('NEXT: no MCP schema carries negatable - suspect a Kilo builtin tool schema');
    console.log('in the bundle; next step is the config-bisect / bundle inspection route.');
  }
  console.log('(Output contains server/tool names and schema paths only - no env values, headers, or URLs.)');
  return 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((err) => {
    console.error(`fatal: ${shortError(err)}`);
    process.exit(1);
  });
}

module.exports = { expandTemplates, expandEnvObject, classifyServer, findNegatablePaths, extractJsonRpcMessage, listToolsStdio, listToolsRemote, loadMcpSection };
