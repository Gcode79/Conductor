'use strict';

// General-purpose production workflow runner (CLI).
//
// One engineering objective in, one orchestrated delivery out. This is the
// supported entry point the tree was missing: it is not benchmark-specific, it
// does not use the mock adapter, and it does not reimplement orchestration. It
// validates a run-bound authorization and hands the objective to the primary
// runtime through src/harness/production-runner.js.
//
// Usage:
//   node scripts/run-workflow.js --objective <text> --authorization <path>
//     [--ledger <dir>] [--workspace <root>] [--candidate <sha256>]
//     [--transport mock|live] [--json]
//
// Offline only by default. `--transport live` requires verified containment and
// a fresh pricing record; without them the run is refused before dispatch.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const { runProductionWorkflow } = require(path.join(ROOT, 'src/harness/production-runner.js'));
const { createBroker } = require(path.join(ROOT, 'src/harness/inference-broker.js'));
const { createContainedLauncher } = require(path.join(ROOT, 'src/harness/appcontainer-launcher.js'));
const authorizationContract = require(path.join(ROOT, 'src/harness/engineering-authorization.js'));
const transportModule = require(path.join(ROOT, 'src/harness/kilo-provider-transport.js'));

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    if (key === 'json') { out.json = true; continue; }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      out[key] = true;
      continue;
    }
    out[key] = value;
    i += 1;
  }
  return out;
}

// Deterministic offline transport. It makes no model call and reports its own
// mode, so a run through it can never be classified PRODUCTION.
function createMockTransport() {
  const events = [
    { type: 'tool_use', part: { tool: 'bash', state: { input: { command: 'npm test' }, output: 'ok 12 tests passed' } }, timestamp: 1 },
    { type: 'text', part: { text: 'REVIEW: ACCEPT\nproduced the assigned output' }, timestamp: 2 },
    { type: 'step_finish', part: { tokens: { input: 10, output: 5 }, cost: 0 }, timestamp: 3 }
  ];
  return {
    id: 'mock',
    mode: 'MOCK',
    async run() {
      return { exitCode: 0, events };
    }
  };
}

// Live transport: exactly one anonymous attempt per dispatch, no credential, no
// retry and no fallback. The provider transport owns endpoint pinning and the
// response classification; this wrapper only adapts its outcome to the adapter's
// event contract.
function createLiveTransport() {
  return {
    id: 'kilo-anonymous',
    mode: 'LIVE',
    async run(request) {
      const outcome = await transportModule.dispatchAnonymous({
        req: {
          model: authorizationContract.ROUTE_ID,
          messages: [{ role: 'user', content: String(request.task || '') }],
          max_tokens: 1024
        },
        runId: request.runId
      });
      if (outcome.outcome !== transportModule.OUTCOME.CONFIRMED) {
        return { exitCode: 1, events: [{ type: 'error', error: { type: 'provider', message: outcome.detail, status: outcome.code } }] };
      }
      const usage = outcome.usage || { promptTokens: 0, completionTokens: 0 };
      return {
        exitCode: 0,
        events: [
          { type: 'text', part: { text: String(outcome.content || '') }, timestamp: 1 },
          { type: 'step_finish', part: { tokens: { input: usage.promptTokens, output: usage.completionTokens }, cost: 0 }, timestamp: 2 }
        ]
      };
    }
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const emit = (payload) => {
    if (args.json) process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    else process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  };

  if (typeof args.objective !== 'string' || args.objective.trim().length === 0) {
    emit({ ok: false, code: 'OBJECTIVE_MISSING', detail: '--objective is required' });
    return 2;
  }
  if (typeof args.authorization !== 'string') {
    emit({ ok: false, code: 'AUTH_MISSING', detail: '--authorization <path> is required' });
    return 2;
  }

  let authorization;
  try {
    authorization = JSON.parse(fs.readFileSync(args.authorization, 'utf8'));
  } catch (err) {
    emit({ ok: false, code: 'AUTH_UNREADABLE', detail: err.code || 'read error' });
    return 2;
  }

  const transportKind = typeof args.transport === 'string' ? args.transport.toLowerCase() : 'mock';
  if (!['mock', 'live'].includes(transportKind)) {
    emit({ ok: false, code: 'TRANSPORT_MODE_UNKNOWN', detail: `--transport must be mock or live, got ${transportKind}` });
    return 2;
  }
  const transport = transportKind === 'live' ? createLiveTransport() : createMockTransport();

  // Containment: the launcher reports readiness only when the containment
  // decision actually resolved to contained. A live run without it is refused by
  // the runner before any dispatch.
  //
  // Containment approval is not a caller-supplied boolean: the runner requires an
  // operator-signed attestation bound to this run and launcher. `--offline-
  // qualification` mints a disposable fixture attestation with an ephemeral
  // in-process key and is named for what it is: the run is classified
  // OFFLINE_QUALIFICATION and can never be reported as production execution.
  const offlineQualification = args['offline-qualification'] === true;
  if (offlineQualification && transportKind !== 'mock') {
    emit({ ok: false, code: 'OFFLINE_FLAG_REQUIRES_MOCK', detail: '--offline-qualification is only valid with --transport mock' });
    return 2;
  }

  const attestationModule = require(path.join(ROOT, 'src/harness/containment-attestation.js'));
  const verifierModule = require(path.join(ROOT, 'src/core/verifier.js'));

  let containmentLauncher;
  let containmentAttestation;
  let attestationKeyBytes;
  let attestationKeyPath;
  if (offlineQualification) {
    containmentLauncher = { id: 'offline-fixture', isReady: () => true };
    attestationKeyBytes = crypto.randomBytes(32);
    containmentAttestation = attestationModule.signContainmentAttestation({
      schema: attestationModule.SCHEMA,
      runId: authorization.runId,
      launcherId: 'offline-fixture',
      contained: true,
      issuedAt: new Date(Date.now() - 1000).toISOString(),
      expiresAt: new Date(Date.now() + 3600000).toISOString()
    }, attestationKeyBytes);
  } else {
    const launcher = createContainedLauncher({
      mode: transportKind === 'live' ? 'production' : 'test',
      broker: createBroker({ allowedModels: [authorizationContract.ROUTE_ID], allowedPurposes: ['primary'] }),
      parentEnv: process.env
    });
    containmentLauncher = {
      id: 'appcontainer',
      isReady: () => launcher.contained === true,
      launch: launcher.launch,
      shutdown: launcher.shutdown
    };
    if (typeof args.attestation !== 'string') {
      emit({ ok: false, code: 'CONTAINMENT_ATTESTATION_MISSING', detail: '--attestation <path> is required for a contained run' });
      return 2;
    }
    try {
      containmentAttestation = JSON.parse(fs.readFileSync(args.attestation, 'utf8'));
    } catch (err) {
      emit({ ok: false, code: 'CONTAINMENT_ATTESTATION_UNREADABLE', detail: err.code || 'read error' });
      return 2;
    }
    attestationKeyPath = typeof args['attestation-key'] === 'string'
      ? args['attestation-key']
      : path.join(ROOT, attestationModule.ATTESTATION_KEY_PATH);
  }

  // Independent acceptance requires an anchored trusted verifier registry.
  let verifierRegistry;
  if (offlineQualification) {
    const trusted = [{ id: 'verifier-independent', role: 'verifier' }];
    const digest = verifierModule.computeRegistryDigest(trusted);
    const anchorPath = path.join(ROOT, 'evidence', 'run-workflow', 'offline-verifier-anchor.json');
    fs.mkdirSync(path.dirname(anchorPath), { recursive: true });
    fs.writeFileSync(anchorPath, JSON.stringify({ trusted, digest }));
    verifierRegistry = verifierModule.createVerifierRegistry({ trusted, anchorPath });
  } else {
    if (typeof args['verifier-anchor'] !== 'string') {
      emit({ ok: false, code: 'VERIFIER_REGISTRY_UNTRUSTED', detail: '--verifier-anchor <path> is required for independent acceptance' });
      return 2;
    }
    verifierRegistry = verifierModule.createVerifierRegistry({
      trusted: JSON.parse(fs.readFileSync(args['verifier-anchor'], 'utf8')).trusted || [],
      anchorPath: args['verifier-anchor']
    });
  }

  const broker = createBroker({ allowedModels: [authorizationContract.ROUTE_ID], allowedPurposes: ['primary'] });

  const result = await runProductionWorkflow({
    objective: args.objective,
    authorization,
    transport,
    ledgerDir: typeof args.ledger === 'string' ? args.ledger : path.join(ROOT, 'evidence', 'run-workflow'),
    workspace: typeof args.workspace === 'string' ? args.workspace : authorization.workspace && authorization.workspace.root,
    candidateHash: typeof args.candidate === 'string' ? args.candidate : authorization.candidate && authorization.candidate.hash,
    containmentLauncher,
    broker,
    containmentAttestation,
    attestationKeyBytes,
    attestationKeyPath,
    operatorKeyPath: typeof args['operator-key'] === 'string' ? args['operator-key'] : undefined,
    verifierRegistry,
    env: process.env
  });

  emit(result);
  return result.ok ? 0 : 1;
}

main().then((code) => {
  process.exitCode = code;
}).catch((err) => {
  process.stderr.write(`${err && err.stack ? err.stack : String(err)}\n`);
  process.exitCode = 1;
});
