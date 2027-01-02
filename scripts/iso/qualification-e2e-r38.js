'use strict';

// r38 — end-to-end offline qualification rehearsal inside Windows Sandbox.
//
// Same rehearsal as r37, with two additions the operator required:
//   1. the newly created sandbox session's process identities are recorded, and
//   2. targeted cleanup of exactly that session runs on both success and failure.
//
// Only the final outbound network operation is intercepted, by
// sandbox/fixtures/transport-fixture-r37.js. Nothing here is live inference.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const auth = require(path.join(ROOT, 'src/harness/qualification-authorization.js'));
const run = require(path.join(ROOT, 'scripts/iso/qualification-run.js'));

const PROOF_SHA = '565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3';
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r38-e2e-'));
const keyPath = path.join(dir, 'key.bin');
const artifactPath = path.join(dir, 'authorization.json');
const consumeDir = path.join(dir, 'consumption');
fs.mkdirSync(consumeDir, { recursive: true });

const key = crypto.randomBytes(32);
fs.writeFileSync(keyPath, key);
const runId = crypto.randomUUID();
const now = Date.now();
const pricingPath = path.join(ROOT, 'evidence/kilo-anonymous-pricing.json');
const payload = {
  artifact: 'kilo-anonymous-qualification-authorization',
  schemaVersion: 1,
  runId,
  status: 'APPROVED',
  routeId: auth.ROUTE_ID,
  providerModelId: auth.PROVIDER_MODEL,
  endpoint: auth.ENDPOINT,
  maxCalls: auth.MAX_CALLS,
  deadlineMs: auth.DEADLINE_MS,
  singleUse: true,
  maxCostUsd: 0,
  approvedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 3600000).toISOString(),
  pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
  pricingArtifactSha256: crypto.createHash('sha256').update(fs.readFileSync(pricingPath)).digest('hex'),
  nonce: crypto.randomBytes(32).toString('hex')
};
payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');
fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2));
record('E0.1', true, `disposable authorization runId=${runId}`);

const productionMarkers = path.join(ROOT, 'evidence/qualification-consumption');
const markersBefore = fs.readdirSync(productionMarkers).length;

process.env.CONDUCTOR_REHEARSAL = '1';
process.env.CONDUCTOR_TRANSPORT_FIXTURE = path.join(ROOT, 'sandbox/fixtures/transport-fixture-r37.js');
process.env.CONDUCTOR_REHEARSAL_ARTIFACT = artifactPath;
process.env.CONDUCTOR_REHEARSAL_KEY = keyPath;
process.env.CONDUCTOR_REHEARSAL_CONSUME = consumeDir;

const wsb = spawnSync(process.execPath, [path.join(ROOT, 'scripts/iso/qualification-wsb.js'), '--run-id', runId], { encoding: 'utf8' });
record('E1.1', wsb.status === 0, `wsb generation exit=${wsb.status}`);
const wsbPath = path.join(ROOT, 'sandbox/generated', `conductor-live-qualification-${runId}.wsb`);
record('E1.2', fs.existsSync(wsbPath), `wsb present ${path.basename(wsbPath)}`);

const resultsDir = path.join(ROOT, 'sandbox/results', `run-${runId}`);
fs.mkdirSync(resultsDir, { recursive: true });

const before = sessionProcesses().map(p => p.ProcessId);
const launch = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Start-Process -FilePath 'C:\\Windows\\System32\\WindowsSandbox.exe' -ArgumentList '${wsbPath}'; Start-Sleep -Seconds 2; 'ok'`
], { encoding: 'utf8' });
record('E2.1', launch.status === 0, `sandbox launch exit=${launch.status}`);

// The session's own identities, recorded before anything else can change them.
// The record is kept OUTSIDE the results directory: the supervisor refuses a
// results directory that is not empty, and that refusal is correct.
let session = [];
const sessionDeadline = Date.now() + 90000;
while (Date.now() < sessionDeadline) {
  session = sessionProcesses().filter(p => !before.includes(p.ProcessId));
  if (session.length > 0) break;
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 2'], { encoding: 'utf8' });
}
const sessionPath = path.join(dir, 'session-processes.json');
fs.writeFileSync(sessionPath, JSON.stringify({ runId, recordedAt: new Date().toISOString(), processes: session }, null, 2));
record('E2.2', session.length > 0, `session processes recorded=${session.length} -> ${path.basename(sessionPath)}`);

let result = null;
let cleanup = null;
try {
  result = run.runQualification({ readinessTimeoutMs: 300000, artifactPath, keyPath, consumeDir });
  record('E3.1', result.ok === true, `supervisor ok=${result.ok} code=${result.code || 'none'}`);

  const proofPath = path.join(resultsDir, 'proof.txt');
  const proofExists = fs.existsSync(proofPath);
  record('E4.1', proofExists, `proof.txt exists=${proofExists}`);
  if (proofExists) {
    const bytes = fs.readFileSync(proofPath);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    record('E4.2', bytes.length === 2 && bytes.equals(Buffer.from('OK')), `artifact bytes=${bytes.length} value=${JSON.stringify(bytes.toString())}`);
    record('E4.3', hash === PROOF_SHA, `sha256=${hash}`);
  }

  const auditPath = path.join(resultsDir, 'broker', 'broker-audit.jsonl');
  let audit = [];
  if (fs.existsSync(auditPath)) {
    audit = fs.readFileSync(auditPath, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
  }
  const allows = audit.filter(e => e.decision === 'ALLOW');
  record('E5.1', allows.length >= 2, `broker allows=${allows.length} of ${audit.length} entries`);
  record('E5.2', allows.every(e => e.providerContacted === false || e.transportBoundary === 'SIMULATED'), 'no entry reports real provider contact');

  const decisionsPath = path.join(resultsDir, 'broker', 'shim-decisions.jsonl');
  let decisions = [];
  if (fs.existsSync(decisionsPath)) {
    decisions = fs.readFileSync(decisionsPath, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l));
  }
  const forwards = decisions.filter(d => d.action === 'forward');
  record('E5.3', forwards.length >= 2, `shim forwards=${forwards.length} of ${decisions.length} decisions`);
  record('E5.4', forwards.some(d => d.messageCount === 2) && forwards.some(d => d.messageCount === 4),
    'initial request and authorized continuation both forwarded');

  const markersAfter = fs.readdirSync(productionMarkers).length;
  record('E6.1', markersAfter === markersBefore, `production markers unchanged ${markersBefore} -> ${markersAfter}`);
  record('E6.2', fs.readdirSync(consumeDir).length === 1, `disposable consumption markers=${fs.readdirSync(consumeDir).length}`);
} finally {
  // Targeted cleanup of exactly this session, on success and on failure alike.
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
    const outcome = stopPid(p.ProcessId);
    stopped.push({ pid: p.ProcessId, name: p.Name, outcome });
  }
  spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Sleep -Seconds 4'], { encoding: 'utf8' });
  const residue = sessionProcesses();
  cleanup = { runId, at: new Date().toISOString(), targets: targets.map(p => ({ pid: p.ProcessId, name: p.Name })), stopped, residue };
  fs.writeFileSync(path.join(dir, 'cleanup.json'), JSON.stringify(cleanup, null, 2));
  try { fs.writeFileSync(path.join(resultsDir, 'cleanup.json'), JSON.stringify(cleanup, null, 2)); } catch { /* results dir may be absent */ }
  record('E7.1', residue.length === 0, `residue after targeted cleanup=${residue.length}${residue.length ? ' :: ' + residue.map(r => `${r.ProcessId} ${r.Name}`).join(', ') : ''}`);
}

const failed = steps.filter(s => !s.ok).length;
process.stdout.write(`\ntotal=${steps.length} pass=${steps.length - failed} fail=${failed}\n`);
process.stdout.write(`VERDICT=${failed === 0 ? 'E2E_REHEARSAL_PASS' : 'E2E_REHEARSAL_FAIL'}\n`);
process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
process.exit(failed === 0 ? 0 : 1);
