'use strict';

// Protected controller policy.
//
// The operational composition must not take its observation provider, probe
// path, digest or containment expectations from the caller. They come from a
// policy file that lives inside the protected controller root, which the agent
// identity cannot write. This module loads and validates that policy and
// refuses anything that is absent, malformed, or points outside the protected
// roots.
//
// Every failure returns ok:false with a stable code. There is no default policy
// and no partial acceptance.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { validDependencyDigests } = require('./probe-integrity');

const POLICY_SCHEMA = 'conductor.controller-policy/1';
const PROTECTED_CONTROLLER_ROOT = 'C:\\ProgramData\\Conductor\\controller';
const PROTECTED_PROBE_ROOT = 'C:\\ProgramData\\Conductor\\controller\\probe';
const POLICY_FILENAME = 'controller-policy.json';
const HEX64 = /^[0-9a-f]{64}$/i;
const SID_PATTERN = /^S-1-[0-9-]+$/i;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null, policy: null };
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isInside(root, candidate) {
  const rel = path.relative(path.resolve(root), path.resolve(candidate));
  return rel.length > 0 && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function validateControllerPolicy(policy, options = {}) {
  const allowUnprotectedPath = options.allowUnprotectedPath === true;

  if (!isPlainObject(policy)) return deny('CONTROLLER_POLICY_INVALID', 'policy must be an object');
  if (policy.schema !== POLICY_SCHEMA) {
    return deny('CONTROLLER_POLICY_INVALID', `schema must be ${POLICY_SCHEMA}`);
  }
  for (const field of ['controllerId', 'controllerSid', 'rootDir']) {
    if (!isNonEmptyString(policy[field])) {
      return deny('CONTROLLER_POLICY_INVALID', `${field} is required`);
    }
  }
  if (!SID_PATTERN.test(policy.controllerSid.trim())) {
    return deny('CONTROLLER_POLICY_INVALID', 'controllerSid must be a security identifier');
  }

  if (!isPlainObject(policy.probe)) return deny('CONTROLLER_POLICY_INVALID', 'probe block is required');
  if (!isNonEmptyString(policy.probe.path)) {
    return deny('CONTROLLER_POLICY_INVALID', 'probe.path is required');
  }
  if (!isNonEmptyString(policy.probe.digest) || !HEX64.test(policy.probe.digest)) {
    return deny('CONTROLLER_POLICY_INVALID', 'probe.digest must be a pinned 64-hex digest');
  }
  if (!allowUnprotectedPath && !isInside(PROTECTED_PROBE_ROOT, policy.probe.path)) {
    return deny('PROBE_PATH_UNTRUSTED', `${policy.probe.path} is outside ${PROTECTED_PROBE_ROOT}`);
  }

  if (!isPlainObject(policy.containment)) {
    return deny('CONTROLLER_POLICY_INVALID', 'containment block is required');
  }
  if (policy.containment.launcherId !== 'appcontainer') {
    return deny('CONTAINMENT_LAUNCHER_UNSUPPORTED', 'launcherId must be appcontainer');
  }
  if (!isNonEmptyString(policy.containment.appContainerSid)
      || !SID_PATTERN.test(policy.containment.appContainerSid.trim())) {
    return deny('CONTROLLER_POLICY_INVALID', 'containment.appContainerSid must be a security identifier');
  }
  if (!Array.isArray(policy.containment.capabilities)) {
    return deny('CONTROLLER_POLICY_INVALID', 'containment.capabilities must be an array');
  }

  if (!isPlainObject(policy.replay) || !isNonEmptyString(policy.replay.storePath)) {
    return deny('CONTROLLER_POLICY_INVALID', 'replay.storePath is required');
  }
  if (!validDependencyDigests(policy.probe.dependencies)) {
    return deny('PROBE_DEPENDENCY_INVENTORY_INVALID', 'exact probe dependency digests are required');
  }

  return {
    ok: true,
    code: 'CONTROLLER_POLICY_VALID',
    detail: null,
    policy: {
      schema: POLICY_SCHEMA,
      controllerId: policy.controllerId,
      controllerSid: policy.controllerSid.trim(),
      rootDir: policy.rootDir,
      probe: {
        path: policy.probe.path,
        digest: policy.probe.digest.toLowerCase(),
        dependencies: Object.fromEntries(Object.entries(policy.probe.dependencies).map(([name, digest]) => [name, digest.toLowerCase()])),
        timeoutMs: Number.isFinite(policy.probe.timeoutMs) ? policy.probe.timeoutMs : 20000
      },
      containment: {
        launcherId: policy.containment.launcherId,
        appContainerSid: policy.containment.appContainerSid.trim(),
        capabilities: policy.containment.capabilities.slice()
      },
      replay: { storePath: policy.replay.storePath }
    }
  };
}

function loadControllerPolicy(options = {}) {
  const policyPath = options.policyPath
    || path.join(options.controllerDir || PROTECTED_CONTROLLER_ROOT, POLICY_FILENAME);
  const allowUnprotectedPath = options.allowUnprotectedPath === true;

  if (!allowUnprotectedPath && !isInside(PROTECTED_CONTROLLER_ROOT, policyPath)) {
    return deny('CONTROLLER_POLICY_UNTRUSTED_PATH', `${policyPath} is outside ${PROTECTED_CONTROLLER_ROOT}`);
  }

  let raw;
  try {
    raw = fs.readFileSync(policyPath, 'utf8');
  } catch (err) {
    return deny('CONTROLLER_POLICY_UNAVAILABLE', String(err && err.message));
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return deny('CONTROLLER_POLICY_INVALID', 'policy is not valid JSON');
  }

  const result = validateControllerPolicy(parsed, { allowUnprotectedPath });
  if (!result.ok) return result;
  return { ...result, policyPath, policyDigest: crypto.createHash('sha256').update(raw, 'utf8').digest('hex') };
}

module.exports = {
  POLICY_SCHEMA,
  PROTECTED_CONTROLLER_ROOT,
  PROTECTED_PROBE_ROOT,
  POLICY_FILENAME,
  isInside,
  validateControllerPolicy,
  loadControllerPolicy
};
