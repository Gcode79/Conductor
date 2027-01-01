#!/usr/bin/env node
'use strict';
//
// patch-kilo-omniroute-limits.js — remove the incomplete `limit` object
// from omniroute model entries that Kilo's config validator skips.
//
// Diagnosis (2027-01-01, operator machine): `kilo config check` reported
// "Skipped invalid model configuration" for 10 provider.omniroute.models
// entries (6 cloudflare-ai/* with limit {context,input}, 4 groq/* with
// limit {context} only). The runtime keeps the remaining models, but the
// Settings UI validates the whole file and rejects EVERY save while any
// invalid entry exists ("Couldn't save settings: Config is invalid").
// Shared malformation: `limit` present without `limit.output` — the
// schema requires `output` whenever `limit` is present, while `limit`
// itself is optional (a sibling entry without `limit` passes check).
//
// Fix: delete `limit` from exactly the offending entries (models become
// usable again with unspecified limits instead of being skipped; no
// fabricated output caps are invented). Back up before writing, then
// verify deep-preservation (config identical except those deletions)
// and unchanged enabled-MCP count. Any verification failure aborts
// non-zero; rollback = copy the .bak-limitfix back.
//
// Usage:
//   node scripts/patch-kilo-omniroute-limits.js            apply
//   node scripts/patch-kilo-omniroute-limits.js --dry-run  report only
//
// Targets both known config dirs (missing ones are skipped):
//   ~/.config/kilo/kilo.jsonc   ~/.kilo/kilo.jsonc
// Close VS Code and Kilo before applying: the VS Code extension rewrites
// the config from memory and would clobber the edit.

const fs = require('fs');
const path = require('path');
const os = require('os');

const DRY_RUN = process.argv.includes('--dry-run');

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

// Offenders: omniroute entries whose limit is present but lacks `output`.
function findOffenders(cfg) {
  const models = cfg && cfg.provider && cfg.provider.omniroute && cfg.provider.omniroute.models;
  if (!models || typeof models !== 'object' || Array.isArray(models)) return [];
  return Object.keys(models).filter((id) => {
    const m = models[id];
    return m && typeof m === 'object' && m.limit && typeof m.limit === 'object'
      && !Array.isArray(m.limit) && m.limit.output == null;
  });
}

function patchFile(p) {
  if (!fs.existsSync(p)) {
    console.log('skip (absent):', p);
    return true;
  }
  const cfg = JSON.parse(stripJsonc(fs.readFileSync(p, 'utf8')));
  const before = enabledMcpCount(cfg);
  const offenders = findOffenders(cfg);
  if (DRY_RUN) {
    console.log(p, '| dry-run | offenders:', offenders.length, offenders.join(', ') || '(none)',
      '| MCP enabled:', before, '| NO WRITE');
    return true;
  }
  if (!offenders.length) {
    console.log(p, '| parse-ok | no offenders | MCP enabled:', before, '| NO WRITE');
    return true;
  }
  // Expected post-edit state: identical config minus those `limit` keys only.
  const expected = JSON.parse(JSON.stringify(cfg));
  for (const id of offenders) delete expected.provider.omniroute.models[id].limit;
  for (const id of offenders) delete cfg.provider.omniroute.models[id].limit;
  fs.copyFileSync(p, p + '.bak-limitfix');
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2) + '\n');
  const check = JSON.parse(stripJsonc(fs.readFileSync(p, 'utf8')));
  const after = enabledMcpCount(check);
  const remaining = findOffenders(check);
  const preserved = canonical(check) === canonical(expected);
  console.log(p, '| parse-ok | offenders fixed:', offenders.length, offenders.join(', '),
    '| offenders remaining:', remaining.length,
    '| MCP enabled before/after:', before, '/', after,
    '| other sections (mcp/providers/models) preserved:', preserved);
  if (after !== before || remaining.length || !preserved) {
    console.error('VERIFY FAILED:', p, '(backup at', p + '.bak-limitfix)');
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
