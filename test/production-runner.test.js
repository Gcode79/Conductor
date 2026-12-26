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
const fs = require('node:fs');
const path = require('node:path');

const { sha256 } = require('../src/core/canonical');
const ledgerModule = require('../src/core/ledger');
const policyEngine = require('../src/core/policy');
const auth = require('../src/harness/engineering-authorization');
const attestationModule = require('../src/harness/containment-attestation');
const verifierModule = require('../src/core/verifier');
const runner = require('../src/harness/production-runner');
const { createBroker } = require('../src/harness/inference-broker');
const transportModule = require('../src/harness/kilo-provider-transport');

const DIR = path.join(__dirname, '..', 'evidence', 'production-runner-test');
const RUN_ID = '11111111-1111-4111-8111-111111111111';
const TEXT = 'implement a small parser function';
const CANDIDATE = sha256('candidate-A');
const WORKSPACE = 'beta-0.2a/synthetic';
const NOW = Date.parse('2026-12-26T13:00:00.000Z');
const DEADLINE = '2026-12-27T00:00:00.000Z';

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
