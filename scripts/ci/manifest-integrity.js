'use strict';

// Frozen-manifest integrity validation.
//
// Aggregate counts alone can never establish integrity: a one-entry manifest
// whose verifier output names a different file reconciles to the same totals.
// Integrity therefore requires exact set equality between the manifest paths and
// the verifier paths, with every nonzero outcome accounted for by a documented
// deviation at its accepted hash.
//
// Pure function over injected inputs so the same code runs in CI and in tests.

const crypto = require('node:crypto');

const SHA256_HEX = /^[0-9a-f]{64}$/;
const VERIFIER_LINE = /^(.+?): (OK|FAILED|FAILED open or read)$/;
const WARNING_LINE = /^sha256sum: WARNING: (\d+)(?: of (\d+))? computed checksums? did NOT match$/;

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// Paths are normalized only in ways that cannot change which file is meant.
// Anything ambiguous is refused instead of being silently rewritten.
function normalizePath(raw) {
  if (typeof raw !== 'string' || raw.length === 0) return { ok: false, code: 'EMPTY_PATH' };
  if (/[\u0000-\u001f\u007f]/.test(raw)) return { ok: false, code: 'CONTROL_CHARACTER' };
  if (raw.includes('\\')) return { ok: false, code: 'BACKSLASH_SEPARATOR' };
  let p = raw;
  while (p.startsWith('./')) p = p.slice(2);
  if (p.length === 0) return { ok: false, code: 'EMPTY_PATH' };
  if (p.startsWith('/')) return { ok: false, code: 'ABSOLUTE_PATH' };
  if (/^[A-Za-z]:/.test(p)) return { ok: false, code: 'DRIVE_PATH' };
  const segments = p.split('/');
  if (segments.some((s) => s.length === 0)) return { ok: false, code: 'EMPTY_SEGMENT' };
  if (segments.some((s) => s === '.' || s === '..')) return { ok: false, code: 'RELATIVE_SEGMENT' };
  return { ok: true, code: 'OK', path: p };
}

function parseManifest(text) {
  const lines = String(text).split(/\r?\n/).filter((l) => l.length > 0);
  const recorded = new Map();
  const errors = [];
  let malformed = 0;
  for (const line of lines) {
    const m = line.match(/^([0-9a-f]{64})  (.+)$/);
    if (!m) {
      if (malformed < 5) errors.push(`malformed manifest line: ${JSON.stringify(line.slice(0, 120))}`);
      malformed += 1;
      continue;
    }
    const norm = normalizePath(m[2]);
    if (!norm.ok) {
      errors.push(`manifest path ${norm.code}: ${JSON.stringify(m[2].slice(0, 120))}`);
      continue;
    }
    if (recorded.has(norm.path)) {
      errors.push(`duplicate manifest path: ${norm.path}`);
      continue;
    }
    recorded.set(norm.path, m[1]);
  }
  if (malformed > 0) errors.push(`${malformed} malformed manifest line(s)`);
  return { lines: lines.length, recorded, errors };
}

function parseVerifier(text) {
  const ok = new Set();
  const failed = new Set();
  const unreadable = new Set();
  const errors = [];
  let unparsed = 0;
  let warnings = 0;
  let warned = -1;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    if (line.length === 0) continue;
    const m = line.match(VERIFIER_LINE);
    if (m) {
      const norm = normalizePath(m[1]);
      if (!norm.ok) {
        errors.push(`verifier path ${norm.code}: ${JSON.stringify(m[1].slice(0, 120))}`);
        continue;
      }
      if (ok.has(norm.path) || failed.has(norm.path) || unreadable.has(norm.path)) {
        errors.push(`duplicate verifier record: ${norm.path}`);
        continue;
      }
      if (m[2] === 'OK') ok.add(norm.path);
      else if (m[2] === 'FAILED') failed.add(norm.path);
      else unreadable.add(norm.path);
      continue;
    }
    const w = line.match(WARNING_LINE);
    if (w) {
      warnings += 1;
      warned = Number(w[1]);
      continue;
    }
    if (unparsed < 5) errors.push(`unparsed verifier diagnostic: ${JSON.stringify(line.slice(0, 160))}`);
    unparsed += 1;
  }
  if (unparsed > 0) errors.push(`${unparsed} unparsed verifier diagnostic line(s)`);
  if (warnings > 1) errors.push(`duplicate verifier summary warning (${warnings})`);
  return { ok, failed, unreadable, errors, warnings, warned };
}

function validateManifestIntegrity({ manifestPath, manifestText, allowlist, verifyOutput, scannerExitCode, readFile, exists }) {
  const errors = [];
  const err = (m) => errors.push(m);
  const allow = allowlist || {};
  const pin = String(allow.manifestSha256 || '');
  const pinCount = allow.manifestEntries;

  if (allow.schemaVersion !== 2) err(`allowlist schemaVersion must be 2, got ${JSON.stringify(allow.schemaVersion)}`);
  if (manifestPath && allow.manifest !== manifestPath) {
    err(`allowlist manifest ${JSON.stringify(allow.manifest)} does not match ${manifestPath}`);
  }
  if (!SHA256_HEX.test(pin)) err('allowlist manifestSha256 missing or malformed');
  if (!Number.isInteger(pinCount) || pinCount <= 0) err('allowlist manifestEntries missing or not a positive integer');

  const digest = sha256(manifestText);
  if (SHA256_HEX.test(pin) && digest !== pin) err(`manifest digest mismatch: current=${digest} pinned=${pin}`);

  const manifest = parseManifest(manifestText);
  for (const e of manifest.errors) err(e);
  if (Number.isInteger(pinCount) && manifest.lines !== pinCount) {
    err(`manifest entry count mismatch: current=${manifest.lines} pinned=${pinCount}`);
  }

  const deviations = new Map();
  for (const d of Array.isArray(allow.deviations) ? allow.deviations : []) {
    if (!d || typeof d.path !== 'string') {
      err('deviation entry without path');
      continue;
    }
    const norm = normalizePath(d.path);
    if (!norm.ok) {
      err(`deviation path ${norm.code}: ${JSON.stringify(d.path)}`);
      continue;
    }
    if (deviations.has(norm.path)) {
      err(`duplicate deviation entry: ${norm.path}`);
      continue;
    }
    if (!SHA256_HEX.test(String(d.recordedSha256 || ''))) err(`deviation recordedSha256 malformed: ${norm.path}`);
    if (!SHA256_HEX.test(String(d.acceptedSha256 || ''))) err(`deviation acceptedSha256 malformed: ${norm.path}`);
    const rec = manifest.recorded.get(norm.path);
    if (!rec) err(`deviation path absent from manifest: ${norm.path}`);
    else if (rec !== d.recordedSha256) err(`deviation recordedSha256 does not match manifest for ${norm.path}`);
    deviations.set(norm.path, d);
  }

  const rc = Number(scannerExitCode);
  if (rc !== 0 && rc !== 1) err(`scanner error: sha256sum exited ${scannerExitCode}`);
  const scan = parseVerifier(verifyOutput);
  for (const e of scan.errors) err(e);
  if (scan.warnings === 1 && scan.warned !== scan.failed.size) {
    err(`verifier summary warning reports ${scan.warned} mismatch(es) but ${scan.failed.size} parsed`);
  }
  if (rc === 0 && scan.failed.size !== 0) err(`sha256sum exited 0 but reported ${scan.failed.size} failure(s)`);
  if (rc === 1 && scan.failed.size === 0) err('sha256sum exited 1 but reported no parsed failure');
  if (scan.unreadable.size > 0) err(`${scan.unreadable.size} path(s) unreadable by the scanner`);

  // Exact set equality. Aggregate counts can never establish integrity.
  const verified = new Set([...scan.ok, ...scan.failed, ...scan.unreadable]);
  for (const p of manifest.recorded.keys()) if (!verified.has(p)) err(`manifest path not verified: ${p}`);
  for (const p of verified) if (!manifest.recorded.has(p)) err(`verified path not in manifest: ${p}`);

  let accepted = 0;
  for (const p of scan.failed) {
    const d = deviations.get(p);
    if (!d) {
      err(`undocumented deviation: ${p}`);
      continue;
    }
    if (!exists(p)) {
      err(`documented deviation absent from tree: ${p}`);
      continue;
    }
    const got = sha256(readFile(p));
    if (got !== d.acceptedSha256) {
      err(`deviation hash not accepted for ${p}: current=${got} accepted=${d.acceptedSha256}`);
      continue;
    }
    accepted += 1;
  }
  for (const p of deviations.keys()) if (!scan.failed.has(p)) err(`documented deviation not reported as failed: ${p}`);
  if (accepted !== scan.failed.size) err(`accounting incomplete: failed=${scan.failed.size} accepted=${accepted}`);

  return {
    ok: errors.length === 0,
    errors,
    stats: {
      digest,
      entries: manifest.lines,
      unique: manifest.recorded.size,
      ok: scan.ok.size,
      failed: scan.failed.size,
      accepted,
      documented: deviations.size,
      scannerExitCode: rc
    }
  };
}

module.exports = { validateManifestIntegrity, normalizePath, parseManifest, parseVerifier, sha256 };
