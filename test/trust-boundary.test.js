'use strict';

// Trust-boundary adversarial tests: OS-01 through OS-05 and the protected
// controller.
//
// Everything here is offline and synthetic. No transport reaches a provider, no
// key is provisioned, no ACL is applied and nothing elevates. What these tests
// establish is that each newly corrected check refuses the input it is meant to
// refuse, deterministically, with zero transport invocations.
//
// Tests that exercise application logic are marked LOGIC. Tests that require
// independently observed Windows behaviour are marked OS and are not run here;
// scripts/iso/trust-root-identity-fixture-test.ps1 covers the OS-01 evaluation
// path against a real DACL.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { sha256 } = require('../src/core/canonical');
const auth = require('../src/harness/engineering-authorization');
const attestationModule = require('../src/harness/containment-attestation');
const verifierModule = require('../src/core/verifier');
const runner = require('../src/harness/production-runner');
const osEvidenceModule = require('../src/harness/trust-root-os-evidence');
const trustRootsModule = require('../src/harness/trust-roots');
const protectionModule = require('../src/harness/trust-root-protection');
const inventoryModule = require('../src/harness/trust-root-inventory');
const controllerModule = require('../src/harness/trusted-controller');
const containmentVerification = require('../src/harness/containment-verification');
const accounting = require('../src/harness/dispatch-accounting');
const { createBroker } = require('../src/harness/inference-broker');

const DIR = path.join(__dirname, '..', 'evidence', 'trust-boundary-test');
const ROOT_DIR = protectionModule.OPERATIONAL_TRUST_ROOT_DIR;
const RUN_ID = '44444444-4444-4444-8444-444444444444';
const TEXT = 'implement a small parser function';
const CANDIDATE = sha256('candidate-B');
const WORKSPACE = 'beta-0.2a/synthetic';
const NOW = Date.parse('2026-12-26T13:00:00.000Z');
// Far-future synthetic deadline; see the note in production-runner.test.js.
const DEADLINE = '2099-12-31T23:59:59.000Z';

const OPERATOR_KEY = Buffer.from('synthetic-operator-key-0123456789abcdef', 'utf8');
const ATTESTATION_KEY = Buffer.from('synthetic-attestation-key-0123456789abcd', 'utf8');
const CHANNEL_KEY = Buffer.from('synthetic-controller-channel-key-0123456789', 'utf8');

const PROBE_SID = 'S-1-5-21-1111111111-2222222222-3333333333-1001';
const AGENT_SID = 'S-1-5-21-1111111111-2222222222-3333333333-2002';

const OK_EVENTS = [
  { type: 'tool_use', part: { tool: 'bash', state: { input: { command: 'npm test' }, output: 'ok 12 tests passed' } }, timestamp: 1 },
  { type: 'text', part: { text: 'REVIEW: ACCEPT\nproduced the assigned output' }, timestamp: 2 },
  { type: 'step_finish', part: { tokens: { input: 10, output: 5 }, cost: 0 }, timestamp: 3 }
];

const ROOTS = trustRootsModule.MANDATORY_TRUST_ROOTS.map((rel) => path.join(ROOT_DIR, rel));
const DIRECTORIES = trustRootsModule.MANDATORY_TRUST_DIRECTORIES
  .map((rel) => (rel === '.' ? ROOT_DIR : path.join(ROOT_DIR, rel)));
const DENIED = { Write: 'denied', Delete: 'denied', ChangePermissions: 'denied', TakeOwnership: 'denied' };

function protectionRecord(over = {}) {
  const base = {
    schema: protectionModule.PROTECTION_SCHEMA,
    rootDir: ROOT_DIR,
    ownerSid: PROBE_SID,
    controllerIdentity: 'CONDUCTOR-CTRL$',
    agentIdentity: 'CONDUCTOR-AGENT$',
    aclDigest: 'a'.repeat(64),
    separatedIdentity: true,
    issuedAt: '2026-12-26T00:00:00.000Z',
    expiresAt: '2027-12-26T00:00:00.000Z',
    ...over
  };
  base.signature = protectionModule.signProtection(base, OPERATOR_KEY);
  return base;
}

function evidence(over = {}, key = OPERATOR_KEY) {
  const base = {
    schema: osEvidenceModule.OS_EVIDENCE_SCHEMA,
    rootDir: ROOT_DIR,
    probeSid: PROBE_SID,
    probeIdentity: 'CONDUCTOR-CTRL$',
    controllerIdentity: 'CONDUCTOR-CTRL$',
    controllerSid: PROBE_SID,
    agentIdentity: 'CONDUCTOR-AGENT$',
    agentSid: AGENT_SID,
    agentGroupSids: ['S-1-5-32-545'],
    agentGroupsEstablished: true,
    ownerSid: PROBE_SID,
    aclDigest: 'a'.repeat(64),
    policyDigest: inventoryModule.policyDigest(ROOT_DIR),
    instanceId: 'instance-0001',
    runId: RUN_ID,
    nonce: 'nonce-0123456789abcdef',
    observedAt: '2026-12-26T12:00:00.000Z',
    expiresAt: '2026-12-27T12:00:00.000Z',
    roots: [...ROOTS],
    directories: [...DIRECTORIES],
    agentRights: Object.fromEntries([...ROOTS, ...DIRECTORIES].map((r) => [r, { ...DENIED }])),
    ...over
  };
  base.signature = osEvidenceModule.signEvidence(base, key);
  return base;
}

const check = (ev, over = {}) => osEvidenceModule.validateOsEvidence(ev, {
  rootDir: ROOT_DIR,
  operatorKeyBytes: OPERATOR_KEY,
  protection: protectionRecord(),
  nowMs: NOW,
  ...over
});

function authorization(over = {}) {
  const base = auth.createAuthorization({
    runId: RUN_ID,
    objective: { text: TEXT, digest: sha256(TEXT), approvedBy: 'operator', approvedAt: '2026-12-26T00:00:00.000Z' },
    candidate: { hash: CANDIDATE, implementationId: 'impl-2' },
    workspace: { root: WORKSPACE, allowedResources: ['beta-0.2a/synthetic/**'] },
    model: { routeId: auth.ROUTE_ID, providerModelId: auth.PROVIDER_MODEL_ID, provider: auth.PROVIDER },
    network: { endpoint: auth.PINNED_ENDPOINT, allowedDestinations: [auth.PINNED_ENDPOINT] },
    deadlineAt: DEADLINE,
    containment: { required: true, verified: true, launcherId: 'appcontainer' },
    pricing: auth.defaultPricing(),
    privacy: { persistRawTaskText: false },
    verification: { independent: true, reviewerRole: 'Reviewer', minScore: 95 },
    ...over
  });
  return auth.signAuthorization(base, OPERATOR_KEY);
}

function attestation(over = {}) {
  return attestationModule.signContainmentAttestation({
    schema: attestationModule.SCHEMA,
    runId: RUN_ID,
    launcherId: 'appcontainer',
    contained: true,
    issuedAt: '2026-12-26T00:00:00.000Z',
    expiresAt: '2026-12-27T00:00:00.000Z',
    ...over
  }, ATTESTATION_KEY);
}

function registry() {
  const trusted = [{ id: 'verifier-independent', role: 'verifier' }];
  const digest = verifierModule.computeRegistryDigest(trusted);
  const anchorPath = path.join(DIR, 'anchor.json');
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(anchorPath, JSON.stringify({ trusted, digest }));
  return verifierModule.createVerifierRegistry({ trusted, anchorPath });
}

function capturingTransport({ mode = 'MOCK', contactReported } = {}) {
  const calls = [];
  const t = {
    id: 'capture',
    mode,
    calls,
    async run(request) {
      calls.push(request);
      return { exitCode: 0, events: OK_EVENTS };
    }
  };
  if (typeof contactReported === 'boolean') t.contactReported = contactReported;
  return t;
}

const launcher = { id: 'appcontainer', isReady: () => true };

function run(over = {}) {
  return runner.runProductionWorkflow({
    objective: TEXT,
    authorization: over.authorization === undefined ? authorization() : over.authorization,
    transport: over.transport || capturingTransport(),
    ledgerDir: DIR,
    workspace: WORKSPACE,
    candidateHash: CANDIDATE,
    nowMs: over.nowMs === undefined ? NOW : over.nowMs,
    env: over.env || {},
    containmentLauncher: over.containmentLauncher === undefined ? launcher : over.containmentLauncher,
    broker: over.broker === undefined ? createBroker({ allowedModels: [auth.ROUTE_ID], allowedPurposes: ['primary'] }) : over.broker,
    containmentAttestation: over.containmentAttestation === undefined ? attestation() : over.containmentAttestation,
    attestationKeyBytes: ATTESTATION_KEY,
    operatorKeyBytes: OPERATOR_KEY,
    verifierRegistry: over.verifierRegistry === undefined ? registry() : over.verifierRegistry,
    trustMode: over.trustMode,
    adapterFactory: over.adapterFactory,
    budgets: over.budgets || {},
    runId: over.runId
  });
}

describe('OS-02 authenticated evidence binding (LOGIC)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('65. every security-relevant field is in the signed canonical set', () => {
    const names = osEvidenceModule.canonicalEvidenceFields(evidence()).map(([name]) => name);
    for (const required of [
      'schema', 'rootDir', 'probeSid', 'probeIdentity', 'controllerIdentity', 'controllerSid',
      'agentIdentity', 'agentSid', 'agentGroupSids', 'agentGroupsEstablished', 'ownerSid',
      'aclDigest', 'policyDigest', 'instanceId', 'runId', 'nonce', 'observedAt', 'expiresAt',
      'roots', 'directories', 'agentRights'
    ]) {
      assert.ok(names.includes(required), `${required} is not bound into the signature`);
    }
  });

  it('66. agentSid is bound: substituting it invalidates the signature', () => {
    const ev = evidence();
    const tampered = { ...ev, agentSid: 'S-1-5-21-1111111111-2222222222-3333333333-9999' };
    const r = check(tampered);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_EVIDENCE_UNSIGNED');
  });

  it('67. omitting a bound field invalidates the signature', () => {
    const ev = evidence();
    const { nonce, ...omitted } = ev;
    const r = check(omitted);
    assert.equal(r.ok, false);
    assert.notEqual(r.code, 'TRUST_ROOT_OS_VERIFIED');
  });

  it('68. reordering the rights map is a deterministic refusal, not a silent pass', () => {
    const ev = evidence();
    const reordered = {};
    for (const key of Object.keys(ev.agentRights).reverse()) reordered[key] = ev.agentRights[key];
    const r = check({ ...ev, agentRights: reordered });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_EVIDENCE_UNSIGNED');
  });

  it('69. a consumed nonce is refused as replay', () => {
    const ev = evidence();
    const r = check(ev, { seenNonces: [ev.nonce] });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_REPLAY');
  });

  it('70. evidence bound to another run or instance is refused', () => {
    const ev = evidence();
    assert.equal(check(ev, { runId: '55555555-5555-4555-8555-555555555555' }).code, 'TRUST_ROOT_OS_RUN_MISMATCH');
    assert.equal(check(ev, { instanceId: 'instance-9999' }).code, 'TRUST_ROOT_OS_INSTANCE_MISMATCH');
  });

  it('71. future-dated evidence is refused', () => {
    const ev = evidence();
    const r = check(ev, { nowMs: NOW - (26 * 60 * 60 * 1000) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_EVIDENCE_FUTURE');
  });
});

describe('OS-03 mandatory inventory coverage (LOGIC)', () => {
  it('72. a missing mandatory root is refused', () => {
    const ev = evidence();
    const roots = ev.roots.slice(1);
    const r = check({ ...ev, roots, signature: osEvidenceModule.signEvidence({ ...ev, roots }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_INVENTORY_INCOMPLETE');
  });

  it('73. an extra root is refused', () => {
    const ev = evidence();
    const roots = [...ev.roots, path.join(ROOT_DIR, 'keys', 'extra.key')];
    const r = check({ ...ev, roots, signature: osEvidenceModule.signEvidence({ ...ev, roots }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_INVENTORY_UNEXPECTED');
  });

  it('74. a duplicated root is refused', () => {
    const ev = evidence();
    const roots = [...ev.roots, ev.roots[0]];
    const r = check({ ...ev, roots, signature: osEvidenceModule.signEvidence({ ...ev, roots }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_INVENTORY_DUPLICATE');
  });

  it('75. a substitute root outside the protected directory is refused', () => {
    const ev = evidence();
    const roots = [...ev.roots.slice(1), 'C:\\Windows\\System32\\drivers\\etc\\hosts'];
    const r = check({ ...ev, roots, signature: osEvidenceModule.signEvidence({ ...ev, roots }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_INVENTORY_SUBSTITUTED');
  });

  it('76. missing directory coverage is refused', () => {
    const ev = evidence();
    const directories = [ROOT_DIR];
    const r = check({ ...ev, directories, signature: osEvidenceModule.signEvidence({ ...ev, directories }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_INVENTORY_INCOMPLETE');
  });

  it('77. evidence observed against another inventory is refused', () => {
    const ev = evidence();
    const r = check(ev, { policyDigest: 'b'.repeat(64) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_POLICY_MISMATCH');
  });

  it('78. a directory the agent can re-permission is refused', () => {
    const ev = evidence();
    const agentRights = {
      ...ev.agentRights,
      [path.join(ROOT_DIR, 'keys')]: { ...DENIED, ChangePermissions: 'allowed' }
    };
    const r = check({ ...ev, agentRights, signature: osEvidenceModule.signEvidence({ ...ev, agentRights }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_AGENT_ACCESS');
  });
});

describe('OS-01 evaluated identity (LOGIC)', () => {
  it('79. unestablished group membership fails closed', () => {
    const ev = evidence();
    const r = check({ ...ev, agentGroupsEstablished: false, signature: osEvidenceModule.signEvidence({ ...ev, agentGroupsEstablished: false }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_EVIDENCE_INCOMPLETE');
  });

  it('80. the observing controller must be the identity that ran the probe', () => {
    const ev = evidence();
    const r = check({ ...ev, controllerSid: AGENT_SID, signature: osEvidenceModule.signEvidence({ ...ev, controllerSid: AGENT_SID }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_CONTROLLER_MISMATCH');
  });

  it('81. the observed agent identity must match the protection record', () => {
    const ev = evidence();
    const r = check({ ...ev, agentIdentity: 'OTHER-AGENT$', signature: osEvidenceModule.signEvidence({ ...ev, agentIdentity: 'OTHER-AGENT$' }, OPERATOR_KEY) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_AGENT_MISMATCH');
  });

  it('82. the probe evaluates a named SID rather than the current token', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'iso', 'acl-common.ps1'), 'utf8');
    assert.match(source, /param\(\[string\]\$Path, \[string\[\]\]\$Rights, \[string\]\$Sid\)/);
    assert.match(source, /evaluatedCurrentToken/);
    const probe = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'iso', 'trust-root-os-probe.ps1'), 'utf8');
    assert.match(probe, /Get-EffectiveRightsForIdentity -Path \$t -Identity \$AgentIdentity/);
    assert.doesNotMatch(probe, /Get-NativeEffectiveRights -Path \$r -Rights/);
  });
});

describe('OS-04 synthetic and operational separation (LOGIC)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('83. a synthetic declaration with a live transport is refused before dispatch', async () => {
    const transport = capturingTransport({ mode: 'LIVE' });
    const r = await run({ trustMode: 'SYNTHETIC', transport });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_MODE_CONTRADICTION');
    assert.equal(r.dispatches, 0);
    assert.equal(transport.calls.length, 0);
    assert.equal(r.transportRequests.length, 0);
  });

  it('84. a live transport is never classified PRODUCTION without operational roots', async () => {
    const transport = capturingTransport({ mode: 'LIVE' });
    const r = await run({ transport });
    assert.notEqual(r.executionClass, 'PRODUCTION');
    assert.equal(r.dispatches, 0);
    assert.equal(transport.calls.length, 0);
  });

  it('85. a caller-supplied adapter factory cannot replace the recording adapter', async () => {
    let invoked = false;
    const r = await run({
      adapterFactory: () => {
        invoked = true;
        return { execute: async () => ({ status: 'ok', events: OK_EVENTS }) };
      }
    });
    assert.equal(invoked, false, 'the injected factory was used');
    assert.equal(r.ok, true, JSON.stringify(r.reasons));
  });

  it('86. an operational run refuses a caller clock', async () => {
    const r = await run({ trustMode: 'OPERATIONAL' });
    assert.equal(r.ok, false);
    assert.ok(['TRUST_ROOT_UNPROVISIONED', 'TRUST_ROOT_OVERRIDE_REFUSED', 'CLOCK_OVERRIDE_REFUSED'].includes(r.code), r.code);
    assert.equal(r.dispatches, 0);
  });
});

describe('OS-05 dispatch and contact accounting (LOGIC)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('87. a mock run reports definite zero contact and no billing', async () => {
    const r = await run();
    assert.equal(r.ok, true, JSON.stringify(r.reasons));
    assert.equal(r.providerContact, accounting.CONTACT.NO);
    assert.equal(r.providerContacted, false);
    assert.equal(r.billingState, accounting.BILLING.NOT_APPLICABLE);
    assert.equal(r.mockInvocations, r.dispatches);
    assert.equal(r.liveInvocations, 0);
  });

  it('88. an invoked live transport is unknown contact, never zero', () => {
    const a = accounting.accountDispatch({ requested: 2, requests: [{}, {}], mode: 'LIVE', responseReceived: true });
    assert.equal(a.providerContact, accounting.CONTACT.UNKNOWN);
    assert.equal(a.providerContacted, null);
    assert.equal(a.billingState, accounting.BILLING.UNKNOWN);
    assert.equal(a.liveInvocations, 2);
    assert.equal(a.mockInvocations, 0);
  });

  it('89. an explicit transport contact report is honoured', () => {
    const a = accounting.accountDispatch({ requested: 1, requests: [{}], mode: 'LIVE', responseReceived: true, contactReported: true });
    assert.equal(a.providerContact, accounting.CONTACT.YES);
    assert.equal(a.providerContacted, true);
    assert.equal(a.billingState, accounting.BILLING.UNKNOWN);
  });

  it('90. zero dispatches is zero contact regardless of mode', () => {
    const a = accounting.accountDispatch({ requested: 2, requests: [], mode: 'LIVE', responseReceived: false });
    assert.equal(a.providerContact, accounting.CONTACT.NO);
    assert.equal(a.providerContacted, false);
    assert.equal(a.liveInvocations, 0);
  });
});

describe('protected controller (LOGIC)', () => {
  function descriptor(over = {}, key = OPERATOR_KEY) {
    return controllerModule.signDescriptor({
      schema: controllerModule.CONTROLLER_SCHEMA,
      controllerId: 'conductor-controller',
      controllerIdentity: 'CONDUCTOR-CTRL$',
      controllerSid: PROBE_SID,
      agentIdentity: 'CONDUCTOR-AGENT$',
      agentSid: AGENT_SID,
      policyDigest: inventoryModule.policyDigest(ROOT_DIR),
      channelKeyId: 'channel-1',
      issuedAt: '2026-12-26T00:00:00.000Z',
      expiresAt: '2027-12-26T00:00:00.000Z',
      ...over
    }, key);
  }

  function decision(over = {}, key = CHANNEL_KEY) {
    return controllerModule.signDecision({
      schema: controllerModule.DECISION_SCHEMA,
      controllerId: 'conductor-controller',
      controllerSid: PROBE_SID,
      instanceId: 'instance-0001',
      runId: RUN_ID,
      nonce: 'nonce-0123456789abcdef',
      policyDigest: inventoryModule.policyDigest(ROOT_DIR),
      agentSid: AGENT_SID,
      containmentVerified: true,
      observedAt: '2026-12-26T12:59:00.000Z',
      expiresAt: '2026-12-26T13:04:00.000Z',
      ...over
    }, key);
  }

  it('91. a caller-signed controller descriptor is refused', () => {
    const attacker = crypto.randomBytes(32);
    const r = controllerModule.validateControllerDescriptor(descriptor({}, attacker), {
      operatorKeyBytes: OPERATOR_KEY, nowMs: NOW
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTROLLER_DESCRIPTOR_UNSIGNED');
  });

  it('92. a controller sharing the agent identity is refused', () => {
    const r = controllerModule.validateControllerDescriptor(descriptor({ controllerSid: AGENT_SID }), {
      operatorKeyBytes: OPERATOR_KEY, nowMs: NOW
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTROLLER_SHARED_IDENTITY');
  });

  it('93. a controller provisioned against another inventory is refused', () => {
    const r = controllerModule.validateControllerDescriptor(descriptor(), {
      operatorKeyBytes: OPERATOR_KEY, nowMs: NOW, policyDigest: 'c'.repeat(64)
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTROLLER_POLICY_MISMATCH');
  });

  it('94. a valid descriptor and decision verify', () => {
    const d = controllerModule.validateControllerDescriptor(descriptor(), { operatorKeyBytes: OPERATOR_KEY, nowMs: NOW });
    assert.equal(d.ok, true, d.code);
    const r = controllerModule.validateControllerDecision(decision(), {
      channelKeyBytes: CHANNEL_KEY, controllerId: d.controllerId, controllerSid: d.controllerSid,
      runId: RUN_ID, instanceId: 'instance-0001', nonce: 'nonce-0123456789abcdef',
      policyDigest: d.policyDigest, nowMs: NOW
    });
    assert.equal(r.ok, true, r.code);
  });

  it('95. a replayed decision nonce is refused', () => {
    const cache = controllerModule.createReplayCache({ nowMs: NOW });
    const opts = {
      channelKeyBytes: CHANNEL_KEY, runId: RUN_ID, instanceId: 'instance-0001',
      nonce: 'nonce-0123456789abcdef', replayCache: cache, nowMs: NOW
    };
    assert.equal(controllerModule.validateControllerDecision(decision(), opts).ok, true);
    const replay = controllerModule.validateControllerDecision(decision(), opts);
    assert.equal(replay.ok, false);
    assert.equal(replay.code, 'CONTROLLER_DECISION_REPLAY');
  });

  it('96. a decision bound to another run or instance is refused', () => {
    const base = { channelKeyBytes: CHANNEL_KEY, nowMs: NOW };
    assert.equal(controllerModule.validateControllerDecision(decision(), { ...base, runId: '66666666-6666-4666-8666-666666666666' }).code, 'CONTROLLER_DECISION_RUN_MISMATCH');
    assert.equal(controllerModule.validateControllerDecision(decision(), { ...base, instanceId: 'instance-9999' }).code, 'CONTROLLER_DECISION_INSTANCE_MISMATCH');
  });

  it('97. an unprovisioned controller is reported as unprovisioned', () => {
    const r = controllerModule.resolveController({
      operatorKeyBytes: OPERATOR_KEY,
      controllerDirectory: path.join(DIR, 'no-controller'),
      nowMs: NOW
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTROLLER_UNPROVISIONED');
  });

  it('98. containment binding refuses a mismatched instance', () => {
    const r = containmentVerification.validateContainmentBinding({
      attestation: attestation(),
      decision: decision(),
      instanceId: 'instance-9999',
      launcherId: 'appcontainer',
      runId: RUN_ID
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTAINMENT_INSTANCE_MISMATCH');
  });

  it('99. containment binding accepts a matching instance', () => {
    const r = containmentVerification.validateContainmentBinding({
      attestation: attestation(),
      decision: decision(),
      instanceId: 'instance-0001',
      launcherId: 'appcontainer',
      runId: RUN_ID
    });
    assert.equal(r.ok, true, r.code);
  });
});
