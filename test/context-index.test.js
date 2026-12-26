'use strict';

// Local context index (Priority 2). Zero cost, zero dependency, no network.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ci = require(path.join(ROOT, 'src/harness/context-index.js'));

const FILES = [
  'src/harness/engineering-run.js',
  'src/harness/design-quality.js',
  'src/harness/backend-quality.js',
  'src/harness/observation-provenance.js',
  'src/core/runtime.js'
];

function index() {
  return ci.buildIndex({ root: ROOT, files: FILES });
}

test('context: an index is built over an explicit file list', () => {
  const idx = index();
  assert.equal(idx.ok, true, idx.code);
  assert.equal(idx.entries.length, FILES.length);
  assert.ok(idx.entries.every((e) => e.bytes > 0));
});

test('context: an invalid input is refused', () => {
  assert.equal(ci.buildIndex({}).ok, false);
  assert.equal(ci.buildIndex({ root: ROOT }).code, 'INDEX_INPUT_INVALID');
});

test('context: symbols are extracted from source', () => {
  const idx = index();
  const run = idx.entries.find((e) => e.rel.endsWith('engineering-run.js'));
  assert.ok(run.symbols.includes('runEngineering'));
});

test('context: retrieval ranks the file that matches the query first', () => {
  const sel = ci.selectContext({ index: index(), query: 'design quality contrast typography' });
  assert.equal(sel.ok, true);
  assert.equal(sel.selected[0], 'src/harness/design-quality.js');
});

test('context: a symbol query outranks a token-only match', () => {
  const sel = ci.selectContext({ index: index(), query: 'runEngineering' });
  assert.equal(sel.selected[0], 'src/harness/engineering-run.js');
});

test('context: the byte budget is respected', () => {
  const sel = ci.selectContext({ index: index(), query: 'quality', budgetBytes: 4000 });
  assert.equal(sel.ok, true);
  assert.ok(sel.usedBytes <= 4000, `used ${sel.usedBytes}`);
});

test('context: mandatory files survive the budget', () => {
  const sel = ci.selectContext({
    index: index(),
    query: 'quality',
    budgetBytes: 1,
    mandatory: ['src/core/runtime.js']
  });
  assert.ok(sel.selected.includes('src/core/runtime.js'));
});

test('context: unrelated files are dropped, not silently included', () => {
  const sel = ci.selectContext({ index: index(), query: 'typography contrast' });
  assert.ok(sel.dropped.length > 0);
});

test('context: a diff refresh names only changed files', () => {
  const r = ci.refreshFromDiff({ index: index(), changedFiles: ['src/harness/design-quality.js'] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.stale, ['src/harness/design-quality.js']);
});

test('context: a checkpoint round-trips', () => {
  const cp = ci.createCheckpoint({
    runId: 'r1',
    phase: 'delivery',
    decisions: [{ id: 'D1', choice: 'layered' }],
    openRequirements: ['RQ-2'],
    findings: [{ id: 'F1', severity: 'high', resolved: false }]
  });
  const restored = ci.restoreCheckpoint(JSON.stringify(cp));
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.state.openRequirements, ['RQ-2']);
});

test('context: a corrupted checkpoint is refused', () => {
  assert.equal(ci.restoreCheckpoint('{').ok, false);
  assert.equal(ci.restoreCheckpoint('{"schemaVersion":9}').code, 'CHECKPOINT_INVALID');
});

test('context: compression preserves unresolved requirements and findings', () => {
  const cp = ci.createCheckpoint({
    runId: 'r1',
    phase: 'remediation',
    decisions: [{ id: 'D1', choice: 'a' }, { id: 'D2', choice: 'b' }, { id: 'D3', choice: 'c' }],
    openRequirements: ['RQ-4'],
    findings: [{ id: 'F1', severity: 'high', resolved: false }, { id: 'F2', severity: 'low', resolved: true }]
  });
  const c = ci.compress({ checkpoint: cp, budgetItems: 1 });
  assert.equal(c.ok, true);
  assert.equal(c.kept.length, 1);
  assert.deepEqual(c.preserved.openRequirements, ['RQ-4']);
  assert.deepEqual(c.preserved.unresolvedFindings, ['F1']);
  assert.ok(c.preserved.mandatory.includes('SECURITY'));
});

test('context: compression never drops a mandatory boundary', () => {
  const cp = ci.createCheckpoint({ runId: 'r1', phase: 'delivery', decisions: [] });
  const c = ci.compress({ checkpoint: cp, budgetItems: 0 });
  assert.ok(c.preserved.mandatory.length === 3);
});

test('context: selection is deterministic across repeated runs', () => {
  const a = JSON.stringify(ci.selectContext({ index: index(), query: 'quality gates' }));
  const b = JSON.stringify(ci.selectContext({ index: index(), query: 'quality gates' }));
  assert.equal(a, b);
});

test('context: no network or embedding dependency is required', () => {
  const src = require('node:fs').readFileSync(path.join(ROOT, 'src/harness/context-index.js'), 'utf8');
  const code = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/require\(['"](https?|node:http|node:https|node:net)['"]\)/.test(code), false);
  assert.equal(/\bfetch\s*\(/.test(code), false);
  assert.equal(/require\(['"][^'"]*(openai|embedding|vector)/i.test(code), false);
});
