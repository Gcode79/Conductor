'use strict';

// Kilo execution transport. Spawns the Kilo CLI in headless JSON mode and
// returns the raw event stream. This module owns process lifecycle only:
// discovery, credential isolation, deadline + stall enforcement and orphan prevention.
// It performs no policy, budget or evidence decisions - the adapter does.

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

// Only these inherited variables reach the child. Provider credentials are
// never forwarded: a dispatch must not be able to reach a billable provider
// through an inherited key.
const ENV_ALLOW = new Set([
  'PATH', 'Path', 'PATHEXT', 'SystemRoot', 'windir', 'ComSpec', 'SystemDrive',
  'TEMP', 'TMP', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS',
  'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME'
]);
const SECRET_NAME = /(API_KEY|APIKEY|_TOKEN|TOKEN$|SECRET|PASSWORD|PASSWD|CREDENTIAL|_AUTH$)/i;

const MIN_VERSION = [7, 11, 0];
const MAX_MAJOR = 8;

function childEnv(base, envHome) {
  const env = {};
  for (const [key, value] of Object.entries(base)) {
    if (ENV_ALLOW.has(key)) env[key] = value;
  }
  if (envHome) {
    env.USERPROFILE = envHome;
    env.HOME = envHome;
    env.APPDATA = path.join(envHome, 'AppData', 'Roaming');
    env.LOCALAPPDATA = path.join(envHome, 'AppData', 'Local');
    env.XDG_CONFIG_HOME = path.join(envHome, '.config');
    env.XDG_DATA_HOME = path.join(envHome, '.local', 'share');
    env.XDG_STATE_HOME = path.join(envHome, '.local', 'state');
    env.XDG_CACHE_HOME = path.join(envHome, '.cache');
  }
  return env;
}

function leakedSecrets(env) {
  return Object.keys(env).filter((k) => SECRET_NAME.test(k));
}

// Discovery is explicit: an operator-supplied path wins, otherwise the known
// extension locations are probed newest-first. No PATH lookup, so a stray
// binary cannot be picked up implicitly.
function discoverKilo({ explicit, base = process.env } = {}) {
  if (explicit) {
    return fs.existsSync(explicit)
      ? { ok: true, path: explicit, source: 'explicit' }
      : { ok: false, reason: `configured kilo path does not exist: ${explicit}` };
  }
  const roots = [path.join(base.USERPROFILE || '', '.vscode', 'extensions')];
  const found = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const dir of fs.readdirSync(root)) {
      if (!/^kilocode\.kilo-code-/.test(dir)) continue;
      const exe = path.join(root, dir, 'bin', 'kilo.exe');
      if (fs.existsSync(exe)) found.push({ dir, exe });
    }
  }
  if (found.length === 0) return { ok: false, reason: 'kilo executable not found in any known extension location' };
  found.sort((a, b) => b.dir.localeCompare(a.dir, undefined, { numeric: true }));
  return { ok: true, path: found[0].exe, source: 'discovered', candidates: found.map((f) => f.dir) };
}

function parseVersion(text) {
  const m = String(text).match(/(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function versionCompatible(v) {
  if (!v) return { ok: false, reason: 'unparseable kilo version' };
  const [maj, min, pat] = v;
  if (maj >= MAX_MAJOR) return { ok: false, reason: `kilo ${v.join('.')} is a major version beyond the verified range` };
  const below = maj < MIN_VERSION[0]
    || (maj === MIN_VERSION[0] && min < MIN_VERSION[1])
    || (maj === MIN_VERSION[0] && min === MIN_VERSION[1] && pat < MIN_VERSION[2]);
  if (below) return { ok: false, reason: `kilo ${v.join('.')} is below the verified minimum ${MIN_VERSION.join('.')}` };
  return { ok: true };
}

function createKiloTransport({ kiloPath, envHome, spawnImpl = spawn, killImpl, verifyImpl, timeoutGraceMs = 5000 } = {}) {
  const cache = { version: null, checked: false };
  let active = null;
  // Cumulative observed spend across dispatches (paid-tier cap accounting).
  // Unknown accounting poisons the total to +Infinity (fail closed).
  let cumulativeCost = 0;

  function verify() {
    if (cache.checked) return cache.result;
    if (verifyImpl) { cache.checked = true; cache.result = verifyImpl(); cache.version = cache.result.version ?? null; return cache.result; }
    const found = discoverKilo({ explicit: kiloPath });
    if (!found.ok) { cache.checked = true; cache.result = found; return found; }
    const probe = spawnSync(found.path, ['--version'], { encoding: 'utf8', timeout: 30000, env: childEnv(process.env, envHome) });
    const version = parseVersion(`${probe.stdout || ''}${probe.stderr || ''}`);
    const compat = versionCompatible(version);
    cache.checked = true;
    cache.version = version;
    cache.result = compat.ok
      ? { ok: true, path: found.path, version, source: found.source }
      : { ok: false, reason: compat.reason, path: found.path, version };
    return cache.result;
  }

  function killTree(pid) {
    if (!pid) return;
    // /T kills the whole tree so no grandchild survives as an orphan.
    if (killImpl) { killImpl(pid); return; }
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  }

  function cancel() {
    if (active) { active.cancelled = true; killTree(active.pid); }
  }

  async function run({ model, agent, task, workspace, deadlineAt, timeoutMs, stallMs, tier = 'free', maxCost, auto = false }) {
    const verified = verify();
    if (!verified.ok) return { exitCode: null, events: [], killed: `kilo unavailable: ${verified.reason}`, unavailable: true };
    if (!agent) return { exitCode: null, events: [], killed: 'no agent selected - refusing dispatch', unavailable: true };
    if (!model) return { exitCode: null, events: [], killed: 'no model selected - refusing dispatch', unavailable: true };
    if (tier === 'paid' && !(Number.isFinite(maxCost) && maxCost > 0)) {
      return { exitCode: null, events: [], killed: 'paid route without a registered spend cap - refusing dispatch', unavailable: true };
    }

    const env = childEnv(process.env, envHome);
    const leaked = leakedSecrets(env);
    if (leaked.length > 0) return { exitCode: null, events: [], killed: `credential isolation violated: ${leaked.join(',')}`, unavailable: true };

    const budgetMs = deadlineAt !== undefined ? Math.max(0, deadlineAt - Date.now()) : timeoutMs;
    if (budgetMs !== undefined && budgetMs <= 0) return { exitCode: null, events: [], killed: 'deadline already exceeded before dispatch', unavailable: true };

    // --auto approves permission prompts autonomously headless. Off by
    // default (an 'ask' permission auto-rejects the run, fail-closed);
    // callers pass it only for explicitly operator-invoked headless runs
    // in a real home whose permissions would otherwise prompt (combined
    // comparison arm). Isolated homes need no approval and never set it.
    const args = ['run', ...(auto ? ['--auto'] : []), '--format', 'json', '-m', model, '--agent', agent, task];
    const child = spawnImpl(verified.path, args, {
      cwd: workspace,
      env,
      // stdin closed: an open pipe makes the CLI wait for input forever.
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    active = { pid: child.pid, cancelled: false };

    let raw = '';
    let lastOutputAt = Date.now();
    const noteOutput = () => { lastOutputAt = Date.now(); };
    child.stdout.on('data', (d) => { raw += d; noteOutput(); });
    child.stderr.on('data', (d) => { raw += d; noteOutput(); });

    let killed = null;
    const timer = budgetMs !== undefined
      ? setTimeout(() => { if (!killed) killed = `deadline ${budgetMs}ms exceeded`; killTree(child.pid); }, budgetMs)
      : null;
    // Stall watchdog (opt-in, Phase 4b): a child that emits nothing for
    // stallMs is killed and attributed as stalled instead of burning
    // the whole deadline in a silent retry loop (observed shape:
    // credential cooling — Kilo retries on a ~60s cadence with no
    // stdout progress until the deadline kill). First kill reason wins.
    const stall = Number.isFinite(stallMs) && stallMs > 0 ? Math.floor(stallMs) : 0;
    const stallTimer = stall > 0
      ? setInterval(() => {
          if (!killed && Date.now() - lastOutputAt >= stall) {
            killed = `stalled: no output for ${stall}ms`;
            killTree(child.pid);
          }
        }, Math.max(10, Math.min(1000, Math.floor(stall / 4))))
      : null;

    const exitCode = await new Promise((resolve) => {
      child.on('error', (e) => { raw += `spawn error: ${e.message}`; resolve(null); });
      child.on('close', resolve);
    });
    if (timer) clearTimeout(timer);
    if (stallTimer) clearInterval(stallTimer);
    const cancelled = active?.cancelled === true;
    active = null;

    const events = [];
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try { events.push(JSON.parse(line)); } catch { /* non-JSON diagnostic line */ }
    }
    // Paid-tier spend accounting: fold this dispatch into the cumulative
    // total and enforce the registered cap. The Kilo stream is buffered
    // whole-process (the adapter applies the same cumulative gate before
    // accepting evidence), so cap breach reports as killed here and the
    // adapter maps it to budget_exceeded with no evidence accepted.
    const finishes = events.filter((e) => e.type === 'step_finish');
    const costKnown = finishes.length > 0 && finishes.every((e) => Number.isFinite(e.part?.cost));
    const dispatchCost = costKnown ? finishes.reduce((sum, e) => sum + e.part.cost, 0) : 0;
    cumulativeCost = costKnown ? cumulativeCost + dispatchCost : Number.POSITIVE_INFINITY;
    let spendKilled = null;
    if (tier === 'paid' && cumulativeCost > maxCost) {
      spendKilled = `paid route spend budget exceeded (${cumulativeCost} > ${maxCost})`;
    }
    return {
      exitCode,
      events,
      killed: killed || spendKilled || (cancelled ? 'cancelled by operator' : null),
      cancelled,
      rawBytes: raw.length,
      cost: dispatchCost,
      costKnown,
      cumulativeCost
    };
  }

  return { id: 'kilo', run, cancel, verify, version: () => cache.version, activePid: () => active?.pid ?? null };
}

module.exports = {
  createKiloTransport, discoverKilo, childEnv, leakedSecrets,
  parseVersion, versionCompatible, ENV_ALLOW, SECRET_NAME, MIN_VERSION
};
