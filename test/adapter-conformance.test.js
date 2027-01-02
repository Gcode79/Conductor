'use strict';

// C-070 adapter conformance suite (Milestone 8): one shared contract run
// against every executor adapter that can execute offline — mock,
// OpenCode-over-fixture-transport, Kilo-over-fake-transport — plus the
// fixture transport itself. The contract is the one the runtime actually
// consumes: result shape (normalizeAdapterResult), identity/candidate
// artifact binding, stream-to-evidence normalisation, fail-closed usage
// accounting, refusal-before-dispatch, and determinism.
//
// Recorded per-adapter variance (asserted where it matters, documented
// here rather than force-fit):
//   - mock: synchronous execute; scenario-driven (no event stream);
//     fixed synthetic consumption without a cost field (the runtime
//     normalizes missing consumption fields to 0); capabilities() lists
//     scenario names.
//   - opencode/kilo: async execute over a transport event stream;
//     fail-closed accounting (missing step_finish/cost/tokens refuse);
//     consumption carries dispatches/modelRequests/toolCalls/cost.
//   - kilo only: construction-time backend/provider/model validation and
//     per-role agent mapping; opencode validates only the transport at
//     construction and refuses routes per-dispatch as `denied`.
// No provider is contacted and no process is spawned against a live CLI.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { createOpenCodeAdapter } = require('../src/adapters/opencode-adapter');
const { createKiloAdapter } = require('../src/adapters/kilo-adapter');
const { createFixtureTransport } = require('../src/adapters/fixture-transport');
const { normalizeAdapterResult } = require('../src/core/runtime');
const { sha256 } = require('../src/core/canonical');

const STATUSES = ['completed', 'failed', 'interrupted', 'denied', 'budget_exceeded'];
const PROVENANCE = { source: 'test-snapshot', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 };
const EXPIRED = { source: 'test-snapshot', verifiedAt: new Date(Date.now() - 7200000).toISOString(), maxAgeMs: 1000 };

const REQ = (over = {}) => ({
  invocationId: 'conf-1',
  identity: { runId: 'conf-run', stepId: over.stepId || 's1', roleId: over.roleId || 'Builder', attempt: over.attempt || 1 },
  capabilityId: over.capabilityId || 'implementation',
  inputs: { candidateHash: 'candidate-A', text: 'implement a small parser function', workspace: null },
});

function assertResultContract(r, req) {
  assert.equal(r.invocationId, req.invocationId, 'invocationId echoed');
  assert.equal(r.identityHash, `${req.identity.roleId}:${req.identity.stepId}:${req.identity.attempt}`, 'identityHash binds role/step/attempt');
  assert.ok(STATUSES.includes(r.status), `status must be a contract status, got ${r.status}`);
  assert.ok(Array.isArray(r.artifacts), 'artifacts is an array');
  assert.ok(Array.isArray(r.claims), 'claims is an array');
  const norm = normalizeAdapterResult(r); // the runtime's actual consumer contract
  assert.ok(norm.ok, `runtime must accept this result: ${norm.reason}`);
  const ids = new Set(r.artifacts.map((a) => a.id));
  for (const a of r.artifacts) {
    assert.equal(a.producedByIdentityHash, r.identityHash, `artifact ${a.id} produced-by binding`);
    assert.equal(a.candidateHash, req.inputs.candidateHash, `artifact ${a.id} candidate binding`);
    if (a.kind === 'content') assert.equal(a.contentHash, sha256(a.content), `artifact ${a.id} content hash`);
  }
  for (const c of r.claims) {
    for (const id of c.evidenceIds || []) assert.ok(ids.has(id), `claim ${c.id} evidence ${id} resolves to an artifact`);
  }
}

// --- stream fixtures (opencode run --format json shape) --------------------
const HAPPY_EVENTS = [
  { type: 'step_start', timestamp: 1000, part: { type: 'step-start' } },
  { type: 'tool_use', timestamp: 1500, part: { tool: 'shell', state: { status: 'completed', input: { command: 'node --version' }, output: 'v26.15.1' } } },
  { type: 'text', timestamp: 2000, part: { type: 'text', text: 'Version reported after running the command.' } },
  { type: 'step_finish', timestamp: 2100, part: { cost: 0, tokens: { input: 120, output: 30 } } },
];
const FINISH = { type: 'step_finish', timestamp: 2100, part: { cost: 0, tokens: { input: 120, output: 30 } } };

function fakeKiloTransport(events, over = {}) {
  const calls = [];
  return {
    id: 'kilo',
    calls,
    async run(request) {
      calls.push(request);
      return { exitCode: over.exitCode ?? 0, events, killed: over.killed ?? null, cancelled: over.cancelled ?? false };
    },
    cancel() {},
  };
}

const openCodeFor = (transport, over = {}) => createOpenCodeAdapter({
  transport,
  model: 'test/free-tier-model',
  zeroCostModels: ['test/free-tier-model'],
  zeroCostProvenance: PROVENANCE,
  trustedSources: ['test-snapshot'],
  ...over,
});
const kiloFor = (transport, over = {}) => createKiloAdapter({
  transport,
  model: 'omniroute/test-model',
  provider: 'omniroute',
  zeroCostModels: ['omniroute/test-model'],
  zeroCostProvenance: PROVENANCE,
  env: { CONDUCTOR_BACKEND: 'kilo' },
  ...over,
});

// Stream cases shared by the two stream-driven adapters. `make(events, over)`
// builds an adapter whose transport replays `events`.
function streamCases(label, make) {
  describe(`${label} (stream adapter)`, () => {
    it('happy path: evidence from facts, usage summed, contract holds', async () => {
      const req = REQ();
      const r = await make(HAPPY_EVENTS).execute(req);
      assertResultContract(r, req);
      assert.equal(r.status, 'completed');
      assert.equal(r.consumption.tokens, 150, 'input+output tokens summed');
      assert.equal(r.consumption.toolCalls, 1);
      assert.equal(r.consumption.dispatches, 1);
      assert.equal(r.consumption.modelRequests, 1);
      assert.equal(r.consumption.durationMs, 1100, 'duration from first/last event timestamps');
      assert.ok(r.artifacts.some((a) => a.claimType === 'artifact_produced'), 'non-empty final text becomes evidence');
      assert.ok(r.artifacts.some((a) => a.claimType === 'tool_executed'), 'non-test tool output becomes tool_executed');
    });

    it('tool-call encoding: test commands classify test_executed; empty output is no evidence', async () => {
      const events = [
        { type: 'tool_use', timestamp: 1100, part: { tool: 'shell', state: { status: 'completed', input: { command: 'npm test' }, output: '3 pass' } } },
        { type: 'tool_use', timestamp: 1200, part: { tool: 'shell', state: { status: 'completed', input: { command: 'ls' }, output: '' } } },
        FINISH,
      ];
      const r = await make(events).execute(REQ());
      assert.equal(r.status, 'completed');
      assert.equal(r.consumption.toolCalls, 2, 'both tool uses counted');
      assert.deepEqual(r.artifacts.map((a) => a.claimType), ['test_executed'], 'only the non-empty test output is evidence');
    });

    it('continuation normalisation: last text wins; multiple step_finish tokens sum', async () => {
      const events = [
        { type: 'text', timestamp: 1100, part: { type: 'text', text: 'first draft' } },
        { type: 'text', timestamp: 1200, part: { type: 'text', text: 'final answer' } },
        { type: 'step_finish', timestamp: 1300, part: { cost: 0, tokens: { input: 10, output: 5 } } },
        { type: 'step_finish', timestamp: 1400, part: { cost: 0, tokens: { input: 20, output: 5 } } },
      ];
      const r = await make(events).execute(REQ());
      assert.equal(r.status, 'completed');
      assert.equal(r.consumption.tokens, 40);
      assert.equal(r.artifacts.find((a) => a.claimType === 'artifact_produced').content, 'final answer');
    });

    it('fail-closed accounting: no step_finish -> interrupted; no cost -> failed; no tokens -> budget_exceeded', async () => {
      const noFinish = await make([{ type: 'text', timestamp: 1100, part: { type: 'text', text: 'unfinished' } }]).execute(REQ());
      assert.equal(noFinish.status, 'interrupted');
      assert.match(noFinish.error, /no step_finish/);
      const noCost = await make([
        { type: 'text', timestamp: 1100, part: { type: 'text', text: 'done' } },
        { type: 'step_finish', timestamp: 1200, part: { tokens: { input: 1, output: 2 } } },
      ]).execute(REQ());
      assert.equal(noCost.status, 'failed');
      assert.match(noCost.error, /cost accounting unavailable/);
      const noTokens = await make([
        { type: 'text', timestamp: 1100, part: { type: 'text', text: 'done' } },
        { type: 'step_finish', timestamp: 1200, part: { cost: 0 } },
      ]).execute(REQ());
      assert.equal(noTokens.status, 'budget_exceeded');
      assert.match(noTokens.error, /token accounting unavailable/);
    });

    it('non-zero cost on a free route is refused, never absorbed', async () => {
      const events = [
        { type: 'text', timestamp: 1100, part: { type: 'text', text: 'done' } },
        { type: 'step_finish', timestamp: 1200, part: { cost: 0.5, tokens: { input: 1, output: 2 } } },
      ];
      const r = await make(events).execute(REQ());
      assert.equal(r.status, 'failed');
      assert.match(r.error, /paid fallback refused/);
    });

    it('stream error classification: rate-limit fails recoverable with httpStatus; interrupt stays interrupted', async () => {
      const rl = await make([
        { type: 'error', timestamp: 1100, error: { type: 'rate-limit', message: 'slow down', status: 429 } },
      ]).execute(REQ());
      assert.equal(rl.status, 'failed');
      assert.equal(rl.recoverable, true);
      assert.equal(rl.httpStatus, 429);
      const intr = await make([
        { type: 'error', timestamp: 1100, error: { type: 'interrupt', message: 'user cancelled' } },
      ]).execute(REQ());
      assert.equal(intr.status, 'interrupted');
    });

    it('reviewer verdict is read from final text only for the Reviewer role', async () => {
      const events = [
        { type: 'text', timestamp: 1100, part: { type: 'text', text: 'REVIEW: ACCEPT\nlooks good' } },
        FINISH,
      ];
      const reviewer = await make(events).execute(REQ({ roleId: 'Reviewer' }));
      assert.equal(reviewer.reviewVerdict, 'accept');
      const builder = await make(events).execute(REQ({ roleId: 'Builder' }));
      assert.equal(builder.reviewVerdict, undefined, 'no verdict synthesized for non-Reviewer roles');
    });

    it('determinism: identical requests over identical streams give identical results', async () => {
      const a = await make(HAPPY_EVENTS).execute(REQ());
      const b = await make(HAPPY_EVENTS).execute(REQ());
      assert.deepEqual(a, b);
    });
  });
}

streamCases('opencode', (events, over = {}) =>
  openCodeFor(createFixtureTransport({ eventsOverride: events }), over));
streamCases('kilo', (events, over = {}) =>
  kiloFor(fakeKiloTransport(events, over.transportOpts || {}), over));

describe('refusal before dispatch (no process, no transport call)', () => {
  it('opencode: model outside the zero-cost allowlist -> denied, transport untouched', async () => {
    const transport = createFixtureTransport({ eventsOverride: HAPPY_EVENTS });
    const adapter = createOpenCodeAdapter({
      transport, model: 'test/not-allowlisted', zeroCostModels: ['test/free-tier-model'],
      zeroCostProvenance: PROVENANCE, trustedSources: ['test-snapshot'],
    });
    const r = await adapter.execute(REQ());
    assert.equal(r.status, 'denied');
    assert.equal(transport.lastRequest, null);
  });

  it('opencode: expired provenance -> denied, transport untouched', async () => {
    const transport = createFixtureTransport({ eventsOverride: HAPPY_EVENTS });
    const adapter = openCodeFor(transport, { zeroCostProvenance: EXPIRED });
    const r = await adapter.execute(REQ());
    assert.equal(r.status, 'denied');
    assert.match(r.error, /provenance rejected/);
    assert.equal(transport.lastRequest, null);
  });

  it('kilo: model outside the zero-cost allowlist -> denied, transport untouched', async () => {
    const transport = fakeKiloTransport(HAPPY_EVENTS);
    const adapter = kiloFor(transport, { zeroCostModels: [] });
    const r = await adapter.execute(REQ());
    assert.equal(r.status, 'denied');
    assert.equal(transport.calls.length, 0);
  });

  it('kilo: synthetic provenance is refused in production mode', async () => {
    const transport = fakeKiloTransport(HAPPY_EVENTS);
    const adapter = kiloFor(transport, {
      zeroCostProvenance: { source: 'synthetic-route', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 },
      env: { CONDUCTOR_BACKEND: 'kilo', CONDUCTOR_ENV: 'production' },
    });
    const r = await adapter.execute(REQ());
    assert.equal(r.status, 'denied');
    assert.match(r.error, /synthetic/);
    assert.equal(transport.calls.length, 0);
  });

  it('both stream adapters: trial-wide deadline already exceeded -> budget_exceeded before dispatch', async () => {
    const ocTransport = createFixtureTransport({ eventsOverride: HAPPY_EVENTS });
    const oc = openCodeFor(ocTransport, { deadlineAt: Date.now() - 1000 });
    assert.equal((await oc.execute(REQ())).status, 'budget_exceeded');
    assert.equal(ocTransport.lastRequest, null);
    const kiloTransport = fakeKiloTransport(HAPPY_EVENTS);
    const kilo = kiloFor(kiloTransport, { deadlineAt: Date.now() - 1000 });
    assert.equal((await kilo.execute(REQ())).status, 'budget_exceeded');
    assert.equal(kiloTransport.calls.length, 0);
  });

  it('kilo: killed+cancelled transport -> interrupted and recoverable', async () => {
    const adapter = kiloFor(fakeKiloTransport([], { killed: 'timeout', cancelled: true }));
    const r = await adapter.execute(REQ());
    assert.equal(r.status, 'interrupted');
    assert.equal(r.recoverable, true);
  });

  it('non-zero transport exit is a failure even with a complete-looking stream', async () => {
    const kilo = kiloFor(fakeKiloTransport(HAPPY_EVENTS, { exitCode: 3 }));
    const r = await kilo.execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /transport exited 3/);
  });
});

describe('construction-time refusals', () => {
  it('opencode and kilo require a transport with run()', () => {
    assert.throws(() => createOpenCodeAdapter({}), /transport/);
    assert.throws(() => kiloFor(null), /transport/);
  });

  it('kilo refuses implicit, mismatched, or unservable backends at construction', () => {
    const transport = fakeKiloTransport(HAPPY_EVENTS);
    assert.throws(() => kiloFor(transport, { env: {} }), /CONDUCTOR_BACKEND is not set/);
    assert.throws(() => kiloFor(transport, { env: { CONDUCTOR_BACKEND: 'opencode' } }), /cannot serve/);
    assert.throws(() => kiloFor(transport, { backend: 'kilo', env: { CONDUCTOR_BACKEND: 'mock' } }), /does not match/);
  });

  it('kilo requires an explicit provider and a model inside that provider', () => {
    const transport = fakeKiloTransport(HAPPY_EVENTS);
    assert.throws(() => kiloFor(transport, { provider: '' }), /explicit provider/);
    assert.throws(() => kiloFor(transport, { model: 'other/model' }), /does not belong to provider/);
  });

  it('fixture transport requires a file or eventsOverride', () => {
    assert.throws(() => createFixtureTransport({}), /file or eventsOverride/);
  });
});

describe('fixture transport contract', () => {
  it('run() resolves {exitCode: 0, events} and records the exact request', async () => {
    const transport = createFixtureTransport({ eventsOverride: HAPPY_EVENTS });
    const request = { model: 'm', task: 't' };
    const raw = await transport.run(request);
    assert.equal(raw.exitCode, 0);
    assert.deepEqual(raw.events, HAPPY_EVENTS);
    assert.equal(transport.lastRequest, request);
  });
});

describe('mock adapter (scenario-driven variance)', () => {
  it('happy path satisfies the shared result contract with candidate-bound artifacts', async () => {
    const adapter = createMockAdapter({ scenarioMap: {} });
    const req = REQ();
    const r = await adapter.execute(req);
    assertResultContract(r, req);
    assert.equal(r.status, 'completed');
    assert.equal(r.artifacts[0].claimType, 'artifact_produced');
    assert.equal(r.consumption.tokens, 100);
  });

  it('capability outputs bind every claim to its declared artifact', async () => {
    const adapter = createMockAdapter({ scenarioMap: {} });
    const req = REQ({ capabilityId: 'design-direction' });
    const r = await adapter.execute(req);
    assertResultContract(r, req);
    assert.deepEqual(r.claims.map((c) => c.claimType), ['direction_rationale', 'rendered_inspection']);
  });

  it('refusal and interruption scenarios return contract statuses, never throw', async () => {
    const denied = await createMockAdapter({ scenarioMap: { s1: 'permission_denial' } }).execute(REQ());
    assertResultContract(denied, REQ());
    assert.equal(denied.status, 'denied');
    assert.deepEqual(denied.artifacts, []);
    const interrupted = await createMockAdapter({ scenarioMap: { s1: 'interrupted_execution' } }).execute(REQ());
    assert.equal(interrupted.status, 'interrupted');
  });

  it('Reviewer success carries an explicit accept verdict', async () => {
    const r = await createMockAdapter({ scenarioMap: {} }).execute(REQ({ roleId: 'Reviewer' }));
    assert.equal(r.reviewVerdict, 'accept');
  });

  it('determinism: identical requests give identical results', async () => {
    const adapter = createMockAdapter({ scenarioMap: {} });
    assert.deepEqual(await adapter.execute(REQ()), await adapter.execute(REQ()));
  });
});

describe('shared cross-adapter contract', () => {
  it('every adapter result is accepted by the runtime normalizer', async () => {
    const executions = [
      ['mock', createMockAdapter({ scenarioMap: {} }).execute(REQ())],
      ['opencode', openCodeFor(createFixtureTransport({ eventsOverride: HAPPY_EVENTS })).execute(REQ())],
      ['kilo', kiloFor(fakeKiloTransport(HAPPY_EVENTS)).execute(REQ())],
    ];
    for (const [name, pending] of executions) {
      const r = await pending;
      assertResultContract(r, REQ());
      assert.equal(r.status, 'completed', `${name} happy path completes`);
    }
  });
});
