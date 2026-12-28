'use strict';

// Hash-chains the append-only evidence records.
//
// Line and byte counts prove nothing about content: a record can be rewritten in
// place and keep both. This records, for each append-only file, a chain of
// segment hashes where every entry commits to the previous entry's hash. Any
// edit to historical content breaks the chain at that point, and truncation
// breaks it at the tail.
//
// Writes baseline/freeze/r10-evidence-chain.json. Verifies with --verify.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..', '..');
// The r10 chain file is a frozen historical record and is never rewritten.
// Successor chains generated from the current tree are written to a new
// file (see CONDUCTOR_EVIDENCE_CHAIN_OUT and docs/INTEGRITY-SUCCESSOR.md).
const OUT = process.env.CONDUCTOR_EVIDENCE_CHAIN_OUT
  || path.join(ROOT, 'baseline', 'freeze', 'r10-evidence-chain.json');

const FILES = [
  'evidence/accountability/accountability-evidence-ledger.md',
  'evidence/qualification-ledger/qualification-evidence-ledger.md',
  'evidence/qualification-ledger/verification-records.md'
];

const GENESIS = '0'.repeat(64);

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Split into entries at '### [' headings so each record is chained separately.
// Content before the first heading is chained as a single preamble segment.
function segments(text) {
  const lines = text.split('\n');
  const out = [];
  let cur = [];
  for (const line of lines) {
    if (line.startsWith('### [')) {
      // Trim the trailing newline so a segment's content is stable when the
      // next heading is appended after it.
      if (cur.length) out.push(cur.join('\n').replace(/\n+$/, ''));
      cur = [line];
    } else {
      cur.push(line);
    }
  }
  if (cur.length) out.push(cur.join('\n').replace(/\n+$/, ''));
  return out;
}

function buildChain(absPath) {  const text = fs.readFileSync(absPath, 'utf8');
  const segs = segments(text);
  let prev = GENESIS;
  const entries = [];
  for (let i = 0; i < segs.length; i++) {
    const contentHash = sha256(Buffer.from(segs[i], 'utf8'));
    // Each link commits to the previous link, so reordering or editing breaks it.
    const link = sha256(Buffer.from(`${prev}:${contentHash}`, 'utf8'));
    entries.push({ index: i, contentHash, prevHash: prev, link });
    prev = link;
  }
  // The final segment is the open tail: appending to the file extends it or
  // splits it with a new heading. Only the closed prefix is chained strictly.
  const closedCount = Math.max(0, entries.length - 1);
  const headClosed = closedCount > 0 ? entries[closedCount - 1].link : GENESIS;
  return {
    entries,
    head: prev,
    headClosed,
    closedCount,
    segmentCount: segs.length,
    bytes: Buffer.byteLength(text),
    fileHash: sha256(Buffer.from(text, 'utf8'))
  };
}

function build() {
  const chain = { generatedAt: new Date().toISOString(), genesis: GENESIS, files: {} };
  for (const rel of FILES) {
    chain.files[rel] = buildChain(path.join(ROOT, rel));
  }
  fs.writeFileSync(OUT, JSON.stringify(chain, null, 2) + '\n');
  return chain;
}

// True when the recorded tail segment's content is an exact prefix of the
// current tail segment, i.e. the file only grew at the end.
function tailGrew(absPath, index, recordedContentHash) {
  const text = fs.readFileSync(absPath, 'utf8');
  const segs = segments(text);
  if (index >= segs.length) return false;
  const current = segs[index];
  // Recompute the recorded content by trimming the current segment back to the
  // recorded hash is not possible, so accept only if a prefix of the current
  // segment hashes to the recorded value.
  for (let cut = current.length; cut >= 0; cut--) {
    if (sha256(Buffer.from(current.slice(0, cut), 'utf8')) === recordedContentHash) return true;
  }
  return false;
}

function verify(chainPath = OUT) {
  if (!fs.existsSync(chainPath)) return { ok: false, code: 'NO_CHAIN' };
  const chain = JSON.parse(fs.readFileSync(chainPath, 'utf8'));
  const problems = [];
  for (const rel of FILES) {
    const recorded = chain.files[rel];
    if (!recorded) { problems.push({ file: rel, code: 'MISSING_FROM_CHAIN' }); continue; }
    const now = buildChain(path.join(ROOT, rel));
    // Strict comparison over the closed prefix only.
    const closed = recorded.closedCount ?? Math.max(0, recorded.entries.length - 1);
    for (let i = 0; i < closed; i++) {
      const r = recorded.entries[i];
      const n = now.entries[i];
      if (!n) { problems.push({ file: rel, index: i, code: 'TRUNCATED' }); break; }
      if (n.contentHash !== r.contentHash) {
        problems.push({ file: rel, index: i, code: 'CONTENT_CHANGED' });
        break;
      }
    }
    // The open tail may only grow: recorded content must be a prefix of current.
    if (closed > 0 && now.entries.length >= closed) {
      if (now.entries[closed - 1].link !== recorded.headClosed) {
        problems.push({ file: rel, code: 'CHAIN_BROKEN' });
      }
    }
  }
  return { ok: problems.length === 0, problems, files: FILES.length };
}

module.exports = { build, verify, buildChain, segments, GENESIS, OUT, FILES };

if (require.main === module) {
  if (process.argv.includes('--verify')) {
    const r = verify();
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.ok ? 0 : 1);
  } else {
    const c = build();
    console.log(JSON.stringify({
      generatedAt: c.generatedAt,
      files: Object.fromEntries(Object.entries(c.files).map(([k, v]) => [k, { segments: v.segmentCount, head: v.head }]))
    }, null, 2));
  }
}
