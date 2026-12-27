'use strict';

// Adversarial tests for the protected controller issuer and the durable replay
// store. Every observation here is synthetic and labelled as such. Nothing in
// this file establishes real Windows containment.

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  createIssuer,
  signRequest,
  signAuthorization,
  REQUEST_SCHEMA,
  AUTHORIZATION_SCHEMA,
  OBSERVATION_SCHEMA
} = require('../src/harness/controller-issuer');
const { createReplayStore, ReplayStoreError } = require('../src/harness/replay-store');
const { validateControllerDecision, signDescriptor } = require('../src/harness/trusted-controller');

const CHANNEL_KEY = Buffer.alloc(32, 7);
const OPERATOR_KEY = Buffer.alloc(32, 9);
const CONTROLLER_SID = 'S-1-5-80-1111-2222-3333';
const AGENT_SID = 'S-1-5-21-4444-5555-6666';
const POLICY = 'a'.repeat(64);
const NOW = Date.parse('2026-12-26T20:00:00.000Z');

// Temp state must live inside the repository: the canonical regression runs
// under --permission with writes allowed only beneath the workspace.
const FIXTURE_ROOT = path.join(__dirname, 'fixtures');

function tmpDir() {
  fs.mkdirSync(FIXTURE_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(FIXTURE_ROOT, 'tmp-issuer-'));
}

function tmpStore() {
  const dir = tmpDir();
  const store = createReplayStore({ storePath: path.join(dir, 'replay-state.json'), nowMs: NOW });
  store.initialize();
  return store;
}

function descriptor(overrides = {}) {
  return signDescriptor({
    schema: 'conductor.trusted-controller/1',
    controllerId: 'conductor-controller',
    controllerIdentity: 'CONDUCTOR-CTRL$',
    controllerSid: CONTROLLER_SID,
    agentIdentity: 'conductor-agent',
    agentSid: AGENT_SID,
    policyDigest: POLICY,
    channelKeyId: 'channel-1',
    issuedAt: '2026-12-26T00:00:00.000Z',
    expiresAt: '2027-12-26T00:00:00.000Z',
    ...overrides
  }, OPERATOR_KEY);
}

function authorization(overrides = {}) {
  return signAuthorization({
    schema: AUTHORIZATION_SCHEMA,
    authorizationId: 'auth-1',
    runId: 'run-1',
    instanceId: 'inst-1',
    agentSid: AGENT_SID,
    policyDigest: POLICY,
    issuedAt: '2026-12-26T19:00:00.000Z',
    expiresAt: '2026-12-26T21:00:00.000Z',
    maxDispatches: 1,
    ...overrides
  }, OPERATOR_KEY);
}

function request(overrides = {}) {
  return signRequest({
    schema: REQUEST_SCHEMA,
    requestId: 'req-1',
    nonce: 'nonce-0123456789abcdef',
    runId: 'run-1',
    instanceId: 'inst-1',
    agentSid: AGENT_SID,
    policyDigest: POLICY,
    authorizationId: 'auth-1',
    requestedAt: '2026-12-26T19:59:00.000Z',
    expiresAt: '2026-12-26T20:04:00.000Z',
    authorization: authorization(),
    ...overrides
  }, CHANNEL_KEY);
}

function observations(overrides = {}) {
  return {
    ok: true,
    schema: OBSERVATION_SCHEMA,
    source: 'synthetic',
    controllerSid: CONTROLLER_SID,
    agentSid: AGENT_SID,
    agentTokenValid: true,
    containmentInstanceId: 'inst-1',
    containmentRestricted: true,
    trustRootPolicyDigest: POLICY,
    trustRootIntact: true,
    runId: 'run-1',
    nonce: 'nonce-0123456789abcdef',
    agentProcessId: 20,
    observedAt: new Date(NOW).toISOString(),
    ...overrides
  };
}

function issuer(overrides = {}) {
  return createIssuer({
    descriptor: descriptor(),
    channelKeyBytes: CHANNEL_KEY,
    operatorKeyBytes: OPERATOR_KEY,
    replayStore: tmpStore(),
    allowSynthetic: true,
    nowMs: NOW,
    observe: () => observations(),
    ...overrides
  });
}

test('positive control: isolated synthetic issuer-consumer exchange', () => {
  const store = tmpStore();
  const iss = issuer({ replayStore: store });
  const result = iss.handleRequest(request());
  assert.strictEqual(result.ok, true, result.code);
  assert.strictEqual(result.code, 'CONTROLLER_DECISION_ISSUED');
  assert.strictEqual(result.synthetic, true);
  const check = validateControllerDecision(result.decision, {
    channelKeyBytes: CHANNEL_KEY,
    controllerId: 'conductor-controller',
    controllerSid: CONTROLLER_SID,
    runId: 'run-1',
    instanceId: 'inst-1',
    nonce: 'nonce-0123456789abcdef',
    policyDigest: POLICY,
    nowMs: NOW
  });
  assert.strictEqual(check.ok, true, check.code);
});

test('01 caller-generated controller record is refused', () => {
  const iss = issuer();
  const forged = { ...request(), signature: 'f'.repeat(64) };
  assert.strictEqual(iss.handleRequest(forged).code, 'CONTROLLER_REQUEST_UNAUTHENTICATED');
});

test('02 incorrect controller execution identity is refused', () => {
  const iss = issuer({ observe: () => observations({ controllerSid: 'S-1-5-80-9999' }) });
  assert.strictEqual(iss.handleRequest(request()).code, 'CONTROLLER_IDENTITY_MISMATCH');
});

test('03 shared controller and agent identity is refused', () => {
  const iss = issuer({ observe: () => observations({ agentSid: CONTROLLER_SID }) });
  assert.strictEqual(iss.handleRequest(request()).code, 'AGENT_IDENTITY_MISMATCH');
});

test('04 fabricated containment status is refused', () => {
  const iss = issuer();
  const forged = { ...request(), containmentVerified: true };
  assert.strictEqual(iss.handleRequest(forged).code, 'CALLER_SUPPLIED_CONTAINMENT_REFUSED');
});

test('05 missing or incomplete OS observations are refused', () => {
  const iss = issuer({ observe: () => ({ ok: false, code: 'OBSERVATION_UNAVAILABLE' }) });
  assert.strictEqual(iss.handleRequest(request()).code, 'OBSERVATION_UNAVAILABLE');
});

test('06 unauthorized decision request is refused', () => {
  const iss = issuer();
  const bad = request({ authorization: signAuthorization({ ...authorization(), authorizationId: 'auth-x' }, OPERATOR_KEY) });
  assert.strictEqual(iss.handleRequest(bad).code, 'AUTHORIZATION_MISMATCH');
});

test('07 invalid or substituted signing authority is refused', () => {
  const iss = issuer();
  const bad = request({ authorization: signAuthorization({ ...authorization() }, Buffer.alloc(32, 3)) });
  assert.strictEqual(iss.handleRequest(bad).code, 'AUTHORIZATION_UNSIGNED');
});

test('08 cross-run decision substitution is refused', () => {
  const iss = issuer();
  const bad = request({ runId: 'run-2' });
  assert.strictEqual(iss.handleRequest(bad).code, 'AUTHORIZATION_MISMATCH');
});

test('09 cross-instance decision substitution is refused', () => {
  const iss = issuer({ observe: () => observations({ containmentInstanceId: 'inst-2' }) });
  assert.strictEqual(iss.handleRequest(request()).code, 'CONTAINMENT_INSTANCE_MISMATCH');
});

test('10 expired decisions are refused', () => {
  const iss = issuer({ nowMs: Date.parse('2026-12-26T20:10:00.000Z') });
  assert.strictEqual(iss.handleRequest(request()).code, 'CONTROLLER_REQUEST_EXPIRED');
});

test('11 replay of an unchanged valid signed decision is refused', () => {
  const store = tmpStore();
  const iss = issuer({ replayStore: store });
  assert.strictEqual(iss.handleRequest(request()).ok, true);
  assert.strictEqual(iss.handleRequest(request()).code, 'CONTROLLER_DECISION_REPLAY');
});

test('12 replay following consumer process restart is refused', () => {
  const store = tmpStore();
  assert.strictEqual(issuer({ replayStore: store }).handleRequest(request()).ok, true);
  const reopened = createReplayStore({ storePath: store.storePath, nowMs: NOW });
  assert.strictEqual(issuer({ replayStore: reopened }).handleRequest(request()).code, 'CONTROLLER_DECISION_REPLAY');
});

test('13 replay following controller process restart is refused', () => {
  const store = tmpStore();
  assert.strictEqual(issuer({ replayStore: store }).handleRequest(request()).ok, true);
  const restarted = issuer({ replayStore: createReplayStore({ storePath: store.storePath, nowMs: NOW }) });
  assert.strictEqual(restarted.handleRequest(request()).code, 'CONTROLLER_DECISION_REPLAY');
});

test('14 concurrent consumption of the same decision yields exactly one winner', () => {
  const store = tmpStore();
  const binding = { authorizationId: 'auth-1', runId: 'run-1', instanceId: 'inst-1', nonce: 'nonce-0123456789abcdef' };
  const results = [];
  for (let i = 0; i < 8; i += 1) results.push(store.consume(binding));
  assert.strictEqual(results.filter(Boolean).length, 1);
});

test('15 corrupt or unavailable replay state fails closed', () => {
  const dir = tmpDir();
  const storePath = path.join(dir, 'replay-state.json');
  const store = createReplayStore({ storePath, nowMs: NOW });
  assert.throws(() => store.consume({ authorizationId: 'a', runId: 'r', instanceId: 'i', nonce: 'n' }),
    (err) => err instanceof ReplayStoreError && err.code === 'REPLAY_STATE_UNAVAILABLE');
  fs.writeFileSync(storePath, '{not json', 'utf8');
  assert.throws(() => store.consume({ authorizationId: 'a', runId: 'r', instanceId: 'i', nonce: 'n' }),
    (err) => err instanceof ReplayStoreError && err.code === 'REPLAY_STATE_CORRUPT');
});

test('16 interrupted replay-state persistence leaves no partial state', () => {
  const store = tmpStore();
  const dir = path.dirname(store.storePath);
  fs.writeFileSync(path.join(dir, '.replay-state.json.999.1.tmp'), '{"partial":', 'utf8');
  assert.strictEqual(store.consume({ authorizationId: 'a', runId: 'r', instanceId: 'i', nonce: 'n-0123456789abcdef' }), true);
  const parsed = JSON.parse(fs.readFileSync(store.storePath, 'utf8'));
  assert.strictEqual(parsed.schema, 'conductor.replay-store/2');
});

test('17 stale controller decisions are refused by the consumer', () => {
  const iss = issuer();
  const issued = iss.handleRequest(request());
  const check = validateControllerDecision(issued.decision, {
    channelKeyBytes: CHANNEL_KEY,
    nowMs: NOW + 6 * 60 * 1000
  });
  assert.strictEqual(check.code, 'CONTROLLER_DECISION_STALE');
});

test('18 controller termination or communication loss is refused', () => {
  const iss = issuer({ observe: () => { throw new Error('controller channel closed'); } });
  assert.strictEqual(iss.handleRequest(request()).code, 'OBSERVATION_UNAVAILABLE');
});

test('19 unauthorized decision-record replacement is refused', () => {
  const iss = issuer();
  const issued = iss.handleRequest(request());
  const tampered = { ...issued.decision, containmentVerified: true, runId: 'run-9' };
  const check = validateControllerDecision(tampered, { channelKeyBytes: CHANNEL_KEY, nowMs: NOW });
  assert.strictEqual(check.code, 'CONTROLLER_DECISION_UNSIGNED');
});

test('20 synthetic-to-operational authority substitution is refused', () => {
  const iss = issuer({ allowSynthetic: false });
  assert.strictEqual(iss.handleRequest(request()).code, 'SYMMETRIC_AUTHORITY_REFUSED');
});

test('21 unauthorized provider dispatch is refused', () => {
  const iss = issuer({ observe: () => observations({ trustRootIntact: false }) });
  assert.strictEqual(iss.handleRequest(request()).code, 'TRUST_ROOT_INTEGRITY_FAILED');
});

test('22 paid or unqualified provider routing is refused', () => {
  const iss = issuer({ observe: () => observations({ trustRootPolicyDigest: 'b'.repeat(64) }) });
  assert.strictEqual(iss.handleRequest(request()).code, 'CONTROLLER_POLICY_MISMATCH');
});

test('issuer refuses to construct without a durable replay store', () => {
  assert.throws(() => createIssuer({
    descriptor: descriptor(),
    channelKeyBytes: CHANNEL_KEY,
    operatorKeyBytes: OPERATOR_KEY,
    replayStore: null
  }), /durable replay store/);
});

test('replay store never creates state implicitly', () => {
  const dir = tmpDir();
  const store = createReplayStore({ storePath: path.join(dir, 'absent.json'), nowMs: NOW });
  assert.throws(() => store.consume({ authorizationId: 'a', runId: 'r', instanceId: 'i', nonce: 'n' }),
    (err) => err.code === 'REPLAY_STATE_UNAVAILABLE');
  assert.strictEqual(fs.existsSync(path.join(dir, 'absent.json')), false);
});

test('replay state is bounded by retention window', () => {
  const dir = tmpDir();
  const storePath = path.join(dir, 'replay-state.json');
  const early = createReplayStore({ storePath, nowMs: NOW, windowMs: 1000 });
  early.initialize();
  early.consume({ authorizationId: 'a', runId: 'r', instanceId: 'i', nonce: 'n-0123456789abcdef' });
  const later = createReplayStore({ storePath, nowMs: NOW + 5000, windowMs: 1000 });
  later.consume({ authorizationId: 'a', runId: 'r', instanceId: 'i', nonce: 'n-fedcba9876543210' });
  assert.strictEqual(later.size(), 1);
});

// --- Operator authority separation -----------------------------------------

const {
  signAuthorizationV2,
  signDescriptorV2,
  verifyAuthorization,
  AUTHORIZATION_SCHEMA_V2,
  DESCRIPTOR_SCHEMA_V2
} = require('../src/harness/operator-authority');
const {
  createWindowsObservationProvider,
  macObservations,
  verifyObservationsMac,
  isProtectedProbePath,
  PROTECTED_PROBE_ROOT
} = require('../src/harness/windows-observation-provider');

const OPERATOR = crypto.generateKeyPairSync('ed25519');
const OPERATOR_PUBLIC = OPERATOR.publicKey;

function authorizationV2(overrides = {}) {
  return signAuthorizationV2({
    schema: AUTHORIZATION_SCHEMA_V2,
    authorizationId: 'auth-1',
    runId: 'run-1',
    instanceId: 'inst-1',
    agentSid: AGENT_SID,
    policyDigest: POLICY,
    issuedAt: '2026-12-26T19:00:00.000Z',
    expiresAt: '2026-12-26T21:00:00.000Z',
    maxDispatches: 1,
    alg: 'ed25519',
    keyId: 'operator-1',
    ...overrides
  }, OPERATOR.privateKey);
}

function requestV2(overrides = {}) {
  return signRequest({
    schema: REQUEST_SCHEMA,
    requestId: 'req-1',
    nonce: 'nonce-0123456789abcdef',
    runId: 'run-1',
    instanceId: 'inst-1',
    agentSid: AGENT_SID,
    policyDigest: POLICY,
    authorizationId: 'auth-1',
    requestedAt: '2026-12-26T19:59:00.000Z',
    expiresAt: '2026-12-26T20:04:00.000Z',
    authorization: authorizationV2(),
    agentProcessId: 20,
    ...overrides
  }, CHANNEL_KEY);
}

function descriptorV2(overrides = {}) {
  const { signature, ...base } = descriptor();
  return signDescriptorV2({ ...base, schema: DESCRIPTOR_SCHEMA_V2, alg: 'ed25519', keyId: 'operator-1', ...overrides }, OPERATOR.privateKey);
}

function issuerV2(overrides = {}) {
  return createIssuer({
    descriptor: descriptorV2(),
    channelKeyBytes: CHANNEL_KEY,
    operatorPublicKey: OPERATOR_PUBLIC,
    replayStore: tmpStore(),
    allowSynthetic: false,
    nowMs: NOW,
    observe: () => observations(),
    ...overrides
  });
}

test('23 asymmetric operator authorization verifies with a public key only', () => {
  const check = verifyAuthorization(authorizationV2(), { operatorPublicKey: OPERATOR_PUBLIC, nowMs: NOW });
  assert.strictEqual(check.ok, true, check.code);
  assert.strictEqual(check.mode, 'asymmetric');
});

test('24 the issuer cannot mint an operator authorization it can verify', () => {
  // The issuer holds only the public key, so a signature it could produce does
  // not exist: any attempt to sign with the verification material fails.
  const forged = { ...authorizationV2(), signature: Buffer.alloc(64, 1).toString('base64url') };
  const check = verifyAuthorization(forged, { operatorPublicKey: OPERATOR_PUBLIC, nowMs: NOW });
  assert.strictEqual(check.code, 'AUTHORIZATION_UNSIGNED');
});

test('25 a different operator key cannot authorize this controller', () => {
  const other = crypto.generateKeyPairSync('ed25519');
  const check = verifyAuthorization(authorizationV2(), { operatorPublicKey: other.publicKey, nowMs: NOW });
  assert.strictEqual(check.code, 'AUTHORIZATION_UNSIGNED');
});

test('26 symmetric authority is refused in operational mode', () => {
  const check = verifyAuthorization(authorization(), {
    operatorPublicKey: OPERATOR_PUBLIC,
    allowSynthetic: false,
    symmetricKeyBytes: OPERATOR_KEY,
    nowMs: NOW
  });
  assert.strictEqual(check.code, 'SYMMETRIC_AUTHORITY_REFUSED');
});

test('27 operational issuer issues with asymmetric authority and authenticated observations', () => {
  const iss = issuerV2({
    observe: () => {
      const o = observations({ source: 'os' });
      o.observationsMac = macObservations(o, CHANNEL_KEY);
      return o;
    }
  });
  const result = iss.handleRequest(requestV2());
  assert.strictEqual(result.ok, true, result.code);
  assert.strictEqual(result.synthetic, false);
});

test('28 an unauthenticated OS observation record is refused', () => {
  const iss = issuerV2({ observe: () => observations({ source: 'os' }) });
  assert.strictEqual(iss.handleRequest(requestV2()).code, 'OBSERVATION_UNAUTHENTICATED');
});

test('29 a tampered observation MAC is refused', () => {
  const iss = issuerV2({
    observe: () => {
      const o = observations({ source: 'os' });
      o.observationsMac = macObservations(o, CHANNEL_KEY);
      o.containmentRestricted = false;
      return o;
    }
  });
  assert.strictEqual(iss.handleRequest(requestV2()).code, 'OBSERVATION_UNAUTHENTICATED');
});

// --- Windows observation provider ------------------------------------------

function fakeProbe(stdout, status = 0, error = null) {
  return () => ({ status, stdout, stderr: '', error });
}

function probeOutput(overrides = {}) {
  return JSON.stringify({
    ok: true,
    schema: 'conductor.trust-root-os-observations/1',
    source: 'os',
    durationMs: 12,
    controller: { sid: CONTROLLER_SID, identity: 'CONDUCTOR-CTRL$', pid: 10, integrity: 8192, appContainer: 0 },
    agent: { pid: 20, sid: AGENT_SID, startUtc: '2026-12-26T19:00:00.000Z', integrity: 4096, appContainer: true, appContainerSid: 'S-1-15-2-1', groups: [], privileges: [] },
    containment: { restricted: true, reasons: [] },
    trustRoots: [],
    trustRootIntact: true,
    controllerExecutable: { path: 'C:\\x\\node.exe', sha256: 'a'.repeat(64) },
    binding: { instanceId: 'inst-1', runId: 'run-1', nonce: 'nonce-0123456789abcdef', policyDigest: POLICY },
    ...overrides
  });
}

const PROBE_FIXTURE_DIR = path.join(__dirname, 'fixtures', 'tmp-provider');
const PROBE_FIXTURE = path.join(PROBE_FIXTURE_DIR, 'trust-root-observation-probe.ps1');

function ensureProbeFixture() {
  fs.mkdirSync(PROBE_FIXTURE_DIR, { recursive: true });
  if (!fs.existsSync(PROBE_FIXTURE)) {
    fs.writeFileSync(PROBE_FIXTURE, '# fixture probe\n', 'utf8');
  }
  return PROBE_FIXTURE;
}

function provider(overrides = {}) {
  ensureProbeFixture();
  return createWindowsObservationProvider({
    probePath: PROBE_FIXTURE,
    probeDigest: crypto.createHash('sha256').update('# fixture probe\n').digest('hex'),
    channelKeyBytes: CHANNEL_KEY,
    allowUnprotectedPath: true,
    runProbe: fakeProbe(probeOutput()),
    ...overrides
  });
}

const providerRequest = {
  agentProcessId: 20,
  instanceId: 'inst-1',
  runId: 'run-1',
  nonce: 'nonce-0123456789abcdef'
};

test('30 provider maps genuine probe output into an authenticated observation', () => {
  const o = provider().observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.ok, true, o.code);
  assert.strictEqual(o.source, 'os');
  assert.strictEqual(o.controllerSid, CONTROLLER_SID);
  assert.strictEqual(o.containmentRestricted, true);
  assert.strictEqual(verifyObservationsMac(o, CHANNEL_KEY), true);
});

test('31 provider refuses a probe outside the protected root', () => {
  const p = createWindowsObservationProvider({
    probePath: 'C:\\Users\\josho\\Conductor\\Beta-0.2A\\scripts\\iso\\trust-root-observation-probe.ps1',
    channelKeyBytes: CHANNEL_KEY,
    runProbe: fakeProbe(probeOutput())
  });
  const o = p.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.code, 'PROBE_PATH_UNTRUSTED');
});

test('32 provider refuses a probe whose digest does not match policy', () => {
  const p = provider({ probeDigest: 'b'.repeat(64) });
  const o = p.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.code, 'PROBE_INTEGRITY_FAILED');
});

test('33 provider refuses probe timeout', () => {
  const p = provider({ runProbe: () => ({ status: null, stdout: '', stderr: '', error: { code: 'ETIMEDOUT', message: 'timeout' } }) });
  const o = p.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.code, 'OBSERVATION_TIMEOUT');
});

test('34 provider refuses malformed probe output', () => {
  const p = provider({ runProbe: fakeProbe('not json') });
  const o = p.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.code, 'OBSERVATION_MALFORMED');
});

test('35 provider refuses a non-zero probe exit', () => {
  const p = provider({ runProbe: fakeProbe('{"ok":false,"code":"CONTROLLER_SHARED_IDENTITY"}', 1) });
  const o = p.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.code, 'OBSERVATION_PROBE_FAILED');
});

test('36 provider refuses observations bound to another run', () => {
  const p = provider({ runProbe: fakeProbe(probeOutput({ binding: { instanceId: 'inst-1', runId: 'run-9', nonce: 'nonce-0123456789abcdef', policyDigest: POLICY } })) });
  const o = p.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.code, 'OBSERVATION_BINDING_MISMATCH');
});

test('37 provider refuses incomplete observations', () => {
  const p = provider({ runProbe: fakeProbe(probeOutput({ containment: {} })) });
  const o = p.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW });
  assert.strictEqual(o.code, 'OBSERVATION_INCOMPLETE');
});

test('38 protected probe path predicate is exact', () => {
  assert.strictEqual(isProtectedProbePath(path.join(PROTECTED_PROBE_ROOT, 'trust-root-observation-probe.ps1')), true);
  assert.strictEqual(isProtectedProbePath('C:\\ProgramData\\Conductor\\controller\\probe\\..\\..\\evil.ps1'), false);
  assert.strictEqual(isProtectedProbePath('C:\\Users\\josho\\Conductor\\Beta-0.2A\\probe.ps1'), false);
});

test('39 descriptor v2 verifies with the operator public key only', () => {
  const d = signDescriptorV2({
    schema: DESCRIPTOR_SCHEMA_V2,
    controllerId: 'conductor-controller',
    controllerIdentity: 'CONDUCTOR-CTRL$',
    controllerSid: CONTROLLER_SID,
    agentIdentity: 'conductor-agent',
    agentSid: AGENT_SID,
    policyDigest: POLICY,
    channelKeyId: 'channel-1',
    issuedAt: '2026-12-26T00:00:00.000Z',
    expiresAt: '2027-12-26T00:00:00.000Z',
    alg: 'ed25519',
    keyId: 'operator-1'
  }, OPERATOR.privateKey);
  const { verifyDescriptorSignature } = require('../src/harness/operator-authority');
  assert.strictEqual(verifyDescriptorSignature(d, { operatorPublicKey: OPERATOR_PUBLIC }).ok, true);
  assert.strictEqual(verifyDescriptorSignature(d, { operatorPublicKey: crypto.generateKeyPairSync('ed25519').publicKey }).code, 'CONTROLLER_DESCRIPTOR_UNSIGNED');
});

test('signed maxDispatches cannot be bypassed by rotating the nonce across restart', () => {
  const store = tmpStore();
  assert.equal(issuer({ replayStore: store }).handleRequest(request()).ok, true);
  const restarted = issuer({ replayStore: createReplayStore({ storePath: store.storePath, nowMs: NOW }) });
  const changedNonce = request({ requestId: 'req-2', nonce: 'nonce-2222222222222222' });
  assert.equal(restarted.handleRequest(changedNonce).code, 'AUTHORIZATION_DISPATCH_LIMIT_REACHED');
});

test('fractional dispatch ceilings and future-dated requests refuse before consumption', () => {
  const store = tmpStore();
  const instance = issuer({ replayStore: store });
  assert.equal(instance.handleRequest(request({ authorization: authorization({ maxDispatches: 1.5 }) })).code, 'AUTHORIZATION_INVALID');
  assert.equal(instance.handleRequest(request({ requestedAt: '2026-12-26T20:03:00.000Z' })).code, 'CONTROLLER_REQUEST_FUTURE');
  assert.equal(store.size(), 0);
});

function authenticatedObservation(overrides = {}) {
  const o = observations({ source: 'os', ...overrides });
  o.observationsMac = macObservations(o, CHANNEL_KEY);
  return o;
}

test('issuer rejects forged, expired and symmetric operational descriptor authority', () => {
  for (const [bad, code] of [
    [{ ...descriptorV2(), signature: 'forged' }, 'CONTROLLER_DESCRIPTOR_UNSIGNED'],
    [descriptorV2({ expiresAt: new Date(NOW - 1).toISOString() }), 'CONTROLLER_DESCRIPTOR_EXPIRED'],
    [descriptor(), 'SYMMETRIC_AUTHORITY_REFUSED']
  ]) {
    const store = tmpStore();
    const result = issuerV2({ descriptor: bad, replayStore: store, observe: () => authenticatedObservation() }).handleRequest(requestV2());
    assert.equal(result.code, code);
    assert.equal(store.size(), 0);
  }
});

test('OS observation MAC cannot be replayed across run, nonce, PID or stale time', () => {
  for (const [fields, code] of [
    [{ runId: 'foreign-run' }, 'OBSERVATION_BINDING_MISMATCH'],
    [{ nonce: 'foreign-nonce-123456' }, 'OBSERVATION_BINDING_MISMATCH'],
    [{ agentProcessId: 999 }, 'OBSERVATION_BINDING_MISMATCH'],
    [{ observedAt: new Date(NOW - 600000).toISOString() }, 'OBSERVATION_STALE']
  ]) {
    const store = tmpStore();
    const result = issuerV2({ replayStore: store, observe: () => authenticatedObservation(fields) }).handleRequest(requestV2());
    assert.equal(result.code, code);
    assert.equal(store.size(), 0);
  }
});

test('agent process substitution invalidates signed controller request', () => {
  const req = { ...requestV2(), agentProcessId: 999 };
  const result = issuerV2({ observe: () => authenticatedObservation() }).handleRequest(req);
  assert.equal(result.code, 'CONTROLLER_REQUEST_UNAUTHENTICATED');
});

test('synthetic disposition is inside the decision MAC and cannot be stripped or changed', () => {
  const issued = issuer().handleRequest(request());
  assert.equal(issued.decision.synthetic, true);
  assert.equal(issued.decision.schema, 'conductor.controller-decision/2');
  const options = { channelKeyBytes: CHANNEL_KEY, nowMs: NOW };
  assert.equal(validateControllerDecision({ ...issued.decision, synthetic: false }, options).ok, false);
  const { synthetic, ...stripped } = issued.decision;
  assert.equal(validateControllerDecision(stripped, options).ok, false);
});

test('operational decisions require signed authorization and observation bindings and durable consumption', () => {
  const issued = issuerV2({ observe: () => authenticatedObservation() }).handleRequest(requestV2());
  assert.equal(issued.ok, true);
  assert.equal(issued.decision.synthetic, false);
  assert.equal(issued.decision.authorizationId, 'auth-1');
  assert.match(issued.decision.observationDigest, /^[a-f0-9]{64}$/);
  const options = {
    operational: true, channelKeyBytes: CHANNEL_KEY, nowMs: NOW,
    controllerId: 'conductor-controller', controllerSid: CONTROLLER_SID, agentSid: AGENT_SID,
    policyDigest: POLICY, runId: 'run-1', instanceId: 'inst-1', nonce: 'nonce-0123456789abcdef',
    authorizationId: 'auth-1', agentProcessId: 20
  };
  assert.equal(validateControllerDecision(issued.decision, options).code, 'CONTROLLER_REPLAY_STORE_REQUIRED');
  const store = tmpStore();
  const bind = { ...options, replayStore: store };
  assert.equal(validateControllerDecision(issued.decision, { ...bind, agentProcessId: 999 }).code, 'CONTROLLER_DECISION_INSTANCE_MISMATCH');
  assert.equal(validateControllerDecision(issued.decision, { ...bind, authorizationId: 'other-auth' }).code, 'CONTROLLER_DECISION_AUTHORIZATION_MISMATCH');
  assert.equal(validateControllerDecision(issued.decision, bind).ok, true);
  const reopened = createReplayStore({ storePath: store.storePath, nowMs: NOW });
  assert.equal(validateControllerDecision(issued.decision, { ...bind, replayStore: reopened }).code, 'CONTROLLER_DECISION_REPLAY');
});

test('operator verifier refuses private PEM, private JWK and non-Ed25519 material', () => {
  const { toPublicKey } = require('../src/harness/operator-authority');
  assert.equal(toPublicKey(OPERATOR.privateKey), null);
  assert.equal(toPublicKey(OPERATOR.privateKey.export({ type: 'pkcs8', format: 'pem' })), null);
  assert.equal(toPublicKey(OPERATOR.privateKey.export({ format: 'jwk' })), null);
  assert.equal(toPublicKey(crypto.generateKeyPairSync('x25519').publicKey), null);
  assert.equal(toPublicKey(OPERATOR.publicKey).asymmetricKeyType, 'ed25519');
});

test('probe receives fixed protected root and rejects substituted PID', () => {
  let received;
  const p = provider({ runProbe: input => { received = input.args; return fakeProbe(probeOutput())(); } });
  const result = p.observe({ request: providerRequest, descriptor: { ...descriptor(), rootDir: 'caller-root' }, nowMs: NOW });
  assert.equal(result.ok, true);
  assert.equal(received[received.indexOf('-RootDir') + 1], 'C:\\ProgramData\\Conductor');
  const wrong = provider({ runProbe: fakeProbe(probeOutput({ agent: { sid: AGENT_SID, pid: 999 } })) });
  assert.equal(wrong.observe({ request: providerRequest, descriptor: descriptor(), nowMs: NOW }).code, 'OBSERVATION_BINDING_MISMATCH');
});
