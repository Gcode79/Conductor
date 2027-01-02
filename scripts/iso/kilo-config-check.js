'use strict';

// Kilo permission-shape acceptance check. Runs `kilo config check` against each
// candidate permission shape in an isolated home. Proves which shapes the
// runtime ACCEPTS; it does not prove enforcement (that needs a live model).

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { discoverKilo, childEnv, parseVersion, versionCompatible } = require('./kilo-transport');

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

main();
