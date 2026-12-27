'use strict';

// Complete static dependency inventory for the observation entry point.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PROBE_DEPENDENCIES = Object.freeze(['acl-common.ps1', 'token-probe.cs']);
const PROBE_FILES = Object.freeze(['trust-root-observation-probe.ps1', ...PROBE_DEPENDENCIES]);
const HEX64 = /^[a-f0-9]{64}$/i;

function validDependencyDigests(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== PROBE_DEPENDENCIES.length) return false;
  return PROBE_DEPENDENCIES.every(name => Object.prototype.hasOwnProperty.call(value, name) &&
    typeof value[name] === 'string' && HEX64.test(value[name]));
}

function verifiedFileDigest(filename, expected) {
  if (typeof expected !== 'string' || !HEX64.test(expected)) return false;
  try {
    const stat = fs.lstatSync(filename);
    const norm = p => process.platform === 'win32' ? p.toLowerCase() : p;
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 ||
        stat.size > 1024 * 1024 || norm(fs.realpathSync(filename)) !== norm(path.resolve(filename))) return false;
    const bytes = fs.readFileSync(filename);
    return bytes.length === stat.size &&
      crypto.createHash('sha256').update(bytes).digest('hex') === expected.toLowerCase();
  } catch { return false; }
}

function verifyProbeDependencies(probePath, expected) {
  if (!validDependencyDigests(expected)) return false;
  return PROBE_DEPENDENCIES.every(name => verifiedFileDigest(path.join(path.dirname(probePath), name), expected[name]));
}
module.exports = { PROBE_DEPENDENCIES, PROBE_FILES, validDependencyDigests, verifiedFileDigest, verifyProbeDependencies };
