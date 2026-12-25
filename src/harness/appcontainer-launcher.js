'use strict';

// Contained spawn path for Conductor.
//
// Every execution goes through here. Three guarantees, each fail-closed:
//   1. containment is resolved before any process is created; production with
//      absent or unverified containment refuses to spawn at all;
//   2. the child environment is rebuilt from an allowlist, so provider
//      credentials in the parent environment are never inherited;
//   3. the inference broker authorizes the request before spawn, so a
//      disallowed model or unknown purpose never reaches a process.
//
// The spawn implementation is injectable so the whole path is testable offline
// without creating a real AppContainer.

const { resolveContainment } = require('./containment-policy');
const { createBroker } = require('./inference-broker');

// Environment variables a contained child may inherit. Anything matching a
// credential shape is dropped even if it appears here.
const ENV_ALLOWLIST = [
  'PATH', 'PATHEXT', 'SystemRoot', 'SystemDrive', 'windir', 'TEMP', 'TMP',
  'COMSPEC', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS',
  'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'HOMEDRIVE', 'HOMEPATH'
];

const CREDENTIAL_PATTERN = /(API[_-]?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH|BEARER|SESSION|COOKIE|PRIVATE[_-]?KEY|OAUTH)/i;

function sanitizeEnv(parentEnv) {
  const src = parentEnv || {};
  const out = {};
  const dropped = [];
  for (const [k, v] of Object.entries(src)) {
    if (CREDENTIAL_PATTERN.test(k)) { dropped.push(k); continue; }
    if (!ENV_ALLOWLIST.includes(k)) { dropped.push(k); continue; }
    out[k] = v;
  }
  return { env: out, dropped };
}

function createContainedLauncher({
  mode,
  containment,
  testMode,
  allowedModels,
  allowedPurposes,
  broker,
  spawnImpl,
  parentEnv
} = {}) {
  const decision = resolveContainment({ mode, containment, testMode });
  const activeBroker = broker || createBroker({ allowedModels, allowedPurposes });
  const children = [];
  const events = [];

  function record(event) {
    events.push({ at: Date.now(), ...event });
  }

  // Authorize, then spawn. Returns { ok, code, pid } and never throws for a
  // policy denial — denial is a normal, reported outcome.
  function launch(request) {
    const req = request || {};

    if (!decision.ok) {
      record({ type: 'launch', ok: false, code: decision.code });
      return { ok: false, code: decision.code, pid: null };
    }

    const auth = activeBroker.authorize({ purpose: req.purpose, model: req.model });
    if (!auth.allowed) {
      record({ type: 'launch', ok: false, code: auth.code, purpose: req.purpose, model: req.model });
      return { ok: false, code: auth.code, pid: null };
    }

    if (typeof spawnImpl !== 'function') {
      record({ type: 'launch', ok: false, code: 'NO_SPAWN_IMPL' });
      return { ok: false, code: 'NO_SPAWN_IMPL', pid: null };
    }

    const { env, dropped } = sanitizeEnv(req.env || parentEnv);
    let child;
    try {
      child = spawnImpl({
        command: req.command,
        args: req.args || [],
        env,
        contained: decision.contained,
        cwd: req.cwd
      });
    } catch (err) {
      record({ type: 'launch', ok: false, code: 'SPAWN_FAILED', message: err && err.message });
      return { ok: false, code: 'SPAWN_FAILED', pid: null };
    }

    const entry = { pid: child && child.pid, child, droppedEnv: dropped, contained: decision.contained };
    children.push(entry);
    record({ type: 'launch', ok: true, code: 'SPAWNED', pid: entry.pid, contained: decision.contained, droppedEnv: dropped.length });
    return { ok: true, code: 'SPAWNED', pid: entry.pid, contained: decision.contained, droppedEnv: dropped };
  }

  // Terminate every child this launcher created. Returns the pids it signalled
  // and any that refused to die, so an orphan is reported rather than assumed.
  function shutdown() {
    const signalled = [];
    const survivors = [];
    for (const entry of children) {
      if (!entry.child) continue;
      try {
        if (typeof entry.child.kill === 'function') entry.child.kill('SIGKILL');
        signalled.push(entry.pid);
      } catch (err) {
        survivors.push(entry.pid);
      }
    }
    record({ type: 'shutdown', signalled, survivors });
    return { signalled, survivors, clean: survivors.length === 0 };
  }

  return {
    decision,
    broker: activeBroker,
    launch,
    shutdown,
    events,
    children,
    contained: decision.contained
  };
}

module.exports = { ENV_ALLOWLIST, CREDENTIAL_PATTERN, sanitizeEnv, createContainedLauncher };
