'use strict';

// Attestation orchestration policy (Kilo F-03).
//
// Pure decision functions for the elevated LOCAL SERVICE probe: where evidence
// may be stored, how cleanup is ordered, how a probe is bound to one run, how
// the Windows execution limit relates to the orchestrator deadline, and how a
// task name and registration are constrained.
//
// Nothing here registers a task, stops a process, creates a directory, reads a
// protected file or elevates. Every operating-system effect is described as a
// plan step for the caller to execute, so the policy is reviewable and testable
// offline.

const path = require('node:path');

const HEX64 = /^[0-9a-f]{64}$/;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const TASK_NAME_MAX = 128;
const TASK_NAME_PREFIX = 'ConductorOpsProbe-';

function deny(code, detail) {
  return { ok: false, code, detail: detail || null };
}

function isWindowsPath(p) {
  return /^[A-Za-z]:[\\/]/.test(p) || /^\\\\/.test(p);
}

function flavour(p) {
  return isWindowsPath(p) ? path.win32 : path.posix;
}

function isInside(root, target) {
  const impl = flavour(root);
  const rel = impl.relative(impl.resolve(root), impl.resolve(target));
  return rel === '' || (!rel.startsWith('..') && !impl.isAbsolute(rel));
}

function hasTraversal(value) {
  return String(value)
    .split(/[\\/]/)
    .some((segment) => segment.trim() === '..');
}

// Evidence must land in an operator-authorized root that is absolute, outside
// the temporary workspace and reachable only through a bounded run token. A
// destination that cannot be protected is refused rather than downgraded.
function resolveEvidenceDestination({ authorizedRoot, runId, tempRoot, resolve } = {}) {
  if (typeof authorizedRoot !== 'string' || authorizedRoot.trim() === '') {
    return deny('EVIDENCE_ROOT_ABSENT');
  }
  const impl = flavour(authorizedRoot);
  if (!impl.isAbsolute(authorizedRoot)) return deny('EVIDENCE_ROOT_NOT_ABSOLUTE');
  if (typeof tempRoot === 'string' && tempRoot.trim() !== '' && isInside(tempRoot, authorizedRoot)) {
    return deny('EVIDENCE_INSIDE_TEMP');
  }
  if (typeof runId !== 'string' || !RUN_ID.test(runId) || hasTraversal(runId)) {
    return deny('EVIDENCE_RUN_ID_INVALID');
  }
  const joined = impl.join(impl.resolve(authorizedRoot), runId);
  if (!isInside(authorizedRoot, joined)) return deny('EVIDENCE_PATH_TRAVERSAL');
  if (typeof resolve === 'function') {
    const resolved = resolve(joined);
    if (typeof resolved !== 'string' || !isInside(authorizedRoot, resolved)) {
      return deny('EVIDENCE_PATH_TRAVERSAL');
    }
  }
  return { ok: true, code: 'EVIDENCE_OK', detail: null, path: joined };
}

// Cleanup is ordered so the task cannot restart work after its directory is
// removed: stop, unregister, kill the process tree, remove the workspace, then
// retain evidence. Retained evidence is reported separately from residue.
function planCleanup({
  taskRegistered = false,
  taskRunning = false,
  probeDir = null,
  evidenceDir = null,
  outcome = 'SUCCESS',
  stopFailed = false,
  removeFailed = false
} = {}) {
  const steps = [];
  let order = 1;
  const push = (action, target) => steps.push({ order: order++, action, target: target || null });

  if (taskRegistered) {
    push('STOP_TASK', taskRunning ? 'RUNNING' : 'NOT_RUNNING');
    push('UNREGISTER_TASK', null);
  }
  push('KILL_PROCESS_TREE', null);
  if (probeDir) push('REMOVE_PROBE_DIR', probeDir);
  if (evidenceDir) push('RETAIN_EVIDENCE', evidenceDir);

  const residue = [];
  if (stopFailed) residue.push('TASK_STILL_RUNNING');
  if (removeFailed) residue.push('PROBE_DIR_REMAINS');

  return {
    outcome,
    steps,
    residue,
    retained: evidenceDir || null,
    clean: residue.length === 0
  };
}

// A probe result is only evidence for the run it was issued for. The run
// identity is derived from the request's own issue instant and challenge, so a
// directory name or timestamp alone cannot stand in for the binding.
function runIdFromRequest(request) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})/.exec(String(request.issuedAt || ''));
  if (!m) return null;
  return `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}${m[6]}Z-${String(request.challenge).slice(0, 8)}`;
}

function defaultValidate(request, opts) {
  // Loaded lazily so this module carries no load-time dependency on scripts/.
  const runbound = require('../../scripts/iso/ops-probe-runbound-payload.js');
  return runbound.validateRequest(request, opts);
}

function bindEvidence({
  request,
  runId,
  payloadSha256,
  sourceSha256,
  evidenceSha256,
  expected,
  consumed = [],
  nowMs = Date.now(),
  validate = defaultValidate
} = {}) {
  const verdict = validate(request, { nowMs });
  if (!verdict || verdict.ok !== true) return deny('BIND_REQUEST_INVALID', verdict && verdict.code);

  if (Array.isArray(consumed) && consumed.includes(request.challenge)) return deny('BIND_REPLAY');

  const expectedRunId = runIdFromRequest(request);
  if (!expectedRunId || runId !== expectedRunId) return deny('BIND_RUN_MISMATCH', expectedRunId);

  const want = expected || { payloadSha256, sourceSha256, evidenceSha256 };
  if (!HEX64.test(String(payloadSha256 || '')) || payloadSha256 !== want.payloadSha256) {
    return deny('BIND_PAYLOAD_MISMATCH');
  }
  if (!HEX64.test(String(sourceSha256 || '')) || sourceSha256 !== want.sourceSha256) {
    return deny('BIND_SOURCE_MISMATCH');
  }
  if (!HEX64.test(String(evidenceSha256 || '')) || evidenceSha256 !== want.evidenceSha256) {
    return deny('BIND_EVIDENCE_MISMATCH');
  }

  return {
    ok: true,
    code: 'BIND_OK',
    detail: null,
    binding: {
      runId,
      challenge: request.challenge,
      sourceCommit: request.sourceCommit,
      successorDigest: request.successorDigest,
      payloadSha256,
      sourceSha256,
      evidenceSha256
    }
  };
}

// Windows enforces its own execution limit independently of the orchestrator
// deadline. Both must sit under the authorization ceiling, and the Windows limit
// must not outlive the orchestrator so a stuck task cannot outrun cleanup.
function resolveTaskTimeout({
  orchestratorDeadlineSeconds,
  taskExecutionLimitSeconds,
  ceilingSeconds
} = {}) {
  const values = [orchestratorDeadlineSeconds, taskExecutionLimitSeconds, ceilingSeconds];
  if (!values.every((v) => Number.isSafeInteger(v) && v > 0)) return deny('TIMEOUT_INVALID');
  if (orchestratorDeadlineSeconds > ceilingSeconds) return deny('TIMEOUT_EXCEEDS_CEILING', 'orchestrator');
  if (taskExecutionLimitSeconds > ceilingSeconds) return deny('TIMEOUT_EXCEEDS_CEILING', 'task');
  if (taskExecutionLimitSeconds > orchestratorDeadlineSeconds) return deny('TIMEOUT_NOT_INDEPENDENT');
  return {
    ok: true,
    code: 'TIMEOUT_OK',
    detail: null,
    orchestrator: orchestratorDeadlineSeconds,
    task: taskExecutionLimitSeconds,
    ceiling: ceilingSeconds
  };
}

// A second-granularity timestamp can name two runs identically. The name must
// carry a nonce so a collision is refused rather than silently overwritten.
function resolveTaskName({ runId, nonce } = {}) {
  if (typeof runId !== 'string' || !RUN_ID.test(runId) || hasTraversal(runId)) {
    return deny('TASK_NAME_INVALID', 'runId');
  }
  if (typeof nonce !== 'string' || nonce.trim() === '' || !/^[A-Za-z0-9]+$/.test(nonce) || nonce.length < 4) {
    return deny('TASK_NAME_COLLISION_RISK');
  }
  if (nonce.length > 64) return deny('TASK_NAME_INVALID', 'nonce');
  const name = `${TASK_NAME_PREFIX}${runId}-${nonce}`;
  if (name.length > TASK_NAME_MAX) return deny('TASK_NAME_INVALID', 'length');
  return { ok: true, code: 'TASK_NAME_OK', detail: null, name };
}

// -Force would replace a task this run did not create, so it is refused outright
// rather than relied upon to be harmless.
function validateTaskRegistration({ force = false, existingTask = null } = {}) {
  if (force === true) return deny('TASK_FORCE_FORBIDDEN');
  if (existingTask) return deny('TASK_ALREADY_EXISTS');
  return { ok: true, code: 'TASK_REGISTRATION_OK', detail: null };
}

module.exports = {
  resolveEvidenceDestination,
  planCleanup,
  bindEvidence,
  resolveTaskTimeout,
  resolveTaskName,
  validateTaskRegistration,
  runIdFromRequest,
  isInside,
  hasTraversal,
  HEX64,
  RUN_ID,
  TASK_NAME_MAX,
  TASK_NAME_PREFIX
};
