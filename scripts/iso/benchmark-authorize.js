'use strict';

// Benchmark live authorization minting (r49).
//
// Mints ONE single-use authorization for ONE benchmark run. It is an operator
// act, not an autonomous one: without --authorize it refuses and writes nothing.
// The artifact is bound to the exact route, a five-call budget, a 120-second
// deadline and a $0.00 financial ceiling, and it is consumed by the run that
// uses it.
//
// Usage: node benchmark-authorize.js --run-id <uuid> --operator <name> --authorize
//                                   [--out <file>]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const auth = require(path.join(ROOT, 'src/harness/qualification-authorization.js'));

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const runId = arg('--run-id', null);
const operator = arg('--operator', null);
const authorized = process.argv.includes('--authorize');

if (!authorized) {
  process.stderr.write('REFUSED OPERATOR_AUTHORIZATION_REQUIRED :: pass --authorize to mint a single-use benchmark authorization\n');
  process.exit(2);
}
if (!runId || !UUID_V4.test(runId)) {
  process.stderr.write('REFUSED RUN_ID_INVALID :: --run-id must be a uuid v4\n');
  process.exit(2);
}
if (!operator) {
  process.stderr.write('REFUSED OPERATOR_REQUIRED :: --operator is required\n');
  process.exit(2);
}

const outPath = path.resolve(arg('--out', path.join(ROOT, 'evidence/benchmark-authorization', `${runId}.json`)));
if (fs.existsSync(outPath)) {
  process.stderr.write(`REFUSED AUTHORIZATION_EXISTS :: ${outPath}\n`);
  process.exit(2);
}

const now = Date.now();
const payload = {
  artifact: 'conductor-benchmark-live-authorization',
  schemaVersion: 1,
  runId,
  status: 'APPROVED',
  singleUse: true,
  routeId: auth.ROUTE_ID,
  providerModelId: auth.PROVIDER_MODEL,
  endpoint: auth.ENDPOINT,
  maxCalls: auth.MAX_CALLS,
  deadlineMs: auth.DEADLINE_MS,
  maxCostUsd: 0,
  operator,
  approvedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + 3600000).toISOString(),
  nonce: crypto.randomBytes(32).toString('hex')
};
payload.mac = crypto.createHmac('sha256', fs.readFileSync(auth.KEY_PATH))
  .update(auth.canonical(payload)).digest('hex');

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
process.stdout.write(JSON.stringify({
  ok: true, runId, out: outPath, maxCalls: payload.maxCalls,
  deadlineMs: payload.deadlineMs, maxCostUsd: payload.maxCostUsd, expiresAt: payload.expiresAt
}) + '\n');
