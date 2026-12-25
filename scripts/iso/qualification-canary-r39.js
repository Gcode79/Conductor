'use strict';

// r39 — Kilo startup canary inside the real Windows Sandbox logon context.
//
// Non-inference: Kilo is asked only for its version. This exercises the launch
// mechanism (process creation, redirected stdin, stdout, stderr, exit code,
// bounded termination) so the stdin hypothesis can be judged from evidence.
//
// Targeted cleanup of exactly this session runs on both success and failure.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const wsbGen = require(path.join(ROOT, 'scripts/iso/qualification-wsb.js'));

const SESSION_NAMES = 'WindowsSandbox|vmwp|vmmemWindowsSandbox';
const steps = [];
function record(id, ok, detail) {
  steps.push({ id, ok, detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail}\n`);
}

function psJson(script) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
  const text = String(r.stdout || '').trim();
  if (!text) return [];
  try { return JSON.parse(text); } catch { return []; }
}

function sessionProcesses() {
  const out = psJson(
    `$r = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -match '${SESSION_NAMES}' } | ` +
    'Select-Object ProcessId,Name,CreationDate,ParentProcessId,CommandLine); ' +
    'ConvertTo-Json -InputObject $r -Compress -Depth 3'
  );
  return Array.isArray(out) ? out : (out && out.ProcessId ? [out] : []);
}

function stopPid(pid) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `try { Stop-Process -Id ${pid} -Force -ErrorAction Stop; 'stopped' } catch { 'failed: ' + $_.Exception.Message }`
  ], { encoding: 'utf8' });
  return String(r.stdout || '').trim();
}

const runId = crypto.randomUUID();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r39-canary-'));
// The results directory is authoritative: it must be the exact directory the
// generated .wsb maps, so the sandbox writes where the supervisor waits.
const resultsDir = wsbGen.resultsDirFor(runId);
fs.mkdirSync(resultsDir, { recursive: true });

// Stage 1 is sandbox startup and logon-script execution. Its window is 300 s,
// matching the supervisor's readiness timeout, and it applies to nothing else:
// the qualification deadline stays at 120 s.
const READINESS_MS = 300000;

const wsb = wsbGen.writeWsb({ runId, entryScript: 'canary-kilo-startup.ps1' });
record('C1.1', wsb.ok === true, `canary wsb written exit=${wsb.ok} ${path.basename(wsb.path || '')}`);
const wsbText = fs.readFileSync(wsb.path, 'utf8');

// Structured validation of the configuration that will actually be handed to
// Windows Sandbox: mapped paths, read-only flags, networking and the logon
// script resolved through its own mapping.
const mappings = wsbGen.validateMappings(wsbText);
record('C1.2', mappings.ok === true,
  `mappings valid=${mappings.ok} folders=${mappings.folders.length} networking=${mappings.networking}` +
  (mappings.problems.length ? ` :: ${mappings.problems.join('; ')}` : ''));

const artifacts = wsbGen.validateArtifactPaths(wsbText, {
  runId,
  artifacts: ['canary-done.txt']
});
record('C1.3', artifacts.ok === true,
  `results mapping resolves to ${artifacts.resultsDir}` +
  (artifacts.problems.length ? ` :: ${artifacts.problems.join('; ')}` : ''));

const readOnlyOk = mappings.folders.some((f) => f.sandboxFolder === 'C:\\Conductor\\fixtures' && f.readOnly === 'true') &&
  mappings.folders.some((f) => f.sandboxFolder === 'C:\\Conductor\\results' && f.readOnly === 'false');
record('C1.4', readOnlyOk, 'fixtures read-only and results writable, per structured parse');

// A missing or inconsistent mapping must fail preflight without launching.
if (!mappings.ok || !artifacts.ok || !readOnlyOk) {
  record('C1.5', false, 'preflight refused: no sandbox launched');
  const failed = steps.filter(s => !s.ok).length;
  process.stdout.write(`\ntotal=${steps.length} pass=${steps.length - failed} fail=${failed}\n`);
  process.stdout.write('VERDICT=CANARY_PREFLIGHT_FAIL\n');
  process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
  process.exit(1);
}
record('C1.5', true, 'preflight passed: sandbox launch authorized');

const before = sessionProcesses().map(p => p.ProcessId);
const launch = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Start-Process -FilePath 'C:\\Windows\\System32\\WindowsSandbox.exe' -ArgumentList '${wsb.path}'; Start-Sleep -Seconds 2; 'ok'`
], { encoding: 'utf8' });
record('C2.1', launch.status === 0, `sandbox launch exit=${launch.status}`);

let session = [];
const sessionDeadline = Date.now() + 90000;
while (Date.now() < sessionDeadline) {
  session = sessionProcesses().filter(p => !before.includes(p.ProcessId));
  if (session.length > 0) break;
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 2'], { encoding: 'utf8' });
}
fs.writeFileSync(path.join(dir, 'session-processes.json'), JSON.stringify({ runId, processes: session }, null, 2));
record('C2.2', session.length > 0, `session processes recorded=${session.length}`);

let canary = null;
try {
  const donePath = path.join(resultsDir, 'canary-done.txt');
  const logPath = path.join(resultsDir, 'canary-result.txt');
  const launchedAt = Date.now();
  const deadline = launchedAt + READINESS_MS;
  while (Date.now() < deadline && !fs.existsSync(donePath)) {
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 2'], { encoding: 'utf8' });
  }
  const logonMs = Date.now() - launchedAt;
  const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  canary = { runId, at: new Date().toISOString(), done: fs.existsSync(donePath), logonMs, readinessMs: READINESS_MS, log };
  fs.writeFileSync(path.join(dir, 'canary.json'), JSON.stringify(canary, null, 2));

  record('C3.1', canary.done, `stage1 logon executed=${canary.done} after ${logonMs}ms of ${READINESS_MS}ms`);
  const line = (re) => (log.match(re) || [null])[0];
  const aCreated = /V-a-exit-control created = True pid = \d+ stdin_redirected = False/.test(log);
  const aExit = line(/V-a-exit-control exit_code = (\S+)/);
  record('C3.2', aCreated, 'control process created with the launcher launch form');
  // The measurement is only trusted if it reports the control's known exit code.
  record('C3.3', aExit !== null && /=\s*7$/.test(aExit), `control ${aExit}`);

  const bCreated = /V-b-kilo-version created = True pid = \d+ stdin_redirected = False/.test(log);
  const bExit = line(/V-b-kilo-version exit_code = (\S+)/);
  const bOut = line(/V-b-kilo-version stdout_bytes = (\d+)/);
  record('C3.4', bCreated, 'Kilo process created with the launcher launch form');
  record('C3.5', bExit !== null && !/TIMEOUT/.test(bExit), `Kilo ${bExit}`);
  record('C3.6', bOut !== null, `Kilo ${bOut}`);
  record('C3.7', /V-b-kilo-version stdout = 7\.11\.3/.test(log), 'Kilo reported its version');

  // The measurement is validated by the control, so a Kilo exit code is only
  // reported as evidence once the control has proved the capture works.
  const controlOk = aExit !== null && /=\s*7$/.test(aExit);
  const kiloOk = bExit !== null && !/TIMEOUT/.test(bExit);
  const verdict = controlOk && kiloOk ? 'MEASUREMENT_VALID' : 'MEASUREMENT_INVALID';
  fs.writeFileSync(path.join(dir, 'exit-code-measurement.json'), JSON.stringify({ verdict, controlExit: aExit, kiloExit: bExit }, null, 2));
  record('C3.8', verdict === 'MEASUREMENT_VALID', `exit-code measurement=${verdict} (control=${aExit} kilo=${bExit})`);
} finally {
  // Startup and logon diagnostics are captured BEFORE cleanup, so a failure is
  // explained by evidence from the session rather than by inference after it.
  try {
    const diag = {
      runId,
      at: new Date().toISOString(),
      resultsDir,
      resultsListing: fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir) : [],
      wsbPath: wsb.path,
      wsbText,
      sessionProcesses: sessionProcesses(),
      canaryDone: fs.existsSync(path.join(resultsDir, 'canary-done.txt')),
      canaryLogBytes: fs.existsSync(path.join(resultsDir, 'canary-result.txt'))
        ? fs.statSync(path.join(resultsDir, 'canary-result.txt')).size : 0
    };
    fs.writeFileSync(path.join(dir, 'startup-diagnostics.json'), JSON.stringify(diag, null, 2));
    try { fs.writeFileSync(path.join(resultsDir, 'startup-diagnostics.json'), JSON.stringify(diag, null, 2)); } catch { /* optional */ }
  } catch { /* diagnostics must never block cleanup */ }

  const targets = sessionProcesses().filter(p => session.some(s => s.ProcessId === p.ProcessId));
  const stopped = [];
  for (const p of targets) {
    if (p.Name === 'WindowsSandboxRemoteSession.exe') {
      spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        `$p = Get-Process -Id ${p.ProcessId} -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { $null = $p.CloseMainWindow() }`
      ], { encoding: 'utf8' });
    }
  }
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 8'], { encoding: 'utf8' });
  for (const p of targets) {
    const alive = sessionProcesses().some(x => x.ProcessId === p.ProcessId);
    if (!alive) { stopped.push({ pid: p.ProcessId, name: p.Name, outcome: 'exited-gracefully' }); continue; }
    stopped.push({ pid: p.ProcessId, name: p.Name, outcome: stopPid(p.ProcessId) });
  }
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 4'], { encoding: 'utf8' });
  const residue = sessionProcesses();
  const cleanup = { runId, at: new Date().toISOString(), targets: targets.map(p => ({ pid: p.ProcessId, name: p.Name })), stopped, residue };
  fs.writeFileSync(path.join(dir, 'cleanup.json'), JSON.stringify(cleanup, null, 2));
  try { fs.writeFileSync(path.join(resultsDir, 'cleanup.json'), JSON.stringify(cleanup, null, 2)); } catch { /* optional */ }
  record('C4.1', residue.length === 0, `residue after targeted cleanup=${residue.length}${residue.length ? ' :: ' + residue.map(r => `${r.ProcessId} ${r.Name}`).join(', ') : ''}`);
}

const failed = steps.filter(s => !s.ok).length;
process.stdout.write(`\ntotal=${steps.length} pass=${steps.length - failed} fail=${failed}\n`);
process.stdout.write(`VERDICT=${failed === 0 ? 'CANARY_PASS' : 'CANARY_FAIL'}\n`);
process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
process.exit(failed === 0 ? 0 : 1);
