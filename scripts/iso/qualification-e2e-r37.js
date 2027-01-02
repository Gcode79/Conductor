'use strict';

// r37 — end-to-end offline qualification rehearsal inside Windows Sandbox.
//
// Exercises the real supervisor, sandbox session, Kilo executable, HTTP shim,
// file exchange, host broker, financial gates and tool-result continuation.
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
const steps = [];
function record(id, ok, detail) {
  steps.push({ id, ok, detail });
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${id} ${detail}\n`);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r37-e2e-'));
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

const launch = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Start-Process -FilePath 'C:\\Windows\\System32\\WindowsSandbox.exe' -ArgumentList '${wsbPath}'; Start-Sleep -Seconds 2; 'ok'`
], { encoding: 'utf8' });
record('E2.1', launch.status === 0, `sandbox launch exit=${launch.status}`);

const result = run.runQualification({
  readinessTimeoutMs: 300000,
  artifactPath,
  keyPath,
  consumeDir
});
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
record('E5.2', allows.every(e => e.providerContacted === false), 'no entry reports provider contact');

const markersAfter = fs.readdirSync(productionMarkers).length;
record('E6.1', markersAfter === markersBefore, `production markers unchanged ${markersBefore} -> ${markersAfter}`);
record('E6.2', fs.readdirSync(consumeDir).length === 1, `disposable consumption markers=${fs.readdirSync(consumeDir).length}`);

const failed = steps.filter(s => !s.ok).length;
process.stdout.write(`\ntotal=${steps.length} pass=${steps.length - failed} fail=${failed}\n`);
process.stdout.write(`VERDICT=${failed === 0 ? 'E2E_REHEARSAL_PASS' : 'E2E_REHEARSAL_FAIL'}\n`);
process.stdout.write(`EVIDENCE_DIR=${resultsDir}\n`);
process.exit(failed === 0 ? 0 : 1);
