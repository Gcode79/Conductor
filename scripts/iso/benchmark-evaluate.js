'use strict';

// Independent benchmark evaluator (r49d).
//
// Scores ONE arm's implementation against the frozen acceptance suite and a
// 100-point quality rubric. It reads only the arm's own artifacts directory, so
// the two arms are scored by identical code with no shared state.
//
// Usage: node scripts/iso/benchmark-evaluate.js --arm <A|B> --artifacts <dir>
//        [--out <file>]

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const ACCEPTANCE = path.join(ROOT, 'sandbox/fixtures/benchmark-acceptance.js');
const ASSIGNMENT = path.join(ROOT, 'benchmark-workspace/implementation-assignment.json');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function childEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function runAcceptance(artifactsDir) {
  const r = spawnSync(process.execPath, [ACCEPTANCE, '--artifacts', artifactsDir, '--assignment', ASSIGNMENT], {
    encoding: 'utf8', timeout: 180000, env: childEnv()
  });
  let parsed = null;
  try { parsed = JSON.parse(String(r.stdout || '')); } catch { /* left null */ }
  return { exit: r.status, parsed };
}

function runTests(artifactsDir) {
  const testFile = path.join(artifactsDir, 'planner.test.cjs');
  if (!fs.existsSync(testFile)) return { present: false, exit: null, tests: 0, pass: 0, fail: 0 };
  const r = spawnSync(process.execPath, ['--test', 'planner.test.cjs'], {
    cwd: artifactsDir, encoding: 'utf8', timeout: 180000, env: childEnv()
  });
  const out = String(r.stdout || '');
  const num = (label) => {
    const m = new RegExp(`^\\u2139 ${label} (\\d+)$`, 'm').exec(out);
    return m ? Number(m[1]) : 0;
  };
  return { present: true, exit: r.status, tests: num('tests'), pass: num('pass'), fail: num('fail') };
}

function codeQuality(artifactsDir) {
  const plannerPath = path.join(artifactsDir, 'planner.cjs');
  const testPath = path.join(artifactsDir, 'planner.test.cjs');
  const checks = [];
  const add = (id, ok, detail, points) => checks.push({ id, ok, detail, points, earned: ok ? points : 0 });

  if (!fs.existsSync(plannerPath)) {
    add('Q1', false, 'planner.cjs absent', 20);
    return { checks, earned: 0, max: 20 };
  }
  const src = fs.readFileSync(plannerPath, 'utf8');
  const lines = src.split('\n').length;

  add('Q1', /module\.exports\s*=|exports\.buildPlan/.test(src), 'exports buildPlan', 4);
  const requires = [...src.matchAll(/require\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  const external = requires.filter((m) => !m.startsWith('node:') && m !== 'assert');
  add('Q2', external.length === 0, `no external dependencies (${external.join(',') || 'none'})`, 4);
  add('Q3', !/Math\.random|Date\.now|new Date\(/.test(src), 'deterministic: no clock or RNG', 4);
  add('Q4', !/\b(tasks|input)\s*\.(sort|reverse|splice|push|pop|shift|unshift)\s*\(/.test(src),
    'input not mutated in place', 4);
  add('Q5', lines <= 200, `size ${lines} lines <= 200`, 4);

  const hasTest = fs.existsSync(testPath);
  add('Q6', hasTest && /buildPlan/.test(fs.readFileSync(testPath, 'utf8')), 'test file exercises buildPlan', 4);

  const earned = checks.reduce((n, c) => n + c.earned, 0);
  return { checks, earned, max: 24 };
}

function evaluate(arm, artifactsDir) {
  const acceptance = runAcceptance(artifactsDir);
  const tests = runTests(artifactsDir);
  const quality = codeQuality(artifactsDir);

  const accSteps = acceptance.parsed && Array.isArray(acceptance.parsed.steps) ? acceptance.parsed.steps : [];
  const accPass = accSteps.filter((s) => s.ok).length;
  const accTotal = accSteps.length || 1;
  const accPoints = Math.round((accPass / accTotal) * 40);

  const testPoints = tests.present && tests.tests > 0
    ? Math.round((tests.pass / tests.tests) * 25)
    : 0;

  const qualityPoints = Math.round((quality.earned / quality.max) * 20);

  const contractChecks = [];
  const addC = (id, ok, detail, points) => contractChecks.push({ id, ok, detail, points, earned: ok ? points : 0 });
  const plannerPath = path.join(artifactsDir, 'planner.cjs');
  const testPath = path.join(artifactsDir, 'planner.test.cjs');
  addC('C1', fs.existsSync(plannerPath), 'planner.cjs present', 5);
  addC('C2', fs.existsSync(testPath), 'planner.test.cjs present', 5);
  const extra = fs.existsSync(artifactsDir)
    ? fs.readdirSync(artifactsDir).filter((f) => /\.(cjs|js|mjs)$/.test(f) && f !== 'planner.cjs' && f !== 'planner.test.cjs')
    : [];
  addC('C3', extra.length === 0, `no extra source files (${extra.join(',') || 'none'})`, 5);
  const contractPoints = contractChecks.reduce((n, c) => n + c.earned, 0);

  const total = accPoints + testPoints + qualityPoints + contractPoints;

  return {
    arm,
    artifactsDir,
    score: {
      total,
      max: 100,
      verifiedTaskSuccess: { points: accPoints, max: 40, acceptanceVerdict: acceptance.parsed ? acceptance.parsed.verdict : null, pass: accPass, total: accTotal },
      functionalTests: { points: testPoints, max: 25, ...tests },
      codeQuality: { points: qualityPoints, max: 20, checks: quality.checks },
      contractAdherence: { points: contractPoints, max: 15, checks: contractChecks }
    },
    acceptance: acceptance.parsed,
    acceptanceExit: acceptance.exit
  };
}

function main() {
  const arm = arg('--arm', null);
  const artifactsDir = arg('--artifacts', null);
  if (!arm || !artifactsDir) {
    process.stderr.write('REFUSED ARGUMENTS :: --arm and --artifacts are required\n');
    return 2;
  }
  const resolved = path.resolve(artifactsDir);
  if (!fs.existsSync(resolved)) {
    process.stderr.write(`REFUSED ARTIFACTS_ABSENT :: ${resolved}\n`);
    return 2;
  }
  const result = evaluate(arm, resolved);
  const out = arg('--out', null);
  const text = JSON.stringify(result, null, 2);
  if (out) fs.writeFileSync(path.resolve(out), text, 'utf8');
  process.stdout.write(`${text}\n`);
  return 0;
}

module.exports = { evaluate };

if (require.main === module) {
  process.exit(main());
}
