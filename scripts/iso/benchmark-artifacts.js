'use strict';

// Benchmark artifact store (F-03 / HOUSEKEEPING H6).
//
// Historical benchmark trial outputs (`evidence/benchmark-runs/<trial>/`,
// 29,170 tracked files / ~111M) were write-only evidence with a single
// code reference: the trial writer in conductor-benchmark.js. They now
// live in the gitignored artifact store at `artifacts/benchmark-runs/`
// (override: CONDUCTOR_ARTIFACT_STORE, or CONDUCTOR_BENCHMARK_RUNS_DIR
// for the runs dir directly). Bytes stay verifiable: the tracked
// manifest baseline/freeze/benchmark-runs-artifact-manifest.json pins
// sha256 + size for every migrated file (store-relative path), and
// `verify` re-hashes the store against it. New trials written after
// migration are not in the manifest and do not affect verification -
// the manifest attests the migrated tranche, it is not a census.
// Strategy + operator migration steps: docs/ARTIFACT-STORE.md.
//
// Worktree line endings: the repo pins LF (.gitattributes eol=lf) so
// hashes are clone-identical. A store moved from a Windows checkout
// made under core.autocrlf may hold CRLF bytes whose hashes differ
// from the manifest while the underlying git blobs are LF-correct;
// `normalize` rewrites CRLF->LF in the store (text files only,
// NUL-bearing files skipped) to restore canonical bytes.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..', '..');
const MANIFEST_PATH = path.join(ROOT, 'baseline', 'freeze', 'benchmark-runs-artifact-manifest.json');

function artifactStoreRoot(env = process.env) {
  return env.CONDUCTOR_ARTIFACT_STORE
    ? path.resolve(env.CONDUCTOR_ARTIFACT_STORE)
    : path.join(ROOT, 'artifacts');
}

function benchmarkRunsDir(env = process.env) {
  return env.CONDUCTOR_BENCHMARK_RUNS_DIR
    ? path.resolve(env.CONDUCTOR_BENCHMARK_RUNS_DIR)
    : path.join(artifactStoreRoot(env), 'benchmark-runs');
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function walkFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, acc);
    else if (entry.isFile()) acc.push(full);
  }
  return acc;
}

// Build the manifest for a runs directory. `dir` defaults to the store
// location; pass the historical evidence dir to manifest it in place
// before a move. Entry paths are store-relative (`benchmark-runs/...`)
// so verification resolves them under any store root.
function buildArtifactManifest({ dir } = {}) {
  const rootDir = dir ? path.resolve(dir) : benchmarkRunsDir();
  const entries = [];
  let totalBytes = 0;
  for (const full of walkFiles(rootDir)) {
    const rel = 'benchmark-runs/' + path.relative(rootDir, full).split(path.sep).join('/');
    const buf = fs.readFileSync(full);
    entries.push([rel, sha256(buf), buf.length]);
    totalBytes += buf.length;
  }
  entries.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return {
    format: 'conductor-artifact-manifest/1',
    generatedAt: new Date().toISOString(),
    storeRelativeDir: 'benchmark-runs',
    historicalDir: 'evidence/benchmark-runs',
    fileCount: entries.length,
    totalBytes,
    entries
  };
}


const CRLF = Buffer.from('\r\n');
const LF = Buffer.from('\n');

// CRLF -> LF at the byte level (safe for UTF-8: 0x0D/0x0A never occur
// inside multibyte sequences). Returns null when no CRLF is present.
function crlfToLf(buf) {
  const out = [];
  let idx = 0;
  let hit;
  while ((hit = buf.indexOf(CRLF, idx)) !== -1) {
    out.push(buf.subarray(idx, hit), LF);
    idx = hit + CRLF.length;
  }
  if (out.length === 0) return null;
  out.push(buf.subarray(idx));
  return Buffer.concat(out);
}

// Rewrite CRLF line endings to LF across the store. Idempotent;
// binary-looking files (NUL byte present) are skipped untouched.
function normalizeStore({ dir } = {}) {
  const rootDir = dir ? path.resolve(dir) : benchmarkRunsDir();
  let converted = 0;
  let alreadyLf = 0;
  let skippedBinary = 0;
  for (const full of walkFiles(rootDir)) {
    const buf = fs.readFileSync(full);
    if (buf.includes(0)) { skippedBinary += 1; continue; }
    const normalized = crlfToLf(buf);
    if (normalized === null) { alreadyLf += 1; continue; }
    fs.writeFileSync(full, normalized);
    converted += 1;
  }
  return { converted, alreadyLf, skippedBinary };
}

function verifyArtifactManifest({ manifestPath = MANIFEST_PATH, storeRoot = artifactStoreRoot() } = {}) {
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (e) {
    return { ok: false, checked: 0, mismatched: [], missing: [], error: `manifest unreadable: ${e.message}` };
  }
  const mismatched = [];
  const missing = [];
  for (const [rel, hash, bytes] of manifest.entries || []) {
    const file = path.join(storeRoot, ...rel.split('/'));
    if (!fs.existsSync(file)) { missing.push(rel); continue; }
    const buf = fs.readFileSync(file);
    if (buf.length !== bytes || sha256(buf) !== hash) mismatched.push(rel);
  }
  return {
    ok: mismatched.length === 0 && missing.length === 0,
    checked: (manifest.entries || []).length,
    mismatched,
    missing
  };
}

if (require.main === module) {
  const mode = process.argv[2] || 'verify';
  if (mode === 'build') {
    const manifest = buildArtifactManifest({ dir: process.argv[3] });
    fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');
    console.log(JSON.stringify({ ok: true, mode: 'build', fileCount: manifest.fileCount, totalBytes: manifest.totalBytes, manifest: MANIFEST_PATH }));
  } else if (mode === 'normalize') {
    const r = normalizeStore();
    console.log(JSON.stringify({ ok: true, mode: 'normalize', ...r }));
  } else if (mode === 'verify') {
    const r = verifyArtifactManifest();
    const out = { ok: r.ok, checked: r.checked, mismatchedCount: r.mismatched.length, missingCount: r.missing.length };
    if (!r.ok) {
      out.mismatched = r.mismatched.slice(0, 10);
      out.missing = r.missing.slice(0, 10);
      if (r.error) out.error = r.error;
    }
    console.log(JSON.stringify(out, null, 2));
    process.exitCode = r.ok ? 0 : 1;
  } else {
    console.error(JSON.stringify({ ok: false, error: `usage: node scripts/iso/benchmark-artifacts.js [build [runs-dir]|normalize|verify]` }));
    process.exitCode = 2;
  }
}

module.exports = {
  ROOT,
  MANIFEST_PATH,
  artifactStoreRoot,
  benchmarkRunsDir,
  buildArtifactManifest,
  verifyArtifactManifest,
  normalizeStore
};
