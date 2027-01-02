#!/usr/bin/env node
'use strict';
//
// patch-kilo-add-openrouter-model.js — register the omniroute-served model
// `openrouter/google/gemini-3.1-flash-lite` in Kilo's configured provider
// model list (`provider.omniroute.models` in kilo.jsonc). Omniroute serves
// the id (direct /v1/chat/completions call returns 200), but Kilo rejects
// `omniroute/openrouter/google/gemini-3.1-flash-lite` with "Model not
// found" because the id is absent from the configured registry — the
// fuzzy suggestions in that error are the known ids.
//
// Safety: backup before write (`.bak-addmodel`), then verify the written
// config deep-equals the original plus exactly this one model addition,
// and that the enabled-MCP count is unchanged. MCPs, other providers, and
// all other free models are untouched. Rollback = copy the backup back.
// Close VS Code and Kilo before applying (the VS Code extension rewrites
// the config from memory and would clobber the edit).
//
// Usage:
//   node scripts/patch-kilo-add-openrouter-model.js            apply
//   node scripts/patch-kilo-add-openrouter-model.js --dry-run  report only
//
// Targets both known config dirs (missing ones / configs without an
// `omniroute` provider are skipped):
//   ~/.config/kilo/kilo.jsonc   ~/.kilo/kilo.jsonc

const fs = require('fs');
const path = require('path');
const os = require('os');

const DRY_RUN = process.argv.includes('--dry-run');
const MODEL_ID = 'openrouter/google/gemini-3.1-flash-lite';
const TEMPLATE_ID = 'gemini/gemini-3.1-flash-lite';

// Minimal JSONC -> JSON: strip // and /* */ comments outside strings,
// then drop trailing commas. Throws on genuinely invalid input.
function stripJsonc(src) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const nx = src[i + 1];
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === '/' && nx === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    if (ch === '/' && nx === '*') {
      i += 2;
      while (i < src.length - 1 && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i++; // consume '/'; loop increment consumes the '*'
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function enabledMcpCount(cfg) {
  if (!cfg || typeof cfg !== 'object' || !cfg.mcp || typeof cfg.mcp !== 'object') return 0;
  return Object.values(cfg.mcp).filter(v => v && v.enabled === true).length;
}

// Canonical key-sorted serialization for deep-compare of two parsed configs.
function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort()
      .map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  return JSON.stringify(v);
}

function modelIds(cfg) {
  const prov = cfg && cfg.provider && cfg.provider.omniroute;
  if (!prov) return null;
  if (Array.isArray(prov.models)) return prov.models.slice();
  if (prov.models && typeof prov.models === 'object') return Object.keys(prov.models);
  return [];
}

function addModel(cfg) {
  const prov = cfg.provider.omniroute;
  if (Array.isArray(prov.models)) {
    if (!prov.models.includes(MODEL_ID)) prov.models.push(MODEL_ID);
  } else {
    if (!prov.models || typeof prov.models !== 'object') prov.models = {};
    if (!Object.prototype.hasOwnProperty.call(prov.models, MODEL_ID)) {
      // Clone the existing gemini entry's shape when available.
      const tpl = prov.models[TEMPLATE_ID];
      prov.models[MODEL_ID] = tpl && typeof tpl === 'object' ? JSON.parse(JSON.stringify(tpl)) : {};
    }
  }
}

function patchFile(p) {
  if (!fs.existsSync(p)) {
    console.log('skip (absent):', p);
    return true;
  }
  const cfg = JSON.parse(stripJsonc(fs.readFileSync(p, 'utf8')));
  const ids = modelIds(cfg);
  if (ids === null) {
    console.log(p, '| no provider.omniroute — skip');
    return true;
  }
  const before = enabledMcpCount(cfg);
  const present = ids.includes(MODEL_ID);
  console.log(p, '| omniroute model ids before:', JSON.stringify(ids),
    '| target present:', present);
  if (present) {
    console.log(p, '| already registered — no write');
    return true;
  }
  if (DRY_RUN) {
    console.log(p, '| dry-run | would add:', MODEL_ID, '| NO WRITE');
    return true;
  }
  const expected = JSON.parse(JSON.stringify(cfg));
  addModel(expected);
  addModel(cfg);
  fs.copyFileSync(p, p + '.bak-addmodel');
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2) + '\n');
  const check = JSON.parse(stripJsonc(fs.readFileSync(p, 'utf8')));
  const afterIds = modelIds(check);
  const after = enabledMcpCount(check);
  const preserved = canonical(check) === canonical(expected);
  const registered = !!afterIds && afterIds.includes(MODEL_ID);
  console.log(p, '| parse-ok | MCP enabled before/after:', before, '/', after,
    '| only-change-is-addition preserved:', preserved, '| target registered:', registered);
  console.log(p, '| omniroute model ids after:', JSON.stringify(afterIds));
  if (!preserved || after !== before || !registered) {
    console.error('VERIFY FAILED:', p, '(backup at', p + '.bak-addmodel)');
    return false;
  }
  return true;
}

const targets = [
  path.join(os.homedir(), '.config', 'kilo', 'kilo.jsonc'),
  path.join(os.homedir(), '.kilo', 'kilo.jsonc'),
];

let ok = true;
for (const p of targets) {
  try {
    if (!patchFile(p)) ok = false;
  } catch (err) {
    ok = false;
    console.error('FAILED:', p, '-', err.message);
  }
}
console.log(ok ? 'DONE' : 'DONE WITH FAILURES');
process.exit(ok ? 0 : 1);
