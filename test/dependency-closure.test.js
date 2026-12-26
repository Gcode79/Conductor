'use strict';
// Dependency-closure audit controls (2026-12-25). A freeze inventory that
// matches every file it lists proves nothing about the files it omits. These
// controls pin the tracer, the bidirectional comparison and the refusal to call
// a hash-complete but incomplete inventory closed.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const closure = require('../scripts/ci/dependency-closure');

// Fixtures live under the gitignored sandbox/generated tree: the canonical suite
// runs with --permission and may only write inside the checkout.
const TMP_ROOT = path.join(__dirname, '..', 'sandbox', 'generated');
let TMP;
before(() => {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  TMP = fs.mkdtempSync(path.join(TMP_ROOT, 'test-closure-'));
});
after(() => { fs.rmSync(TMP, { recursive: true, force: true }); });

function tree(files) {
  const dir = fs.mkdtempSync(path.join(TMP, 'tree-'));
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
  return dir;
}

describe('dependency closure - reference extraction', () => {
  it('extracts a relative require', () => {
    const refs = closure.referencesOf('src/a.js', "const b = require('./b');");
    assert.deepEqual(refs.map((r) => r.target), ['src/b']);
  });

  it('extracts a repo-relative path.join require', () => {
    const refs = closure.referencesOf('scripts/iso/run.js', "require(path.join(ROOT, 'src/core/verifier.js'))");
    assert.deepEqual(refs.map((r) => r.target), ['src/core/verifier.js']);
    assert.equal(refs[0].kind, 'path-join-root');
  });

  it('extracts a multi-segment path.join', () => {
    const refs = closure.referencesOf('scripts/iso/run.js', "path.join(ROOT, 'scripts', 'iso', 'broker.js')");
    assert.deepEqual(refs.map((r) => r.target), ['scripts/iso/broker.js']);
  });

  it('extracts a dirname-relative path.join', () => {
    const refs = closure.referencesOf('scripts/iso/probe.js', "require(path.join(__dirname, 'verifier.js'))");
    assert.deepEqual(refs.map((r) => r.target), ['scripts/iso/verifier.js']);
    assert.equal(refs[0].kind, 'path-join-dirname');
  });

  it('extracts a PowerShell script reference', () => {
    const refs = closure.referencesOf('scripts/iso/probe.ps1', '& "$PSScriptRoot\\helper.ps1"');
    assert.deepEqual(refs.map((r) => r.target), ['scripts/iso/helper.ps1']);
    assert.equal(refs[0].kind, 'powershell');
  });

  it('reports a dynamic path.join as unresolved instead of guessing', () => {
    const refs = closure.referencesOf('scripts/iso/run.js', 'path.join(ROOT, `run-${id}`)');
    assert.equal(refs.length, 1);
    assert.equal(refs[0].target, null);
    assert.equal(refs[0].kind, 'path-join-dynamic');
  });
});

describe('dependency closure - traversal', () => {
  const FILES = {
    'scripts/iso/run.js': [
      "const a = require(path.join(ROOT, 'src/core/verifier.js'));",
      "const b = require('./helper');",
      "spawn(process.execPath, [path.join(ROOT, 'scripts/iso/broker.js')]);"
    ].join('\n'),
    'scripts/iso/helper.js': "module.exports = require('../../src/harness/transport-isolation.js');",
    'scripts/iso/broker.js': "require(path.join(ROOT, 'src/harness/kilo-provider-transport.js'));",
    'src/core/verifier.js': 'module.exports = {};',
    'src/harness/transport-isolation.js': 'module.exports = {};',
    'src/harness/kilo-provider-transport.js': 'module.exports = {};'
  };

  it('walks the full closure from the entry point', () => {
    const dir = tree(FILES);
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    assert.deepEqual([...c.files.keys()].sort(), [
      'scripts/iso/broker.js',
      'scripts/iso/helper.js',
      'scripts/iso/run.js',
      'src/core/verifier.js',
      'src/harness/kilo-provider-transport.js',
      'src/harness/transport-isolation.js'
    ]);
    assert.deepEqual(c.unresolved, []);
    assert.deepEqual(c.missing, []);
  });

  it('records the referencing file for each dependency', () => {
    const dir = tree(FILES);
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    assert.deepEqual([...c.files.get('src/core/verifier.js').via], ['scripts/iso/run.js']);
    assert.deepEqual([...c.files.get('src/harness/transport-isolation.js').via], ['scripts/iso/helper.js']);
  });

  it('hashes every discovered file from its bytes', () => {
    const dir = tree(FILES);
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    const expected = closure.sha256(Buffer.from(FILES['src/core/verifier.js']));
    assert.equal(c.files.get('src/core/verifier.js').sha256, expected);
  });

  it('records a missing entry point instead of inventing it', () => {
    const dir = tree(FILES);
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/absent.js'] });
    assert.equal(c.files.size, 0);
    assert.deepEqual(c.missing.map((m) => m.rel), ['scripts/iso/absent.js']);
  });

  it('refuses a reference that escapes the checkout', () => {
    const dir = tree({ 'scripts/iso/run.js': "require('../../../outside.js');" });
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    assert.ok(c.unresolved.some((u) => u.kind === 'escapes-checkout'));
  });

  it('reports an unresolvable reference rather than dropping it', () => {
    const dir = tree({ 'scripts/iso/run.js': "require(path.join(ROOT, 'src/absent.js'));" });
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    assert.ok(c.unresolved.some((u) => u.kind === 'unresolved' && u.target === 'src/absent.js'));
  });

  it('resolves an extensionless require to a .js file', () => {
    const dir = tree({
      'scripts/iso/run.js': "require('./helper');",
      'scripts/iso/helper.js': 'module.exports = 1;'
    });
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    assert.ok(c.files.has('scripts/iso/helper.js'));
  });
});

describe('dependency closure - inventory comparison', () => {
  const FILES = {
    'scripts/iso/run.js': "require(path.join(ROOT, 'src/core/verifier.js'));",
    'src/core/verifier.js': 'module.exports = {};'
  };

  it('reports an omitted dependency even when every listed file matches', () => {
    const dir = tree(FILES);
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    const cmp = closure.compareToInventory({ closure: c, inventoryPaths: ['scripts/iso/run.js'] });
    assert.deepEqual(cmp.omitted, ['src/core/verifier.js']);
    assert.equal(cmp.closed, false);
  });

  it('reports an unexplained inventory entry', () => {
    const dir = tree(FILES);
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    const cmp = closure.compareToInventory({
      closure: c,
      inventoryPaths: ['scripts/iso/run.js', 'src/core/verifier.js', 'src/core/unused.js']
    });
    assert.deepEqual(cmp.unexplained, ['src/core/unused.js']);
    assert.equal(cmp.closed, false);
  });

  it('reports closed only when both directions agree', () => {
    const dir = tree(FILES);
    const c = closure.traceClosure({ root: dir, entries: ['scripts/iso/run.js'] });
    const cmp = closure.compareToInventory({
      closure: c,
      inventoryPaths: ['scripts/iso/run.js', 'src/core/verifier.js']
    });
    assert.equal(cmp.closed, true);
    assert.deepEqual(cmp.omitted, []);
    assert.deepEqual(cmp.unexplained, []);
  });
});

describe('dependency closure - dependency types', () => {
  it('classifies by location', () => {
    assert.equal(closure.dependencyType('src/core/verifier.js'), 'runtime');
    assert.equal(closure.dependencyType('scripts/ci/cli.js'), 'verification');
    assert.equal(closure.dependencyType('test/x.test.js'), 'test-only');
    assert.equal(closure.dependencyType('sandbox/fixtures/x.js'), 'fixture');
    assert.equal(closure.dependencyType('evidence/x.json'), 'config');
    assert.equal(closure.dependencyType('package.json'), 'build');
  });
});
