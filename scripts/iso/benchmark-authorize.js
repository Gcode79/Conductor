'use strict';

// Benchmark live authorization minting (r49).
//
// Mints ONE single-use authorization for ONE benchmark arm and ONE run. It is an
// operator act, not an autonomous one: without --authorize it refuses and writes
// nothing.
//
// The artifact is emitted in the benchmark-scoped schema that
// src/harness/benchmark-authorization.js validates, not in the legacy
// qualification shape. It binds the arm, the approved assignment, the disposable
// workspace, the five-call budget, the 120-second deadline, the $0.00 financial
// ceiling, no paid fallback, one attempt, and the digests of the pricing
// evidence, the source commit, the Session B freeze, the protected attestation
// and the readiness record it was minted against. The dispatch gate recomputes
// every one of those digests, so an artifact minted against a different state is
// refused rather than honoured on its declared fields.
//
// Usage: node benchmark-authorize.js --run-id <uuid> --arm <A|B> --operator <name> --authorize
//                                   [--out <file>]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const auth = require(path.join(ROOT, 'src/harness/qualification-authorization.js'));
const benchAuth = require(path.join(ROOT, 'src/harness/benchmark-authorization.js'));

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function refuse(code, detail) {
  process.stderr.write(`REFUSED ${code}${detail ? ` :: ${detail}` : ''}\n`);
  process.exit(2);
}

function digestOf(rel) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function sourceCommit() {
  const r = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const sha = String(r.stdout || '').trim();
  return /^[0-9a-f]{40}$/.test(sha) ? sha : null;
}

const runId = arg('--run-id', null);
const arm = arg('--arm', null);
const operator = arg('--operator', null);
const authorized = process.argv.includes('--authorize');

if (!authorized) {
  refuse('OPERATOR_AUTHORIZATION_REQUIRED', 'pass --authorize to mint a single-use benchmark authorization');
}
if (!runId || !UUID_V4.test(runId)) refuse('RUN_ID_INVALID', '--run-id must be a uuid v4');
if (!benchAuth.ARMS.includes(arm)) refuse('ARM_REQUIRED', '--arm must be A or B');
if (!operator) refuse('OPERATOR_REQUIRED', '--operator is required');

const outPath = path.resolve(arg('--out', path.join(ROOT, 'evidence/benchmark-authorization', `${runId}.json`)));
if (fs.existsSync(outPath)) refuse('AUTHORIZATION_EXISTS', outPath);

// Distinct arms: one run identity may not be authorized for both arms, and an
// existing authorization for the other arm with this identity is a replay.
const authDir = path.join(ROOT, 'evidence/benchmark-authorization');
if (fs.existsSync(authDir)) {
  for (const name of fs.readdirSync(authDir).filter((n) => n.endsWith('.json'))) {
    let other;
    try {
      other = JSON.parse(fs.readFileSync(path.join(authDir, name), 'utf8'));
    } catch {
      continue;
    }
    if (other && other.runId === runId) {
      refuse('RUN_REPLAY', `run identity already authorized for arm ${other.arm} in ${name}`);
    }
  }
}

const pricingSha256 = digestOf(benchAuth.BOUND_ARTIFACTS.pricing);
if (!pricingSha256) refuse('PRICING_ABSENT', benchAuth.BOUND_ARTIFACTS.pricing);
const freezeDigest = digestOf(benchAuth.BOUND_ARTIFACTS.freeze);
if (!freezeDigest) refuse('FREEZE_ABSENT', benchAuth.BOUND_ARTIFACTS.freeze);
const attestationSha256 = digestOf(benchAuth.BOUND_ARTIFACTS.attestation);
if (!attestationSha256) refuse('ATTESTATION_ABSENT', benchAuth.BOUND_ARTIFACTS.attestation);
const readinessSha256 = digestOf(benchAuth.BOUND_ARTIFACTS.readiness);
if (!readinessSha256) refuse('READINESS_ABSENT', benchAuth.BOUND_ARTIFACTS.readiness);
const suiteSha256 = digestOf(benchAuth.BOUND_ARTIFACTS.acceptanceSuite);
if (suiteSha256 !== benchAuth.ACCEPTANCE_SUITE_SHA256) {
  refuse('SUITE_DRIFT', `acceptance suite digest ${suiteSha256}`);
}
const commit = sourceCommit();
if (!commit) refuse('SOURCE_UNAVAILABLE', 'git rev-parse HEAD did not return a commit');

const now = Date.now();
const workspace = arm === 'A'
  ? path.join('sandbox', 'session-a', 'results', runId)
  : path.join('sandbox', 'results', runId);

const payload = {
  artifact: benchAuth.ARTIFACT,
  contract: benchAuth.CONTRACT,
  schemaVersion: 2,
  runId,
  arm,
  status: 'APPROVED',
  singleUse: true,
  assignmentSha256: benchAuth.ASSIGNMENT_SHA256,
  acceptanceSuiteSha256: benchAuth.ACCEPTANCE_SUITE_SHA256,
  workspace,
  routeId: auth.ROUTE_ID,
  providerModelId: auth.PROVIDER_MODEL,
  endpoint: auth.ENDPOINT,
  maxCalls: auth.MAX_CALLS,
  deadlineMs: auth.DEADLINE_MS,
  maxCostUsd: 0,
  paidFallback: false,
  attempts: 1,
  sourceCommit: commit,
  freezeDigest,
  attestationSha256,
  readinessSha256,
  pricingArtifact: benchAuth.BOUND_ARTIFACTS.pricing,
  pricingArtifactSha256: pricingSha256,
  operator,
  approvedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 3600000).toISOString(),
  nonce: crypto.randomBytes(32).toString('hex')
};

// The minted artifact must satisfy the same schema the gate enforces. A mint
// that the gate would refuse is a defect in the issuer, so it is refused here
// rather than written and discovered later.
const shape = benchAuth.validateBenchmarkAuthorization(payload, { runId, arm, nowMs: now });
if (!shape.ok) refuse('SCHEMA_SELF_CHECK', `${shape.code} ${shape.detail || ''}`.trim());

payload.mac = crypto.createHmac('sha256', fs.readFileSync(auth.KEY_PATH))
  .update(auth.canonical(payload)).digest('hex');

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
process.stdout.write(JSON.stringify({
  ok: true,
  runId,
  arm,
  out: outPath,
  maxCalls: payload.maxCalls,
  deadlineMs: payload.deadlineMs,
  maxCostUsd: payload.maxCostUsd,
  paidFallback: payload.paidFallback,
  attempts: payload.attempts,
  workspace: payload.workspace,
  sourceCommit: payload.sourceCommit,
  expiresAt: payload.expiresAt
}) + '\n');
