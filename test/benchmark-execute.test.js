'use strict';

// r47: the governed benchmark session was launch-ready only in the sense that its
// ten manifests existed on disk - nothing in the tree read them. These tests pin
// the invariants the benchmark entry point (scripts/iso/benchmark-execute.js)
// depends on, so a later change cannot silently break the execution path:
// the offline transport intercepts the provider operation, the intent selects a
// capability whose claims the adapter can actually emit, the verifier registry is
// anchored to the protected baseline, and self/unanchored verification is refused.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const capability = require(path.join(ROOT, 'src/core/capability.js'));
const verifier = require(path.join(ROOT, 'src/core/verifier.js'));
const { createBroker } = require(path.join(ROOT, 'src/harness/inference-broker.js'));
const { createKiloAdapter } = require(path.join(ROOT, 'src/adapters/kilo-adapter.js'));
const offlineTransport = require(path.join(ROOT, 'sandbox/fixtures/benchmark-transport-offline.js'));

const ANCHOR_PATH = path.join(ROOT, 'baseline/accountability/verifier-registry.anchor.json');
const ROUTE = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const INTENT = 'Implement the contracted assignment as a synthetic implementation.';

function adapter(transport) {
  return createKiloAdapter({
    transport,
    backend: 'kilo',
    model: ROUTE,
    provider: 'kilo',
    zeroCostModels: [ROUTE],
    zeroCostProvenance: { source: 'fixture/benchmark-offline', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 },
    limits: { calls: 5, durationMs: 120000 },
    deadlineAt: Date.now() + 120000,
    env: { CONDUCTOR_BACKEND: 'kilo' },
    allowSynthetic: true
  });
}

test('the offline transport intercepts the provider operation and reports zero network ops', () => {
  offlineTransport.reset();
  const raw = offlineTransport.run({ model: ROUTE, agent: 'Builder', task: 't', role: 'Builder', workspace: 'beta-0.2a/synthetic/s4', deadlineAt: Date.now() + 1000, timeoutMs: 1000 });
  assert.strictEqual(offlineTransport.INTERCEPTED, true);
  assert.strictEqual(raw.exitCode, 0);
  assert.ok(raw.events.some((e) => e.type === 'step_finish'));
  assert.strictEqual(offlineTransport.stats().providerNetworkOps, 0);
  assert.strictEqual(offlineTransport.stats().intercepted, 1);
});

test('the benchmark intent selects a capability whose claims the adapter can emit', () => {
  const match = capability.matchCapabilities({ text: INTENT });
  assert.deepStrictEqual(match.selected.map((c) => c.id), ['implementation']);
  const adapterClaims = new Set(adapter(offlineTransport).capabilities());
  const required = match.selected.flatMap((c) => (c.evidenceContract?.requiredClaims || []).map((r) => r.claimType));
  assert.deepStrictEqual(required, ['artifact_produced', 'test_executed']);
  for (const claimType of required) assert.ok(adapterClaims.has(claimType), `${claimType} not in adapter vocabulary`);
});

test('the assignment name alone would select the licensing-audit contract the adapter cannot satisfy', () => {
  const match = capability.matchCapabilities({ text: 'dependency-aware-task-planner' });
  assert.deepStrictEqual(match.selected.map((c) => c.id), ['dependency-audit']);
  const adapterClaims = new Set(adapter(offlineTransport).capabilities());
  const required = match.selected.flatMap((c) => (c.evidenceContract?.requiredClaims || []).map((r) => r.claimType));
  assert.ok(required.some((claimType) => !adapterClaims.has(claimType)));
});

test('the adapter completes a Builder step offline with cost zero and both contracted claims', async () => {
  offlineTransport.reset();
  const res = await adapter(offlineTransport).execute({
    invocationId: 'i1',
    identity: { runId: 'r', stepId: 's4', roleId: 'Builder', attempt: 1 },
    capabilityId: 'implementation',
    inputs: { text: INTENT, workspace: 'beta-0.2a/synthetic/s4' }
  });
  assert.strictEqual(res.status, 'completed');
  assert.strictEqual(res.consumption.modelRequests, 1);
  const claimTypes = new Set(res.artifacts.map((a) => a.claimType));
  assert.ok(claimTypes.has('artifact_produced'));
  assert.ok(claimTypes.has('test_executed'));
  assert.strictEqual(offlineTransport.stats().providerNetworkOps, 0);
});

test('an interrupted dispatch is recoverable and never reported as success', async () => {
  const res = await adapter({ run: async () => ({ exitCode: 0, killed: 'cancelled', cancelled: true, events: [] }) }).execute({
    invocationId: 'i2',
    identity: { runId: 'r', stepId: 's4', roleId: 'Builder', attempt: 1 },
    capabilityId: 'implementation',
    inputs: { text: INTENT, workspace: 'beta-0.2a/synthetic/s4' }
  });
  assert.strictEqual(res.status, 'interrupted');
  assert.strictEqual(res.recoverable, true);
});

test('the verifier registry is anchored to the protected baseline and reproduces its digest', () => {
  const anchor = require(ANCHOR_PATH);
  const registry = verifier.createVerifierRegistry({ trusted: anchor.trusted, anchorPath: ANCHOR_PATH });
  assert.strictEqual(registry.anchored, true);
  assert.strictEqual(registry.digest, anchor.digest);
  assert.strictEqual(registry.digest, '414b34cc902ee29afee8684f75b142deb2739f01d07aece7713a18bb3b132718');
  assert.strictEqual(registry.size, 1);
  assert.strictEqual(registry.isTrusted('verifier-independent-01'), true);
});

test('self-verification and an unanchored registry are both refused', () => {
  const anchor = require(ANCHOR_PATH);
  const registry = verifier.createVerifierRegistry({ trusted: anchor.trusted, anchorPath: ANCHOR_PATH });
  const self = verifier.validateVerification({ producerId: 'conductor-builder', binding: { verifierId: 'conductor-builder', evidenceHash: 'x' }, registry, evidenceContent: 'x', manifest: {} });
  assert.strictEqual(self.ok, false);
  assert.strictEqual(self.code, 'SELF_VERIFICATION');
  const unanchored = verifier.createVerifierRegistry({ trusted: anchor.trusted });
  const verdict = verifier.validateVerification({ producerId: 'conductor-builder', binding: { verifierId: 'verifier-independent-01', evidenceHash: 'x' }, registry: unanchored, evidenceContent: 'x', manifest: {} });
  assert.strictEqual(verdict.ok, false);
  assert.strictEqual(verdict.code, 'UNANCHORED_VERIFIER_REGISTRY');
});

test('the broker denies auxiliary purposes and unpinned models on the pinned route', () => {
  const broker = createBroker({ allowedModels: [ROUTE], allowedPurposes: ['primary'] });
  assert.strictEqual(broker.authorize({ purpose: 'primary', model: ROUTE }).allowed, true);
  for (const purpose of ['title', 'summarize', 'subagent', 'compaction', 'memory']) {
    assert.strictEqual(broker.authorize({ purpose, model: ROUTE }).allowed, false, `${purpose} was allowed`);
  }
  assert.strictEqual(broker.authorize({ purpose: 'primary', model: 'kilo/other/model' }).allowed, false);
});


test('anchor fingerprint is LF-normalized (CRLF checkout hashes to the pinned digest)', () => {
  const fs = require('node:fs');
  const crypto = require('node:crypto');
  const { anchorSha256Normalized } = require(path.join(ROOT, 'scripts/iso/benchmark-execute.js'));
  const bytes = fs.readFileSync(ANCHOR_PATH);
  const pinned = '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a';
  assert.strictEqual(anchorSha256Normalized(bytes), pinned);
  const crlf = Buffer.from(bytes.toString('utf8').replace(/\n/g, '\r\n'));
  assert.strictEqual(crypto.createHash('sha256').update(crlf).digest('hex'), 'b581c50288125d68ead06ee01bf063418d9ca885cf510df19e6b13707d902b09');
  assert.strictEqual(anchorSha256Normalized(crlf), pinned);
});

test('the C10 isolated kilo home is provisioned from the tracked fixture at the shim port', () => {
  const fs = require('node:fs');
  const { provisionBenchmarkKiloHome, SHIM_PORT, CLI_MODEL } = require(path.join(ROOT, 'scripts/iso/benchmark-execute.js'));
  const home = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'tmp-bench-home-'));
  try {
    const r = provisionBenchmarkKiloHome({ home });
    assert.strictEqual(r.port, SHIM_PORT);
    assert.strictEqual(r.files.length, 2);
    for (const file of r.files) {
      const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.strictEqual(cfg.model, CLI_MODEL);
      assert.strictEqual(cfg.provider['conductor-broker'].options.baseURL, `http://127.0.0.1:${SHIM_PORT}/v1`);
      assert.ok(cfg.disabled_providers.includes('kilo'), 'config miss must fail closed, never reach a gateway');
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('provisionBenchmarkKiloHome wipe guard (defect-free pass)', () => {
    const os = require('node:os');
    const { assertBenchmarkHome, KILO_HOME } = require(path.join(__dirname, '..', 'scripts/iso/benchmark-execute.js'));
    const repoRoot = path.resolve(__dirname, '..');
    assert.throws(() => assertBenchmarkHome(repoRoot), /refusing/);
    assert.throws(() => assertBenchmarkHome(os.homedir()), /refusing/);
    assert.throws(() => assertBenchmarkHome(path.join(os.tmpdir(), 'bench-home-x')), /refusing/);
    assert.throws(() => assertBenchmarkHome(path.parse(repoRoot).root), /refusing/);
    assert.doesNotThrow(() => assertBenchmarkHome(KILO_HOME));
    assert.doesNotThrow(() => assertBenchmarkHome(path.join(repoRoot, 'test/fixtures/tmp-bench-home-ok')));
});
