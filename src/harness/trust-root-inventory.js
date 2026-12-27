'use strict';

// Mandatory trust-root inventory.
//
// OS-03: validateOsEvidence iterated whatever nonempty root list the evidence
// carried. A record that observed one convenient file therefore satisfied the
// coverage check, and a record that observed a substitute path satisfied it just
// as well. Coverage derived from the evidence is not coverage: the evidence is
// the thing being checked.
//
// This module derives the inventory from independently protected policy -- the
// fixed artifact names in trust-roots.js and the fixed directory in
// trust-root-protection.js -- and refuses any evidence whose covered set is not
// exactly that inventory. Missing artifacts, extra paths, duplicates, path
// aliases and entries outside the protected directory are each refused by name.
//
// It resolves paths and compares sets only. It never reads key material, never
// applies an ACL and never elevates.

const crypto = require('node:crypto');
const path = require('node:path');

const INVENTORY_SCHEMA = 'conductor.trust-root-inventory/1';

// The artifacts that must exist and be observed. These are the same names
// trust-roots.js resolves in OPERATIONAL mode; keeping one list means a new
// artifact cannot be added to resolution without also being required in
// evidence.
const MANDATORY_ARTIFACTS = Object.freeze([
  'keys/engineering-authorization.key',
  'keys/containment-attestation.key',
  'verifier-registry-anchor.json',
  'trust-root-protection.json',
  'trust-root-os-evidence.json'
]);

// Directories whose own DACL decides whether the artifacts can be replaced,
// renamed or deleted. A file-level deny is worthless when the parent directory
// still grants delete-child or write-dac.
const MANDATORY_DIRECTORIES = Object.freeze(['.', 'keys']);

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function trimDir(p) {
  return String(p).replace(/[\\/]+$/, '');
}

// The authoritative inventory for a protected directory.
function inventoryFor(rootDir) {
  const base = trimDir(rootDir);
  return {
    schema: INVENTORY_SCHEMA,
    rootDir: base,
    artifacts: MANDATORY_ARTIFACTS.map((rel) => path.join(base, rel)),
    directories: MANDATORY_DIRECTORIES.map((rel) => (rel === '.' ? base : path.join(base, rel)))
  };
}

// A digest over the inventory, so evidence can be bound to the policy it was
// observed against rather than to a list it supplied itself.
function policyDigest(rootDir) {
  const inv = inventoryFor(rootDir);
  return crypto.createHash('sha256')
    .update(JSON.stringify([inv.schema, inv.rootDir, inv.artifacts, inv.directories]), 'utf8')
    .digest('hex');
}

function normalize(p) {
  return path.resolve(String(p)).replace(/[\\/]+$/, '').toLowerCase();
}

function isInside(child, parent) {
  const c = normalize(child);
  const p = normalize(parent);
  if (c === p) return true;
  return c.startsWith(`${p}${path.sep}`) || c.startsWith(`${p}/`) || c.startsWith(`${p}\\`);
}

// Compare a covered list against the mandatory set. Exact set equality: every
// mandatory entry present exactly once, nothing else, nothing outside the
// protected directory.
function validateCoverage(covered, mandatory, rootDir, label) {
  const list = Array.isArray(covered) ? covered : [];
  if (list.length === 0) {
    return deny('TRUST_ROOT_OS_INVENTORY_INCOMPLETE', `no ${label} were observed`);
  }
  const seen = new Set();
  for (const entry of list) {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      return deny('TRUST_ROOT_OS_INVENTORY_INVALID', `each observed ${label} entry must be a path`);
    }
    const key = normalize(entry);
    if (seen.has(key)) {
      return deny('TRUST_ROOT_OS_INVENTORY_DUPLICATE', `${label} ${entry} is observed more than once`);
    }
    seen.add(key);
    if (!isInside(entry, rootDir)) {
      return deny('TRUST_ROOT_OS_INVENTORY_SUBSTITUTED', `${label} ${entry} is outside ${rootDir}`);
    }
  }
  const required = new Set(mandatory.map(normalize));
  const missing = mandatory.filter((m) => !seen.has(normalize(m)));
  if (missing.length > 0) {
    return deny('TRUST_ROOT_OS_INVENTORY_INCOMPLETE', `${label} not observed: ${missing.join(', ')}`);
  }
  const unexpected = list.filter((entry) => !required.has(normalize(entry)));
  if (unexpected.length > 0) {
    return deny('TRUST_ROOT_OS_INVENTORY_UNEXPECTED', `${label} observed but not mandatory: ${unexpected.join(', ')}`);
  }
  return { ok: true, code: 'TRUST_ROOT_OS_INVENTORY_COMPLETE', detail: null, count: list.length };
}

// Full inventory check for one evidence record.
function validateInventory({ rootDir, roots, directories }) {
  const inv = inventoryFor(rootDir);
  const artifacts = validateCoverage(roots, inv.artifacts, inv.rootDir, 'trust roots');
  if (!artifacts.ok) return artifacts;
  const dirs = validateCoverage(directories, inv.directories, inv.rootDir, 'trust-root directories');
  if (!dirs.ok) return dirs;
  return {
    ok: true,
    code: 'TRUST_ROOT_OS_INVENTORY_COMPLETE',
    detail: null,
    artifacts: inv.artifacts,
    directories: inv.directories,
    policyDigest: policyDigest(inv.rootDir)
  };
}

module.exports = {
  INVENTORY_SCHEMA,
  MANDATORY_ARTIFACTS,
  MANDATORY_DIRECTORIES,
  inventoryFor,
  policyDigest,
  isInside,
  validateCoverage,
  validateInventory
};
