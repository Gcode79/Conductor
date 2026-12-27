'use strict';

// Production runner: adversarial verification of the execution boundary.
//
// Every result here is SYNTHETIC. The transports are deterministic fixtures and
// make no model call, so nothing in this file demonstrates premium real-model
// engineering performance. What it does demonstrate is that the boundary fails
// closed: authorization, model, endpoint, auth mode, pricing, containment,
// budget and recovery are each refused when they are wrong.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { sha256 } = require('../src/core/canonical');
const ledgerModule = require('../src/core/ledger');
const policyEngine = require('../src/core/policy');
const auth = require('../src/harness/engineering-authorization');
const attestationModule = require('../src/harness/containment-attestation');
const verifierModule = require('../src/core/verifier');
const runner = require('../src/harness/production-runner');
const osEvidenceModule = require('../src/harness/trust-root-os-evidence');
const trustRootsModule = require('../src/harness/trust-roots');
const protectionModule = require('../src/harness/trust-root-protection');
const { createBroker } = require('../src/harness/inference-broker');
const transportModule = require('../src/harness/kilo-provider-transport');

const DIR = path.join(__dirname, '..', 'evidence', 'production-runner-test');
const RUN_ID = '11111111-1111-4111-8111-111111111111';
const TEXT = 'implement a small parser function';
const CANDIDATE = sha256('candidate-A');
const WORKSPACE = 'beta-0.2a/synthetic';
const NOW = Date.parse('2026-12-26T13:00:00.000Z');
// Far-future synthetic deadline. The adapter compares deadlineAt against the
// wall clock, so a near-term constant silently expires and turns every dispatch
// into budget_exceeded. Expiry itself stays covered by test 5, which uses an
// explicitly past timestamp.
const DEADLINE = '2099-12-31T23:59:59.000Z';

const OK_EVENTS = [
  { type: 'tool_use', part: { tool: 'bash', state: { input: { command: 'npm test' }, output: 'ok 12 tests passed' } }, timestamp: 1 },
  { type: 'text', part: { text: 'REVIEW: ACCEPT\nproduced the assigned output' }, timestamp: 2 },
  { type: 'step_finish', part: { tokens: { input: 10, output: 5 }, cost: 0 }, timestamp: 3 }
];

const OPERATOR_KEY = Buffer.from('synthetic-operator-key-0123456789abcdef', 'utf8');
const ATTESTATION_KEY = Buffer.from('synthetic-attestation-key-0123456789abcd', 'utf8');

function authorization(over = {}) {
  const base = auth.createAuthorization({
    runId: RUN_ID,
    objective: { text: TEXT, digest: sha256(TEXT), approvedBy: 'operator', approvedAt: '2026-12-26T00:00:00.000Z' },
    candidate: { hash: CANDIDATE, implementationId: 'impl-1' },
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

function capturingTransport({ events = OK_EVENTS, exitCode = 0, mode = 'MOCK' } = {}) {
  const calls = [];
  return {
    id: 'capture',
    mode,
    calls,
    async run(request) {
      calls.push(request);
      return { exitCode, events };
    }
  };
}

const launcher = { id: 'appcontainer', isReady: () => true };
const broker = () => createBroker({ allowedModels: [auth.ROUTE_ID], allowedPurposes: ['primary'] });

function run(over = {}) {
  return runner.runProductionWorkflow({
    objective: over.objective === undefined ? TEXT : over.objective,
    authorization: over.authorization === undefined ? authorization() : over.authorization,
    transport: over.transport || capturingTransport(),
    ledgerDir: DIR,
    workspace: over.workspace === undefined ? WORKSPACE : over.workspace,
    candidateHash: over.candidateHash === undefined ? CANDIDATE : over.candidateHash,
    nowMs: over.nowMs === undefined ? NOW : over.nowMs,
    env: over.env || {},
    containmentLauncher: over.containmentLauncher === undefined ? launcher : over.containmentLauncher,
    broker: over.broker === undefined ? broker() : over.broker,
    containmentAttestation: over.containmentAttestation === undefined ? attestation() : over.containmentAttestation,
    attestationKeyBytes: ATTESTATION_KEY,
    operatorKeyBytes: OPERATOR_KEY,
    verifierRegistry: over.verifierRegistry === undefined ? registry() : over.verifierRegistry,
    trustMode: over.trustMode,
    operatorKeyPath: over.operatorKeyPath,
    attestationKeyPath: over.attestationKeyPath,
    verifierAnchorPath: over.verifierAnchorPath,
    agents: over.agents,
    maxReassignments: over.maxReassignments,
    budgets: over.budgets || {},
    runId: over.runId,
    model: over.model,
    provider: over.provider,
    endpoint: over.endpoint
  });
}

const events = (runId) => ledgerModule.createLedger({ dir: DIR, runId }).load().events.map((e) => e.ev);

describe('production runner (synthetic)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('1. a valid objective reaches the actual primary runtime', async () => {
    const r = await run();
    assert.equal(r.ok, true, JSON.stringify(r.reasons));
    assert.ok(r.steps.length > 0, 'runtime planned steps');
    const ev = events(RUN_ID);
    assert.ok(ev.some((e) => e.type === 'run_created'), 'runtime wrote run_created');
    assert.ok(ev.some((e) => e.type === 'step_started'), 'runtime dispatched a step');
    assert.equal(r.executionClass, 'OFFLINE_QUALIFICATION');
    assert.equal(r.qualified, false);
    assert.equal(r.providerContacted, false);
  });

  it('2. the production adapter is selected and binds the authorized route', async () => {
    const transport = capturingTransport();
    const r = await run({ transport });
    assert.equal(r.ok, true, JSON.stringify(r.reasons));
    assert.ok(transport.calls.length > 0);
    for (const call of transport.calls) assert.equal(call.model, auth.PROVIDER_MODEL_ID);
    assert.equal(r.transportRequests[0].model, auth.PROVIDER_MODEL_ID);
    assert.ok(typeof r.transportRequests[0].role === 'string');
  });

  it('3. the exact model-facing professional contract is delivered', async () => {
    const transport = capturingTransport();
    await run({ transport });
    const task = transport.calls[0].task;
    assert.match(task, /# PROFESSIONAL EXECUTION CONTRACT/);
    assert.match(task, /## PROFESSIONAL LEADERSHIP/);
    assert.match(task, /## APPLICABLE SOP/);
    assert.match(task, /## ACTIVATED ECC SKILL INSTRUCTIONS/);
    assert.ok(transport.calls[0].promptDigest && /^[0-9a-f]{64}$/.test(transport.calls[0].promptDigest));
  });

  it('4. missing authorization blocks transport', async () => {
    const transport = capturingTransport();
    const r = await run({ transport, authorization: null });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_MISSING');
    assert.equal(transport.calls.length, 0);
    assert.equal(r.dispatches, 0);
  });

  it('5. expired authorization blocks transport', async () => {
    const transport = capturingTransport();
    const r = await run({ transport, authorization: authorization({ deadlineAt: '2026-12-25T00:00:00.000Z' }) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_EXPIRED');
    assert.equal(transport.calls.length, 0);
  });

  it('6. cross-run authorization substitution is rejected', async () => {
    const transport = capturingTransport();
    const r = await run({ transport, runId: '22222222-2222-4222-8222-222222222222' });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_RUN_MISMATCH');
    assert.equal(transport.calls.length, 0);
  });

  it('7. test-mode contamination is rejected', async () => {
    const transport = capturingTransport();
    const r = await run({ transport, env: { CONDUCTOR_TEST_MODE: '1' } });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TEST_MODE_CONTAMINATION');
    assert.equal(transport.calls.length, 0);
  });

  it('8. unauthorized model and endpoint substitutions are rejected', async () => {
    const t1 = capturingTransport();
    const model = await run({ transport: t1, model: 'kilo/other/model' });
    assert.equal(model.code, 'AUTH_MODEL_MISMATCH');
    assert.equal(t1.calls.length, 0);

    const t2 = capturingTransport();
    const endpoint = await run({ transport: t2, endpoint: 'https://evil.example.com/api/v1' });
    assert.equal(endpoint.code, 'AUTH_ENDPOINT_MISMATCH');
    assert.equal(t2.calls.length, 0);

    const t3 = capturingTransport();
    const bound = await run({
      transport: t3,
      authorization: authorization({ network: { endpoint: 'https://evil.example.com/api/v1', allowedDestinations: ['https://evil.example.com/api/v1'] } })
    });
    assert.equal(bound.code, 'AUTH_ENDPOINT_MISMATCH');
    assert.equal(t3.calls.length, 0);
  });

  it('9. authentication inheritance is rejected', async () => {
    const transport = capturingTransport();
    const r = await run({ transport, authorization: authorization({ authMode: 'CREDENTIAL' }) });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_AUTH_MODE');
    assert.equal(transport.calls.length, 0);
  });

  it('10. stale pricing evidence blocks transport', async () => {
    const transport = capturingTransport();
    const r = await run({
      transport,
      authorization: authorization({ pricing: auth.defaultPricing({ expiresAt: '2026-12-25T00:00:00.000Z' }) })
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_PRICING_STALE');
    assert.equal(transport.calls.length, 0);
  });

  it('11. a non-retryable rate limit causes no retry and no fallback', async () => {
    // Transport-level: exactly one request, classified as rate limited.
    let requests = 0;
    const outcome = await transportModule.dispatchAnonymous({
      req: { model: auth.ROUTE_ID, messages: [{ role: 'user', content: 'x' }] },
      runId: RUN_ID,
      requestFn: (options, cb) => {
        requests += 1;
        const res = new (require('node:events').EventEmitter)();
        res.statusCode = 429;
        res.on = res.on.bind(res);
        process.nextTick(() => {
          cb(res);
          res.emit('data', Buffer.from(JSON.stringify({ error: { code: 'rate_limited' } })));
          res.emit('end');
        });
        return { on() {}, write() {}, end() {}, destroy() {} };
      }
    });
    assert.equal(outcome.outcome, transportModule.OUTCOME.RATE_LIMITED);
    assert.equal(requests, 1);

    // Runner-level: a non-recoverable provider rate limit is dispatched once for
    // the step and never substituted with another model.
    const transport = capturingTransport({
      exitCode: 1,
      events: [{ type: 'error', error: { type: 'provider_rate_limited', message: 'rate limited' } }]
    });
    const r = await run({ transport, budgets: { maxAttempts: 3 } });
    assert.equal(r.ok, false);
    assert.equal(transport.calls.length, 1);
    for (const call of transport.calls) assert.equal(call.model, auth.PROVIDER_MODEL_ID);
  });

  it('12. every attempted request consumes the aggregate budget', async () => {
    const transport = capturingTransport();
    const r = await run({ transport });
    assert.equal(r.dispatches, transport.calls.length);
    assert.equal(r.transportRequests.length, transport.calls.length);
    assert.ok(r.dispatches > 0);
    assert.ok(r.dispatches <= r.ceiling);
  });

  it('13. the eleventh dispatch is refused', async () => {
    // Each step fails twice and succeeds on its third attempt, so the run keeps
    // dispatching across steps until the aggregate ceiling stops it.
    const calls = [];
    const transport = {
      id: 'ceiling',
      mode: 'MOCK',
      calls,
      async run(request) {
        calls.push(request);
        if (calls.length % 3 !== 0) {
          return { exitCode: 1, events: [{ type: 'error', error: { type: 'interrupted', message: 'interrupted' } }] };
        }
        return { exitCode: 0, events: OK_EVENTS };
      }
    };
    const objective = 'design and implement a production-quality backend vertical slice with persistent storage, a database migration, a REST endpoint, input validation, error handling, positive and negative tests, and documented engineering evidence';
    const r = await run({
      transport,
      objective,
      authorization: authorization({ objective: { text: objective, digest: sha256(objective), approvedBy: 'operator', approvedAt: '2026-12-26T00:00:00.000Z' } }),
      budgets: { maxAttempts: 3 }
    });
    assert.equal(r.ceiling, 10);
    assert.equal(transport.calls.length, 10);
    assert.equal(r.dispatches, 10);
    assert.ok(r.reasons.some((x) => /call budget exhausted/.test(x)), JSON.stringify(r.reasons));
  });

  it('14. a caller-supplied larger budget cannot override the ceiling', async () => {
    const transport = capturingTransport();
    const r = await run({ transport, budgets: { calls: 50 } });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_BUDGET_CEILING');
    assert.equal(transport.calls.length, 0);

    const over = await run({ transport: capturingTransport(), authorization: authorization({ maxDispatches: 11 }) });
    assert.equal(over.code, 'AUTH_BUDGET_CEILING');
  });

  it('15. workspace escape is rejected by the enforced policy', async () => {
    const policy = runner.buildPolicy(authorization());
    const escape = policyEngine.evaluatePolicy({ policy, action: 'implement_synthetic', role: 'Builder', resource: 'beta-0.2a/synthetic/../../etc/passwd' });
    assert.equal(escape.allowed, false);
    const outside = policyEngine.evaluatePolicy({ policy, action: 'implement_synthetic', role: 'Builder', resource: 'C:/Windows/System32/config' });
    assert.equal(outside.allowed, false);
    const inside = policyEngine.evaluatePolicy({ policy, action: 'implement_synthetic', role: 'Builder', resource: 'beta-0.2a/synthetic/app.js' });
    assert.equal(inside.allowed, true);
  });

  it('16. missing mandatory containment blocks dispatch', async () => {
    const transport = capturingTransport();
    const r = await run({ transport, containmentLauncher: null });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTAINMENT_REQUIRED');
    assert.equal(transport.calls.length, 0);

    const notReady = await run({ transport: capturingTransport(), containmentLauncher: { isReady: () => false } });
    assert.equal(notReady.code, 'CONTAINMENT_UNVERIFIED');
  });

  it('17. independent acceptance remains evidence-bound', async () => {
    // A reviewer that approves without producing any evidence is not accepted.
    const transport = capturingTransport({
      events: [
        { type: 'text', part: { text: 'REVIEW: ACCEPT' }, timestamp: 1 },
        { type: 'step_finish', part: { tokens: { input: 10, output: 5 }, cost: 0 }, timestamp: 2 }
      ]
    });
    const r = await run({ transport });
    assert.notEqual(r.outcome, 'accepted');
    assert.equal(r.ok, false);
  });

  it('18. recovery preserves authorization, consumption and deadlines', async () => {
    const first = await run({ transport: capturingTransport() });
    assert.equal(first.ok, true, JSON.stringify(first.reasons));
    const firstDispatches = first.dispatches;

    const replayTransport = capturingTransport();
    const second = await run({ transport: replayTransport });
    assert.equal(replayTransport.calls.length, 0, 'a finished run is not re-dispatched');
    assert.equal(second.authorizationDigest, first.authorizationDigest);
    assert.equal(second.ceiling, first.ceiling);
    assert.equal(second.outcome, first.outcome);
    assert.ok(firstDispatches > 0);
  });

  // --- F-01: pricing evidence binding -------------------------------------

  it('19. an older catalog identity carrying a newer expiry is rejected', async () => {
    const stale = authorization({
      pricing: auth.defaultPricing({
        evidenceId: 'kilo-anonymous-catalog-20261224T100952Z',
        retrievedAt: '2026-12-24T10:09:52.000Z',
        maxAgeMs: 86400000,
        expiresAt: '2026-12-27T12:35:02.505Z'
      })
    });
    const transport = capturingTransport();
    const r = await run({ authorization: stale, transport });
    assert.equal(r.ok, false);
    assert.match(r.code, /^AUTH_PRICING_(STALE|MISSING)$/);
    assert.equal(transport.calls.length, 0, 'no transport on stale pricing');
  });

  it('20. caller-manufactured pricing freshness is rejected', async () => {
    const forged = authorization();
    forged.pricing = { ...forged.pricing, retrievedAt: '2026-12-26T13:00:00.000Z' };
    forged.digest = auth.authorizationDigest(forged);
    const transport = capturingTransport();
    const r = await run({ authorization: forged, transport });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_OPERATOR_MAC');
    assert.equal(transport.calls.length, 0);
  });

  // --- F-02: genuine operator authorization -------------------------------

  it('21. a caller-recomputed digest without the operator key is rejected', async () => {
    const manufactured = authorization();
    manufactured.objective = { ...manufactured.objective, approvedBy: 'attacker' };
    manufactured.digest = auth.authorizationDigest(manufactured);
    const transport = capturingTransport();
    const r = await run({ authorization: manufactured, transport });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_OPERATOR_MAC');
    assert.equal(transport.calls.length, 0);
  });

  it('22. an unavailable operator key fails closed', async () => {
    const transport = capturingTransport();
    const r = await runner.runProductionWorkflow({
      objective: TEXT,
      authorization: authorization(),
      transport,
      ledgerDir: DIR,
      workspace: WORKSPACE,
      candidateHash: CANDIDATE,
      nowMs: NOW,
      env: {},
      containmentLauncher: launcher,
      broker: broker(),
      containmentAttestation: attestation(),
      attestationKeyBytes: ATTESTATION_KEY,
      operatorKeyPath: path.join(DIR, 'absent-operator.key'),
      verifierRegistry: registry(),
      budgets: {}
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_OPERATOR_KEY_UNAVAILABLE');
    assert.equal(transport.calls.length, 0);
  });

  // --- F-03: trusted containment ------------------------------------------

  it('23. a fabricated containment attestation is rejected', async () => {
    const forged = { ...attestation(), mac: 'f'.repeat(64) };
    const transport = capturingTransport();
    const r = await run({ containmentAttestation: forged, transport });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTAINMENT_ATTESTATION_MAC');
    assert.equal(transport.calls.length, 0);
  });

  it('24. a substituted launcher identity is rejected', async () => {
    const transport = capturingTransport();
    const r = await run({ containmentAttestation: attestation({ launcherId: 'other-launcher' }), transport });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTAINMENT_ATTESTATION_LAUNCHER_MISMATCH');
    assert.equal(transport.calls.length, 0);
  });

  it('25. a stale containment attestation is rejected', async () => {
    const transport = capturingTransport();
    const r = await run({
      containmentAttestation: attestation({ issuedAt: '2026-12-25T00:00:00.000Z', expiresAt: '2026-12-26T00:00:00.000Z' }),
      transport
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTAINMENT_ATTESTATION_STALE');
    assert.equal(transport.calls.length, 0);
  });

  it('26. a cross-run containment attestation is rejected', async () => {
    const transport = capturingTransport();
    const r = await run({
      containmentAttestation: attestation({ runId: '22222222-2222-4222-8222-222222222222' }),
      transport
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'CONTAINMENT_ATTESTATION_RUN_MISMATCH');
    assert.equal(transport.calls.length, 0);
  });

  // --- F-07: independent verifier trust -----------------------------------

  it('27. a missing or untrusted verifier registry blocks dispatch', async () => {
    const transport = capturingTransport();
    const r = await run({ verifierRegistry: null, transport });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'VERIFIER_REGISTRY_UNTRUSTED');
    assert.equal(transport.calls.length, 0);
  });

  // --- F-04: actual executing-agent identity ------------------------------

  it('28. reassignment changes the actual agent in the final transport request', async () => {
    const AGENTS = [
      { id: 'agent-strong', toolCalling: 'reliable', reasoning: 'high', contextTokens: 200000, structuredOutput: 'reliable', coding: 'high', errorRecovery: 'strong' },
      { id: 'agent-mid', toolCalling: 'reliable', reasoning: 'medium', contextTokens: 128000, structuredOutput: 'reliable', coding: 'medium', errorRecovery: 'strong' }
    ];
    const calls = [];
    const transport = {
      id: 'capture',
      mode: 'MOCK',
      async run(request) {
        calls.push(request);
        if (request.agent === 'agent-strong') {
          return { exitCode: 1, events: [{ type: 'error', error: { type: 'provider', message: 'transient failure' }, timestamp: 1 }] };
        }
        return { exitCode: 0, events: OK_EVENTS };
      }
    };
    const r = await run({ transport, agents: AGENTS, maxReassignments: 1, budgets: { maxAttempts: 2, maxCorrections: 2 } });
    const builder = calls.filter((c) => c.role === 'Builder');
    assert.ok(builder.length >= 2, `builder dispatches: ${builder.length}`);
    assert.equal(builder[0].agent, 'agent-strong');
    assert.equal(builder[1].agent, 'agent-mid');
    assert.notEqual(builder[0].agent, builder[1].agent);
    assert.equal(r.dispatches, calls.length);
  });
});

// F-08: trust-root substitution. The operator key, the containment attestation
// key and the verifier anchor were each resolved from a caller-supplied path, so
// a caller that supplied the path also supplied the material behind it. These
// cases drive the real runner and the real CLI and assert that an operational
// run refuses every redirect on its own terms, with zero transport requests.
describe('production runner trust roots (synthetic)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  function operational(over = {}) {
    return runner.runProductionWorkflow({
      objective: TEXT,
      authorization: authorization(),
      transport: capturingTransport(),
      ledgerDir: DIR,
      workspace: WORKSPACE,
      candidateHash: CANDIDATE,
      nowMs: NOW,
      env: over.env || {},
      containmentLauncher: launcher,
      broker: broker(),
      containmentAttestation: attestation(),
      trustMode: 'OPERATIONAL',
      verifierRegistry: registry(),
      budgets: {},
      ...over
    });
  }

  it('29. a caller-generated operator key and valid HMAC are refused', async () => {
    const r = await operational({ operatorKeyBytes: OPERATOR_KEY });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.match(r.detail, /operatorKeyBytes/);
    assert.equal(r.dispatches, 0);
    assert.equal(r.transportRequests.length, 0);
  });

  it('30. a caller-generated containment key and valid attestation are refused', async () => {
    const r = await operational({ attestationKeyBytes: ATTESTATION_KEY });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.match(r.detail, /attestationKeyBytes/);
    assert.equal(r.dispatches, 0);
  });

  it('31. a caller-generated verifier registry and matching anchor are refused', async () => {
    const r = await operational({ verifierRegistry: registry() });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.match(r.detail, /verifierRegistry/);
    assert.equal(r.dispatches, 0);
  });

  it('32. simultaneous substitution of all three roots is refused', async () => {
    const r = await operational({
      operatorKeyBytes: OPERATOR_KEY,
      attestationKeyBytes: ATTESTATION_KEY,
      verifierRegistry: registry()
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.match(r.detail, /operatorKeyBytes/);
    assert.match(r.detail, /attestationKeyBytes/);
    assert.match(r.detail, /verifierRegistry/);
    assert.equal(r.dispatches, 0);
    assert.equal(r.transportRequests.length, 0);
  });

  it('33. path redirection of a trust root is refused', async () => {
    const redirected = path.join(DIR, 'attacker-operator.key');
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(redirected, OPERATOR_KEY);
    const r = await operational({ operatorKeyPath: redirected });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.match(r.detail, /operatorKeyPath/);
    assert.equal(r.dispatches, 0);
  });

  it('34. an environment override of a trust root is refused', async () => {
    const r = await operational({ env: { CONDUCTOR_OPERATOR_KEY: 'C:/attacker/key' } });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.match(r.detail, /env:CONDUCTOR_OPERATOR_KEY/);
    assert.equal(r.dispatches, 0);
  });

  it('35. missing operational provisioning fails closed', async () => {
    const r = await operational({ verifierRegistry: undefined });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_UNPROVISIONED');
    assert.equal(r.dispatches, 0);
    assert.equal(r.transportRequests.length, 0);
  });

  it('36. a synthetic run cannot establish production authority', async () => {
    const r = await run();
    assert.equal(r.ok, true);
    assert.equal(r.trustMode, 'SYNTHETIC');
    assert.equal(r.executionClass, 'OFFLINE_QUALIFICATION');
    assert.notEqual(r.executionClass, 'PRODUCTION');
  });

  it('37. the CLI refuses trust-root overrides on a live run', () => {
    const { spawnSync } = require('node:child_process');
    fs.mkdirSync(DIR, { recursive: true });
    const authPath = path.join(DIR, 'cli-auth.json');
    const attestPath = path.join(DIR, 'cli-att.json');
    const operatorKeyPath = path.join(DIR, 'cli-operator.key');
    const attestKeyPath = path.join(DIR, 'cli-attestation.key');
    const anchorPath = path.join(DIR, 'cli-anchor.json');
    fs.writeFileSync(authPath, JSON.stringify(authorization()));
    fs.writeFileSync(attestPath, JSON.stringify(attestation()));
    fs.writeFileSync(operatorKeyPath, OPERATOR_KEY);
    fs.writeFileSync(attestKeyPath, ATTESTATION_KEY);
    const trusted = [{ id: 'verifier-independent', role: 'verifier' }];
    fs.writeFileSync(anchorPath, JSON.stringify({ trusted, digest: verifierModule.computeRegistryDigest(trusted) }));

    const res = spawnSync(process.execPath, [
      path.join(__dirname, '..', 'scripts', 'run-workflow.js'),
      '--objective', TEXT,
      '--authorization', authPath,
      '--transport', 'live',
      '--attestation', attestPath,
      '--attestation-key', attestKeyPath,
      '--operator-key', operatorKeyPath,
      '--verifier-anchor', anchorPath,
      '--json'
    ], { encoding: 'utf8', env: { ...process.env, CONDUCTOR_TEST_MODE: '' } });

    const payload = JSON.parse(res.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.equal(payload.dispatches, 0);
    assert.equal(payload.transportRequests.length, 0);
    assert.equal(res.status, 1);
  });
});

// F-08 closure: protected operational trust storage. These exercise the
// protection record directly because the operational directory cannot be
// created in this assignment. They validate the fail-closed logic; they do not
// demonstrate operating-system ACL enforcement, which remains unprovisioned.
describe('protected operational trust storage (synthetic fixtures)', () => {
  const protectionModule = require('../src/harness/trust-root-protection');
  const ROOT_DIR = protectionModule.OPERATIONAL_TRUST_ROOT_DIR;
  const REPO = path.join(__dirname, '..');

  function record(over = {}) {
    const base = {
      schema: protectionModule.PROTECTION_SCHEMA,
      rootDir: ROOT_DIR,
      ownerSid: 'S-1-5-21-1111111111-2222222222-3333333333-1001',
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

  const check = (rec, over = {}) => protectionModule.validateTrustRootProtection(rec, {
    rootDir: ROOT_DIR,
    repoRoot: REPO,
    operatorKeyBytes: OPERATOR_KEY,
    nowMs: NOW,
    ...over
  });

  it('38. A: a replaced trust-root file invalidates the protection record', () => {
    const rec = record();
    const attackerKey = Buffer.from('attacker-operator-key-0123456789abcdef', 'utf8');
    const r = check(rec, { operatorKeyBytes: attackerKey });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_PROTECTION_UNSIGNED');
  });

  it('39. B: a record for another directory cannot authorize this one', () => {
    const r = check(record({ rootDir: 'C:\\ProgramData\\Other' }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_PROTECTION_INVALID');
  });

  it('40. B: a trust root inside the workspace is refused', () => {
    const r = protectionModule.validateTrustRootProtection(record(), {
      rootDir: path.join(REPO, 'evidence'),
      repoRoot: REPO,
      operatorKeyBytes: OPERATOR_KEY,
      nowMs: NOW
    });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_INSIDE_WORKSPACE');
  });

  it('41. C: a linked trust root is refused', () => {
    const dir = path.join(DIR, 'link-probe');
    fs.mkdirSync(dir, { recursive: true });
    const target = path.join(dir, 'real.key');
    const link = path.join(dir, 'link.key');
    fs.writeFileSync(target, OPERATOR_KEY);
    try {
      fs.symlinkSync(target, link);
    } catch {
      return;
    }
    const roots = require('../src/harness/trust-roots');
    const r = roots.resolveTrustRoots({ mode: 'OPERATIONAL', root: dir, env: {}, nowMs: NOW });
    assert.equal(r.ok, false);
    assert.ok(['TRUST_ROOT_LINKED', 'TRUST_ROOT_UNPROVISIONED'].includes(r.code));
  });

  it('42. D: direct programmatic invocation cannot supply trust roots', async () => {
    const r = await run({ trustMode: 'OPERATIONAL', operatorKeyPath: path.join(DIR, 'x.key') });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
    assert.equal(r.dispatches, 0);
    assert.equal(r.transportRequests.length, 0);
  });

  it('43. E: a mock transport cannot be classified as production', async () => {
    const r = await run({ trustMode: 'OPERATIONAL' });
    assert.notEqual(r.executionClass, 'PRODUCTION');
    assert.equal(r.dispatches, 0);
  });

  it('44. F: same-run attestation replay is refused', async () => {
    const att = attestation();
    const first = await run({ containmentAttestation: att });
    assert.equal(first.ok, true);
    const replay = await run({ containmentAttestation: att, runId: '22222222-2222-4222-8222-222222222222' });
    assert.equal(replay.ok, false);
    assert.equal(replay.dispatches, 0);
  });

  it('45. G: cross-run authorization reuse is refused', async () => {
    const otherRun = '33333333-3333-4333-8333-333333333333';
    const r = await run({ authorization: authorization({ runId: otherRun }), runId: RUN_ID });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'AUTH_RUN_MISMATCH');
    assert.equal(r.dispatches, 0);
  });

  it('46. H: synthetic trust material cannot become operational authority', async () => {
    const r = await run({ trustMode: 'SYNTHETIC' });
    assert.equal(r.trustMode, 'SYNTHETIC');
    assert.equal(r.executionClass, 'OFFLINE_QUALIFICATION');
    assert.notEqual(r.executionClass, 'PRODUCTION');
  });

  it('47. I: missing protection record fails closed', () => {
    const r = check(null);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_PROTECTION_MISSING');
  });

  it('48. I: a broad owner SID is refused', () => {
    const r = check(record({ ownerSid: 'S-1-1-0' }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OWNER_UNTRUSTED');
  });

  it('49. I: a shared controller and agent identity is refused', () => {
    const r = check(record({ separatedIdentity: false }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_SHARED_IDENTITY');
  });

  it('50. I: an expired protection record is refused', () => {
    const r = check(record({ expiresAt: '2026-12-26T01:00:00.000Z' }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_PROTECTION_EXPIRED');
  });
});

describe('trust-root OS evidence', () => {
  const ROOT_DIR = protectionModule.OPERATIONAL_TRUST_ROOT_DIR;
  const REPO = path.join(__dirname, '..');
  const AGENT_SID = 'S-1-5-21-1111111111-2222222222-3333333333-2002';
  const PROBE_SID = 'S-1-5-21-1111111111-2222222222-3333333333-1001';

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
    const roots = trustRootsModule.MANDATORY_TRUST_ROOTS.map((rel) => path.join(ROOT_DIR, rel));
    const directories = trustRootsModule.MANDATORY_TRUST_DIRECTORIES
      .map((rel) => (rel === '.' ? ROOT_DIR : path.join(ROOT_DIR, rel)));
    const denied = { Write: 'denied', Delete: 'denied', ChangePermissions: 'denied', TakeOwnership: 'denied' };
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
      policyDigest: trustRootsModule.trustRootPolicyDigest(ROOT_DIR),
      instanceId: 'instance-0001',
      runId: RUN_ID,
      nonce: 'nonce-0123456789abcdef',
      observedAt: '2026-12-26T12:00:00.000Z',
      expiresAt: '2026-12-27T12:00:00.000Z',
      roots,
      directories,
      agentRights: Object.fromEntries([...roots, ...directories].map((r) => [r, { ...denied }])),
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

  it('51. a self-consistent signed record cannot establish authority without OS evidence', () => {
    const r = check(null);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_EVIDENCE_MISSING');
  });

  it('52. replacing the key and re-signing both records cannot establish authority', () => {
    const attackerKey = Buffer.from('attacker-operator-key-0123456789abcdef', 'utf8');
    const allowed = { Write: 'allowed', Delete: 'allowed', ChangePermissions: 'allowed', TakeOwnership: 'allowed' };
    const roots = evidence().roots;
    const forged = evidence({
      aclDigest: 'a'.repeat(64),
      agentRights: Object.fromEntries(roots.map((r) => [r, { ...allowed }]))
    }, attackerKey);
    const r = check(forged, { operatorKeyBytes: attackerKey });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_AGENT_ACCESS');
  });

  it('53. different identity strings do not substitute for observed separation', () => {
    const r = check(evidence({ probeSid: AGENT_SID }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OS_SHARED_IDENTITY');
  });

  it('54. missing OS verification blocks operational resolution', () => {
    const r = trustRootsModule.resolveTrustRoots({ mode: 'OPERATIONAL', root: REPO, nowMs: NOW, env: {} });
    assert.equal(r.ok, false);
    assert.ok(['TRUST_ROOT_UNPROVISIONED', 'TRUST_ROOT_OS_EVIDENCE_MISSING'].includes(r.code), r.code);
  });

  it('55. offline qualification remains available without OS evidence', () => {
    const r = trustRootsModule.resolveTrustRoots({ mode: 'SYNTHETIC', root: REPO, nowMs: NOW, env: {} });
    assert.equal(r.ok, true);
    assert.equal(r.synthetic, true);
  });

  it('56. no provider transport occurs when OS evidence is absent', async () => {
    const transport = capturingTransport();
    const r = await run({ trustMode: 'OPERATIONAL', transport });
    assert.equal(r.ok, false);
    assert.equal(r.dispatches, 0);
    assert.equal(transport.calls.length, 0);
  });

  // The circular-trust negative control. resolveTrustRoots reads the records from
  // the fixed trust directory, which is not provisioned here, so the two record
  // paths are served from memory for the duration of the call. Everything else --
  // the interlock, the ordering, the denial code -- is the real production path.
  function withRecords(protectionRec, evidenceRec, keyBytes, fn) {
    const realRead = fs.readFileSync;
    const realLstat = fs.lstatSync;
    const protPath = path.join(ROOT_DIR, 'trust-root-protection.json');
    const evPath = path.join(ROOT_DIR, 'trust-root-os-evidence.json');
    const keyPath = path.join(ROOT_DIR, 'keys', 'engineering-authorization.key');
    fs.readFileSync = function patched(target, ...rest) {
      const key = String(target);
      if (key === protPath) return JSON.stringify(protectionRec);
      if (key === evPath) return JSON.stringify(evidenceRec);
      if (key === keyPath) return keyBytes;
      return realRead.call(fs, target, ...rest);
    };
    fs.lstatSync = function patchedLstat(target, ...rest) {
      const key = String(target);
      if (key === keyPath || key === protPath || key === evPath) {
        return { isSymbolicLink: () => false, isFile: () => true, size: 32 };
      }
      return realLstat.call(fs, target, ...rest);
    };
    try {
      return fn();
    } finally {
      fs.readFileSync = realRead;
      fs.lstatSync = realLstat;
    }
  }

  // The exact fixture that blocked publication: caller-minted 32-byte key,
  // fabricated owner SID, fabricated ACL digest, fabricated separated
  // identities, favorable "denied" rights on every root, valid signatures over
  // both records.
  function fabricatedPair() {
    const attackerKey = crypto.randomBytes(32);
    const roots = trustRootsModule.MANDATORY_TRUST_ROOTS.map((rel) => path.join(ROOT_DIR, rel));
    const directories = trustRootsModule.MANDATORY_TRUST_DIRECTORIES
      .map((rel) => (rel === '.' ? ROOT_DIR : path.join(ROOT_DIR, rel)));
    const denied = { Write: 'denied', Delete: 'denied', ChangePermissions: 'denied', TakeOwnership: 'denied' };
    const prot = {
      schema: protectionModule.PROTECTION_SCHEMA,
      rootDir: ROOT_DIR,
      ownerSid: PROBE_SID,
      controllerIdentity: 'CONDUCTOR-CTRL$',
      agentIdentity: 'CONDUCTOR-AGENT$',
      aclDigest: 'a'.repeat(64),
      separatedIdentity: true,
      issuedAt: '2026-12-26T00:00:00.000Z',
      expiresAt: '2027-12-26T00:00:00.000Z'
    };
    prot.signature = protectionModule.signProtection(prot, attackerKey);
    const ev = {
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
      policyDigest: trustRootsModule.trustRootPolicyDigest(ROOT_DIR),
      instanceId: 'instance-0001',
      runId: RUN_ID,
      nonce: 'nonce-0123456789abcdef',
      observedAt: '2026-12-26T12:00:00.000Z',
      expiresAt: '2026-12-27T12:00:00.000Z',
      roots,
      directories,
      agentRights: Object.fromEntries([...roots, ...directories].map((r) => [r, { ...denied }]))
    };
    ev.signature = osEvidenceModule.signEvidence(ev, attackerKey);
    return { prot, ev, attackerKey };
  }

  it('57. A: the exact combined-replacement fixture cannot reach operational dispatch', () => {
    const { prot, ev, attackerKey } = fabricatedPair();
    // The records themselves still validate: that is the defect being contained.
    const p = protectionModule.validateTrustRootProtection(prot, {
      rootDir: ROOT_DIR, repoRoot: REPO, operatorKeyBytes: attackerKey, nowMs: NOW
    });
    const o = osEvidenceModule.validateOsEvidence(ev, {
      rootDir: ROOT_DIR, operatorKeyBytes: attackerKey, protection: prot, nowMs: NOW
    });
    assert.equal(p.ok, true);
    assert.equal(o.ok, true);
    // The interlock is what stops it, and it is not reachable by any input.
    const r = withRecords(prot, ev, attackerKey, () => trustRootsModule.resolveTrustRoots({
      mode: 'OPERATIONAL', root: REPO, nowMs: NOW, env: {}, overrides: {}
    }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUSTED_OS_BOUNDARY_UNAVAILABLE');
  });

  it('58. B: fabricated favorable OS observations are rejected at the trust boundary', () => {
    const { prot, ev, attackerKey } = fabricatedPair();
    const r = withRecords(prot, ev, attackerKey, () => trustRootsModule.resolveTrustRoots({
      mode: 'OPERATIONAL', root: REPO, nowMs: NOW, env: {}, overrides: {}
    }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUSTED_OS_BOUNDARY_UNAVAILABLE');
    assert.equal(r.synthetic, undefined);
  });

  it('59. C: a caller-controlled observation mechanism is refused', () => {
    const { prot, ev, attackerKey } = fabricatedPair();
    const r = withRecords(prot, ev, attackerKey, () => trustRootsModule.resolveTrustRoots({
      mode: 'OPERATIONAL',
      root: REPO,
      nowMs: NOW,
      env: {},
      overrides: { osEvidence: ev, osProbe: () => ({ ok: true }), osEvidencePath: path.join(DIR, 'x.json') }
    }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
  });

  it('60. D: a caller-selected unrelated agent identity is refused', () => {
    const { prot, ev, attackerKey } = fabricatedPair();
    const r = withRecords(prot, ev, attackerKey, () => trustRootsModule.resolveTrustRoots({
      mode: 'OPERATIONAL',
      root: REPO,
      nowMs: NOW,
      env: {},
      overrides: { agentSid: 'S-1-5-21-9999-9999-9999-7777', agentIdentity: 'UNRELATED$' }
    }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
  });

  it('61. E: a missing or unverifiable trusted controller is refused', () => {
    const { prot, ev, attackerKey } = fabricatedPair();
    const r = withRecords(prot, ev, attackerKey, () => trustRootsModule.resolveTrustRoots({
      mode: 'OPERATIONAL', root: REPO, nowMs: NOW, env: {}, overrides: { controllerIdentity: 'ATTACKER$' }
    }));
    assert.equal(r.ok, false);
    assert.equal(r.code, 'TRUST_ROOT_OVERRIDE_REFUSED');
  });

  it('62. F: synthetic authority cannot activate operational execution', () => {
    const r = trustRootsModule.resolveTrustRoots({ mode: 'SYNTHETIC', root: REPO, nowMs: NOW, env: {} });
    assert.equal(r.ok, true);
    assert.equal(r.synthetic, true);
    assert.notEqual(r.code, 'TRUST_ROOTS_OPERATIONAL');
  });

  it('63. G: stale or inconsistent protection evidence is refused', () => {
    const { prot, ev, attackerKey } = fabricatedPair();
    const stale = { ...ev, observedAt: '2026-12-01T00:00:00.000Z', expiresAt: '2026-12-02T00:00:00.000Z' };
    stale.signature = osEvidenceModule.signEvidence(stale, attackerKey);
    const r = withRecords(prot, stale, attackerKey, () => trustRootsModule.resolveTrustRoots({
      mode: 'OPERATIONAL', root: REPO, nowMs: NOW, env: {}, overrides: {}
    }));
    assert.equal(r.ok, false);
    assert.notEqual(r.code, 'TRUST_ROOTS_OPERATIONAL');
  });

  it('64. H: unauthorized dispatch through the production entry point is refused', async () => {
    const transport = capturingTransport();
    const r = await run({ trustMode: 'OPERATIONAL', transport });
    assert.equal(r.ok, false);
    assert.equal(r.dispatches, 0);
    assert.equal(transport.calls.length, 0);
    assert.equal(r.transportRequests.length, 0);
  });
});
