'use strict';

// Kilo permission-shape acceptance check. Runs `kilo config check` against each
// candidate permission shape in an isolated home. Proves which shapes the
// runtime ACCEPTS; it does not prove enforcement (that needs a live model).

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { discoverKilo, childEnv, parseVersion, versionCompatible } = require('./kilo-transport');
const { buildWiringAssets, defaultConfigDirs } = require('../wire-kilo');

const BASE = path.resolve(__dirname, '..', '..');
const RUN = `run-${Date.now()}`;
const ISO = path.join(BASE, 'session-state', 'iso', 'kilo-config-check', RUN);
const OUT = path.join(BASE, 'evidence', 'kilo-permission-canary-20261223');

const SHAPES = {
  'v2-permissions-array': { permissions: [{ action: '*', resource: '*', effect: 'allow' }] },
  'v1-permission-map': { permission: { bash: { '*': 'allow', 'conductor-canary *': 'deny' }, read: 'allow' } },
  'v1-permission-scalar': { permission: { bash: 'deny', read: 'allow' } },
  'v1-permission-exact': { permission: { bash: { '*': 'allow', 'conductor-canary': 'deny' } } },
  'v1-permission-ask': { permission: { bash: { '*': 'allow', 'git push *': 'ask' } } },
  'v1-plus-policy': {
    permission: { bash: { '*': 'allow', 'conductor-canary *': 'deny' } },
    policies: [{ action: 'tool.use', resource: 'shell:conductor-canary *', effect: 'deny' }]
  }
};

// Wiring-inventory phase (default-provisioning enforcement): the
// Kilo-side conductor surface (agent files, skill files, SOP
// instructions) must be present AND current — byte-identical to what
// scripts/wire-kilo.js generates from this repo — in every existing
// Kilo config dir. Skills + instructions are required in every mode;
// agent files must be complete+fresh when present at all (skills-only
// wiring is a supported portable mode and reports as such). Absent or
// stale wiring previously rested on operator memory; it now fails
// Step 2 preflight closed (exit 3) with the remedy named.
function checkWiringInventory({ configDirs = defaultConfigDirs() } = {}) {
  const full = buildWiringAssets();
  const skillsOnly = buildWiringAssets({ skillsOnly: true });
  const agentAssets = new Map([...full.entries()].filter(([rel]) => rel.startsWith('agents')));
  const problems = [];
  const dirs = [];
  if (!configDirs || configDirs.length === 0) {
    problems.push('no kilo config dir found (~/.config/kilo or ~/.kilo)');
    return { ok: false, dirs, problems };
  }
  const classify = (dir, assets) => {
    const missing = [];
    const stale = [];
    for (const [rel, content] of assets) {
      const p = path.join(dir, rel);
      if (!fs.existsSync(p)) missing.push(rel);
      else if (fs.readFileSync(p, 'utf8') !== content) stale.push(rel);
    }
    return { missing, stale };
  };
  for (const dir of configDirs) {
    const sk = classify(dir, skillsOnly);
    const ag = classify(dir, agentAssets);
    let mode = 'skills-only';
    if (ag.missing.length === 0) mode = 'full';
    else if (ag.missing.length < agentAssets.size) mode = 'partial-agents';
    dirs.push({ dir, mode, checked: full.size, missingSkills: sk.missing, staleSkills: sk.stale, missingAgents: ag.missing, staleAgents: ag.stale });
    if (sk.missing.length === skillsOnly.size && ag.missing.length === agentAssets.size) {
      problems.push(`${dir}: conductor wiring absent (no skill/agent files) - run: node scripts/wire-kilo.js --apply`);
      continue;
    }
    if (sk.missing.length > 0) problems.push(`${dir}: missing ${sk.missing.length} wiring file(s), first: ${sk.missing[0]}`);
    if (sk.stale.length > 0) problems.push(`${dir}: stale wiring file(s) differ from repo generation, first: ${sk.stale[0]} - rerun: node scripts/wire-kilo.js --apply --force`);
    if (mode === 'partial-agents') problems.push(`${dir}: partial agent wiring (${agentAssets.size - ag.missing.length}/${agentAssets.size} agent files present) - rerun: node scripts/wire-kilo.js --apply`);
    if (ag.stale.length > 0) problems.push(`${dir}: stale agent file(s), first: ${ag.stale[0]} - rerun: node scripts/wire-kilo.js --apply --force`);
  }
  return { ok: problems.length === 0, dirs, problems };
}

function parseConfigDirs(argv) {
  const dirs = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config-dir' && argv[i + 1]) dirs.push(argv[++i]);
  }
  return dirs.length > 0 ? dirs : defaultConfigDirs();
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
  console.log(`kilo ${actual} (compatible: ${versionCompatible(version).ok})`);

  // Real-config phase: the operator's own kilo.jsonc must also validate
  // (limit-without-output agent entries once crashed every dispatch with
  // ConfigInvalidError; patch-kilo-omniroute-limits repaired the file,
  // and this phase keeps a recurrence from reaching dispatch).
  const real = spawnSync(found.path, ['config', 'check'], {
    cwd: BASE, env: process.env, encoding: 'utf8', timeout: 60000,
  });
  const realOut = `${real.stdout || ''}${real.stderr || ''}`.replace(/\s+/g, ' ').trim();
  if (real.status !== 0 || /not supported|invalid|error/i.test(realOut)) {
    console.log(`refusing: operator kilo config fails config check (exit=${real.status}): ${realOut.slice(0, 300)}`);
    process.exitCode = 3;
    return;
  }
  console.log('operator kilo config: ACCEPTED');

  // Wiring-inventory phase (see checkWiringInventory): the conductor
  // skill/agent surface must be present and current in every config
  // dir, or Step 2 stops here.
  const wiring = checkWiringInventory({ configDirs: parseConfigDirs(process.argv.slice(2)) });
  for (const d of wiring.dirs) {
    console.log(`wiring inventory ${d.dir}: mode=${d.mode} checked=${d.checked} missingSkills=${d.missingSkills.length} staleSkills=${d.staleSkills.length} missingAgents=${d.missingAgents.length} staleAgents=${d.staleAgents.length}`);
  }
  if (!wiring.ok) {
    console.log(`refusing: conductor wiring inventory incomplete or stale: ${wiring.problems.join('; ')}`);
    process.exitCode = 3;
    return;
  }
  console.log('conductor wiring inventory: CURRENT');

  const results = [];
  for (const [name, shape] of Object.entries(SHAPES)) {
    const home = path.join(ISO, name);
    const workspace = path.join(home, 'workspace');
    fs.mkdirSync(path.join(home, '.config', 'kilo'), { recursive: true });
    fs.mkdirSync(path.join(home, '.kilo'), { recursive: true });
    fs.mkdirSync(workspace, { recursive: true });
    const config = { $schema: 'https://app.kilo.ai/config.json', model: 'omniroute/gemini/gemini-3.1-flash-lite', ...shape };
    const text = JSON.stringify(config, null, 2);
    fs.writeFileSync(path.join(home, '.config', 'kilo', 'kilo.jsonc'), text);
    fs.writeFileSync(path.join(home, '.kilo', 'kilo.jsonc'), text);

    const r = spawnSync(found.path, ['config', 'check'], {
      cwd: workspace, env: childEnv(process.env, home), encoding: 'utf8', timeout: 60000
    });
    const out = `${r.stdout || ''}${r.stderr || ''}`.replace(/\s+/g, ' ').trim();
    const rejected = /not supported|invalid|error/i.test(out);
    results.push({ shape: name, exitCode: r.status, accepted: !rejected, output: out.slice(0, 300) });
    console.log(`${name}: ${rejected ? 'REJECTED' : 'ACCEPTED'} exit=${r.status} :: ${out.slice(0, 160)}`);
  }
  fs.writeFileSync(path.join(OUT, `${RUN}-config-check.json`), JSON.stringify({ kilo: actual, results }, null, 2));
}

if (require.main === module) main();

module.exports = { checkWiringInventory, parseConfigDirs, SHAPES };
