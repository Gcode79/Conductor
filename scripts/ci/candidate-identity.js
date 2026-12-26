'use strict';

// Reproducible complete checkpoint identity.
//
// Successor-13 pins 39 historical paths. That is its scope and it stays that
// way. This tool produces a separate, complete identity over every path the
// checkpoint intends to carry, so the current candidate has a digest of its own
// and the successor digest is never described as the complete candidate digest.
//
// Usage:
//   node scripts/ci/candidate-identity.js           # print the identity
//   node scripts/ci/candidate-identity.js --json    # machine-readable

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { allPaths } = require('./stage-checkpoint');

const ROOT = path.join(__dirname, '..', '..');

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function buildIdentity({ exclude = [] } = {}) {
  const skip = new Set(exclude);
  const entries = [];
  const missing = [];
  for (const e of allPaths()) {
    if (skip.has(e.path)) continue;
    const abs = path.join(ROOT, e.path);
    let buf;
    try {
      buf = fs.readFileSync(abs);
    } catch (err) {
      missing.push(e.path);
      continue;
    }
    entries.push({ group: e.group, path: e.path, bytes: buf.length, sha256: sha256(buf) });
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const canonical = entries.map((e) => `${e.path}:${e.sha256}`).join('\n');
  return {
    schemaVersion: 1,
    scope: 'complete checkpoint inventory',
    note: 'Distinct from any successor freeze digest, which pins a historical 39-path scope.',
    excluded: [...skip],
    pathCount: entries.length,
    missing,
    digest: sha256(canonical),
    entries
  };
}

function main() {
  const args = process.argv.slice(2);
  const exclude = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--exclude' && args[i + 1]) exclude.push(args[++i]);
  }
  const identity = buildIdentity({ exclude });
  if (args.includes('--json')) {
    process.stdout.write(`${JSON.stringify(identity, null, 2)}\n`);
    return;
  }
  console.log(`CANDIDATE_PATHS=${identity.pathCount}`);
  console.log(`CANDIDATE_EXCLUDED=${identity.excluded.length}`);
  console.log(`CANDIDATE_MISSING=${identity.missing.length}`);
  console.log(`CANDIDATE_DIGEST=${identity.digest}`);
  for (const e of identity.entries) console.log(`  ${e.group} ${e.sha256.slice(0, 12)} ${e.path}`);
}

if (require.main === module) main();

module.exports = { buildIdentity };
