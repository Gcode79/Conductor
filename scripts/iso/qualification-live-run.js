'use strict';

// Single-session orchestrator for one authorized anonymous qualification
// run (activation Step 4).
//
// Why this exists: the r23 supervisor deliberately does not launch
// Windows Sandbox — it waits for sandbox-ready.txt — so the operator
// had to choreograph two terminals by hand. Two consumed authorizations
// were burned on SANDBOX_NOT_READY purely on launch timing. This
// orchestrator removes the human from the loop:
//
//   1. verify the minted authorization loads and is unconsumed, and
//      that no other Windows Sandbox VM is running (single-instance) —
//      refusals here happen BEFORE anything is spawned or consumed;
//   2. pre-generate the run-specific .wsb for the authorized run id;
//   3. spawn the supervisor (scripts/iso/qualification-run-r23.js),
//      which runs preflight, consumes the authorization, and prepares
//      the results dir;
//   4. the moment run-id.txt appears, launch Windows Sandbox with the
//      pre-generated .wsb — seconds into the 300s readiness window;
//   5. await the supervisor's exit and pass its verdict/code through.
//
// Minting stays a separate operator act (qualification-authorize.js
// --authorize); this script never mints and never widens a limit. The
// supervisor remains the sole authority for budget/deadline/dispatch.
//
// Usage: node scripts/iso/qualification-live-run.js --authorize-run

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const auth = require(path.join(__dirname, '..', '..', 'src', 'harness', 'qualification-authorization.js'));
const supervisor = require('./qualification-run.js');
const wsbGen = require('./qualification-wsb.js');

const ROOT = path.resolve(__dirname, '..', '..');
const SUPERVISOR_SCRIPT = path.join(__dirname, 'qualification-run-r23.js');
const SANDBOX_EXE = 'C:\\Windows\\System32\\WindowsSandbox.exe';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForPreparedDir(dir, {
  timeoutMs = 120000, pollMs = 500, isAlive = null,
  existsImpl = fs.existsSync, sleepImpl = sleep,
} = {}) {
  const marker = path.join(dir, supervisor.RUN_ID_NAME);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsImpl(marker)) return true;
    if (isAlive && !isAlive()) return false;
    await sleepImpl(pollMs);
  }
  return existsImpl(marker);
}

function defaultSandboxBusy() {
  try {
    const r = spawnSync('powershell.exe', [
      '-NoProfile', '-Command',
      "if (Get-Process vmwp -ErrorAction SilentlyContinue) { 'BUSY' }",
    ], { encoding: 'utf8', timeout: 30000 });
    return String(r.stdout || '').includes('BUSY');
  } catch {
    return false;
  }
}

async function orchestrate({
  nowMs = Date.now(),
  spawnImpl = spawn,
  sandboxBusyImpl = defaultSandboxBusy,
  writeWsbImpl = (runId) => wsbGen.writeWsb({ runId }),
  loadImpl = (opts) => auth.loadAuthorization(opts),
  consumeDir = auth.CONSUME_DIR,
  resultsDirForImpl = (runId) => supervisor.resultsDirFor(runId),
  preparedTimeoutMs = 120000,
  logImpl = () => {},
} = {}) {
  const loaded = loadImpl({ nowMs });
  if (!loaded.ok) return { ok: false, code: loaded.code, detail: loaded.detail || null };
  const runId = loaded.runId;

  if (fs.existsSync(path.join(consumeDir, `${runId}.json`))) {
    return { ok: false, code: 'AUTHORIZATION_ALREADY_CONSUMED', detail: runId };
  }
  if (sandboxBusyImpl()) {
    return { ok: false, code: 'SANDBOX_BUSY', detail: 'a Windows Sandbox VM is already running (single-instance); close it first' };
  }
  const dir = resultsDirForImpl(runId);
  if (!dir) return { ok: false, code: 'RESULTS_DIR_INVALID', detail: runId };

  const wsb = writeWsbImpl(runId);
  if (!wsb || wsb.ok !== true) {
    return { ok: false, code: (wsb && wsb.code) || 'WSB_WRITE_FAILED', detail: (wsb && wsb.path) || null };
  }

  const child = spawnImpl(process.execPath, [SUPERVISOR_SCRIPT], {
    cwd: ROOT, stdio: 'inherit', windowsHide: false,
  });
  logImpl(`live-run: supervisor spawned (pid ${child.pid})`);
  let exited = false;
  let exitCode = null;
  const exitPromise = new Promise((resolve) => {
    child.on('exit', (code) => { exited = true; exitCode = code; resolve(code); });
  });

  const prepared = await waitForPreparedDir(dir, {
    timeoutMs: preparedTimeoutMs,
    isAlive: () => !exited,
  });
  if (!prepared) {
    if (!exited) {
      try { child.kill(); } catch { /* already gone */ }
      await exitPromise;
      return { ok: false, code: 'PREPARE_TIMEOUT', detail: `${preparedTimeoutMs}ms waiting for ${supervisor.RUN_ID_NAME}`, runId, exitCode };
    }
    await exitPromise;
    return { ok: false, code: 'SUPERVISOR_EXITED_BEFORE_PREPARE', detail: `supervisor exit ${exitCode}`, runId, exitCode };
  }

  logImpl('live-run: run dir prepared; launching sandbox');
  const sandbox = spawnImpl(SANDBOX_EXE, [wsb.path], { detached: true, stdio: 'ignore', windowsHide: false });
  if (sandbox && typeof sandbox.unref === 'function') sandbox.unref();
  logImpl('live-run: sandbox launched; awaiting supervisor verdict');

  await exitPromise;
  logImpl(`live-run: supervisor exited code=${exitCode}`);
  return {
    ok: exitCode === 0,
    code: exitCode === 0 ? 'CORRELATED' : 'SUPERVISOR_FAILED',
    runId, resultsDir: dir, wsbPath: wsb.path, exitCode,
  };
}

async function main(argv) {
  if (!argv.includes('--authorize-run')) {
    process.stderr.write('REFUSED OPERATOR_AUTHORIZATION_REQUIRED :: pass --authorize-run to launch one supervised qualification run (mint first with qualification-authorize.js --authorize)\n');
    return 2;
  }
  const result = await orchestrate({ logImpl: (m) => process.stderr.write(m + '\n') });
  process.stdout.write(JSON.stringify(result) + '\n');
  return result.ok ? 0 : (Number.isInteger(result.exitCode) ? result.exitCode : 9);
}

if (require.main === module) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e) => { process.stderr.write(`${e.stack || e}\n`); process.exit(9); },
  );
}

module.exports = { orchestrate, waitForPreparedDir, defaultSandboxBusy, SUPERVISOR_SCRIPT, SANDBOX_EXE };
