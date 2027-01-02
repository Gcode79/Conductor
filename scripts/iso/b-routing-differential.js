'use strict';

// Additive, offline, read-only differential diagnostic for the Config B
// `provider.no-route` report. Generates staged isolated configs under
// session-state/iso/B-stages and captures `opencode --standalone debug config`
// output (static config resolution only - NO inference, NO network requests).
//
// Usage: node scripts/iso/b-routing-differential.js

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { opencodeCommand } = require('./resolve-opencode');

const BASE = path.resolve(__dirname, '..', '..');
const ISO = path.join(BASE, 'session-state', 'iso');
const OUT = path.join(BASE, 'evidence', 'baseline-0.2b-20261222');
const STAGES = path.join(ISO, 'B-stages');

function readJson(p) { return JSON.parse(fs.readFileSync(p, 'utf8')); }
function cleanSecret(s) { return s.replace(/"apiKey"\s*:\s*"[^"]*"/g, '"apiKey": "***"'); }

const A = readJson(path.join(ISO, 'A', '.config', 'opencode', 'opencode.json'));
const B = readJson(path.join(ISO, 'B', '.config', 'opencode', 'opencode.json'));

const surfaces = [
  ['stage1-permissions', ['permissions']],
  ['stage2-mcp', ['permissions', 'mcp']],
  ['stage3-provider', ['permissions', 'mcp', 'providers']],
  ['stage4-model-default', ['permissions', 'mcp', 'providers', 'model', 'small_model', 'compaction', 'watcher', 'lsp']],
  ['stage5-all-surfaces', ['permissions', 'mcp', 'providers', 'model', 'small_model', 'compaction', 'watcher', 'lsp', 'policies', 'plugin', 'skills', 'instructions', 'agents', 'default_agent']],
];

function resolveFromDebug(raw) {
  const text = cleanSecret(raw);
  let docs;
  try { docs = JSON.parse(text); } catch (e) { return { parsed: false, error: e.message }; }
  const doc = docs.find((d) => d && d.type === 'document' && d.info);
  const info = doc ? doc.info : {};
  const providers = info.providers || {};
  const local = providers['ollama-local'] || {};
  const models = local.models || {};
  return {
    parsed: true,
    configPath: doc ? doc.path : null,
    providerIds: Object.keys(providers),
    ollamaLocalPresent: Boolean(providers['ollama-local']),
    ollamaLocalBaseURLHost: (local.settings && local.settings.baseURL) ? String(local.settings.baseURL) : null,
    hasLlama32: Object.prototype.hasOwnProperty.call(models, 'llama3.2:3b'),
    defaultModel: info.model ? `${info.model.providerID}/${info.model.model}` : null,
  };
}

function runDebugConfig(envHome) {
  const env = { ...process.env, USERPROFILE: envHome, HOME: envHome, PONYTAIL_DEFAULT_MODE: 'off' };
  const oc = opencodeCommand(['--standalone', 'debug', 'config'], { env });
  const r = spawnSync(oc.command, oc.args, { env, encoding: 'utf8', timeout: 60000 });
  return { exitCode: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

const results = [];
for (const [name, keys] of surfaces) {
  const home = path.join(STAGES, name);
  const cfgDir = path.join(home, '.config', 'opencode');
  fs.mkdirSync(cfgDir, { recursive: true });
  const merged = { ...A };
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(B, k)) merged[k] = B[k];
    else delete merged[k];
  }
  fs.writeFileSync(path.join(cfgDir, 'opencode.json'), JSON.stringify(merged, null, 2), 'utf8');
  const run = runDebugConfig(home);
  const parsed = resolveFromDebug(run.stdout);
  results.push({ stage: name, addedSurfaces: keys, exitCode: run.exitCode, ...parsed, stderrFirstLine: (run.stderr || '').split('\n')[0] || '' });
  fs.writeFileSync(path.join(OUT, `debug-config-${name}.txt`), cleanSecret(run.stdout), 'utf8');
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'b-routing-stages.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  method: 'static `opencode --standalone debug config` differential; no inference or network dispatch',
  target: 'ollama-local/llama3.2:3b',
  results,
}, null, 2), 'utf8');

for (const r of results) {
  console.log(`${r.stage}: exit=${r.exitCode} parsed=${r.parsed} ollamaLocal=${r.ollamaLocalPresent} llama3.2:3b=${r.hasLlama32} default=${r.defaultModel}`);
}
