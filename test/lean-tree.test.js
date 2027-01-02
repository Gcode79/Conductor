'use strict';

// Lean-tree guard (docs/HOUSEKEEPING.md H11): the 2026-12-31 consolidation
// took tracked files 8,462 -> 4,960 by deleting committed mkdtemp test
// scratch, stale checkpoint/snapshot docs, and duplicate dumps. This test
// fails if those patterns re-enter git. Exceptions are deliberate and
// named: fixtures/isolated/anchors/, test/fixtures/isolated/chain-*.md
// seeds, docs/CHECKPOINT-0.2B-r20.md (hash-pinned in
// src/harness/anonymous-qualification.js), and the baseline/freeze
// integrity anchors are NOT matched by these patterns.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

const FORBIDDEN = [
  /^fixtures\/isolated\/(authz|int|qrr|run|wsb)-/,
  /^test\/fixtures\/isolated\/kilo-.*-test-/,
  /^docs\/CHECKPOINT-0\.2B-/,
  /^evidence\/permission-probe\//,
];

describe('lean tree (HOUSEKEEPING H11)', () => {
  it('no committed test scratch, stale checkpoints, or probe junk in git', (t) => {
    const r = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
    if (r.error || r.status !== 0) { t.skip(`git ls-files unavailable: ${r.error ? r.error.message : r.stderr}`); return; }
    const files = r.stdout.split('\n').filter(Boolean);
    assert.ok(files.length > 1000, `suspiciously few tracked files (${files.length}) — wrong cwd?`);
    for (const re of FORBIDDEN) {
      const hits = files.filter((f) => re.test(f) && f !== 'docs/CHECKPOINT-0.2B-r20.md');
      assert.deepEqual(hits, [], `forbidden tracked pattern ${re}: ${hits.slice(0, 5).join(', ')}${hits.length > 5 ? ` (+${hits.length - 5} more)` : ''}`);
    }
    // Named keepers must still exist (deleting the anchors is not leanness).
    assert.ok(files.includes('docs/CHECKPOINT-0.2B-r20.md'), 'hash-pinned r20 checkpoint missing');
    assert.ok(files.some((f) => f.startsWith('fixtures/isolated/anchors/')), 'anchors seed missing');
  });
});
