'use strict';

// Generates the r10 successor manifest.
//
// The original r10 manifest pinned every file, including files that grow by
// design (the verification-record sink and the ledgers). That made `sha256sum -c`
// fail on every verification run, which trains the operator to ignore a red
// result. This splits the manifest in two:
//
//   r10-successor-immutable.sha256   files that must never change
//   r10-successor-appendonly.sha256  files that may only grow, with the line
//                                    count and prefix hash recorded so growth is
//                                    provable rather than assumed
//
// The original manifest is never rewritten. Outputs are parameterizable
// via CONDUCTOR_SUCCESSOR_OUT (directory, default baseline/freeze) and
// CONDUCTOR_SUCCESSOR_PREFIX (file prefix, default 'r10-successor-') so
// a successor manifest for the current tree lands as NEW dated files
// (see docs/INTEGRITY-SUCCESSOR.md) instead of overwriting the r10
// attestation. The artifact store (artifacts/) is skipped: its bytes
// are pinned by baseline/freeze/benchmark-runs-artifact-manifest.json.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..', '..');
const OUT = process.env.CONDUCTOR_SUCCESSOR_OUT
  ? path.resolve(process.env.CONDUCTOR_SUCCESSOR_OUT)
  : path.join(ROOT, 'baseline', 'freeze');
const PREFIX = process.env.CONDUCTOR_SUCCESSOR_PREFIX || 'r10-successor-';

// Files that legitimately grow. Matched on the normalised relative path suffix.
const APPEND_ONLY = [
  'evidence/qualification-ledger/verification-records.md',
  'evidence/qualification-ledger/qualification-evidence-ledger.md',
  'evidence/accountability/accountability-evidence-ledger.md'
];

const SKIP_DIRS = new Set(['node_modules', '.git', 'session-state', 'rollbacks', 'artifacts']);
const EXT = new Set(['.js', '.json', '.jsonc', '.ps1', '.md', '.sha256', '.diff', '.bak', '.txt']);
const SELF = new Set([
  `${PREFIX}immutable.sha256`,
  `${PREFIX}appendonly.sha256`,
  `${PREFIX}summary.json`
]);

function walk(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, acc);
    } else if (entry.isFile()) {
      if (!EXT.has(path.extname(entry.name))) continue;
      if (SELF.has(entry.name)) continue;
      acc.push(full);
    }
  }
  return acc;
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

const files = walk(ROOT, []).sort();
const immutable = [];
const appendOnly = [];

for (const full of files) {
  const rel = path.relative(ROOT, full).split(path.sep).join('/');
  const buf = fs.readFileSync(full);
  const hash = sha256(buf);
  if (APPEND_ONLY.includes(rel)) {
    const text = buf.toString('utf8');
    // Count real lines: a trailing newline must not add a phantom line.
    const lines = text.length === 0 ? 0 : text.replace(/\n$/, '').split('\n').length;
    appendOnly.push({ rel, hash, lines, bytes: buf.length });
  } else {
    immutable.push({ rel, hash });
  }
}

const immText = immutable.map((f) => `${f.hash}  ${f.rel}`).join('\n') + '\n';
const appText = appendOnly
  .map((f) => `${f.hash}  ${f.rel}  lines=${f.lines}  bytes=${f.bytes}`)
  .join('\n') + '\n';

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, `${PREFIX}immutable.sha256`), immText);
fs.writeFileSync(path.join(OUT, `${PREFIX}appendonly.sha256`), appText);

const summary = {
  generatedAt: new Date().toISOString(),
  immutableCount: immutable.length,
  appendOnlyCount: appendOnly.length,
  immutableManifestSha256: sha256(Buffer.from(immText)),
  appendOnlyManifestSha256: sha256(Buffer.from(appText)),
  appendOnly: appendOnly.map((f) => ({ rel: f.rel, lines: f.lines, bytes: f.bytes }))
};

fs.writeFileSync(path.join(OUT, `${PREFIX}summary.json`), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
