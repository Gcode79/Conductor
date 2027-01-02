'use strict';

// Isolates WHY a loopback mock provider fails to register. Separates two layers
// that earlier attempts conflated:
//   1. config merge   -> does `provider.<id>` survive into `kilo debug config`?
//   2. model registry -> does `kilo models <id>` resolve a model for it?
// Read-only: no network dispatch, no model call, no child inference.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { discoverKilo, childEnv, parseVersion, versionCompatible } = require('./kilo-transport');

const BASE = path.resolve(__dirname, '..', '..');
const OUT = path.join(BASE, 'evidence', 'kilo-provider-resolution-20261223');
const RUN = `run-${Date.now()}`;

const MOCK = {
  npm: '@ai-sdk/openai-compatible',
  name: 'Canary Mock',
  options: { baseURL: 'http://127.0.0.1:9/v1', apiKey: 'canary-placeholder-not-a-secret' },
  models: { canary: { name: 'Canary', tool_call: true } }
};

const PROBES = {
  'a-provider-only': { provider: { 'canary-mock': MOCK } },
  'b-enabled-provider': { provider: { 'canary-mock': MOCK }, enabled_providers: ['canary-mock'] },
  'c-enabled-with-omniroute': { provider: { 'canary-mock': MOCK }, enabled_providers: ['canary-mock', 'omniroute'] },
  'd-qualified-model-id': {
    provider: { 'canary-mock': { ...MOCK, models: { 'canary-mock/canary': { name: 'Canary', tool_call: true } } } },
    enabled_providers: ['canary-mock']
  }
};

function jsonBlock(text) {
  const i = text.indexOf('{');
  const j = text.lastIndexOf('}');
  return JSON.parse(text.slice(i, j + 1));
}

function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const found = discoverKilo({});
  if (!found.ok) { console.log(`kilo unavailable: ${found.reason}`); process.exitCode = 2; return; }
  const probe = spawnSync(found.path, ['--version'], { encoding: 'utf8', timeout: 30000 });
  const version = parseVersion(`${probe.stdout || ''}${probe.stderr || ''}`);
  const actual = version ? version.join('.') : 'unknown';
  const compat = versionCompatible(version);
  if (!compat.ok) {
    console.log(`refusing: kilo ${actual} outside the verified range (>=7.11.0 <8): ${compat.reason}`);
    process.exitCode = 3;
    return;
  }

  const results = [];
  for (const [name, shape] of Object.entries(PROBES)) {
    const home = path.join(BASE, 'session-state', 'iso', 'kilo-provider', RUN, name);
    fs.mkdirSync(path.join(home, '.config', 'kilo'), { recursive: true });
    fs.mkdirSync(path.join(home, 'workspace'), { recursive: true });
    const config = { $schema: 'https://app.kilo.ai/config.json', model: 'canary-mock/canary', ...shape };
    fs.writeFileSync(path.join(home, '.config', 'kilo', 'kilo.jsonc'), JSON.stringify(config, null, 2));

    const env = childEnv(process.env, home);
    const cwd = path.join(home, 'workspace');

    const cfg = spawnSync(found.path, ['debug', 'config'], { cwd, env, encoding: 'utf8', timeout: 60000 });
    let merged = null;
    let mergedError = null;
    try { merged = jsonBlock(`${cfg.stdout || ''}${cfg.stderr || ''}`); } catch (e) { mergedError = String(e.message); }

    const mdl = spawnSync(found.path, ['models', 'canary-mock'], { cwd, env, encoding: 'utf8', timeout: 60000 });
    const modelOut = `${mdl.stdout || ''}${mdl.stderr || ''}`.replace(/\s+/g, ' ').trim();

    const all = spawnSync(found.path, ['models'], { cwd, env, encoding: 'utf8', timeout: 60000 });
    const allOut = `${all.stdout || ''}${all.stderr || ''}`;
    const canaryInAll = /canary-mock/i.test(allOut);

    results.push({
      probe: name,
      configMerged: merged ? Object.keys(merged.provider || {}) : null,
      providerSurvived: !!(merged && merged.provider && merged.provider['canary-mock']),
      enabledProviders: merged ? merged.enabled_providers : null,
      resolvedModel: merged ? merged.model : null,
      mergedError,
      modelsExit: mdl.status,
      modelsOutput: modelOut.slice(0, 240),
      canaryInFullList: canaryInAll
    });
    console.log(`${name}: merged=${results[results.length - 1].providerSurvived} modelsExit=${mdl.status} :: ${modelOut.slice(0, 120)}`);
  }

  const report = { kilo: actual, run: RUN, results };
  fs.writeFileSync(path.join(OUT, `${RUN}-provider-resolution.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main();
