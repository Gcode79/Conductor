'use strict';

// Independent benchmark acceptance suite (r49b).
//
// This suite is NOT the test file Kilo writes. It re-derives the contracted
// behaviour of the produced artifacts itself, so a passing planner.test.cjs
// cannot make the acceptance verdict pass on its own. It runs unchanged on the
// host and inside the sandbox (the fixtures folder is mounted read-only at
// C:\Conductor\fixtures).
//
// Contract under test (bound to the shared assignment hash):
//   buildPlan(tasks) -> task ids in dependency order
//   deterministic selection, input validation, error codes, input preservation
//
// Usage: node benchmark-acceptance.js --artifacts <dir> [--out <file>]
//                                     [--assignment <file>]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const CONTRACT_SYMBOL = 'buildPlan';
const ERROR_CODES = ['E_TASKS_TYPE', 'E_TASK_SHAPE', 'E_DUPLICATE_ID', 'E_UNKNOWN_DEPENDENCY', 'E_CYCLE'];

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e && e.code ? String(e.code) : `NO_CODE:${e && e.message}`; }
}

function runAcceptance({ artifactsDir, assignmentPath }) {
  const steps = [];
  const record = (id, ok, detail) => steps.push({ id, ok, detail });

  const plannerPath = path.join(artifactsDir, 'planner.cjs');
  const plannerTestPath = path.join(artifactsDir, 'planner.test.cjs');

  // A1 — the contracted artifact exists and exports the contracted symbol.
  let buildPlan = null;
  let loadError = null;
  try {
    // eslint-disable-next-line global-require, import/no-dynamic-require
    const mod = require(plannerPath);
    buildPlan = mod && mod[CONTRACT_SYMBOL];
  } catch (e) {
    loadError = e && e.message ? e.message : 'require failed';
  }
  record('A1', typeof buildPlan === 'function',
    `planner.cjs exports ${CONTRACT_SYMBOL}=${typeof buildPlan}${loadError ? ' error=' + loadError : ''}`);

  const behaviour = [
    ['A2', 'dependency ordering: chain', () => {
      const got = buildPlan([
        { id: 'c', dependsOn: ['b'] },
        { id: 'b', dependsOn: ['a'] },
        { id: 'a', dependsOn: [] }
      ]);
      return JSON.stringify(got) === JSON.stringify(['a', 'b', 'c']);
    }],
    ['A3', 'deterministic selection: ready tasks keep input order', () => {
      const got = buildPlan([{ id: 'b' }, { id: 'a' }, { id: 'c' }]);
      return JSON.stringify(got) === JSON.stringify(['b', 'a', 'c']);
    }],
    ['A4', 'deterministic selection: repeated calls agree', () => {
      const input = [{ id: 'y', dependsOn: ['x'] }, { id: 'x' }, { id: 'z' }];
      const a = JSON.stringify(buildPlan(input));
      const b = JSON.stringify(buildPlan(input));
      return a === b && a === JSON.stringify(['x', 'y', 'z']);
    }],
    ['A5', 'error code E_CYCLE on a cycle', () => codeOf(() => buildPlan([
      { id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }
    ])) === 'E_CYCLE'],
    ['A6', 'error code E_UNKNOWN_DEPENDENCY', () => codeOf(() => buildPlan([
      { id: 'a', dependsOn: ['zz'] }
    ])) === 'E_UNKNOWN_DEPENDENCY'],
    ['A7', 'error code E_DUPLICATE_ID', () => codeOf(() => buildPlan([
      { id: 'a' }, { id: 'a' }
    ])) === 'E_DUPLICATE_ID'],
    ['A8', 'error code E_TASKS_TYPE on a non-array', () => codeOf(() => buildPlan(null)) === 'E_TASKS_TYPE'],
    ['A9', 'error code E_TASK_SHAPE on a malformed task', () => codeOf(() => buildPlan([
      { id: '' }
    ])) === 'E_TASK_SHAPE'],
    ['A10', 'input preservation: input array and tasks unmutated', () => {
      const input = [
        { id: 'b', dependsOn: ['a'] },
        { id: 'a', dependsOn: [] }
      ];
      const before = JSON.stringify(input);
      const orderBefore = input.map((t) => t.id).join(',');
      buildPlan(input);
      return JSON.stringify(input) === before && input.map((t) => t.id).join(',') === orderBefore;
    }]
  ];
  for (const [id, label, fn] of behaviour) {
    let ok = false;
    let detail = '';
    if (typeof buildPlan !== 'function') {
      detail = `skipped: ${CONTRACT_SYMBOL} unavailable`;
    } else {
      try { ok = fn() === true; } catch (e) { ok = false; detail = String(e && e.message); }
    }
    record(id, ok, `${label} ok=${ok}${detail ? ' ' + detail : ''}`);
  }

  // A11 — the contracted test command passes with zero failures.
  let testOk = false;
  let testDetail = 'planner.test.cjs absent';
  if (fs.existsSync(plannerTestPath)) {
    // A nested node --test must not inherit the outer runner's context, or the
    // child reports the parent's results instead of its own.
    const childEnv = { ...process.env };
    delete childEnv.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--test', 'planner.test.cjs'], {
      cwd: artifactsDir, encoding: 'utf8', timeout: 120000, env: childEnv
    });
    const out = String(r.stdout || '') + String(r.stderr || '');
    const failZero = /(?:^|\s)fail 0(?:\s|$)/m.test(out);
    testOk = r.status === 0 && failZero;
    const m = out.match(/pass (\d+)/);
    testDetail = `node --test exit=${r.status} fail0=${failZero} pass=${m ? m[1] : '?'}`;
  }
  record('A11', testOk, testDetail);

  // A12 — the shared assignment is byte-identical to the frozen fixture, names
  // the contracted symbol and error codes, and its task hash is recorded so both
  // arms can be shown to receive the same prompt.
  let assignOk = false;
  let assignDetail = 'assignment unreadable';
  try {
    const canonical = fs.readFileSync(assignmentPath);
    const fixture = fs.readFileSync(path.join(__dirname, 'benchmark-assignment.json'));
    const parsed = JSON.parse(canonical.toString('utf8'));
    const identical = canonical.equals(fixture);
    const namesSymbol = typeof parsed.task === 'string' && parsed.task.includes(`${CONTRACT_SYMBOL}(tasks)`);
    const namesCodes = ERROR_CODES.every((c) => parsed.task.includes(c));
    assignOk = identical && namesSymbol && namesCodes;
    assignDetail = `byte-identical=${identical} symbol=${namesSymbol} codes=${namesCodes} `
      + `chars=${parsed.task.length} taskSha256=${sha256(Buffer.from(parsed.task, 'utf8'))} `
      + `fileSha256=${sha256(canonical)}`;
  } catch (e) {
    assignDetail = String(e && e.message);
  }
  record('A12', assignOk, assignDetail);

  // A13 — the artifacts are non-empty and their hashes are recorded.
  const hashes = {};
  let hashOk = true;
  for (const f of ['planner.cjs', 'planner.test.cjs']) {
    const p = path.join(artifactsDir, f);
    if (!fs.existsSync(p)) { hashOk = false; continue; }
    const buf = fs.readFileSync(p);
    if (buf.length === 0) hashOk = false;
    hashes[f] = sha256(buf);
  }
  record('A13', hashOk && Object.keys(hashes).length === 2,
    `hashes=${JSON.stringify(hashes)}`);

  const failed = steps.filter((s) => !s.ok).length;
  return {
    suite: 'benchmark-acceptance',
    contractSymbol: CONTRACT_SYMBOL,
    errorCodes: ERROR_CODES,
    artifactsDir,
    total: steps.length,
    passed: steps.length - failed,
    failed,
    verdict: failed === 0 ? 'BENCHMARK_ACCEPTANCE_PASS' : 'BENCHMARK_ACCEPTANCE_FAIL',
    hashes,
    steps
  };
}

if (require.main === module) {
  const artifactsDir = path.resolve(arg('--artifacts', '.'));
  const assignmentPath = path.resolve(arg('--assignment', path.join(__dirname, 'benchmark-assignment.json')));
  const out = arg('--out', null);
  const result = runAcceptance({ artifactsDir, assignmentPath });
  const text = JSON.stringify(result, null, 2);
  if (out) fs.writeFileSync(path.resolve(out), text, 'utf8');
  process.stdout.write(text + '\n');
  process.exit(result.failed === 0 ? 0 : 1);
}

module.exports = { runAcceptance, CONTRACT_SYMBOL, ERROR_CODES };
