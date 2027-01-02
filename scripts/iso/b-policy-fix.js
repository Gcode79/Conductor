'use strict';

// Additive, isolated corrective implementation for the Config B
// `provider.no-route` defect. Writes ONLY to session-state/iso/B-policy-fixed
// and evidence/baseline-0.2b-20261222. Never touches the real profile.
//
// Usage: node scripts/iso/b-policy-fix.js

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { opencodeCommand } = require('./resolve-opencode');

const BASE = path.resolve(__dirname, '..', '..');
const ISO = path.join(BASE, 'session-state', 'iso');
const OUT = path.join(BASE, 'evidence', 'baseline-0.2b-20261222');
const HOME = path.join(ISO, 'B-policy-fixed');
const CFG = path.join(HOME, '.config', 'opencode', 'opencode.json');
const TARGET = 'ollama-local/llama3.2:3b';

const B = JSON.parse(fs.readFileSync(path.join(ISO, 'B', '.config', 'opencode', 'opencode.json'), 'utf8'));
const A = JSON.parse(fs.readFileSync(path.join(ISO, 'A', '.config', 'opencode', 'opencode.json'), 'utf8'));

function run(envHome, args) {
  const env = { ...process.env, USERPROFILE: envHome, HOME: envHome, PONYTAIL_DEFAULT_MODE: 'off' };
  const oc = opencodeCommand(['--standalone', ...args], { env });
  return spawnSync(oc.command, oc.args, { env, encoding: 'utf8', timeout: 60000 });
}

function redact(s) {
  return String(s || '').replace(/"apiKey"\s*:\s*"[^"]*"/g, '"apiKey": "***"');
}

// Minimal additive single-rule correction
const fixed = JSON.parse(JSON.stringify(B));
const rule = { action: 'provider.use', resource: 'ollama-local', effect: 'allow' };
const already = fixed.policies.some((p) => p.action === rule.action && p.resource === rule.resource && p.effect === rule.effect);
if (!already) fixed.policies.push(rule);
fs.mkdirSync(path.dirname(CFG), { recursive: true });
fs.writeFileSync(CFG, JSON.stringify(fixed, null, 2), 'utf8');

const beforeB = run(path.join(ISO, 'B'), ['models']);
const afterFixed = run(HOME, ['models']);
const baselineA = run(path.join(ISO, 'A'), ['models']);
const dbg = run(HOME, ['debug', 'config']);

fs.writeFileSync(path.join(OUT, 'models-B-policy-fixed.txt'), redact(afterFixed.stdout), 'utf8');
fs.writeFileSync(path.join(OUT, 'debug-config-B-policy-fixed.txt'), redact(dbg.stdout), 'utf8');

const lines = (s) => String(s || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const beforeSet = new Set(lines(beforeB.stdout));
const afterSet = new Set(lines(afterFixed.stdout));
const aSet = new Set(lines(baselineA.stdout));
const added = [...afterSet].filter((x) => !beforeSet.has(x));
const removed = [...beforeSet].filter((x) => !afterSet.has(x));

let parsedConfig = null;
try { parsedConfig = JSON.parse(redact(dbg.stdout)); } catch { /* leave null */ }
const doc = parsedConfig && parsedConfig.find((d) => d && d.type === 'document')?.info;

const evidence = {
  generatedAt: new Date().toISOString(),
  defect: 'Config B policies deny provider.use "*" then allow only openrouter-free, opencode, omniroute; ollama-local omitted -> provider.no-route',
  correction: 'Additive single rule {"action":"provider.use","resource":"ollama-local","effect":"allow"} in isolated B-policy-fixed only',
  protectedConfigTouched: false,
  target: TARGET,
  staticResolution: {
    A_hasTarget: aSet.has(TARGET),
    B_before_hasTarget: beforeSet.has(TARGET),
    B_policy_fixed_hasTarget: afterSet.has(TARGET),
    B_before_modelCount: beforeSet.size,
    B_policy_fixed_modelCount: afterSet.size,
    A_modelCount: aSet.size,
    addedModelsVsB: added,
    removedModelsVsB: removed,
    debugConfigParsed: Boolean(doc),
    debugConfigOllamaLocalPresent: Boolean(doc?.providers?.['ollama-local']),
    debugConfigHasLlama32: Boolean(doc?.providers?.['ollama-local']?.models?.['llama3.2:3b']),
    defaultModelUnchanged: Boolean(doc?.model && doc.model.providerID === B.model.providerID && doc.model.model === B.model.model),
    permissionsIdentical: JSON.stringify(fixed.permissions) === JSON.stringify(B.permissions),
    mcpIdentical: JSON.stringify(fixed.mcp) === JSON.stringify(B.mcp),
    providersIdentical: JSON.stringify(fixed.providers) === JSON.stringify(B.providers),
    policiesDelta: { before: B.policies.length, after: fixed.policies.length, addedRule: rule },
  },
  runtimeAvailability: {
    ollamaPort11434Listening: Boolean(spawnSync('powershell', ['-NoProfile', '-Command', '(Get-NetTCPConnection -LocalPort 11434 -State Listen -ErrorAction SilentlyContinue) -ne $null'], { encoding: 'utf8' }).stdout.trim() === 'True'),
    note: 'Ollama was uninstalled in the owner-authorized workstation optimization; static resolution is corrected, live local inference remains unavailable without Ollama.',
  },
  acceptance: {
    configBResolvesTargetStatically: afterSet.has(TARGET),
    equivalentToAForTarget: aSet.has(TARGET) && afterSet.has(TARGET),
    noUnintendedModelChanges: added.length === 1 && added[0] === TARGET && removed.length === 0,
    noPermissionOrProviderChanges: JSON.stringify(fixed.permissions) === JSON.stringify(B.permissions) && JSON.stringify(fixed.providers) === JSON.stringify(B.providers),
  },
};
fs.writeFileSync(path.join(OUT, 'b-routing-correction.json'), JSON.stringify(evidence, null, 2), 'utf8');
console.log(JSON.stringify(evidence.staticResolution, null, 2));
console.log('runtime:', JSON.stringify(evidence.runtimeAvailability));
