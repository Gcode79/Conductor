'use strict';
// Kilo adapter and transport: offline qualification. No process is spawned
// against a real provider and no remote inference is dispatched.

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const { createKiloAdapter, selectBackend, isProduction, provenanceUsable, BACKENDS } = require('../src/adapters/kilo-adapter');
const {
  createKiloTransport, discoverKilo, childEnv, leakedSecrets, parseVersion, versionCompatible, MIN_VERSION
} = require('../scripts/iso/kilo-transport');
const runtime = require('../src/core/runtime');
const { basePolicy } = require('../src/harness/benchmark');

const FX = path.join(__dirname, '..', 'fixtures', 'kilo-runs');
const EVENTS = (name) => fs.readFileSync(path.join(FX, `${name}.jsonl`), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const MODEL = 'omniroute/gemini/gemini-3.1-flash-lite';
const PROVIDER = 'omniroute';
const WORKSPACE = path.join(__dirname, '..', 'fixtures', 'repo-template');
const PROVENANCE = { source: 'test-snapshot', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 };
const ENV = { CONDUCTOR_BACKEND: 'kilo' };

const REQ = (over = {}) => ({
  invocationId: 'inv-1',
  identity: { runId: 'kilo-run', stepId: over.stepId || 's1', roleId: over.roleId || 'Builder', attempt: 1 },
  capabilityId: 'implementation',
  inputs: { candidateHash: 'candidate-A', text: 'implement a small parser function', workspace: WORKSPACE }
});

// Records what the adapter asked for without spawning anything.
function fakeTransport(events, over = {}) {
  const calls = [];
  return {
    id: 'kilo',
    calls,
    cancelled: false,
    async run(request) {
      calls.push(request);
      if (over.throwError) throw over.throwError;
      return { exitCode: over.exitCode ?? 0, events, killed: over.killed ?? null, cancelled: over.cancelled ?? false };
    },
    cancel() { this.cancelled = true; }
  };
}

const adapterFor = (fixture, over = {}) => createKiloAdapter({
  transport: over.transport || fakeTransport(EVENTS(fixture), over.transportOpts),
  model: MODEL,
  provider: PROVIDER,
  zeroCostModels: [MODEL],
  zeroCostProvenance: PROVENANCE,
  env: ENV,
  ...over
});

describe('backend selection - no implicit fallback', () => {
  it('refuses when CONDUCTOR_BACKEND is unset or blank', () => {
    assert.equal(selectBackend({ env: {} }).ok, false);
    assert.match(selectBackend({ env: {} }).reason, /not set/);
    assert.equal(selectBackend({ env: { CONDUCTOR_BACKEND: '   ' } }).ok, false);
  });

  it('refuses an unknown backend and names the supported set', () => {
    const r = selectBackend({ env: { CONDUCTOR_BACKEND: 'codex' } });
    assert.equal(r.ok, false);
    assert.match(r.reason, /unknown CONDUCTOR_BACKEND/);
    for (const b of BACKENDS) assert.ok(r.reason.includes(b));
  });

  it('accepts each supported backend explicitly', () => {
    for (const b of BACKENDS) assert.deepEqual(selectBackend({ env: { CONDUCTOR_BACKEND: b } }), { ok: true, backend: b });
  });

  it('the kilo adapter refuses to serve a different selected backend', () => {
    assert.throws(() => createKiloAdapter({ transport: fakeTransport([]), model: MODEL, provider: PROVIDER, env: { CONDUCTOR_BACKEND: 'mock' } }), /cannot serve backend "mock"/);
    assert.throws(() => createKiloAdapter({ transport: fakeTransport([]), model: MODEL, provider: PROVIDER, env: {} }), /CONDUCTOR_BACKEND is not set/);
  });

  it('requires an explicit provider and a model belonging to it', () => {
    assert.throws(() => createKiloAdapter({ transport: fakeTransport([]), model: MODEL, env: ENV }), /explicit provider/);
    assert.throws(() => createKiloAdapter({ transport: fakeTransport([]), provider: PROVIDER, env: ENV }), /explicit model/);
    assert.throws(() => createKiloAdapter({ transport: fakeTransport([]), model: 'openrouter/x', provider: PROVIDER, env: ENV }), /does not belong to provider/);
  });

  it('requires a transport implementing run()', () => {
    assert.throws(() => createKiloAdapter({ transport: {}, model: MODEL, provider: PROVIDER, env: ENV }), /requires a transport/);
  });
});

describe('financial gate runs before any process exists', () => {
  it('denies a model outside the allowlist without calling the transport', async () => {
    const t = fakeTransport(EVENTS('success'));
    const a = createKiloAdapter({ transport: t, model: MODEL, provider: PROVIDER, zeroCostModels: [], zeroCostProvenance: PROVENANCE, env: ENV });
    const r = await a.execute(REQ());
    assert.equal(r.status, 'denied');
    assert.match(r.error, /not in the verified zero-cost allowlist/);
    assert.equal(t.calls.length, 0);
    assert.equal(r.consumption.dispatches, 0);
  });

  it('denies missing, malformed and expired provenance', async () => {
    const t = fakeTransport(EVENTS('success'));
    const mk = (prov) => createKiloAdapter({ transport: t, model: MODEL, provider: PROVIDER, zeroCostModels: [MODEL], zeroCostProvenance: prov, env: ENV });
    assert.equal((await mk(undefined).execute(REQ())).status, 'denied');
    assert.equal((await mk({ source: 'x', verifiedAt: 'not-a-date', maxAgeMs: 1000 }).execute(REQ())).status, 'denied');
    assert.equal((await mk({ source: 'x', verifiedAt: new Date(Date.now() - 7200000).toISOString(), maxAgeMs: 1000 }).execute(REQ())).status, 'denied');
    assert.equal(t.calls.length, 0);
  });

  it('refuses synthetic route approvals in production but allows them offline', async () => {
    const prod = { CONDUCTOR_BACKEND: 'kilo', CONDUCTOR_ENV: 'production' };
    const t = fakeTransport(EVENTS('success'));
    const p = createKiloAdapter({ transport: t, model: MODEL, provider: PROVIDER, zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, env: prod });
    const r = await p.execute(REQ());
    assert.equal(r.status, 'denied');
    assert.match(r.error, /synthetic route approval/);
    assert.equal(t.calls.length, 0);

    const dev = await adapterFor('success').execute(REQ());
    assert.equal(dev.status, 'completed');
  });

  it('provenanceUsable classifies each failure independently', () => {
    assert.equal(provenanceUsable({ provenance: PROVENANCE, production: false }).ok, true);
    assert.equal(provenanceUsable({ provenance: PROVENANCE, production: true }).ok, false);
    assert.equal(provenanceUsable({ provenance: { ...PROVENANCE, source: 'live-audit' }, production: true }).ok, true);
    assert.equal(provenanceUsable({ provenance: {}, production: false }).ok, false);
  });

  it('isProduction reads both environment markers', () => {
    assert.equal(isProduction({ env: { CONDUCTOR_ENV: 'production' } }), true);
    assert.equal(isProduction({ env: { NODE_ENV: 'production' } }), true);
    assert.equal(isProduction({ env: {} }), false);
  });
});

describe('budgets and deadlines before dispatch', () => {
  it('refuses an exhausted call budget without dispatching', async () => {
    const t = fakeTransport(EVENTS('success'));
    const a = createKiloAdapter({ transport: t, model: MODEL, provider: PROVIDER, zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, env: ENV, limits: { calls: 1 } });
    assert.equal((await a.execute(REQ())).status, 'completed');
    const second = await a.execute(REQ({ stepId: 's2' }));
    assert.equal(second.status, 'budget_exceeded');
    assert.match(second.error, /dispatch budget exhausted/);
    assert.equal(t.calls.length, 1);
  });

  it('refuses an already-expired absolute deadline', async () => {
    const t = fakeTransport(EVENTS('success'));
    const a = createKiloAdapter({ transport: t, model: MODEL, provider: PROVIDER, zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE, env: ENV, deadlineAt: Date.now() - 1 });
    const r = await a.execute(REQ());
    assert.equal(r.status, 'budget_exceeded');
    assert.match(r.error, /absolute deadline exceeded before dispatch/);
    assert.equal(t.calls.length, 0);
  });

  it('refuses when measured consumption exceeds the limit', async () => {
    const a = adapterFor('success', { limits: { tokens: 10 } });
    const r = await a.execute(REQ());
    assert.equal(r.status, 'budget_exceeded');
    assert.match(r.error, /budget exceeded during execution/);
  });
});

describe('structured event parsing and evidence attribution', () => {
  it('parses a success stream into hashed, attributed artifacts', async () => {
    const r = await adapterFor('success').execute(REQ());
    assert.equal(r.status, 'completed');
    assert.equal(r.consumption.tokens, 150);
    assert.equal(r.consumption.toolCalls, 1);
    assert.equal(r.consumption.dispatches, 1);
    const text = r.artifacts.find((a) => a.claimType === 'artifact_produced');
    assert.ok(text);
    assert.equal(text.claimKey, 'kilo-output-Builder');
    assert.equal(text.producedByIdentityHash, 'Builder:s1:1');
    assert.equal(text.candidateHash, 'candidate-A');
    assert.equal(text.contentHash.length, 64);
    assert.equal(r.claims.length, r.artifacts.length);
    for (const c of r.claims) assert.ok(r.artifacts.some((a) => a.id === c.evidenceIds[0]));
  });

  it('mints candidate-bound artifacts from agent-declared conductor-claims (V15)', async () => {
    const events = [
      { type: 'step_start', timestamp: 1000, sessionID: 'ses_decl', part: { type: 'step-start' } },
      { type: 'text', timestamp: 2000, sessionID: 'ses_decl', part: { type: 'text', text: 'Done.\n```conductor-claims\n' + JSON.stringify([
        { claimType: 'above_fold_verified', content: 'Rendered screenshot at 375px shows headline, proof and CTA above the fold.' },
        { claimType: 'trivial', content: 'short' },
        { claimType: 'Bad Type!', content: 'content that is long enough to pass the length floor' },
      ]) + '\n```' } },
      { type: 'step_finish', timestamp: 2100, sessionID: 'ses_decl', part: { cost: 0, tokens: { input: 10, output: 10 } } },
    ];
    const r = await adapterFor('success', { transport: fakeTransport(events) }).execute(REQ());
    assert.equal(r.status, 'completed');
    const declared = r.artifacts.filter((a) => a.claimType === 'above_fold_verified');
    assert.equal(declared.length, 1);
    assert.equal(declared[0].candidateHash, 'candidate-A');
    assert.equal(declared[0].producedByIdentityHash, 'Builder:s1:1');
    const claim = r.claims.find((c) => c.claimType === 'above_fold_verified');
    assert.ok(claim);
    assert.equal(claim.evidenceIds[0], declared[0].id);
    assert.equal(claim.claimKey, declared[0].claimKey);
    // Trivial-content and malformed-type entries are dropped fail-closed.
    assert.ok(!r.claims.some((c) => c.claimType === 'trivial'));
    assert.ok(!r.artifacts.some((a) => /Bad Type/.test(a.claimType)));
  });

  it('a malformed conductor-claims block mints nothing but breaks nothing (V15)', async () => {
    const events = [
      { type: 'step_start', timestamp: 1000, sessionID: 'ses_bad', part: { type: 'step-start' } },
      { type: 'text', timestamp: 2000, sessionID: 'ses_bad', part: { type: 'text', text: 'Done.\n```conductor-claims\n{not json\n```' } },
      { type: 'step_finish', timestamp: 2100, sessionID: 'ses_bad', part: { cost: 0, tokens: { input: 10, output: 10 } } },
    ];
    const r = await adapterFor('success', { transport: fakeTransport(events) }).execute(REQ());
    assert.equal(r.status, 'completed');
    assert.ok(r.artifacts.some((a) => a.claimType === 'artifact_produced'), 'generic minting unaffected');
    assert.ok(!r.claims.some((c) => c.claimKey.startsWith('kilo-claim-')));
  });

  it('classifies a test command as test_executed and other tools as tool_executed', async () => {
    const tests = await adapterFor('success-with-tests').execute(REQ());
    assert.equal(tests.status, 'completed');
    assert.ok(tests.artifacts.some((a) => a.claimType === 'test_executed'));
    assert.ok(tests.artifacts.some((a) => a.claimKey === 'key-test'));
    const other = await adapterFor('success').execute(REQ());
    assert.ok(other.artifacts.some((a) => a.claimType === 'tool_executed'));
    assert.ok(!other.artifacts.some((a) => a.claimType === 'test_executed'));
  });

  it('never turns an empty output into evidence', async () => {
    const r = await adapterFor('empty-output').execute(REQ());
    assert.equal(r.status, 'completed');
    assert.equal(r.artifacts.length, 0);
    assert.equal(r.claims.length, 0);
  });

  it('records the reviewer verdict from explicit output only', async () => {
    assert.equal((await adapterFor('reviewer-accept').execute(REQ({ roleId: 'Reviewer', stepId: 'r1' }))).reviewVerdict, 'accept');
    assert.equal((await adapterFor('reviewer-reject').execute(REQ({ roleId: 'Reviewer', stepId: 'r1' }))).reviewVerdict, 'reject');
  });

  it('passes the named agent and model to the transport', async () => {
    const t = fakeTransport(EVENTS('success'));
    await adapterFor('success', { transport: t, agent: 'code-reviewer' }).execute(REQ());
    assert.equal(t.calls[0].agent, 'code-reviewer');
    assert.equal(t.calls[0].model, MODEL);
    assert.match(t.calls[0].task, /TASK:/);
  });

  it('defaults the agent to the role name', async () => {
    const t = fakeTransport(EVENTS('success'));
    await adapterFor('success', { transport: t }).execute(REQ({ roleId: 'Verifier', stepId: 'v1' }));
    assert.equal(t.calls[0].agent, 'Verifier');
  });
});

describe('error propagation and recovery classification', () => {
  it('refuses a paid fallback', async () => {
    const r = await adapterFor('paid-fallback').execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /non-zero cost observed/);
  });

  it('fails closed when cost accounting is absent', async () => {
    const r = await adapterFor('no-cost-field').execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /cost accounting unavailable/);
  });

  it('treats a missing completion record as interrupted', async () => {
    const r = await adapterFor('no-completion').execute(REQ());
    assert.equal(r.status, 'interrupted');
    assert.match(r.error, /no completion accounting/);
  });

  it('propagates a typed interruption from the stream', async () => {
    const r = await adapterFor('interrupted').execute(REQ());
    assert.equal(r.status, 'interrupted');
    assert.equal(r.recoverable, true);
    assert.match(r.error, /interrupted/);
  });

  it('classifies a rate limit as a recoverable failure', async () => {
    const r = await adapterFor('rate-limit').execute(REQ());
    assert.equal(r.status, 'failed');
    assert.equal(r.recoverable, true);
  });

  it('classifies cancellation as a recoverable interruption', async () => {
    const r = await adapterFor('cancelled').execute(REQ());
    assert.equal(r.status, 'interrupted');
    assert.equal(r.recoverable, true);
  });

  it('reports a non-zero exit even when the stream looks complete', async () => {
    const r = await adapterFor('success', { transportOpts: { exitCode: 3 } }).execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /transport exited 3/);
  });

  it('propagates a transport rejection to the caller', async () => {
    const a = adapterFor('success', { transport: fakeTransport([], { throwError: new Error('spawn ENOENT') }) });
    await assert.rejects(() => a.execute(REQ()), /spawn ENOENT/);
  });
});

describe('kilo transport - discovery, isolation, lifecycle', () => {
  const fakeChild = (pid = 4242) => {
    const child = new EventEmitter();
    child.pid = pid;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    return child;
  };

  it('refuses an explicit path that does not exist', () => {
    const r = discoverKilo({ explicit: path.join(__dirname, 'no-such-kilo.exe') });
    assert.equal(r.ok, false);
    assert.match(r.reason, /does not exist/);
  });

  it('accepts an explicit existing path and reports its source', () => {
    const self = path.join(__dirname, '..', 'package.json');
    const r = discoverKilo({ explicit: self });
    assert.equal(r.ok, true);
    assert.equal(r.source, 'explicit');
  });

  it('enforces the verified version window', () => {
    assert.equal(versionCompatible(parseVersion('7.11.2')).ok, true);
    // 7.11.3 confirmed live on the operator PC during activation Step 2
    // (benchmark-execute --real-kilo, 52/52) while an exact-pin probe refused it.
    assert.equal(versionCompatible(parseVersion('7.11.3')).ok, true);
    assert.equal(versionCompatible(parseVersion('7.10.0')).ok, false);
    assert.equal(versionCompatible(parseVersion('6.99.99')).ok, false);
    assert.equal(versionCompatible(parseVersion('8.0.0')).ok, false);
    assert.equal(versionCompatible(parseVersion('no version here')).ok, false);
    assert.equal(parseVersion('kilo 7.11.2').join('.'), '7.11.2');
  });

  it('iso probe scripts gate on the verified range, never an exact version pin (activation Step 2 defect)', () => {
    for (const name of ['kilo-config-check.js', 'kilo-permission-canary.js', 'kilo-provider-resolution.js', 'verify-kilo-subset.js']) {
      const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'iso', name), 'utf8');
      assert.doesNotMatch(src, /VERIFIED_VERSION|validated against [0-9.]+ only/, name);
      assert.match(src, /versionCompatible\(version\)/, name);
    }
  });

  it('strips every credential from the child environment', () => {
    const env = childEnv({ PATH: 'p', OPENROUTER_API_KEY: 'k', OMNIROUTE_API_KEY: 'k', GROQ_API_KEY: 'k', GH_TOKEN: 'k', AWS_SECRET_ACCESS_KEY: 'k', HOME: 'h' }, 'C:/iso');
    assert.deepEqual(Object.keys(env).sort(), ['APPDATA', 'HOME', 'LOCALAPPDATA', 'PATH', 'USERPROFILE', 'XDG_CACHE_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME']);
    assert.equal(leakedSecrets(env).length, 0);
    assert.equal(leakedSecrets({ OPENROUTER_API_KEY: 'k' }).length, 1);
  });

  it('refuses to dispatch without an agent or model', async () => {
    const t = createKiloTransport({ kiloPath: path.join(__dirname, 'no-such-kilo.exe') });
    assert.equal((await t.run({ model: MODEL, agent: '', task: 'x' })).unavailable, true);
    assert.equal((await t.run({ model: '', agent: 'build', task: 'x' })).unavailable, true);
  });

  it('reports an unavailable runtime instead of spawning', async () => {
    const t = createKiloTransport({ kiloPath: path.join(__dirname, 'no-such-kilo.exe') });
    const r = await t.run({ model: MODEL, agent: 'build', task: 'x' });
    assert.equal(r.unavailable, true);
    assert.match(r.killed, /kilo unavailable/);
    assert.equal(r.events.length, 0);
  });

  const STUB = () => ({ ok: true, path: 'kilo-stub', version: [7, 11, 2] });

  it('parses JSONL events and ignores non-JSON diagnostics', async () => {
    const child = fakeChild();
    const t = createKiloTransport({
      verifyImpl: STUB,
      spawnImpl: () => { setImmediate(() => { child.stdout.emit('data', 'INFO boot\n{"type":"text","part":{"text":"ok"}}\n'); child.emit('close', 0); }); return child; }
    });
    const r = await t.run({ model: MODEL, agent: 'build', task: 'x' });
    assert.equal(r.exitCode, 0);
    assert.equal(r.events.length, 1);
    assert.equal(r.events[0].part.text, 'ok');
  });

  it('kills the whole process tree on deadline and reports it', async () => {
    const child = fakeChild(777);
    const killed = [];
    const t = createKiloTransport({
      verifyImpl: STUB,
      killImpl: (pid) => killed.push(pid),
      spawnImpl: () => { setTimeout(() => child.emit('close', null), 40); return child; }
    });
    const r = await t.run({ model: MODEL, agent: 'build', task: 'x', timeoutMs: 5 });
    assert.deepEqual(killed, [777]);
    assert.match(r.killed, /deadline 5ms exceeded/);
  });

  it('kills a silent child on stall and attributes it (stall watchdog)', async () => {
    const child = fakeChild(779);
    const killed = [];
    const t = createKiloTransport({
      verifyImpl: STUB,
      killImpl: (pid) => { killed.push(pid); setImmediate(() => child.emit('close', null)); },
      spawnImpl: () => child
    });
    const r = await t.run({ model: MODEL, agent: 'build', task: 'x', stallMs: 30 });
    assert.deepEqual(killed, [779]);
    assert.match(r.killed, /stalled: no output for 30ms/);
  });

  it('does not stall-kill a child that keeps emitting output', async () => {
    const child = fakeChild(780);
    const killed = [];
    const t = createKiloTransport({
      verifyImpl: STUB,
      killImpl: (pid) => killed.push(pid),
      spawnImpl: () => {
        const iv = setInterval(() => child.stdout.emit('data', '{"type":"text","part":{"text":"tick"}}\n'), 10);
        setTimeout(() => { clearInterval(iv); child.emit('close', 0); }, 200);
        return child;
      }
    });
    const r = await t.run({ model: MODEL, agent: 'build', task: 'x', stallMs: 120 });
    assert.deepEqual(killed, []);
    assert.equal(r.killed, null);
    assert.equal(r.exitCode, 0);
    assert.ok(r.events.length >= 3);
  });

  it('stall watchdog is off unless stallMs is set', async () => {
    const child = fakeChild(781);
    const t = createKiloTransport({
      verifyImpl: STUB,
      spawnImpl: () => { setTimeout(() => child.emit('close', 0), 40); return child; }
    });
    const r = await t.run({ model: MODEL, agent: 'build', task: 'x' });
    assert.equal(r.killed, null);
    assert.equal(r.exitCode, 0);
  });

  it('cancel() kills the active tree and marks the run cancelled', async () => {
    const child = fakeChild(888);
    const killed = [];
    const holder = {};
    const t = createKiloTransport({
      verifyImpl: STUB,
      killImpl: (pid) => killed.push(pid),
      spawnImpl: () => { setImmediate(() => { holder.t.cancel(); child.emit('close', null); }); return child; }
    });
    holder.t = t;
    const r = await t.run({ model: MODEL, agent: 'build', task: 'x' });
    assert.deepEqual(killed, [888]);
    assert.equal(r.cancelled, true);
    assert.match(r.killed, /cancelled by operator/);
    assert.equal(t.activePid(), null);
  });

  it('--auto is passed only when requested (headless real-home permission prompts)', async () => {
    const seen = [];
    const mk = () => createKiloTransport({
      verifyImpl: STUB,
      spawnImpl: (_p, a) => { seen.push([...a]); const child = fakeChild(); setImmediate(() => child.emit('close', 0)); return child; }
    });
    await mk().run({ model: MODEL, agent: 'build', task: 'x' });
    assert.ok(!seen[0].includes('--auto'), 'no --auto by default');
    await mk().run({ model: MODEL, agent: 'build', task: 'x', auto: true });
    assert.equal(seen[1][0], 'run');
    assert.equal(seen[1][1], '--auto');
  });

  it('closes stdin so the CLI cannot wait for input', async () => {
    const child = fakeChild();
    let options;
    const t = createKiloTransport({
      verifyImpl: STUB,
      spawnImpl: (_p, _a, o) => { options = o; setImmediate(() => child.emit('close', 0)); return child; }
    });
    await t.run({ model: MODEL, agent: 'build', task: 'x' });
    assert.equal(options.stdio[0], 'ignore');
    assert.equal(options.windowsHide, true);
  });
});

describe('runtime integration over the kilo adapter', () => {
  const DIR = path.join(__dirname, '..', 'session-state', 'iso', 'kilo-test');
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  it('drives a full workflow to acceptance through the kilo adapter', async () => {
    const roleTransport = {
      id: 'kilo',
      calls: [],
      async run(req) {
        this.calls.push(req);
        const map = { Builder: 'success', Verifier: 'success-with-tests', Reviewer: 'reviewer-accept' };
        return { exitCode: 0, events: EVENTS(map[req.role] || 'success'), killed: null };
      }
    };
    const r = await runtime.runWorkflow({
      runId: 'kilo-integration',
      text: 'implement a small parser function',
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => adapterFor('success', { transport: roleTransport }),
      candidateHash: 'candidate-A',
      budgets: {}
    });
    assert.equal(r.outcome, 'accepted');
    assert.ok(r.metrics.simulatedExecutionCalls > 0);
    assert.ok(roleTransport.calls.length > 0);
  });

  it('drives a hero-design workflow to acceptance via agent-declared claims (V15)', async () => {
    const claimEvents = (claims) => [
      { type: 'step_start', timestamp: 1000, sessionID: 'ses_hero', part: { type: 'step-start' } },
      { type: 'text', timestamp: 2000, sessionID: 'ses_hero', part: { type: 'text', text: 'Hero built.\n```conductor-claims\n' + JSON.stringify(claims) + '\n```' } },
      { type: 'step_finish', timestamp: 2100, sessionID: 'ses_hero', part: { cost: 0, tokens: { input: 120, output: 30 } } },
    ];
    const heroClaims = [
      { claimType: 'hero_concept_defined', content: 'Concept: outcome+proof-led hero for a local repair service whose intent is booking.' },
      { claimType: 'value_proposition_pinned', content: 'Headline outcome plus audience plus why-you pinned and rendered above the fold.' },
      { claimType: 'above_fold_verified', content: 'Rendered captures at 375px and 1440px show headline, proof row, and single CTA above the fold.' },
    ];
    const roleTransport = {
      id: 'kilo',
      calls: [],
      async run(req) {
        this.calls.push(req);
        if (req.role === 'Builder') return { exitCode: 0, events: claimEvents(heroClaims), killed: null };
        const map = { Verifier: 'success-with-tests', Reviewer: 'reviewer-accept' };
        return { exitCode: 0, events: EVENTS(map[req.role] || 'success'), killed: null };
      }
    };
    const r = await runtime.runWorkflow({
      runId: 'kilo-hero',
      text: 'hero headline above the fold landing page proposition',
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => adapterFor('success', { transport: roleTransport }),
      candidateHash: 'candidate-A',
      budgets: {}
    });
    assert.equal(r.outcome, 'accepted', JSON.stringify(r.reasons));
  });

  it('blocks when the adapter refuses on financial grounds', async () => {
    const r = await runtime.runWorkflow({
      runId: 'kilo-denied',
      text: 'implement a small parser function',
      policy: basePolicy(),
      ledgerDir: DIR,
      adapterFactory: () => createKiloAdapter({ transport: fakeTransport(EVENTS('success')), model: MODEL, provider: PROVIDER, zeroCostModels: [], zeroCostProvenance: PROVENANCE, env: ENV }),
      candidateHash: 'candidate-A',
      budgets: {}
    });
    assert.equal(r.outcome, 'blocked');
    assert.ok(r.reasons.some((x) => /zero-cost allowlist/.test(x)));
  });
});

describe('conduction-time premium gate at minting (Round 11 gate audit)', () => {
  const eventsWithText = (text) => [
    { type: 'step_start', timestamp: 1000, sessionID: 'ses_gate', part: { type: 'step-start' } },
    { type: 'text', timestamp: 2000, sessionID: 'ses_gate', part: { type: 'text', text } },
    { type: 'step_finish', timestamp: 2100, sessionID: 'ses_gate', part: { cost: 0, tokens: { input: 10, output: 10 } } },
  ];
  const DEFECTIVE = '<!DOCTYPE html><html><head><title>t</title></head><body><section class="hero"><div class="device-mock">fake visual</div><h1>Hi</h1></section></body></html>';
  const CLEAN = '<!DOCTYPE html><html><head><title>t</title></head><body><section class="hero"><h1>Hi</h1><figure><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Technician portrait" width="10" height="10" fetchpriority="high" loading="eager"><figcaption>Photo: Alex Rivera, Rivera Studio</figcaption></figure></section></body></html>';

  it('fails before minting anything when final HTML trips premium lint', async () => {
    const r = await adapterFor('success', { transport: fakeTransport(eventsWithText(DEFECTIVE)) }).execute(REQ());
    assert.equal(r.status, 'failed');
    assert.match(r.error, /premium lint failed before minting/);
    assert.match(r.error, /hero-fake-visual/);
    assert.ok(!r.artifacts || r.artifacts.length === 0, 'no artifact may mint past the gate');
    assert.ok(!r.claims || r.claims.length === 0, 'no claim may mint past the gate');
  });

  it('mints normally when final HTML passes premium lint', async () => {
    const r = await adapterFor('success', { transport: fakeTransport(eventsWithText(CLEAN)) }).execute(REQ());
    assert.equal(r.status, 'completed');
    assert.ok(r.artifacts.length > 0);
  });

  it('does not lint plain-text output', async () => {
    const r = await adapterFor('success', { transport: fakeTransport(eventsWithText('Version v26 reported.')) }).execute(REQ());
    assert.equal(r.status, 'completed');
  });
});
