'use strict';
// Benchmark root discovery (2026-12-25). The CLI looked for
// `sandbox/session-a/results`, which does not exist; the Session A runner writes
// to `sandbox/results/session-a`. These controls pin the corrected discovery,
// the nesting rule and the refusal paths. Every fixture is a disposable temp
// directory: no real results root is read or written.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const roots = require('../scripts/ci/benchmark-roots');

// Fixtures live under the gitignored sandbox/generated tree: the canonical suite
// runs with --permission and may only write inside the checkout.
const TMP_ROOT = path.join(__dirname, '..', 'sandbox', 'generated');
let TMP;
const mk = (...p) => path.join(TMP, ...p);
const mkdir = (...p) => fs.mkdirSync(mk(...p), { recursive: true });

before(() => {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  TMP = fs.mkdtempSync(path.join(TMP_ROOT, 'test-roots-'));
});
after(() => {
  fs.rmSync(TMP, { recursive: true, force: true });
});

// A checkout-shaped fixture: sandbox/results with two Session B runs and a
// nested sandbox/results/session-a with two Session A runs.
function checkout() {
  const dir = fs.mkdtempSync(path.join(TMP, 'checkout-'));
  fs.mkdirSync(path.join(dir, 'sandbox', 'results', 'session-a'), { recursive: true });
  for (const n of ['run-b1', 'run-b2']) fs.mkdirSync(path.join(dir, 'sandbox', 'results', n));
  for (const n of ['run-a1', 'run-a2']) fs.mkdirSync(path.join(dir, 'sandbox', 'results', 'session-a', n));
  return dir;
}

describe('benchmark roots - declared inventory', () => {
  it('declares the two real roots with their arms', () => {
    const declared = roots.DECLARED_ROOTS;
    assert.equal(declared.length, 2);
    assert.deepEqual(declared.map((r) => r.rel), ['sandbox/results', 'sandbox/results/session-a']);
    assert.deepEqual(declared.map((r) => r.arm), ['B', 'A']);
  });

  it('does not declare the non-existent sandbox/session-a/results', () => {
    assert.equal(roots.DECLARED_ROOTS.some((r) => r.rel === 'sandbox/session-a/results'), false);
  });

  it('the CLI no longer hard-codes the wrong Session A path', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'ci', 'cli.js'), 'utf8');
    assert.equal(source.includes('sandbox/session-a/results'), false);
    assert.ok(source.includes("require('./benchmark-roots')"));
  });
});

describe('benchmark roots - resolution', () => {
  it('resolves both roots against the checkout, not the process cwd', () => {
    const dir = checkout();
    const r = roots.resolveRoots({ root: dir });
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.deepEqual(r.roots.map((x) => x.status), ['PRESENT', 'PRESENT']);
    assert.equal(r.roots[0].path, path.join(dir, 'sandbox', 'results'));
    assert.equal(r.roots[1].path, path.join(dir, 'sandbox', 'results', 'session-a'));
  });

  it('reports a missing root explicitly instead of falling back', () => {
    const dir = fs.mkdtempSync(path.join(TMP, 'empty-'));
    fs.mkdirSync(path.join(dir, 'sandbox', 'results'), { recursive: true });
    const r = roots.resolveRoots({ root: dir });
    assert.equal(r.ok, true, r.errors.join('; '));
    const a = r.roots.find((x) => x.id === 'session-a');
    assert.equal(a.status, 'MISSING');
    assert.equal(a.reason, 'ROOT_ABSENT');
  });

  it('reports every root missing when the checkout has no results at all', () => {
    const dir = fs.mkdtempSync(path.join(TMP, 'bare-'));
    const r = roots.resolveRoots({ root: dir });
    assert.equal(r.ok, true);
    assert.deepEqual(r.roots.map((x) => x.status), ['MISSING', 'MISSING']);
    assert.equal(r.present, 0);
  });

  it('marks the nested root and never treats nesting as an error', () => {
    const dir = checkout();
    const r = roots.resolveRoots({ root: dir });
    const a = r.roots.find((x) => x.id === 'session-a');
    assert.equal(a.nested, true);
    assert.equal(a.nestedIn, 'session-b');
    assert.equal(r.roots.find((x) => x.id === 'session-b').nested, false);
  });

  it('refuses a declared root that is not a bounded relative path', () => {
    const dir = checkout();
    for (const rel of ['../escape', 'C:/abs', '/abs', 'a\\b', 'a//b', '']) {
      const r = roots.resolveRoots({
        root: dir,
        declared: [{ id: 'x', arm: 'A', rel }]
      });
      assert.equal(r.ok, false, `rel ${JSON.stringify(rel)}`);
      assert.ok(r.errors.some((e) => /ROOT_NOT_RELATIVE/.test(e)), `rel ${JSON.stringify(rel)}`);
    }
  });

  it('refuses a declared root that resolves outside the checkout', () => {
    const dir = checkout();
    const r = roots.resolveRoots({
      root: dir,
      declared: [{ id: 'x', arm: 'A', rel: 'sandbox/results' }],
      realpath: (p) => (p.endsWith('results') ? path.join(TMP, 'elsewhere') : p)
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /ROOT_ESCAPES_CHECKOUT/.test(e)));
  });

  it('refuses two declared roots that resolve to the same directory', () => {
    const dir = checkout();
    const r = roots.resolveRoots({
      root: dir,
      declared: [
        { id: 'one', arm: 'B', rel: 'sandbox/results' },
        { id: 'two', arm: 'A', rel: 'sandbox/results' }
      ]
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /ROOT_AMBIGUOUS/.test(e)));
  });

  it('reports an unreadable root rather than throwing', () => {
    const dir = checkout();
    const r = roots.resolveRoots({
      root: dir,
      readdir: () => { throw new Error('EACCES'); }
    });
    assert.equal(r.ok, true);
    assert.deepEqual(r.roots.map((x) => x.status), ['UNREADABLE', 'UNREADABLE']);
  });
});

describe('benchmark roots - enumeration', () => {
  it('discovers both roots and associates each run with its arm', () => {
    const dir = checkout();
    const e = roots.enumerateRuns({ root: dir });
    assert.equal(e.ok, true, e.errors.join('; '));
    assert.equal(e.runs.length, 4);
    const byId = new Map(e.runs.map((r) => [r.runId, r]));
    assert.equal(byId.get('run-b1').arm, 'B');
    assert.equal(byId.get('run-b1').rootId, 'session-b');
    assert.equal(byId.get('run-a1').arm, 'A');
    assert.equal(byId.get('run-a1').rootId, 'session-a');
  });

  it('does not double count a run reachable from a nested root', () => {
    const dir = checkout();
    const record = JSON.stringify({ runId: 'run-a1', verdict: 'X' });
    fs.mkdirSync(path.join(dir, 'sandbox', 'results', 'run-a1'));
    fs.writeFileSync(path.join(dir, 'sandbox', 'results', 'run-a1', 'benchmark-execution.json'), record);
    fs.writeFileSync(path.join(dir, 'sandbox', 'results', 'session-a', 'run-a1', 'benchmark-execution.json'), record);
    const e = roots.enumerateRuns({ root: dir });
    assert.equal(e.ok, true, e.errors.join('; '));
    assert.equal(e.runs.filter((r) => r.runId === 'run-a1').length, 1);
    assert.equal(e.duplicates.length, 1);
    assert.equal(e.duplicates[0].runId, 'run-a1');
    assert.equal(e.duplicates[0].firstRootId, 'session-b');
    assert.equal(e.duplicates[0].rootId, 'session-a');
    assert.equal(e.duplicates[0].identical, true);
    assert.deepEqual(e.conflicts, []);
  });

  it('refuses a duplicate run whose two copies disagree', () => {
    const dir = checkout();
    fs.mkdirSync(path.join(dir, 'sandbox', 'results', 'run-a1'));
    fs.writeFileSync(path.join(dir, 'sandbox', 'results', 'run-a1', 'benchmark-execution.json'), '{"verdict":"PASS"}');
    fs.writeFileSync(path.join(dir, 'sandbox', 'results', 'session-a', 'run-a1', 'benchmark-execution.json'), '{"verdict":"FAIL"}');
    const e = roots.enumerateRuns({ root: dir });
    assert.equal(e.ok, false);
    assert.equal(e.conflicts.length, 1);
    assert.ok(e.errors.some((x) => /ROOT_DUPLICATE_CONFLICT/.test(x)));
  });

  it('refuses a duplicate run when one copy has no execution record', () => {
    const dir = checkout();
    fs.mkdirSync(path.join(dir, 'sandbox', 'results', 'run-a1'));
    fs.writeFileSync(path.join(dir, 'sandbox', 'results', 'session-a', 'run-a1', 'benchmark-execution.json'), '{}');
    const e = roots.enumerateRuns({ root: dir });
    assert.equal(e.ok, false);
    assert.ok(e.errors.some((x) => /ROOT_DUPLICATE_CONFLICT/.test(x)));
  });

  it('refuses a run directory that resolves outside the checkout', () => {
    const dir = checkout();
    const r = roots.enumerateRuns({
      root: dir,
      realpath: (p) => (p.endsWith('run-b1') ? path.join(TMP, 'elsewhere', 'run-b1') : p)
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /RUN_ESCAPES_CHECKOUT/.test(e)));
    assert.equal(r.runs.some((x) => x.runId === 'run-b1'), false);
  });

  it('fails closed when the checkout root cannot be resolved', () => {
    const dir = checkout();
    const r = roots.resolveRoots({ root: dir, realpath: () => { throw new Error('EACCES'); } });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /ROOT_UNRESOLVABLE/.test(e)));
  });

  it('ignores entries that are not run directories', () => {
    const dir = checkout();
    fs.writeFileSync(path.join(dir, 'sandbox', 'results', 'run-file'), 'x');
    fs.mkdirSync(path.join(dir, 'sandbox', 'results', 'not-a-run'));
    const e = roots.enumerateRuns({ root: dir });
    assert.deepEqual(e.runs.map((r) => r.runId).sort(), ['run-a1', 'run-a2', 'run-b1', 'run-b2']);
  });

  it('reports no runs when both roots are absent', () => {
    const dir = fs.mkdtempSync(path.join(TMP, 'none-'));
    const e = roots.enumerateRuns({ root: dir });
    assert.equal(e.ok, true);
    assert.deepEqual(e.runs, []);
    assert.equal(e.present, 0);
  });

  it('refuses enumeration when a root is ambiguous', () => {
    const dir = checkout();
    const e = roots.enumerateRuns({
      root: dir,
      declared: [
        { id: 'one', arm: 'B', rel: 'sandbox/results' },
        { id: 'two', arm: 'A', rel: 'sandbox/results' }
      ]
    });
    assert.equal(e.ok, false);
    assert.deepEqual(e.runs, []);
  });
});
