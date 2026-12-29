#!/usr/bin/env node
'use strict';
//
// patch-kilo-experimental.js — remove the top-level `experimental` section
// from the operator's Kilo config(s) to cut per-call prompt/schema mass
// (code_mode / batch_tool schemas), which matters on quota-capped local
// credentials. The `mcp` section is NEVER modified: we parse, delete only
// `experimental`, back up before writing, then verify the enabled-MCP
// count is unchanged and `experimental` is gone. Any verification failure
// aborts with a non-zero exit; rollback = copy the .bak-exp-removal back.
//
// Usage:
//   node scripts/patch-kilo-experimental.js            apply (backup + write + verify)
//   node scripts/patch-kilo-experimental.js --dry-run  report only, write nothing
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

function patchFile(p) {
  if (!fs.existsSync(p)) {
    console.log('skip (absent):', p);
    return true;
  }
  const cfg = JSON.parse(stripJsonc(fs.readFileSync(p, 'utf8')));
  const before = enabledMcpCount(cfg);
  const hadExp = Object.prototype.hasOwnProperty.call(cfg, 'experimental');
  if (DRY_RUN) {
    console.log(p, '| dry-run | experimental present:', hadExp, '| MCP enabled:', before, '| NO WRITE');
    return true;
  }
  // Expected post-edit state: identical config minus `experimental` only.
  const expected = JSON.parse(JSON.stringify(cfg));
  delete expected.experimental;
  delete cfg.experimental;
  fs.copyFileSync(p, p + '.bak-exp-removal');
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2) + '\n');
  const check = JSON.parse(stripJsonc(fs.readFileSync(p, 'utf8')));
  const after = enabledMcpCount(check);
  const stillThere = Object.prototype.hasOwnProperty.call(check, 'experimental');
  const preserved = canonical(check) === canonical(expected);
  console.log(p, '| parse-ok | experimental was:', hadExp, '| now present:', stillThere,
    '| MCP enabled before/after:', before, '/', after,
    '| other sections (mcp/providers/free models) preserved:', preserved);
  if (after !== before || stillThere || !preserved) {
    console.error('VERIFY FAILED:', p, '(backup at', p + '.bak-exp-removal)');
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
