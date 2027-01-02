'use strict';

// Anonymous live qualification authorization minting (activation Step 4).
//
// Mints ONE single-use authorization for ONE supervised qualification run
// (scripts/iso/qualification-run-r23.js), bound to the fixed route, a
// five-call budget and a 120-second deadline in
// src/harness/qualification-authorization.js. It is an operator act, not
// an autonomous one: without --authorize it refuses and writes nothing.
// The artifact and HMAC key live at the fixed paths the loader requires —
// there is deliberately no --out/key override, so a caller cannot point
// the minter (or the loader) at paths it controls. Validity is one hour
// (matching the 2026-12-24 artifacts); minting refuses while a
// still-valid authorization exists, and the supervisor's consumption
// marker makes each artifact single-use regardless.
//
// Usage: node scripts/iso/qualification-authorize.js --authorize [--run-id <uuid-v4>]

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const auth = require(path.join(__dirname, '..', '..', 'src', 'harness', 'qualification-authorization.js'));

const ROOT = path.resolve(__dirname, '..', '..');
const PRICING_PATH = path.join(ROOT, 'evidence', 'kilo-anonymous-pricing.json');
const VALIDITY_MS = 3600000;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function mintAuthorization({
  runId = crypto.randomUUID(),
  nowMs = Date.now(),
  keyPath = auth.KEY_PATH,
  artifactPath = auth.ARTIFACT_PATH,
  pricingPath = PRICING_PATH,
  consumeDir = auth.CONSUME_DIR,
} = {}) {
  if (typeof runId !== 'string' || !UUID_V4.test(runId)) {
    return { ok: false, code: 'RUN_ID_INVALID', detail: '--run-id must be a uuid v4' };
  }
  let key;
  try {
    key = fs.readFileSync(keyPath);
  } catch {
    return {
      ok: false, code: 'AUTHORIZATION_KEY_UNAVAILABLE',
      detail: `no HMAC key at ${keyPath}; operator provisions >=32 random bytes there once (gitignored, never committed)`,
    };
  }
  if (key.length < 32) return { ok: false, code: 'AUTHORIZATION_KEY_WEAK', detail: 'key file shorter than 32 bytes' };

  const current = auth.loadAuthorization({ nowMs, artifactPath, keyPath });
  if (current.ok) {
    return {
      ok: false, code: 'AUTHORIZATION_ACTIVE_EXISTS',
      detail: `run ${current.runId} is still valid until ${current.auth.expiresAt}; consume or let it expire first`,
    };
  }
  if (fs.existsSync(path.join(consumeDir, `${runId}.json`))) {
    return { ok: false, code: 'AUTHORIZATION_REPLAY', detail: `runId ${runId} was already consumed` };
  }

  let pricingBytes;
  try {
    pricingBytes = fs.readFileSync(pricingPath);
  } catch {
    return { ok: false, code: 'PRICING_UNAVAILABLE', detail: `pricing artifact unreadable: ${pricingPath}` };
  }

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
    approvedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + VALIDITY_MS).toISOString(),
    pricingArtifact: 'evidence/kilo-anonymous-pricing.json',
    pricingArtifactSha256: crypto.createHash('sha256').update(pricingBytes).digest('hex'),
    nonce: crypto.randomBytes(32).toString('hex'),
  };
  payload.mac = crypto.createHmac('sha256', key).update(auth.canonical(payload)).digest('hex');

  fs.mkdirSync(path.dirname(artifactPath), { recursive: true });
  fs.writeFileSync(artifactPath, JSON.stringify(payload, null, 2), 'utf8');

  const verify = auth.loadAuthorization({ nowMs, artifactPath, keyPath });
  if (!verify.ok) return { ok: false, code: 'MINT_VERIFY_FAILED', detail: verify.code };
  return {
    ok: true, code: 'AUTHORIZED', runId,
    expiresAt: payload.expiresAt, artifactPath,
    maxCalls: payload.maxCalls, deadlineMs: payload.deadlineMs,
  };
}

function main(argv) {
  if (!argv.includes('--authorize')) {
    process.stderr.write('REFUSED OPERATOR_AUTHORIZATION_REQUIRED :: pass --authorize to mint a single-use qualification authorization\n');
    return 2;
  }
  const i = argv.indexOf('--run-id');
  const runId = i >= 0 ? argv[i + 1] : undefined;
  const result = mintAuthorization(runId ? { runId } : {});
  process.stdout.write(JSON.stringify(result) + '\n');
  return result.ok ? 0 : 2;
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)));
}

module.exports = { mintAuthorization, VALIDITY_MS };
