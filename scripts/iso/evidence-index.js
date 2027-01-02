'use strict';

// C-082 P1 prototype: content-addressed evidence index over an isolated
// fixture root (design: docs/EVIDENCE-INDEX-DESIGN.md). Additive overlay
// only — generation reads a tree, publication writes a NEW store dir
// (blobs/<aa>/<sha256>, index-<digest>.json, CURRENT pointer last).
// Nothing in evidence/ or fixtures/ is ever written by this prototype:
// generate/verify/materialize refuse the real repo roots unless
// --allow-real-root is passed explicitly (the P2 gate decision).
//
//   node scripts/iso/evidence-index.js generate    --root <dir> --store <dir> [--commit <sha>] [--tree <sha>] [--manifest <relpath>]... [--tracked-only]
//   node scripts/iso/evidence-index.js verify      --store <dir> [--root <dir>] [--tracked-only]
// --tracked-only scopes the scan to git-tracked files under root (git
// ls-files, cwd-relative to root): untracked/ignored scratch in a dirty
// worktree can never enter a published index, so generation is
// reproducible from any checkout and CI tree-equivalence is exact.
// Fails closed outside a git worktree.
//   node scripts/iso/evidence-index.js materialize --store <dir> --dest <empty-or-new-dir>

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { canonical, sha256Bytes } = require('../../src/core/canonical');

const SCHEMA = 'conductor-evidence-index/1';
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const REAL_ROOTS = [
  path.resolve(REPO_ROOT, 'evidence'),
  path.resolve(REPO_ROOT, 'fixtures')
];

function assertNotRealRoot(root, allowRealRoot) {
  const resolved = path.resolve(root);
  if (!allowRealRoot && REAL_ROOTS.some((r) => resolved === r || resolved.startsWith(r + path.sep))) {
    throw new Error(`evidence-index: refusing real evidence root ${resolved} (C-082 P1 is isolated-fixtures only; real roots are the gated P2 step)`);
  }
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function isUnder(child, parent) {
  const rel = path.relative(parent, child);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// Walk a root into sorted entries [{path, sha256, bytes}] with posix
// relative paths. Store dir (when nested under root) and .git are
// excluded; symlinks fail closed (the index binds regular-file bytes).
// Tracked relpaths (posix, relative to root) via git ls-files run in
// root (output is cwd-relative). Fails closed: any git error throws.
function collectTrackedPaths(root) {
  const resolvedRoot = path.resolve(root);
  const r = spawnSync('git', ['-C', resolvedRoot, 'ls-files'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) {
    throw new Error(`evidence-index: --tracked-only requires a git worktree at ${resolvedRoot} (${r.error ? r.error.message : (r.stderr || '').trim()})`);
  }
  return new Set(r.stdout.split('\n').filter(Boolean).map((p) => p.split(path.sep).join('/')));
}

function scanTree(root, { excludeDir = null, onlyPaths = null } = {}) {
  const resolvedRoot = path.resolve(root);
  const entries = [];
  const walk = (dir) => {
    for (const dent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, dent.name);
      if (dent.isSymbolicLink()) {
        throw new Error(`evidence-index: symlink refused in indexed tree: ${full}`);
      }
      if (dent.isDirectory()) {
        if (dent.name === '.git') continue;
        if (excludeDir && path.resolve(full) === path.resolve(excludeDir)) continue;
        walk(full);
      } else if (dent.isFile()) {
        const rel = toPosix(path.relative(resolvedRoot, full));
        if (onlyPaths && !onlyPaths.has(rel)) continue;
        const bytes = fs.readFileSync(full);
        entries.push({
          path: rel,
          sha256: sha256Bytes(bytes),
          bytes: bytes.length
        });
      }
    }
  };
  walk(resolvedRoot);
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return entries;
}

function buildIndexDoc({ root, sourceCommit = null, sourceTree = null, runManifests = [], excludeDir = null, trackedOnly = false }) {
  const entries = scanTree(root, { excludeDir, onlyPaths: trackedOnly ? collectTrackedPaths(root) : null });
  const blobs = {};
  for (const e of entries) {
    const b = blobs[e.sha256] || (blobs[e.sha256] = { bytes: e.bytes, paths: [] });
    b.paths.push(e.path);
  }
  const bindings = {
    runManifests: runManifests.map((rel) => {
      const full = path.join(path.resolve(root), rel);
      if (!fs.existsSync(full)) throw new Error(`evidence-index: bound run manifest missing under root: ${rel}`);
      return { path: toPosix(rel), sha256: sha256Bytes(fs.readFileSync(full)) };
    })
  };
  const doc = { schema: SCHEMA, sourceCommit, sourceTree, bindings, entries, blobs };
  const indexBytes = Buffer.from(canonical(doc), 'utf8');
  return { doc, indexBytes, digest: sha256Bytes(indexBytes) };
}

function blobRelPath(sha) {
  return path.join('blobs', sha.slice(0, 2), sha);
}

function writeAtomic(file, bytes) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, file);
}

// Publish blobs, then the index, then the CURRENT pointer (the single
// commit point). Existing blobs are immutable and never rewritten.
function publishIndex({ root, storeDir, sourceCommit = null, sourceTree = null, runManifests = [], trackedOnly = false }) {
  const store = path.resolve(storeDir);
  const built = buildIndexDoc({ root, sourceCommit, sourceTree, runManifests, excludeDir: store, trackedOnly });
  for (const entry of built.doc.entries) {
    const src = path.join(path.resolve(root), entry.path);
    const dest = path.join(store, blobRelPath(entry.sha256));
    if (fs.existsSync(dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    writeAtomic(dest, fs.readFileSync(src));
  }
  fs.mkdirSync(store, { recursive: true });
  const indexFile = path.join(store, `index-${built.digest}.json`);
  if (!fs.existsSync(indexFile)) writeAtomic(indexFile, built.indexBytes);
  writeAtomic(path.join(store, 'CURRENT'), Buffer.from(`${built.digest}\n`, 'utf8'));
  return { ...built, indexFile };
}

function loadIndexBytes(storeDir, indexDigest) {
  const name = `index-${indexDigest}.json`;
  const file = path.join(path.resolve(storeDir), name);
  if (!fs.existsSync(file)) return { failure: { code: 'INDEX_MISSING', detail: `index file ${name} absent from store` } };
  return { file, bytes: fs.readFileSync(file) };
}

function resolveDigest(storeDir, indexDigest) {
  if (indexDigest) return indexDigest;
  const pointer = path.join(path.resolve(storeDir), 'CURRENT');
  if (!fs.existsSync(pointer)) return null;
  return fs.readFileSync(pointer, 'utf8').trim() || null;
}

// Verification = recomputation (design §4). Collects failures with
// codes; never trusts filenames. With root: also bindings + tree
// equivalence. Without root: internal + blob checks only.
function verifyIndex({ storeDir, root = null, indexDigest = null, trackedOnly = false }) {
  const failures = [];
  const warnings = [];
  const digest = resolveDigest(storeDir, indexDigest);
  if (!digest) {
    return { ok: false, digest: null, failures: [{ code: 'INDEX_MISSING', detail: 'no CURRENT pointer and no index digest supplied' }], warnings };
  }
  const loaded = loadIndexBytes(storeDir, digest);
  if (loaded.failure) return { ok: false, digest, failures: [loaded.failure], warnings };
  if (sha256Bytes(loaded.bytes) !== digest) {
    failures.push({ code: 'INDEX_DIGEST_MISMATCH', detail: 'index file bytes do not hash to the pointer digest' });
    return { ok: false, digest, failures, warnings };
  }
  let doc;
  try {
    doc = JSON.parse(loaded.bytes.toString('utf8'));
  } catch (e) {
    failures.push({ code: 'INDEX_UNPARSEABLE', detail: e.message });
    return { ok: false, digest, failures, warnings };
  }
  if (canonical(doc) !== loaded.bytes.toString('utf8')) {
    failures.push({ code: 'INDEX_NONCANONICAL', detail: 'index bytes are not the canonical serialization of the parsed document' });
    return { ok: false, digest, failures, warnings };
  }
  // Internal consistency.
  if (doc.schema !== SCHEMA) failures.push({ code: 'INDEX_INCONSISTENT', detail: `schema is ${doc.schema}, expected ${SCHEMA}` });
  const entries = Array.isArray(doc.entries) ? doc.entries : [];
  const blobs = doc.blobs && typeof doc.blobs === 'object' ? doc.blobs : {};
  const seenPaths = new Set();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (seenPaths.has(e.path)) failures.push({ code: 'INDEX_INCONSISTENT', detail: `duplicate entry path ${e.path}` });
    seenPaths.add(e.path);
    if (i > 0 && !(entries[i - 1].path < e.path)) failures.push({ code: 'INDEX_INCONSISTENT', detail: `entries not sorted at ${e.path}` });
    const b = blobs[e.sha256];
    if (!b) failures.push({ code: 'INDEX_INCONSISTENT', detail: `entry ${e.path} hash ${e.sha256} absent from blobs` });
    else if (b.bytes !== e.bytes) failures.push({ code: 'INDEX_INCONSISTENT', detail: `entry ${e.path} bytes ${e.bytes} != blob bytes ${b.bytes}` });
  }
  const pathsByHash = {};
  for (const e of entries) (pathsByHash[e.sha256] ||= []).push(e.path);
  for (const [sha, b] of Object.entries(blobs)) {
    const expected = (pathsByHash[sha] || []).slice().sort();
    const actual = Array.isArray(b.paths) ? b.paths : [];
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push({ code: 'INDEX_INCONSISTENT', detail: `blob ${sha.slice(0, 12)}… paths do not partition entries` });
    }
  }
  // Blobs: length + rehash. The name is never trusted.
  for (const [sha, b] of Object.entries(blobs)) {
    const p = path.join(path.resolve(storeDir), blobRelPath(sha));
    if (!fs.existsSync(p)) {
      failures.push({ code: 'BLOB_MISSING', detail: `blob ${sha} absent` });
      continue;
    }
    const bytes = fs.readFileSync(p);
    if (bytes.length !== b.bytes) failures.push({ code: 'BLOB_CORRUPT', detail: `blob ${sha.slice(0, 12)}… length ${bytes.length} != ${b.bytes}` });
    else if (sha256Bytes(bytes) !== sha) failures.push({ code: 'BLOB_CORRUPT', detail: `blob ${sha.slice(0, 12)}… rehash mismatch` });
  }
  if (root) {
    const resolvedRoot = path.resolve(root);
    for (const m of (doc.bindings && doc.bindings.runManifests) || []) {
      const full = path.join(resolvedRoot, m.path);
      if (!fs.existsSync(full)) failures.push({ code: 'BINDING_MISMATCH', detail: `bound run manifest ${m.path} missing` });
      else if (sha256Bytes(fs.readFileSync(full)) !== m.sha256) failures.push({ code: 'BINDING_MISMATCH', detail: `bound run manifest ${m.path} hash drift` });
    }
    const indexedPaths = new Set(entries.map((e) => e.path));
    for (const e of entries) {
      const full = path.join(resolvedRoot, e.path);
      if (!fs.existsSync(full)) failures.push({ code: 'ENTRY_MISSING', detail: `indexed path ${e.path} absent from root` });
      else {
        const bytes = fs.readFileSync(full);
        if (bytes.length !== e.bytes || sha256Bytes(bytes) !== e.sha256) {
          failures.push({ code: 'ENTRY_MISMATCH', detail: `path ${e.path} bytes diverge from indexed blob` });
        }
      }
    }
    const actual = scanTree(resolvedRoot, { excludeDir: storeDir, onlyPaths: trackedOnly ? collectTrackedPaths(resolvedRoot) : null }).map((e) => e.path);
    for (const p of actual) if (!indexedPaths.has(p)) warnings.push({ code: 'UNINDEXED_PATH', detail: p });
  }
  return { ok: failures.length === 0, digest, failures, warnings };
}

// Materialize entries into destDir (must be new or empty). Rehashes
// every blob before writing — a misnamed blob can never slip through.
function materializeIndex({ storeDir, destDir, indexDigest = null }) {
  const digest = resolveDigest(storeDir, indexDigest);
  if (!digest) throw new Error('evidence-index: no CURRENT pointer and no index digest supplied');
  const loaded = loadIndexBytes(storeDir, digest);
  if (loaded.failure) throw new Error(`evidence-index: ${loaded.failure.code}: ${loaded.failure.detail}`);
  if (sha256Bytes(loaded.bytes) !== digest) throw new Error('evidence-index: INDEX_DIGEST_MISMATCH');
  const doc = JSON.parse(loaded.bytes.toString('utf8'));
  const dest = path.resolve(destDir);
  if (fs.existsSync(dest) && fs.readdirSync(dest).length > 0) {
    throw new Error(`evidence-index: materialize dest must be new or empty: ${dest}`);
  }
  let written = 0;
  for (const e of doc.entries) {
    const p = path.join(path.resolve(storeDir), blobRelPath(e.sha256));
    if (!fs.existsSync(p)) throw new Error(`evidence-index: BLOB_MISSING ${e.sha256}`);
    const bytes = fs.readFileSync(p);
    if (bytes.length !== e.bytes || sha256Bytes(bytes) !== e.sha256) {
      throw new Error(`evidence-index: BLOB_CORRUPT ${e.sha256.slice(0, 12)}…`);
    }
    const out = path.join(dest, e.path);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, bytes);
    written++;
  }
  return { digest, written };
}

function parseArgs(argv) {
  const out = { command: argv[0] || null, manifest: [], allowRealRoot: false, trackedOnly: false };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--root') out.root = argv[++i];
    else if (a === '--store') out.store = argv[++i];
    else if (a === '--dest') out.dest = argv[++i];
    else if (a === '--commit') out.commit = argv[++i];
    else if (a === '--tree') out.tree = argv[++i];
    else if (a === '--manifest') out.manifest.push(argv[++i]);
    else if (a === '--index') out.index = argv[++i];
    else if (a === '--allow-real-root') out.allowRealRoot = true;
    else if (a === '--tracked-only') out.trackedOnly = true;
    else throw new Error(`evidence-index: unknown argument ${a}`);
  }
  return out;
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.command === 'generate') {
    if (!args.root || !args.store) throw new Error('generate requires --root and --store');
    assertNotRealRoot(args.root, args.allowRealRoot);
    const r = publishIndex({ root: args.root, storeDir: args.store, sourceCommit: args.commit || null, sourceTree: args.tree || null, runManifests: args.manifest, trackedOnly: args.trackedOnly });
    console.log(JSON.stringify({
      digest: r.digest,
      entries: r.doc.entries.length,
      blobs: Object.keys(r.doc.blobs).length,
      indexBytes: r.indexBytes.length,
      store: path.resolve(args.store)
    }));
    return 0;
  }
  if (args.command === 'verify') {
    if (!args.store) throw new Error('verify requires --store');
    if (args.root) assertNotRealRoot(args.root, args.allowRealRoot);
    const r = verifyIndex({ storeDir: args.store, root: args.root || null, indexDigest: args.index || null, trackedOnly: args.trackedOnly });
    console.log(JSON.stringify(r, null, 2));
    return r.ok ? 0 : 1;
  }
  if (args.command === 'materialize') {
    if (!args.store || !args.dest) throw new Error('materialize requires --store and --dest');
    const r = materializeIndex({ storeDir: args.store, destDir: args.dest, indexDigest: args.index || null });
    console.log(JSON.stringify(r));
    return 0;
  }
  throw new Error('usage: evidence-index <generate|verify|materialize> --root <dir> --store <dir> [--dest <dir>] [--commit <sha>] [--tree <sha>] [--manifest <relpath>]... [--tracked-only]');
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}

module.exports = {
  SCHEMA, scanTree, buildIndexDoc, publishIndex, verifyIndex, materializeIndex,
  assertNotRealRoot, parseArgs, blobRelPath, collectTrackedPaths
};
