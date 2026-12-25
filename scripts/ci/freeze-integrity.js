'use strict';

// Freeze manifest validation.
//
// An empty `files` object must never pass. The accepted manifest digest, entry
// count and complete path inventory are pinned outside the frozen file, and
// every entry is recomputed from the file on disk. The frozen manifest itself is
// never regenerated to satisfy this check.

const crypto = require('node:crypto');

const SHA256_HEX = /^[0-9a-f]{64}$/;

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function validateFreeze({ manifestText, expected, readFile, exists }) {
  const errors = [];
  const err = (m) => errors.push(m);
  const pin = expected || {};
  const pinDigest = String(pin.sha256 || '');
  if (!SHA256_HEX.test(pinDigest)) err('expected sha256 missing or malformed');
  if (!Number.isInteger(pin.entries) || pin.entries <= 0) err('expected entry count missing or not a positive integer');
  if (!Array.isArray(pin.paths) || pin.paths.length === 0) err('expected path inventory missing or empty');

  const digest = sha256(manifestText);
  if (SHA256_HEX.test(pinDigest) && digest !== pinDigest) {
    err(`freeze manifest digest mismatch: current=${digest} pinned=${pinDigest}`);
  }

  let parsed;
  try {
    parsed = JSON.parse(manifestText);
  } catch {
    return { ok: false, errors: [...errors, 'freeze manifest is not valid JSON'], stats: { digest, entries: 0, checked: 0 } };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errors: [...errors, 'freeze manifest is not an object'], stats: { digest, entries: 0, checked: 0 } };
  }
  if (parsed.schemaVersion === undefined) err('freeze manifest has no schemaVersion');
  const files = parsed.files;
  if (!files || typeof files !== 'object' || Array.isArray(files)) {
    return { ok: false, errors: [...errors, 'freeze manifest has no files object'], stats: { digest, entries: 0, checked: 0 } };
  }

  const entries = Object.entries(files);
  if (entries.length === 0) err('freeze manifest files object is empty');
  if (Number.isInteger(pin.entries) && entries.length !== pin.entries) {
    err(`freeze entry count mismatch: current=${entries.length} pinned=${pin.entries}`);
  }

  const expectedPaths = new Set(Array.isArray(pin.paths) ? pin.paths : []);
  const seen = new Set();
  let checked = 0;
  for (const [p, h] of entries) {
    if (seen.has(p)) {
      err(`duplicate freeze entry: ${p}`);
      continue;
    }
    seen.add(p);
    if (!expectedPaths.has(p)) err(`unexpected freeze entry: ${p}`);
    if (!SHA256_HEX.test(String(h || ''))) {
      err(`freeze digest malformed: ${p}`);
      continue;
    }
    if (!exists(p)) {
      err(`frozen file missing: ${p}`);
      continue;
    }
    const got = sha256(readFile(p));
    checked += 1;
    if (got !== h) err(`frozen file changed: ${p}`);
  }
  for (const p of expectedPaths) if (!seen.has(p)) err(`expected freeze entry missing: ${p}`);

  return { ok: errors.length === 0, errors, stats: { digest, entries: entries.length, checked } };
}

module.exports = { validateFreeze, sha256 };
