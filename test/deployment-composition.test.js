'use strict';

// Targeted tests for the deployment composition: protected policy, operational
// provider wiring, contained-agent identity, provisioning dry run and scoped
// rollback.
//
// All fixtures are synthetic and live inside the repository so the suite runs
// under the canonical --permission flags. Nothing here demonstrates host-level
// Windows containment.

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const {
  loadControllerPolicy,
  validateControllerPolicy,
  POLICY_SCHEMA,
  PROTECTED_PROBE_ROOT
} = require('../src/harness/controller-policy');
const {
  createWindowsObservationProvider,
  verifyObservationsMac,
  PROBE_SCHEMA
} = require('../src/harness/windows-observation-provider');
const { verifyContainedIdentity } = require('../src/harness/contained-agent');
const { createReplayStore } = require('../src/harness/replay-store');
const provision = require('../scripts/provision-controller');
const rollback = require('../scripts/rollback-controller');

const FIXTURE_ROOT = path.join(__dirname, 'fixtures');
const CHANNEL_KEY = Buffer.alloc(32, 7);
const CONTROLLER_SID = 'S-1-5-80-1111-2222-3333';
const AGENT_SID = 'S-1-5-21-4444-5555-6666';
const APPCONTAINER_SID = 'S-1-15-2-9999-8888-7777';
const POLICY_DIGEST = 'a'.repeat(64);
const PROBE_DIGEST = 'b'.repeat(64);

function tmpDir(prefix) {
  fs.mkdirSync(FIXTURE_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(FIXTURE_ROOT, `tmp-${prefix}-`));
}

function policy(over = {}) {
  return {
    schema: POLICY_SCHEMA,
    controllerId: 'conductor-controller',
    controllerSid: CONTROLLER_SID,
    rootDir: 'C:\\ProgramData\\Conductor',
    probe: { path: path.join(PROTECTED_PROBE_ROOT, 'trust-root-observation-probe.ps1'), digest: PROBE_DIGEST, timeoutMs: 20000, dependencies: { 'acl-common.ps1': 'a'.repeat(64), 'token-probe.cs': 'b'.repeat(64) } },
    containment: { launcherId: 'appcontainer', appContainerSid: APPCONTAINER_SID, capabilities: ['S-1-15-3-1'] },
    replay: { storePath: 'C:\\ProgramData\\Conductor\\controller\\replay-state.json' },
    ...over
  };
}

function probeOutput(over = {}) {
  return {
    ok: true,
    schema: PROBE_SCHEMA,
    controller: { sid: CONTROLLER_SID },
    agent: { sid: AGENT_SID, pid: 4242 },
    containment: { restricted: true },
    trustRootIntact: true,
    binding: { instanceId: 'inst-1', runId: 'run-1', nonce: 'nonce-0123456789abcdef', policyDigest: POLICY_DIGEST },
    durationMs: 12,
    ...over
  };
}

function fakeProbe(output, status = 0) {
  return () => ({ status, stdout: JSON.stringify(output), stderr: '' });
}

const providerRequest = {
  agentProcessId: 4242,
  instanceId: 'inst-1',
  runId: 'run-1',
  nonce: 'nonce-0123456789abcdef'
};

// A real file on disk, so the provider's existence and digest checks run for
// real rather than being stubbed away.
function realProbe() {
  const dir = tmpDir('probe');
  const probePath = path.join(dir, 'trust-root-observation-probe.ps1');
  fs.writeFileSync(probePath, '# synthetic probe fixture\n', 'utf8');
  const digest = crypto.createHash('sha256').update(fs.readFileSync(probePath)).digest('hex');
  return { probePath, digest };
}

test('policy: a valid protected policy loads', () => {
  const r = validateControllerPolicy(policy());
  assert.strictEqual(r.ok, true, r.code);
  assert.strictEqual(r.policy.probe.digest, PROBE_DIGEST);
});

test('policy: missing policy file is a deterministic refusal', () => {
  const dir = tmpDir('policy');
  const r = loadControllerPolicy({ policyPath: path.join(dir, 'absent.json'), allowUnprotectedPath: true });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'CONTROLLER_POLICY_UNAVAILABLE');
});

test('policy: a policy outside the protected root is refused', () => {
  const dir = tmpDir('policy');
  const p = path.join(dir, 'controller-policy.json');
  fs.writeFileSync(p, JSON.stringify(policy()), 'utf8');
  const r = loadControllerPolicy({ policyPath: p });
  assert.strictEqual(r.code, 'CONTROLLER_POLICY_UNTRUSTED_PATH');
});

test('policy: an unpinned probe digest is refused', () => {
  const r = validateControllerPolicy(policy({ probe: { path: path.join(PROTECTED_PROBE_ROOT, 'p.ps1'), digest: 'short' } }));
  assert.strictEqual(r.code, 'CONTROLLER_POLICY_INVALID');
});

test('policy: a probe outside the protected root is refused', () => {
  const r = validateControllerPolicy(policy({
    probe: { path: 'C:\\Users\\josho\\Conductor\\Beta-0.2A\\scripts\\iso\\trust-root-observation-probe.ps1', digest: PROBE_DIGEST }
  }));
  assert.strictEqual(r.code, 'PROBE_PATH_UNTRUSTED');
});

test('policy: an unsupported containment launcher is refused', () => {
  const r = validateControllerPolicy(policy({
    containment: { launcherId: 'jobobject', appContainerSid: APPCONTAINER_SID, capabilities: [] }
  }));
  assert.strictEqual(r.code, 'CONTAINMENT_LAUNCHER_UNSUPPORTED');
});

test('provider: policy-derived probe yields authenticated OS observations', () => {
  const { probePath, digest } = realProbe();
  const p = createWindowsObservationProvider({
    probePath,
    probeDigest: digest,
    channelKeyBytes: CHANNEL_KEY,
    allowUnprotectedPath: true,
    runProbe: fakeProbe(probeOutput())
  });
  const o = p.observe({ request: providerRequest, descriptor: { policyDigest: POLICY_DIGEST }, nowMs: Date.parse('2026-12-26T20:00:00.000Z') });
  assert.strictEqual(o.ok, true, o.code);
  assert.strictEqual(o.source, 'os');
  assert.strictEqual(o.containmentRestricted, true);
  assert.strictEqual(verifyObservationsMac(o, CHANNEL_KEY), true);
});

test('provider: a substituted probe digest is refused', () => {
  const { probePath, digest } = realProbe();
  const p = createWindowsObservationProvider({
    probePath,
    probeDigest: digest,
    channelKeyBytes: CHANNEL_KEY,
    allowUnprotectedPath: true,
    runProbe: fakeProbe(probeOutput())
  });
  const o = p.observe({ request: providerRequest, descriptor: { policyDigest: 'c'.repeat(64) }, nowMs: 0 });
  assert.strictEqual(o.code, 'OBSERVATION_BINDING_MISMATCH');
});

test('provider: a probe bound to another run is refused', () => {
  const { probePath, digest } = realProbe();
  const p = createWindowsObservationProvider({
    probePath,
    probeDigest: digest,
    channelKeyBytes: CHANNEL_KEY,
    allowUnprotectedPath: true,
    runProbe: fakeProbe(probeOutput({ binding: { instanceId: 'inst-1', runId: 'run-9', nonce: 'nonce-0123456789abcdef', policyDigest: POLICY_DIGEST } }))
  });
  const o = p.observe({ request: providerRequest, descriptor: { policyDigest: POLICY_DIGEST }, nowMs: 0 });
  assert.strictEqual(o.code, 'OBSERVATION_BINDING_MISMATCH');
});

test('provider: malformed probe output is refused', () => {
  const { probePath, digest } = realProbe();
  const p = createWindowsObservationProvider({
    probePath,
    probeDigest: digest,
    channelKeyBytes: CHANNEL_KEY,
    allowUnprotectedPath: true,
    runProbe: () => ({ status: 0, stdout: 'not json', stderr: '' })
  });
  const o = p.observe({ request: providerRequest, descriptor: { policyDigest: POLICY_DIGEST }, nowMs: 0 });
  assert.strictEqual(o.code, 'OBSERVATION_MALFORMED');
});

test('provider: a probe timeout is refused', () => {
  const { probePath, digest } = realProbe();
  const p = createWindowsObservationProvider({
    probePath,
    probeDigest: digest,
    channelKeyBytes: CHANNEL_KEY,
    allowUnprotectedPath: true,
    runProbe: () => ({ error: { code: 'ETIMEDOUT' } })
  });
  const o = p.observe({ request: providerRequest, descriptor: { policyDigest: POLICY_DIGEST }, nowMs: 0 });
  assert.strictEqual(o.code, 'OBSERVATION_TIMEOUT');
});

test('composition: the operational entry point has no synthetic path', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'controller-operational.js'), 'utf8');
  assert.strictEqual(/'--allow-synthetic'/.test(src), false, 'operational entry point must not parse a synthetic flag');
  assert.strictEqual(/allowSynthetic:\s*true/.test(src), false);
  assert.ok(/observe:\s*provider\.observe/.test(src), 'issuer must be bound to the real provider');
  assert.ok(/loadControllerPolicy/.test(src), 'provider selection must come from protected policy');
});

test('containment: integrity level alone is not containment', () => {
  const r = verifyContainedIdentity({
    policy: policy(),
    observed: { integrityLevel: 8192, agentSid: AGENT_SID, runId: 'run-1', instanceId: 'inst-1' },
    runId: 'run-1',
    instanceId: 'inst-1'
  });
  assert.strictEqual(r.code, 'CONTAINMENT_IDENTITY_UNVERIFIED');
});

test('containment: a different AppContainer identity is refused', () => {
  const r = verifyContainedIdentity({
    policy: policy(),
    observed: { appContainerSid: 'S-1-15-2-0000', appContainerPresent: true, capabilities: [], agentSid: AGENT_SID, runId: 'run-1', instanceId: 'inst-1' },
    runId: 'run-1',
    instanceId: 'inst-1'
  });
  assert.strictEqual(r.code, 'CONTAINMENT_IDENTITY_MISMATCH');
});

test('containment: unauthorized capabilities are refused', () => {
  const r = verifyContainedIdentity({
    policy: policy(),
    observed: { appContainerSid: APPCONTAINER_SID, appContainerPresent: true, capabilities: ['S-1-15-3-1', 'S-1-15-3-99'], agentSid: AGENT_SID, runId: 'run-1', instanceId: 'inst-1' },
    runId: 'run-1',
    instanceId: 'inst-1'
  });
  assert.strictEqual(r.code, 'CONTAINMENT_CAPABILITY_EXCESS');
});

test('containment: a shared controller and agent identity is refused', () => {
  const r = verifyContainedIdentity({
    policy: policy(),
    observed: { appContainerSid: APPCONTAINER_SID, appContainerPresent: true, capabilities: [], agentSid: CONTROLLER_SID, runId: 'run-1', instanceId: 'inst-1' },
    runId: 'run-1',
    instanceId: 'inst-1'
  });
  assert.strictEqual(r.code, 'CONTROLLER_SHARED_IDENTITY');
});

test('containment: a correctly bound identity verifies', () => {
  const r = verifyContainedIdentity({
    policy: policy(),
    observed: { appContainerSid: APPCONTAINER_SID, appContainerPresent: true, capabilities: ['S-1-15-3-1'], agentSid: AGENT_SID, runId: 'run-1', instanceId: 'inst-1' },
    runId: 'run-1',
    instanceId: 'inst-1'
  });
  assert.strictEqual(r.ok, true, r.code);
});

test('replay: durable enforcement still applies to composed decisions', () => {
  const dir = tmpDir('replay');
  const store = createReplayStore({ storePath: path.join(dir, 'replay-state.json'), nowMs: 1000 });
  store.initialize();
  const binding = { authorizationId: 'auth-1', runId: 'run-1', instanceId: 'inst-1', nonce: 'nonce-0123456789abcdef' };
  assert.strictEqual(store.consume(binding), true);
  assert.strictEqual(store.consume(binding), false);
  const reopened = createReplayStore({ storePath: store.storePath, nowMs: 1000 });
  assert.strictEqual(reopened.consume(binding), false);
});

test('provisioning: dry run produces an exact change inventory', () => {
  const dir = tmpDir('provision');
  const plan = provision.buildPlan({ controllerDir: path.join(dir, 'controller'), root: dir });
  assert.strictEqual(plan.blockers.length, 0, JSON.stringify(plan.blockers));
  const actions = plan.changes.map((c) => c.action);
  assert.deepStrictEqual(actions, [
    'CREATE_DIRECTORY', 'CREATE_DIRECTORY', 'CREATE_DIRECTORY',
    'INSTALL_FILE', 'INSTALL_FILE', 'INSTALL_FILE', 'WRITE_POLICY', 'INIT_REPLAY', 'APPLY_ACL'
  ]);
  const installs = plan.changes.filter((c) => c.action === 'INSTALL_FILE');
  for (const item of installs) assert.match(item.sha256, /^[0-9a-f]{64}$/);
});

test('provisioning: apply is refused without separate authorization', () => {
  const dir = tmpDir('provision');
  const out = path.join(dir, 'plan.json');
  const code = provision.main(['--apply', '--controller-dir', path.join(dir, 'controller'), '--root', dir, '--out', out]);
  assert.strictEqual(code, 3);
  const payload = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.strictEqual(payload.code, 'PROVISIONING_APPLY_NOT_AUTHORIZED');
});

test('rollback: pre-existing files are preserved and non-empty directories refused', () => {
  const dir = tmpDir('rollback');
  const controllerDir = path.join(dir, 'controller');
  fs.mkdirSync(controllerDir, { recursive: true });
  const installed = path.join(controllerDir, 'installed.txt');
  fs.writeFileSync(installed, 'installed', 'utf8');
  const digest = crypto.createHash('sha256').update(fs.readFileSync(installed)).digest('hex');
  const preexisting = path.join(controllerDir, 'operator-notes.txt');
  fs.writeFileSync(preexisting, 'do not delete', 'utf8');

  const manifest = {
    schema: 'conductor.installation-manifest/1',
    changes: [
      { action: 'CREATE_DIRECTORY', path: controllerDir, exists: false },
      { action: 'INSTALL_FILE', path: installed, exists: false, sha256: digest }
    ]
  };
  const { operations, refusals } = rollback.planRollback(manifest);
  assert.ok(operations.some((o) => o.action === 'DELETE_FILE' && o.path === installed));
  assert.strictEqual(refusals.some((r) => r.code === 'DIRECTORY_NOT_EMPTY'), true);
  assert.strictEqual(refusals.some((r) => r.path === preexisting), false);
  assert.strictEqual(fs.existsSync(preexisting), true);
});

test('rollback: a drifted file is refused rather than deleted', () => {
  const dir = tmpDir('rollback');
  const target = path.join(dir, 'drifted.txt');
  fs.writeFileSync(target, 'changed by someone else', 'utf8');
  const manifest = {
    schema: 'conductor.installation-manifest/1',
    changes: [{ action: 'INSTALL_FILE', path: target, exists: false, sha256: 'd'.repeat(64) }]
  };
  const { operations, refusals } = rollback.planRollback(manifest);
  assert.strictEqual(operations.some((o) => o.action === 'DELETE_FILE'), false);
  assert.strictEqual(refusals[0].code, 'DIGEST_DRIFT');
  assert.strictEqual(fs.existsSync(target), true);
});

test('rollback: replay history is preserved', () => {
  const manifest = {
    schema: 'conductor.installation-manifest/1',
    changes: [{ action: 'INIT_REPLAY', path: 'C:\\ProgramData\\Conductor\\controller\\replay-state.json' }]
  };
  const { operations } = rollback.planRollback(manifest);
  assert.strictEqual(operations[0].action, 'PRESERVE_REPLAY_STATE');
});

test('provisioning includes both dependencies actually loaded by observation probe', () => {
  const dir = tmpDir('probe-dependencies');
  const plan = provision.buildPlan({ controllerDir: path.join(dir, 'controller'), root: dir });
  assert.deepEqual(plan.changes.filter(c => c.action === 'INSTALL_FILE').map(c => path.basename(c.path)).sort(),
    ['acl-common.ps1', 'token-probe.cs', 'trust-root-observation-probe.ps1']);
});

test('policy requires an exact pinned dependency inventory, without extra or substituted entries', () => {
  const base = policy();
  for (const dependencies of [undefined, {}, { 'acl-common.ps1': 'a'.repeat(64) },
    { 'acl-common.ps1': 'a'.repeat(64), 'token-probe.cs': 'b'.repeat(64), 'extra.ps1': 'c'.repeat(64) },
    { '../acl-common.ps1': 'a'.repeat(64), 'token-probe.cs': 'b'.repeat(64) }]) {
    const result = validateControllerPolicy({ ...base, probe: { ...base.probe, dependencies } });
    assert.equal(result.code, 'PROBE_DEPENDENCY_INVENTORY_INVALID');
  }
  const result = validateControllerPolicy(base);
  assert.equal(result.ok, true, result.code);
  assert.deepEqual(result.policy.probe.dependencies, base.probe.dependencies);
});

test('provider refuses missing or altered probe dependencies before executing a probe', () => {
  const { probePath, digest } = realProbe();
  const directory = path.dirname(probePath);
  const dependencies = {};
  for (const name of ['acl-common.ps1', 'token-probe.cs']) {
    fs.writeFileSync(path.join(directory, name), 'synthetic ' + name);
    dependencies[name] = crypto.createHash('sha256').update('synthetic ' + name).digest('hex');
  }
  let calls = 0;
  const p = createWindowsObservationProvider({ probePath, probeDigest: digest, dependencyDigests: dependencies,
    channelKeyBytes: CHANNEL_KEY, allowUnprotectedPath: true, requireDependencies: true,
    runProbe: () => { calls++; return fakeProbe(probeOutput())(); } });
  const input = { request: providerRequest, descriptor: { policyDigest: POLICY_DIGEST }, nowMs: 0 };
  assert.equal(p.observe(input).ok, true);
  fs.writeFileSync(path.join(directory, 'acl-common.ps1'), 'drift');
  assert.equal(p.observe(input).code, 'PROBE_DEPENDENCY_INTEGRITY_FAILED');
  fs.unlinkSync(path.join(directory, 'token-probe.cs'));
  assert.equal(p.observe(input).code, 'PROBE_DEPENDENCY_INTEGRITY_FAILED');
  assert.equal(calls, 1);
});

test('probe child process receives a minimal environment, fixed executable and bounded options', () => {
  const { createProbeRunner } = require('../scripts/probe-runner');
  let received;
  const run = createProbeRunner({
    powershellPath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    parentEnv: { SystemRoot: 'C:\\Windows', TEMP: 'C:\\Temp', PATH: 'caller PATH',
      OPENROUTER_API_KEY: 'synthetic', CONDUCTOR_TEST_MODE: '1', NODE_OPTIONS: 'caller override' },
    spawnImpl: (exe, args, options) => { received = { exe, args, options }; return { status: 0 }; }
  });
  assert.equal(run({ args: ['-NoProfile'], timeoutMs: 1000 }).status, 0);
  assert.equal(received.options.env.SystemRoot, 'C:\\Windows');
  assert.equal(received.options.env.TEMP, 'C:\\Temp');
  for (const name of ['PATH', 'OPENROUTER_API_KEY', 'CONDUCTOR_TEST_MODE', 'NODE_OPTIONS']) {
    assert.equal(Object.hasOwn(received.options.env, name), false);
  }
  assert.equal(received.options.shell, false);
  assert.equal(received.options.timeout, 1000);
  assert.throws(() => run({ args: ['-NoProfile'], timeoutMs: 999999 }), { code: 'PROBE_TIMEOUT_INVALID' });
});
