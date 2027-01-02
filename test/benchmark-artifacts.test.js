'use strict';

// F-03/H6 artifact store: benchmark trial outputs moved out of git to
// the gitignored artifacts/ store, bytes pinned by the tracked
// manifest baseline/freeze/benchmark-runs-artifact-manifest.json.
// Resolver defaults/overrides, manifest build+verify round-trip on a
// fixture store, and the successor-manifest parameterization (dated
// successors land as new files; the frozen r10 attestation is never
// overwritten). Scratch lives under session-state/iso (gitignored).

process.env.CONDUCTOR_TEST_MODE = process.env.CONDUCTOR_TEST_MODE || '1';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const {
  ROOT,
  artifactStoreRoot,
  benchmarkRunsDir,
  buildArtifactManifest,
  verifyArtifactManifest,
  normalizeStore
} = require('../scripts/iso/benchmark-artifacts');

const SCRATCH = path.join(__dirname, '..', 'session-state', 'iso', 'artifact-test');
const STORE = path.join(SCRATCH, 'store');
const RUNS = path.join(STORE, 'benchmark-runs');
const MANIFEST = path.join(SCRATCH, 'manifest.json');
const SUCC_OUT = path.join(SCRATCH, 'successor-out');

function seedStore() {
  fs.mkdirSync(path.join(RUNS, 'trial-1', 'workspace'), { recursive: true });
  fs.writeFileSync(path.join(RUNS, 'trial-1', 'result.json'), '{"outcome":"accepted"}\n');
  fs.writeFileSync(path.join(RUNS, 'trial-1', 'dispatch-1.jsonl'), '{"type":"step"}\n');
  fs.writeFileSync(path.join(RUNS, 'trial-1', 'workspace', 'index.js'), 'module.exports = 1;\n');
}

describe('artifact store resolution', () => {
  it('defaults under <repo>/artifacts; env overrides compose', () => {
    assert.equal(artifactStoreRoot({}), path.join(ROOT, 'artifacts'));
    assert.equal(benchmarkRunsDir({}), path.join(ROOT, 'artifacts', 'benchmark-runs'));
    assert.equal(
      benchmarkRunsDir({ CONDUCTOR_ARTIFACT_STORE: '/alt/store' }),
      path.join(path.resolve('/alt/store'), 'benchmark-runs')
    );
    assert.equal(
      benchmarkRunsDir({ CONDUCTOR_ARTIFACT_STORE: '/alt/store', CONDUCTOR_BENCHMARK_RUNS_DIR: '/elsewhere/runs' }),
      path.resolve('/elsewhere/runs')
    );
  });
});

describe('artifact manifest build + verify', () => {
  beforeEach(() => {
    fs.rmSync(SCRATCH, { recursive: true, force: true });
    seedStore();
  });
  afterEach(() => fs.rmSync(SCRATCH, { recursive: true, force: true }));

  it('round-trips: built manifest verifies clean against the store', () => {
    const manifest = buildArtifactManifest({ dir: RUNS });
    assert.equal(manifest.fileCount, 3);
    assert.deepEqual(
      manifest.entries.map((e) => e[0]),
      [
        'benchmark-runs/trial-1/dispatch-1.jsonl',
        'benchmark-runs/trial-1/result.json',
        'benchmark-runs/trial-1/workspace/index.js'
      ]
    );
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
    const r = verifyArtifactManifest({ manifestPath: MANIFEST, storeRoot: STORE });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.checked, 3);
  });

  it('reports tampered bytes and missing files; extra new trials do not fail', () => {
    const manifest = buildArtifactManifest({ dir: RUNS });
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
    fs.mkdirSync(path.join(RUNS, 'trial-2'), { recursive: true });
    fs.writeFileSync(path.join(RUNS, 'trial-2', 'result.json'), '{"outcome":"accepted"}\n');
    let r = verifyArtifactManifest({ manifestPath: MANIFEST, storeRoot: STORE });
    assert.equal(r.ok, true, 'post-migration trials are outside the manifest census');

    fs.appendFileSync(path.join(RUNS, 'trial-1', 'result.json'), 'x');
    fs.rmSync(path.join(RUNS, 'trial-1', 'workspace', 'index.js'));
    r = verifyArtifactManifest({ manifestPath: MANIFEST, storeRoot: STORE });
    assert.equal(r.ok, false);
    assert.deepEqual(r.mismatched, ['benchmark-runs/trial-1/result.json']);
    assert.deepEqual(r.missing, ['benchmark-runs/trial-1/workspace/index.js']);
  });

  it('missing manifest is a clean failure, not a throw', () => {
    const r = verifyArtifactManifest({ manifestPath: path.join(SCRATCH, 'absent.json'), storeRoot: STORE });
    assert.equal(r.ok, false);
    assert.match(r.error, /manifest unreadable/);
  });
});

describe('normalizeStore (CRLF worktree repair)', () => {
  beforeEach(() => {
    fs.rmSync(SCRATCH, { recursive: true, force: true });
    fs.mkdirSync(path.join(RUNS, 'trial-1'), { recursive: true });
  });
  afterEach(() => fs.rmSync(SCRATCH, { recursive: true, force: true }));

  it('rewrites CRLF to LF, skips binary-looking files, and is idempotent', () => {
    const textFile = path.join(RUNS, 'trial-1', 'result.json');
    fs.writeFileSync(textFile, '{\r\n  "ok": true\r\n}\r\n');
    const binFile = path.join(RUNS, 'trial-1', 'blob.bin');
    const binBytes = Buffer.from([0x41, 0x00, 0x0d, 0x0a, 0x42]);
    fs.writeFileSync(binFile, binBytes);
    const lfFile = path.join(RUNS, 'trial-1', 'already.txt');
    fs.writeFileSync(lfFile, 'plain\nlf\n');

    const first = normalizeStore({ dir: RUNS });
    assert.equal(first.converted, 1);
    assert.equal(first.alreadyLf, 1);
    assert.equal(first.skippedBinary, 1);
    assert.equal(fs.readFileSync(textFile, 'utf8'), '{\n  "ok": true\n}\n');
    assert.deepEqual(fs.readFileSync(binFile), binBytes, 'binary bytes untouched');

    const second = normalizeStore({ dir: RUNS });
    assert.equal(second.converted, 0, 'idempotent: nothing left to convert');
  });
});

describe('successor manifest parameterization', () => {
  beforeEach(() => fs.rmSync(SCRATCH, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(SCRATCH, { recursive: true, force: true }));

  const sha256File = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

  it('writes prefixed outputs to the override dir and never touches the r10 attestation', () => {
    const r10 = path.join(ROOT, 'baseline', 'freeze', 'r10-successor-immutable.sha256');
    const before = sha256File(r10);
    const script = path.join(ROOT, 'scripts', 'iso', 'build-successor-manifest.js');
    const run = spawnSync(process.execPath, [script], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 120000,
      env: {
        ...process.env,
        CONDUCTOR_SUCCESSOR_OUT: SUCC_OUT,
        CONDUCTOR_SUCCESSOR_PREFIX: 'test-successor-'
      }
    });
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
    const imm = fs.readFileSync(path.join(SUCC_OUT, 'test-successor-immutable.sha256'), 'utf8');
    assert.ok(imm.includes('  src/core/domain-descriptors.json'), 'current-tree files are attested');
    assert.ok(!imm.includes('evidence/benchmark-runs/'), 'migrated tranche is not in the tree manifest');
    assert.ok(!imm.includes('artifacts/'), 'artifact store is skipped by the walk');
    assert.equal(sha256File(r10), before, 'frozen r10 manifest untouched');
  });
});
