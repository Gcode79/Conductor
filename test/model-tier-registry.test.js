'use strict';

// Model tier registry + per-route budgets on the live Kilo/OpenCode paths.
// Offline fixtures only: no process is spawned against a real provider and
// no network is contacted. The fake OpenCode spawn reproduces the JSONL
// interface; Kilo/OpenCode adapters consume recorded event fixtures.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  resolveTierRoute, validateRouteRecord, effectiveRouteLimits
} = require('../src/harness/model-tier-registry');
const { createKiloAdapter } = require('../src/adapters/kilo-adapter');
const { createOpenCodeAdapter } = require('../src/adapters/opencode-adapter');
const { createLiveTransport } = require('../scripts/iso/opencode-transport');
const { createFixtureTransport } = require('../src/adapters/fixture-transport');
const { createFakeSpawn, EVENTS } = require('./helpers/fake-opencode');
const runtime = require('../src/core/runtime');
const { basePolicy } = require('../src/harness/benchmark');

process.env.CONDUCTOR_TEST_MODE = '1';

const ROOT = path.join(__dirname, '..');
const WORKSPACE = path.join(__dirname, '..', 'fixtures', 'repo-template');
const kiloEvents = (name) => fs.readFileSync(path.join(ROOT, 'fixtures', 'kilo-runs', `${name}.jsonl`), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l));

const FREE_MODEL = 'openrouter/nvidia/nemotron-3.5-super-vl:free';
const PAID_MODEL = 'anthropic/claude-fixture-1';
const PROVENANCE = { source: 'test-snapshot', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 };

const freeRoute = (over = {}) => ({
  backend: 'opencode', model: FREE_MODEL, provider: 'openrouter', tier: 'free',
  noPaidFallback: true, budget: { calls: 10, tokens: 100000, durationMs: 60000 }, ...over
});
const paidRoute = (over = {}) => ({
  backend: 'opencode', model: PAID_MODEL, provider: 'anthropic', tier: 'paid',
  spendAuthorized: true, budget: { calls: 10, tokens: 100000, durationMs: 60000, maxCost: 0.5 }, ...over
});

const REQ = (over = {}) => ({
  invocationId: 'inv-1',
  identity: { runId: 'tier-run', stepId: over.stepId || 's1', roleId: over.roleId || 'Builder', attempt: 1 },
  capabilityId: 'implementation',
  inputs: { candidateHash: 'candidate-A', text: 'implement a small parser function', workspace: WORKSPACE }
});

describe('tier registry validation and resolution', () => {
  it('resolves registered free and paid routes with normalized budgets', () => {
    const f = resolveTierRoute({ routes: [freeRoute()], backend: 'opencode', model: FREE_MODEL, provider: 'openrouter' });
    assert.equal(f.ok, true);
    assert.equal(f.tier, 'free');
    const p = resolveTierRoute({ routes: [paidRoute()], backend: 'opencode', model: PAID_MODEL, provider: 'anthropic' });
    assert.equal(p.ok, true);
    assert.equal(p.tier, 'paid');
    assert.equal(p.budget.cost, 0.5);
  });

  it('refuses auto models, unregistered models, and ambiguous registrations', () => {
    assert.equal(resolveTierRoute({ routes: [freeRoute({ model: 'auto/x' })], model: 'auto/x' }).ok, false);
    assert.equal(resolveTierRoute({ routes: [], model: FREE_MODEL }).code, 'ROUTE_NOT_REGISTERED');
    const dup = resolveTierRoute({ routes: [freeRoute(), freeRoute()], backend: 'opencode', model: FREE_MODEL });
    assert.equal(dup.ok, false);
    assert.equal(dup.code, 'AMBIGUOUS_ROUTE');
  });

  it('refuses backend and provider mismatches instead of guessing', () => {
    assert.equal(resolveTierRoute({ routes: [freeRoute()], backend: 'kilo', model: FREE_MODEL }).code, 'BACKEND_MISMATCH');
    assert.equal(resolveTierRoute({ routes: [paidRoute()], backend: 'opencode', model: PAID_MODEL, provider: 'openai' }).code, 'PROVIDER_MISMATCH');
  });

  it('paid routes require spend authorization and a positive spend cap', () => {
    assert.ok(validateRouteRecord(paidRoute({ spendAuthorized: false })).violations.includes('PAID_SPEND_NOT_AUTHORIZED'));
    assert.ok(validateRouteRecord(paidRoute({ budget: { calls: 5 } })).violations.includes('PAID_MAX_COST_REQUIRED'));
    assert.ok(validateRouteRecord(paidRoute({ budget: { calls: 5, maxCost: 0 } })).violations.includes('PAID_MAX_COST_REQUIRED'));
    assert.ok(validateRouteRecord(paidRoute({ autoFallback: true })).violations.includes('AUTO_FALLBACK_FORBIDDEN'));
  });

  it('free/local routes must forbid paid fallback and declare no spend', () => {
    assert.ok(validateRouteRecord(freeRoute({ noPaidFallback: false })).violations.includes('PAID_FALLBACK_NOT_FORBIDDEN'));
    assert.ok(validateRouteRecord(freeRoute({ budget: { calls: 5, maxCost: 1 } })).violations.includes('ZERO_COST_ROUTE_HAS_SPEND_CAP'));
    const local = { model: 'ollama-local/llama3.2:3b', provider: 'ollama-local', tier: 'local', noPaidFallback: true, baseURL: 'https://example.com:11434/v1', budget: { calls: 5 } };
    assert.ok(validateRouteRecord(local).violations.includes('LOCAL_ROUTE_NOT_LOOPBACK'));
  });

  it('effective limits intersect caller and route budgets (tighter wins)', () => {
    const eff = effectiveRouteLimits({ limits: { calls: 40, tokens: 50, cost: 2 }, route: paidRoute() });
    assert.equal(eff.calls, 10); // route tighter
    assert.equal(eff.tokens, 50); // caller tighter
    assert.equal(eff.cost, 0.5); // route maxCost wins over caller cost
    assert.equal(eff.durationMs, 60000);
  });
});

describe('Kilo adapter tier gate (scripts/iso transport contract)', () => {
  const ENV = { CONDUCTOR_BACKEND: 'kilo' };
  const kiloFor = (fixture, over = {}) => createKiloAdapter({
    transport: over.transport || {
      calls: [],
      async run(req) { this.calls.push(req); return { exitCode: 0, events: kiloEvents(fixture), killed: null }; }
    },
    backend: 'kilo', model: over.model || PAID_MODEL, provider: over.provider || 'anthropic',
    tierRoutes: over.tierRoutes || [paidRoute({ backend: 'kilo' })],
    zeroCostProvenance: over.zeroCostProvenance || PROVENANCE,
    env: ENV, ...over.extra
  });

  it('an authorized paid route completes within cap and reports measured cost', async () => {
    const a = kiloFor('paid-fallback');
    const r = await a.execute(REQ());
    assert.equal(r.status, 'completed');
    assert.equal(r.consumption.cost, 0.0142);
    assert.equal(a.tier(), 'paid');
    assert.deepEqual(a.spend(), { cost: 0.0142, tokens: 120, durationMs: 600 });
  });

  it('cumulative spend beyond maxCost is budget_exceeded with no evidence', async () => {
    const tight = paidRoute({ backend: 'kilo', budget: { calls: 10, maxCost: 0.02 } });
    const a = kiloFor('paid-fallback', { tierRoutes: [tight] });
    assert.equal((await a.execute(REQ())).status, 'completed'); // 0.0142 <= 0.02
    const second = await a.execute(REQ({ stepId: 's2' })); // cumulative 0.0284 > 0.02
    assert.equal(second.status, 'budget_exceeded');
    assert.match(second.error, /spend budget exceeded/);
    assert.equal(second.artifacts.length, 0);
  });

  it('an unregistered model is denied before the transport runs', async () => {
    const transport = { calls: [], async run(req) { this.calls.push(req); return { exitCode: 0, events: [], killed: null }; } };
    const a = kiloFor('success', { transport, tierRoutes: [] });
    const r = await a.execute(REQ());
    assert.equal(r.status, 'denied');
    assert.match(r.error, /no registered tier route/);
    assert.equal(transport.calls.length, 0);
  });

  it('a free tier route still refuses any positive cost', async () => {
    const a = kiloFor('paid-fallback', {
      model: FREE_MODEL, provider: 'openrouter',
      tierRoutes: [freeRoute({ backend: 'kilo' })]
    });
    const r = await a.execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /paid fallback refused/);
  });
});

describe('OpenCode adapter tier gate', () => {
  const ocFor = (fixture, over = {}) => createOpenCodeAdapter({
    transport: createFixtureTransport({ file: path.join(ROOT, 'fixtures', 'opencode-runs', `${fixture}.jsonl`) }),
    model: over.model || PAID_MODEL, provider: over.provider || 'anthropic',
    tierRoutes: over.tierRoutes || [paidRoute()],
    zeroCostProvenance: PROVENANCE, trustedSources: ['test-snapshot'],
    ...over.extra
  });

  it('an authorized paid route completes within cap; legacy mode still refuses cost', async () => {
    const paid = await ocFor('paid-fallback').execute(REQ());
    assert.equal(paid.status, 'completed');
    assert.equal(paid.consumption.cost, 0.0142);
    const legacy = await createOpenCodeAdapter({
      transport: createFixtureTransport({ file: path.join(ROOT, 'fixtures', 'opencode-runs', 'paid-fallback.jsonl') }),
      model: FREE_MODEL, zeroCostModels: [FREE_MODEL], zeroCostProvenance: PROVENANCE, trustedSources: ['test-snapshot']
    }).execute(REQ());
    assert.equal(legacy.status, 'failed');
  });

  it('cumulative spend beyond maxCost blocks acceptance', async () => {
    const a = ocFor('paid-fallback', { tierRoutes: [paidRoute({ budget: { calls: 10, maxCost: 0.02 } })] });
    assert.equal((await a.execute(REQ())).status, 'completed');
    const second = await a.execute(REQ({ stepId: 's2' }));
    assert.equal(second.status, 'budget_exceeded');
    assert.match(second.error, /cumulative cost/);
  });

  it('a free tier route refuses cost and stale provenance refuses dispatch', async () => {
    const free = ocFor('paid-fallback', { model: FREE_MODEL, provider: 'openrouter', tierRoutes: [freeRoute()] });
    const r = await free.execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /paid fallback refused/);
    const stale = ocFor('success', {
      model: FREE_MODEL, provider: 'openrouter', tierRoutes: [freeRoute()],
      extra: { zeroCostProvenance: { source: 'test-snapshot', verifiedAt: '2020-01-01T00:00:00Z', maxAgeMs: 1000 } }
    });
    assert.equal((await stale.execute(REQ())).status, 'denied');
  });
});

describe('runtime cost budget dimension', () => {
  const DIR = path.join(__dirname, '..', 'session-state', 'iso', 'tier-runtime-test');
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  const costingAdapter = (cost) => () => ({
    id: 'costing-fixture',
    capabilities: () => ['artifact_produced', 'test_executed', 'tool_executed'],
    async execute(req) {
      return {
        invocationId: req.invocationId, identityHash: 'fixture',
        status: 'completed', artifacts: [], claims: [],
        consumption: { dispatches: 1, modelRequests: 1, toolCalls: 0, tokens: 10, durationMs: 5, bytes: 0, cost }
      };
    }
  });

  let seq = 0;
  const run = (cost, budgets) => runtime.runWorkflow({
    runId: `tier-cost-${++seq}`,
    text: 'implement a small parser function',
    policy: basePolicy(), ledgerDir: DIR, workspace: WORKSPACE,
    adapterFactory: costingAdapter(cost), budgets
  });

  it('observed spend over the cost budget blocks with COST_BUDGET_EXHAUSTED', async () => {
    const r = await run(0.01, { cost: 0.005 });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.diagnoses.some((d) => d.code === 'COST_BUDGET_EXHAUSTED'));
    assert.equal(r.metrics.simulatedResourceConsumption.cost, 0.01);
  });

  it('a zero cost budget still permits zero-cost dispatches', async () => {
    const r = await run(0, { cost: 0 });
    assert.ok(!r.diagnoses.some((d) => d.code === 'COST_BUDGET_EXHAUSTED'), JSON.stringify(r.diagnoses));
    assert.equal(r.metrics.simulatedResourceConsumption.cost, 0);
  });

  it('fractional cost budgets validate; malformed ones are rejected explicitly', async () => {
    assert.match((await run(0, { cost: -1 })).reasons.join(' '), /invalid budgets/);
    assert.match((await run(0, { cost: 'lots' })).reasons.join(' '), /invalid budgets/);
  });
});

describe('live OpenCode transport tier guard', () => {
  const WS = path.join(__dirname, '..', 'session-state', 'iso', 'tier-transport-test', 'workspace');
  beforeEach(() => { fs.rmSync(path.join(__dirname, '..', 'session-state', 'iso', 'tier-transport-test'), { recursive: true, force: true }); fs.mkdirSync(WS, { recursive: true }); });

  const transportFor = (spawnImpl, over = {}) => createLiveTransport({
    envHome: null, model: PAID_MODEL, provider: 'anthropic',
    limits: { calls: 10, tokens: 100000, deadlineMs: 60000 }, spawnImpl, ...over
  });

  it('paid tier: cost within cap does not kill the dispatch', async () => {
    const t = transportFor(createFakeSpawn([{ events: EVENTS.paid }]), { tier: 'paid', maxCost: 0.5 });
    const r = await t.run({ task: 'x', workspace: WS });
    assert.equal(r.killed, null);
    assert.equal(r.cost, 0.01);
    assert.equal(r.cumulativeCost, 0.01);
  });

  it('paid tier: cost beyond cap kills mid-stream', async () => {
    const t = transportFor(createFakeSpawn([{ events: EVENTS.paid }]), { tier: 'paid', maxCost: 0.005 });
    const r = await t.run({ task: 'x', workspace: WS });
    assert.match(String(r.killed), /spend budget exceeded/);
  });

  it('paid tier without a registered cap refuses before spawning', async () => {
    const spawnImpl = createFakeSpawn([{ events: EVENTS.paid }]);
    const t = transportFor(spawnImpl, { tier: 'paid' });
    const r = await t.run({ task: 'x', workspace: WS });
    assert.match(String(r.killed), /registered spend cap/);
    assert.equal(spawnImpl.record.length, 0);
  });

  it('free tier (default) still kills on any observed cost', async () => {
    const t = transportFor(createFakeSpawn([{ events: EVENTS.paid }]));
    const r = await t.run({ task: 'x', workspace: WS });
    assert.match(String(r.killed), /non-zero cost/);
  });
});

describe('benchmark entry paid tier route (offline fixture spawn)', () => {
  const { runTrial } = require('../scripts/iso/conductor-benchmark');
  const FIXED_NOW = Date.parse('2026-12-23T00:30:00.000Z');
  const TASK = path.join(__dirname, '..', 'fixtures', 'tasks', 'T4-implementation.md');
  const LIMITS = { calls: 20, tokens: 100000, deadlineMs: 60000 };
  const PAID_REGISTRY = [{
    model: PAID_MODEL, classification: 'BILLABLE', tier: 'paid', spendAuthorized: true,
    budget: { calls: 20, tokens: 100000, deadlineMs: 60000, maxCost: 0.5 }
  }];
  const trial = (opts) => runTrial({
    routeRegistry: PAID_REGISTRY, provider: 'anthropic', nowMs: FIXED_NOW,
    trustedSources: ['test-snapshot'], testMode: true, ...opts
  });
  const withCost = (events, cost) => events.map((e) => (e.type === 'step_finish'
    ? { ...e, part: { ...e.part, cost } } : e));

  it('A/B: a paid route within cap runs and records its tier', async () => {
    const spawnImpl = createFakeSpawn([{ events: EVENTS.paid }]);
    const r = await trial({ env: 'A', taskFile: TASK, trial: 51, live: true, model: PAID_MODEL, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 0);
    const result = JSON.parse(fs.readFileSync(path.join(r.outDir, 'result.json'), 'utf8'));
    assert.equal(result.tier.tier, 'paid');
    assert.equal(result.cost, 0.01);
  });

  it('a paid record without spend authorization is refused before spawning', async () => {
    const spawnImpl = createFakeSpawn([{ events: EVENTS.paid }]);
    const registry = [{ ...PAID_REGISTRY[0], spendAuthorized: false }];
    const r = await runTrial({
      env: 'A', taskFile: TASK, trial: 52, live: true, model: PAID_MODEL, provider: 'anthropic',
      routeRegistry: registry, nowMs: FIXED_NOW, trustedSources: ['test-snapshot'], testMode: true,
      spawnImpl, limits: LIMITS
    });
    assert.equal(r.code, 2);
    assert.equal(spawnImpl.record.length, 0);
  });

  it('C: Conductor drives a paid route to acceptance with cost accounting', async () => {
    // Planning-first: Architect + Builder + Verifier + Reviewer = 4 paid dispatches.
    const spawnImpl = createFakeSpawn([
      { events: withCost(EVENTS.successWithTests, 0.01) },
      { events: withCost(EVENTS.successWithTests, 0.01) },
      { events: withCost(EVENTS.successWithTests, 0.01) },
      { events: withCost(EVENTS.reviewerAccept, 0.01) }
    ]);
    const r = await trial({ env: 'C', taskFile: TASK, trial: 53, live: true, model: PAID_MODEL, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 0);
    const result = JSON.parse(fs.readFileSync(path.join(r.outDir, 'result.json'), 'utf8'));
    assert.equal(result.outcome, 'accepted');
    assert.equal(result.tier.tier, 'paid');
    assert.ok(Math.abs(result.metrics.simulatedResourceConsumption.cost - 0.04) < 1e-9);
  });
});
