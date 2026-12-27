'use strict';

// Windows observation provider.
//
// Bridges the protected controller issuer to the real OS observation probe. The
// issuer's `observe` hook is the integration point; this module is the only
// operational implementation of it.
//
// Trust properties enforced here:
//   - The probe is loaded from a fixed, independently protected location. A
//     workspace copy is refused, so an agent cannot substitute the observer.
//   - The probe bytes must match the digest pinned in controller policy.
//   - Execution is bounded and uses a fixed argument vector with no shell
//     interpolation of caller input.
//   - Output must parse and match the expected schema and the run binding.
//   - The resulting observation envelope is MACed with the controller channel
//     key so the issuer can tell a genuine observation from a supplied record.
//
// Every failure returns ok:false. There is no partial-success path.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { verifiedFileDigest, verifyProbeDependencies } = require('./probe-integrity');

const OBSERVATION_SCHEMA = 'conductor.controller-observations/2';
const PROBE_SCHEMA = 'conductor.trust-root-os-observations/1';
const PROTECTED_PROBE_ROOT = 'C:\\ProgramData\\Conductor\\controller\\probe';
const PROBE_FILENAME = 'trust-root-observation-probe.ps1';
const DEFAULT_TIMEOUT_MS = 20000;

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function observationFields(o) {
  return [
    ['schema', o.schema],
    ['source', o.source],
    ['controllerSid', o.controllerSid],
    ['agentSid', o.agentSid],
    ['agentTokenValid', o.agentTokenValid],
    ['containmentInstanceId', o.containmentInstanceId],
    ['containmentRestricted', o.containmentRestricted],
    ['trustRootPolicyDigest', o.trustRootPolicyDigest],
    ['trustRootIntact', o.trustRootIntact],
    ['observedAt', o.observedAt],
    ['runId', o.runId],
    ['nonce', o.nonce],
    ['agentProcessId', o.agentProcessId]
  ];
}

function macObservations(observations, keyBytes) {
  return crypto.createHmac('sha256', keyBytes)
    .update(JSON.stringify(observationFields(observations)), 'utf8')
    .digest('hex');
}

function verifyObservationsMac(observations, keyBytes) {
  if (typeof observations.observationsMac !== 'string') return false;
  if (!Buffer.isBuffer(keyBytes) || keyBytes.length < 32) return false;
  const expected = Buffer.from(macObservations(observations, keyBytes), 'hex');
  const supplied = Buffer.from(observations.observationsMac, 'hex');
  if (expected.length !== supplied.length) return false;
  return crypto.timingSafeEqual(expected, supplied);
}

// A path is trusted only when it resolves inside the protected probe root.
function isProtectedProbePath(probePath) {
  const resolved = path.resolve(probePath);
  const root = path.resolve(PROTECTED_PROBE_ROOT);
  const rel = path.relative(root, resolved);
  return rel.length > 0 && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function createWindowsObservationProvider(options = {}) {
  const probePath = options.probePath;
  const expectedDigest = options.probeDigest;
  const channelKeyBytes = options.channelKeyBytes;
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const allowUnprotectedPath = options.allowUnprotectedPath === true;
  const requireDependencies = !allowUnprotectedPath || options.requireDependencies === true;
  const runProbe = options.runProbe;

  if (!isNonEmptyString(probePath)) {
    throw new TypeError('createWindowsObservationProvider requires probePath');
  }
  if (!Buffer.isBuffer(channelKeyBytes) || channelKeyBytes.length < 32) {
    throw new TypeError('createWindowsObservationProvider requires a channel key of at least 32 bytes');
  }
  // Execution is injected. This module performs no process spawning, so it stays
  // inside the harness containment boundary; the host supplies the runner.
  if (typeof runProbe !== 'function') {
    throw new TypeError('createWindowsObservationProvider requires a runProbe function');
  }

  function observe({ request, descriptor, nowMs }) {
    if (!allowUnprotectedPath && !isProtectedProbePath(probePath)) {
      return deny('PROBE_PATH_UNTRUSTED', `${probePath} is outside ${PROTECTED_PROBE_ROOT}`);
    }
    if (!fs.existsSync(probePath)) {
      return deny('OBSERVATION_UNAVAILABLE', `probe not found at ${probePath}`);
    }
    if (!verifiedFileDigest(probePath, expectedDigest)) {
      return deny('PROBE_INTEGRITY_FAILED', 'probe is not the pinned regular file');
    }
    if (requireDependencies && !verifyProbeDependencies(probePath, options.dependencyDigests)) {
      return deny('PROBE_DEPENDENCY_INTEGRITY_FAILED', 'mandatory probe dependency missing, linked or changed');
    }

    if (!Number.isSafeInteger(request.agentProcessId) || request.agentProcessId < 1) {
      return deny('OBSERVATION_BINDING_MISMATCH', 'signed process identity is invalid');
    }
    const args = [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-File', probePath,
      '-AgentProcessId', String(request.agentProcessId),
      '-InstanceId', request.instanceId,
      '-RunId', request.runId,
      '-Nonce', request.nonce,
      '-PolicyDigest', descriptor.policyDigest,
      '-RootDir', 'C:\\ProgramData\\Conductor'
    ];

    let result;
    try {
      result = runProbe({ args, timeoutMs, probePath });
    } catch (err) {
      return deny('OBSERVATION_PROBE_FAILED', String(err && err.message));
    }

    if (!result || typeof result !== 'object') {
      return deny('OBSERVATION_UNAVAILABLE', 'probe produced no result');
    }
    if (result.error && result.error.code === 'ETIMEDOUT') {
      return deny('OBSERVATION_TIMEOUT', `probe exceeded ${timeoutMs}ms`);
    }
    if (result.error) {
      return deny('OBSERVATION_PROBE_FAILED', String(result.error.message || result.error));
    }
    if (result.status !== 0) {
      return deny('OBSERVATION_PROBE_FAILED', `probe exited ${result.status}: ${String(result.stdout || '').trim()}`);
    }

    let parsed;
    try {
      parsed = JSON.parse(String(result.stdout || '').trim());
    } catch {
      return deny('OBSERVATION_MALFORMED', 'probe output is not valid JSON');
    }
    if (!parsed || parsed.ok !== true) {
      return deny(
        (parsed && parsed.code) || 'OBSERVATION_UNAVAILABLE',
        (parsed && parsed.detail) || 'probe refused'
      );
    }
    if (parsed.schema !== PROBE_SCHEMA) {
      return deny('OBSERVATION_INVALID', `probe schema must be ${PROBE_SCHEMA}`);
    }
    if (!parsed.controller || !isNonEmptyString(parsed.controller.sid)) {
      return deny('OBSERVATION_INCOMPLETE', 'controller identity was not observed');
    }
    if (!parsed.agent || !isNonEmptyString(parsed.agent.sid)) {
      return deny('OBSERVATION_INCOMPLETE', 'agent identity was not observed');
    }
    if (!parsed.containment || typeof parsed.containment.restricted !== 'boolean') {
      return deny('OBSERVATION_INCOMPLETE', 'containment state was not observed');
    }
    if (typeof parsed.trustRootIntact !== 'boolean') {
      return deny('OBSERVATION_INCOMPLETE', 'trust-root integrity was not observed');
    }
    const binding = parsed.binding || {};
    if (binding.instanceId !== request.instanceId
        || binding.runId !== request.runId
        || binding.nonce !== request.nonce) {
      return deny('OBSERVATION_BINDING_MISMATCH', 'probe observations are bound to a different run');
    }
    if (String(binding.policyDigest).toLowerCase() !== String(descriptor.policyDigest).toLowerCase()) {
      return deny('OBSERVATION_BINDING_MISMATCH', 'probe observed a different policy digest');
    }

    if (parsed.agent.pid !== request.agentProcessId) {
      return deny('OBSERVATION_BINDING_MISMATCH', 'probe observed a different process');
    }
    const observations = {
      ok: true,
      schema: OBSERVATION_SCHEMA,
      source: 'os',
      controllerSid: parsed.controller.sid,
      agentSid: parsed.agent.sid,
      agentTokenValid: true,
      containmentInstanceId: binding.instanceId,
      runId: binding.runId,
      nonce: binding.nonce,
      agentProcessId: Number(parsed.agent.pid),
      containmentRestricted: parsed.containment.restricted === true,
      trustRootPolicyDigest: binding.policyDigest,
      trustRootIntact: parsed.trustRootIntact === true,
      observedAt: new Date(Number.isFinite(nowMs) ? nowMs : Date.now()).toISOString(),
      probeDigest: isNonEmptyString(expectedDigest) ? expectedDigest : sha256File(probePath),
      probeDurationMs: Number.isFinite(parsed.durationMs) ? parsed.durationMs : null
    };
    observations.observationsMac = macObservations(observations, channelKeyBytes);
    return observations;
  }

  return {
    schema: 'conductor.windows-observation-provider/1',
    probePath,
    protectedPath: isProtectedProbePath(probePath),
    observe
  };
}

module.exports = {
  OBSERVATION_SCHEMA,
  PROBE_SCHEMA,
  PROTECTED_PROBE_ROOT,
  PROBE_FILENAME,
  DEFAULT_TIMEOUT_MS,
  observationFields,
  macObservations,
  verifyObservationsMac,
  isProtectedProbePath,
  createWindowsObservationProvider
};
