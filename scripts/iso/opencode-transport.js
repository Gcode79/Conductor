'use strict';

// LIVE OpenCode transport - the integration boundary (NOT part of the core).
// Spawns `opencode --standalone run` in an isolated environment and enforces
// benchmark budgets ON THE EVENT STREAM: absolute deadline, execution-call
// limit, token budget, and a zero-cost guard. The child is killed when any
// limit is exceeded - enforcement, not post-hoc recording.
//
// This file is deliberately outside src/core: the prototype never spawns
// processes itself. It is only exercised when the live gate is lifted.

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { evaluateBudget } = require('../../src/harness/budget-enforcement');
const { opencodeCommand } = require('./resolve-opencode');

function fold(events) {
  let calls = 0; let tokens = 0; let cost = 0; let firstTs; let lastTs;
  for (const e of events) {
    if (typeof e.timestamp === 'number') { if (firstTs === undefined) firstTs = e.timestamp; lastTs = e.timestamp; }
    if (e.type === 'tool_use') calls += 1;
    if (e.type === 'step_finish') { tokens += (e.part?.tokens?.input ?? 0) + (e.part?.tokens?.output ?? 0); cost += Number.isFinite(e.part?.cost) ? e.part.cost : 0; }
  }
  const durationMs = firstTs !== undefined && lastTs !== undefined ? Math.max(0, lastTs - firstTs) : 0;
  return { calls, tokens, durationMs, cost };
}

// Only these inherited variables reach the child. Credentials are never
// forwarded: a local trial must not be able to reach a billable provider.
const ENV_ALLOW = new Set([
  'PATH', 'Path', 'PATHEXT', 'SystemRoot', 'windir', 'ComSpec', 'SystemDrive',
  'TEMP', 'TMP', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS',
  'USERPROFILE', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'HOMEDRIVE', 'HOMEPATH',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME'
]);
const SECRET_NAME = /(API_KEY|APIKEY|_TOKEN|TOKEN$|SECRET|PASSWORD|PASSWD|CREDENTIAL|_AUTH$)/i;

function childEnv(base, envHome) {
  const env = {};
  for (const [key, value] of Object.entries(base)) {
    if (ENV_ALLOW.has(key)) env[key] = value;
  }
  env.PONYTAIL_DEFAULT_MODE = 'off';
  if (envHome) { env.USERPROFILE = envHome; env.HOME = envHome; }
  return env;
}

function createLiveTransport({ envHome, model, provider, limits = {}, rawDir, spawnImpl = spawn, tier = 'free', maxCost }) {
  let dispatchNo = 0;
  // Cumulative observed spend across dispatches on this transport (paid-tier
  // cap accounting). Missing cost accounting poisons the total to +Infinity
  // so a later paid dispatch fails closed instead of spending uncounted.
  let cumulativeCost = 0;
  return {
    id: 'opencode-live',
    run({ task, workspace, deadlineAt, limits: runLimits, tier: runTier, maxCost: runMaxCost }) {
      const effTier = runTier ?? tier;
      const effMaxCost = runMaxCost ?? maxCost;
      const effLimits = runLimits ?? limits;
      dispatchNo += 1;
      // Capture now: dispatches may overlap (parallel waves), and the evidence
      // filename is written from the async close handler below, by which time
      // dispatchNo may already have advanced. Numbering is initiation order.
      const thisDispatchNo = dispatchNo;
      // Explicit provider selection: no implicit default, no fallback.
      if (!provider) return Promise.resolve({ exitCode: null, events: [], killed: 'no provider selected - refusing dispatch' });
      if (!String(model).startsWith(`${provider}/`)) {
        return Promise.resolve({ exitCode: null, events: [], killed: `model ${model} does not belong to provider ${provider} - refusing dispatch` });
      }
      if (effTier === 'paid' && !(Number.isFinite(effMaxCost) && effMaxCost > 0)) {
        return Promise.resolve({ exitCode: null, events: [], killed: 'paid route without a registered spend cap - refusing dispatch' });
      }
      const env = childEnv(process.env, envHome);
      // The isolated trial workspace IS the process working directory.
      // The task is written to the workspace and referenced by a fixed short
      // message: task content never reaches the shell (no injection, no mangling).
      // Validate the model id before it reaches a command line (NEW-4;
      // argv spawn via resolve-opencode — no shell, no cwd PATH search).
      if (!/^[A-Za-z0-9._:/@-]+$/.test(String(model))) return Promise.resolve({ exitCode: null, events: [], killed: 'invalid model id' });
      try { fs.writeFileSync(path.join(workspace, 'PROMPT.md'), String(task || '')); } catch (err) {
        // Classify a workspace failure as a failed trial, not an unhandled rejection (NEW-5).
        return Promise.resolve({ exitCode: null, events: [], killed: `workspace write error: ${err.message}` });
      }
      const oc = opencodeCommand(['--standalone', 'run', '--format', 'json', '-m', model, 'Execute the task in PROMPT.md in the current workspace.'], { env, cwd: workspace });
      const child = spawnImpl(oc.command, oc.args, { env, cwd: workspace, stdio: ['ignore', 'pipe', 'pipe'] });
      const events = [];
      let dispatchCost = 0;
      let buf = '';
      let killed = null;
      const started = Date.now();
      // Trial-wide absolute deadline: fixed across dispatches, never restarted.
      const effectiveDeadline = deadlineAt ?? (started + (limits.deadlineMs ?? 900000));
      const remaining = () => Math.max(0, effectiveDeadline - Date.now());

      const kill = (reason) => {
        if (killed) return;
        killed = reason;
        // Terminate only the trial's own process tree (pid-scoped /T), so
        // unrelated OpenCode sessions, Ollama or commercial workloads are
        // never touched. Falls back to a single-process kill elsewhere.
        if (process.platform === 'win32' && child.pid) {
          try {
            const tk = spawnImpl('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
            if (tk && typeof tk.on === 'function') tk.on('error', () => { try { child.kill(); } catch { /* gone */ } });
            return;
          } catch { /* fall back below */ }
        }
        try { child.kill(); } catch { /* already gone */ }
      };

      child.on('error', (err) => { kill(`spawn error: ${err.message}`); });
      child.stdout.on('data', (chunk) => {
        buf += chunk;
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx); buf = buf.slice(idx + 1);
          let e; try { e = JSON.parse(line); } catch { continue; }
          events.push(e);
          if (e.type === 'step_finish' && Number.isFinite(e.part?.cost)) {
            dispatchCost += e.part.cost;
            if (effTier === 'paid') {
              if (cumulativeCost + dispatchCost > effMaxCost) kill(`paid route spend budget exceeded (${cumulativeCost + dispatchCost} > ${effMaxCost})`);
            } else if (e.part.cost > 0) kill(`non-zero cost observed (${e.part.cost}) - paid fallback refused`);
          }
          const consumed = fold(events);
          const b = evaluateBudget({ limits: effLimits, consumed });
          if (!b.ok) kill(`budget exceeded mid-stream: ${b.violations.join('; ')}`);
          if (remaining() === 0) kill('absolute deadline exceeded (trial-wide, mid-stream)');
        }
      });

      return new Promise((resolve) => {
        const watchdog = setTimeout(() => kill('absolute deadline exceeded (trial-wide)'), remaining());
        child.on('close', (code) => {
          clearTimeout(watchdog);
          // Persist raw execution evidence per dispatch (equivalent to A/B).
          if (rawDir) {
            try { fs.mkdirSync(rawDir, { recursive: true }); fs.writeFileSync(path.join(rawDir, `dispatch-${thisDispatchNo}.jsonl`), events.map((e) => JSON.stringify(e)).join('\n') + '\n'); } catch { /* evidence write must not mask the result */ }
          }
          // Fold this dispatch into the cumulative spend ledger. Unknown
          // accounting (no step_finish, or a step_finish without finite
          // cost) poisons the total: uncounted spend must never look free.
          const finishes = events.filter((e) => e.type === 'step_finish');
          const accountingKnown = finishes.length > 0 && finishes.every((e) => Number.isFinite(e.part?.cost));
          cumulativeCost = accountingKnown ? cumulativeCost + dispatchCost : Number.POSITIVE_INFINITY;
          resolve({ exitCode: code, events, killed, cost: dispatchCost, costKnown: accountingKnown, cumulativeCost });
        });
      });
    }
  };
}

module.exports = { createLiveTransport, fold, childEnv, ENV_ALLOW, SECRET_NAME };
