'use strict';

// C-082 P1 prototype (scripts/iso/evidence-index.js): content-addressed
// index over ISOLATED fixture roots only. Covers the design's negative
// controls TN-1..TN-6 and the materialization round-trip. The real
// evidence roots refuse by default (P2 gate); generation/verification
// here never touch them.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { publishIndex, verifyIndex, materializeIndex, buildIndexDoc, blobRelPath } = require('../scripts/iso/evidence-index');
const { canonical, sha256Bytes } = require('../src/core/canonical');

const TMP = path.join(__dirname, 'fixtures', `tmp-evidence-index-${process.pid}`);
const SCRIPT = path.join(__dirname, '..', 'scripts', 'iso', 'evidence-index.js');

function writeTree(root) {
  fs.mkdirSync(path.join(root, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(root, 'a.txt'), 'alpha\n');
  fs.writeFileSync(path.join(root, 'sub', 'b.txt'), 'beta\n');
  fs.writeFileSync(path.join(root, 'sub', 'b-copy.txt'), 'beta\n'); // duplicate content -> one blob
  fs.writeFileSync(path.join(root, 'manifest-run.json'), JSON.stringify({ run: 'fixture-1' }));
}

function fixture() {
  const root = path.join(TMP, 'root');
  const store = path.join(TMP, 'store');
  writeTree(root);
  const pub = publishIndex({ root, storeDir: store, sourceCommit: 'deadbeef'.padEnd(40, '0'), runManifests: ['manifest-run.json'] });
  return { root, store, pub };
}

function tamperPublish(store, mutate) {
  // Load current doc, mutate, write canonical bytes under the NEW digest, repoint CURRENT.
  const digest = fs.readFileSync(path.join(store, 'CURRENT'), 'utf8').trim();
  const doc = JSON.parse(fs.readFileSync(path.join(store, `index-${digest}.json`), 'utf8'));
  mutate(doc);
  const bytes = Buffer.from(canonical(doc), 'utf8');
  const newDigest = sha256Bytes(bytes);
  fs.writeFileSync(path.join(store, `index-${newDigest}.json`), bytes);
  fs.writeFileSync(path.join(store, 'CURRENT'), `${newDigest}\n`);
  return newDigest;
}

describe('evidence index P1 prototype (isolated fixtures)', () => {
  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('generates deterministically and verifies clean (store-only and with root)', () => {
    const { root, store, pub } = fixture();
    assert.equal(pub.doc.entries.length, 4);
    assert.equal(Object.keys(pub.doc.blobs).length, 3, 'duplicate content shares one blob');
    const again = buildIndexDoc({ root, sourceCommit: 'deadbeef'.padEnd(40, '0'), runManifests: ['manifest-run.json'] });
    assert.equal(again.digest, pub.digest, 'same tree + bindings -> same index digest');
    assert.equal(verifyIndex({ storeDir: store }).ok, true);
    const withRoot = verifyIndex({ storeDir: store, root });
    assert.equal(withRoot.ok, true, JSON.stringify(withRoot.failures));
    assert.deepEqual(withRoot.warnings, []);
  });

  it('round-trips: materialized tree is byte-identical to the indexed root', () => {
    const { root, store } = fixture();
    const dest = path.join(TMP, 'materialized');
    const r = materializeIndex({ storeDir: store, destDir: dest });
    assert.equal(r.written, 4);
    for (const rel of ['a.txt', 'sub/b.txt', 'sub/b-copy.txt', 'manifest-run.json']) {
      assert.deepEqual(fs.readFileSync(path.join(dest, rel)), fs.readFileSync(path.join(root, rel)), rel);
    }
    assert.equal(verifyIndex({ storeDir: store, root: dest }).ok, true);
    assert.throws(() => materializeIndex({ storeDir: store, destDir: dest }), /new or empty/);
  });

  it('TN-1: a flipped blob byte is BLOB_CORRUPT', () => {
    const { root, store, pub } = fixture();
    const sha = pub.doc.entries.find((e) => e.path === 'a.txt').sha256;
    const p = path.join(store, blobRelPath(sha));
    const buf = fs.readFileSync(p);
    buf[0] ^= 0xff;
    fs.writeFileSync(p, buf);
    const v = verifyIndex({ storeDir: store, root });
    assert.equal(v.ok, false);
    assert.ok(v.failures.some((f) => f.code === 'BLOB_CORRUPT'), JSON.stringify(v.failures));
  });

  it('TN-2: a missing blob is BLOB_MISSING', () => {
    const { store, pub } = fixture();
    const sha = pub.doc.entries[0].sha256;
    fs.rmSync(path.join(store, blobRelPath(sha)));
    const v = verifyIndex({ storeDir: store });
    assert.equal(v.ok, false);
    assert.ok(v.failures.some((f) => f.code === 'BLOB_MISSING'));
  });

  it('TN-3: an entry repointed at another valid blob passes store-only checks but fails tree equivalence', () => {
    const { root, store } = fixture();
    tamperPublish(store, (doc) => {
      const a = doc.entries.find((e) => e.path === 'a.txt');
      const b = doc.entries.find((e) => e.path === 'sub/b.txt');
      // Keep blobs map internally consistent: swap hashes AND per-blob paths/bytes.
      const tmp = { sha256: a.sha256, bytes: a.bytes };
      a.sha256 = b.sha256; a.bytes = b.bytes;
      b.sha256 = tmp.sha256; b.bytes = tmp.bytes;
      const byHash = {};
      for (const e of doc.entries) (byHash[e.sha256] ||= { bytes: e.bytes, paths: [] }).paths.push(e.path);
      doc.blobs = byHash;
    });
    assert.equal(verifyIndex({ storeDir: store }).ok, true, 'store-only cannot see the lie — by design');
    const v = verifyIndex({ storeDir: store, root });
    assert.equal(v.ok, false);
    assert.ok(v.failures.some((f) => f.code === 'ENTRY_MISMATCH'), JSON.stringify(v.failures));
  });

  it('TN-4: a tampered bound run manifest is BINDING_MISMATCH', () => {
    const { root, store } = fixture();
    fs.writeFileSync(path.join(root, 'manifest-run.json'), JSON.stringify({ run: 'forged' }));
    const v = verifyIndex({ storeDir: store, root });
    assert.equal(v.ok, false);
    assert.ok(v.failures.some((f) => f.code === 'BINDING_MISMATCH'));
  });

  it('TN-5: a non-canonically serialized index is INDEX_NONCANONICAL', () => {
    const { store, pub } = fixture();
    const pretty = Buffer.from(JSON.stringify(pub.doc, null, 2), 'utf8');
    const digest = sha256Bytes(pretty);
    fs.writeFileSync(path.join(store, `index-${digest}.json`), pretty);
    fs.writeFileSync(path.join(store, 'CURRENT'), `${digest}\n`);
    const v = verifyIndex({ storeDir: store });
    assert.equal(v.ok, false);
    assert.ok(v.failures.some((f) => f.code === 'INDEX_NONCANONICAL'), JSON.stringify(v.failures));
  });

  it('TN-6: a misnamed blob (collision stub) is never trusted — rehash catches it', () => {
    const { store, pub } = fixture();
    const sha = pub.doc.entries.find((e) => e.path === 'a.txt').sha256;
    fs.writeFileSync(path.join(store, blobRelPath(sha)), 'completely different content');
    const v = verifyIndex({ storeDir: store });
    assert.equal(v.ok, false);
    assert.ok(v.failures.some((f) => f.code === 'BLOB_CORRUPT'), JSON.stringify(v.failures));
    assert.throws(() => materializeIndex({ storeDir: store, destDir: path.join(TMP, 'out') }), /BLOB_CORRUPT/);
  });

  it('refuses the real evidence root by default (P1 isolated-fixtures gate)', () => {
    const realEvidence = path.join(__dirname, '..', 'evidence');
    const r = spawnSync(process.execPath, [SCRIPT, 'generate', '--root', realEvidence, '--store', path.join(TMP, 'store')], { encoding: 'utf8' });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /isolated-fixtures only/);
  });

  it('CLI: generate -> verify exit 0; tampered store verify exit 1', () => {
    const root = path.join(TMP, 'cli-root');
    const store = path.join(TMP, 'cli-store');
    writeTree(root);
    const g = spawnSync(process.execPath, [SCRIPT, 'generate', '--root', root, '--store', store, '--manifest', 'manifest-run.json'], { encoding: 'utf8' });
    assert.equal(g.status, 0, g.stderr);
    const gs = JSON.parse(g.stdout);
    assert.match(gs.digest, /^[0-9a-f]{64}$/);
    const v = spawnSync(process.execPath, [SCRIPT, 'verify', '--store', store, '--root', root], { encoding: 'utf8' });
    assert.equal(v.status, 0, v.stdout);
    const sha = JSON.parse(fs.readFileSync(path.join(store, `index-${gs.digest}.json`), 'utf8')).entries[0].sha256;
    fs.rmSync(path.join(store, blobRelPath(sha)));
    const v2 = spawnSync(process.execPath, [SCRIPT, 'verify', '--store', store], { encoding: 'utf8' });
    assert.equal(v2.status, 1, v2.stdout);
  });

  it('--tracked-only scopes generation/verify to git-tracked files (dirty-tree scratch excluded)', (t) => {
    const gitVersion = spawnSync('git', ['--version'], { encoding: 'utf8' });
    if (gitVersion.error || gitVersion.status !== 0) { t.skip('git unavailable'); return; }
    const gitRoot = path.join(TMP, 'gitroot');
    const store = path.join(TMP, 'gitstore');
    fs.mkdirSync(path.join(gitRoot, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(gitRoot, 'a.txt'), 'alpha\n');
    fs.writeFileSync(path.join(gitRoot, 'sub', 'b.txt'), 'beta\n');
    fs.writeFileSync(path.join(gitRoot, '.gitignore'), 'ignored.txt\n');
    const git = (args) => {
      const r = spawnSync('git', args, { cwd: gitRoot, encoding: 'utf8' });
      assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
    };
    git(['init', '-q']);
    git(['add', '-A']);
    // Untracked + ignored scratch present in the fat tree must not index.
    fs.writeFileSync(path.join(gitRoot, 'untracked.txt'), 'scratch\n');
    fs.writeFileSync(path.join(gitRoot, 'ignored.txt'), 'scratch\n');
    const pub = publishIndex({ root: gitRoot, storeDir: store, trackedOnly: true });
    assert.deepEqual(pub.doc.entries.map((e) => e.path), ['.gitignore', 'a.txt', 'sub/b.txt']);
    const v = verifyIndex({ storeDir: store, root: gitRoot, trackedOnly: true });
    assert.equal(v.ok, true, JSON.stringify(v));
    assert.deepEqual(v.warnings, []);
    // CLI parity: verify --tracked-only exits 0 on the dirty tree.
    const cli = spawnSync(process.execPath, [SCRIPT, 'verify', '--store', store, '--root', gitRoot, '--tracked-only'], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stdout + cli.stderr);
  });

  it('--tracked-only fails closed outside a git worktree', () => {
    // Repo-local dir with an invalid .git file: git ls-files fails
    // (exit 128), so collection throws. (os.tmpdir() would be denied
    // by the contained battery's permission model.)
    const outside = path.join(TMP, 'nogit');
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, 'a.txt'), 'alpha\n');
    fs.writeFileSync(path.join(outside, '.git'), 'not-a-gitfile\n');
    assert.throws(() => buildIndexDoc({ root: outside, trackedOnly: true }), /--tracked-only requires a git worktree/);
  });
});
