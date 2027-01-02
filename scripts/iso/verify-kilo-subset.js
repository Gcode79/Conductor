'use strict';

// Verifies the isolated Conductor Kilo profile: the curated six-skill subset is
// the only discovered catalog, the config is accepted by the verified runtime,
// and the production config is untouched. Read-only against production.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { discoverKilo, childEnv, parseVersion, versionCompatible } = require('./kilo-transport');

const BASE = path.resolve(__dirname, '..', '..');
const PROD = path.join(process.env.USERPROFILE, '.kilo', 'kilo.jsonc');
const PROFILE = path.join(BASE, 'config', 'kilo', 'conductor.kilo.jsonc');
const SUBSET = path.join(BASE, 'config', 'kilo-skills');
const OUT = path.join(BASE, 'evidence', 'kilo-ecc-subset-20261223');
const EXPECTED = [
  'agent-eval',
  'agent-harness-construction',
  'agent-introspection-debugging',
  'security-review',
  'tdd-workflow',
  'e2e-testing'
];

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function jsonBlock(text) {
  const i = text.indexOf('{');
  const j = text.lastIndexOf('}');
  return JSON.parse(text.slice(i, j + 1));
}

function main() {
  // The curated subset under config/kilo-skills was removed 2026-12-28 per
  // the operator-directed license purge (see docs/INTEGRITY-SUCCESSOR.md).
  // Fail closed with a clear message instead of a missing-directory error.
  if (!fs.existsSync(SUBSET)) {
    console.log('kilo skill subset removed 2026-12-28 per operator purge; nothing to verify');
    process.exitCode = 2;
    return;
  }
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

  const prodBefore = sha(fs.readFileSync(PROD));
  const run = `run-${Date.now()}`;
  const home = path.join(BASE, 'session-state', 'iso', 'kilo-subset', run);
  fs.mkdirSync(path.join(home, '.config', 'kilo'), { recursive: true });
  fs.mkdirSync(path.join(home, 'workspace'), { recursive: true });
  fs.copyFileSync(PROFILE, path.join(home, '.config', 'kilo', 'kilo.jsonc'));

  const env = childEnv(process.env, home);
  const cwd = path.join(home, 'workspace');
  const check = spawnSync(found.path, ['config', 'check'], { cwd, env, encoding: 'utf8', timeout: 60000 });
  const checkOut = `${check.stdout || ''}${check.stderr || ''}`.replace(/\s+/g, ' ').trim();
  const checkRejected = /not supported|invalid|unrecognized|error/i.test(checkOut);

  const cfg = spawnSync(found.path, ['debug', 'config'], { cwd, env, encoding: 'utf8', timeout: 60000 });
  const resolved = jsonBlock(`${cfg.stdout || ''}${cfg.stderr || ''}`);

  const sk = spawnSync(found.path, ['debug', 'skill'], { cwd, env, encoding: 'utf8', timeout: 60000 });
  const raw = `${sk.stdout || ''}${sk.stderr || ''}`;
  const skills = JSON.parse(raw.slice(raw.indexOf('['), raw.lastIndexOf(']') + 1));

  const builtin = skills.filter((s) => s.location === 'builtin');
  const fileBacked = skills.filter((s) => s.location !== 'builtin');
  const names = fileBacked.map((s) => s.name).sort();
  const locations = [...new Set(fileBacked.map((s) => path.dirname(s.location)))];
  const allFromSubset = locations.every((l) => path.resolve(l).toLowerCase().startsWith(path.resolve(SUBSET).toLowerCase()));
  const eccLeak = fileBacked.filter((s) => /[\\/]ECC[\\/]skills[\\/]/i.test(s.location)).map((s) => s.name);
  const catalogChars = skills.reduce((a, s) => a + Buffer.byteLength(s.description || '', 'utf8'), 0);

  const report = {
    kilo: actual,
    profile: path.relative(BASE, PROFILE),
    configCheck: { exitCode: check.status, accepted: !checkRejected, output: checkOut.slice(0, 300) },
    resolvedSkillsPaths: resolved.skills && resolved.skills.paths,
    discoveredSkillCount: skills.length,
    fileBackedCount: fileBacked.length,
    builtinSkills: builtin.map((s) => s.name),
    discoveredNames: names,
    expectedNames: [...EXPECTED].sort(),
    namesMatch: JSON.stringify(names) === JSON.stringify([...EXPECTED].sort()),
    allFromSubset,
    eccLeak,
    catalogChars,
    productionSha256Before: prodBefore,
    productionSha256After: sha(fs.readFileSync(PROD)),
    productionUntouched: prodBefore === sha(fs.readFileSync(PROD)),
    isolatedHome: path.relative(BASE, home)
  };
  report.pass = report.configCheck.accepted && report.namesMatch && allFromSubset
    && eccLeak.length === 0 && report.productionUntouched;

  fs.writeFileSync(path.join(OUT, `${run}-subset-verify.json`), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!report.pass) process.exitCode = 1;
}

main();
