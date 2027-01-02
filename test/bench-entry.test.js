'use strict';
// Exercises the REAL benchmark entry point (runTrial), launcher path and async
// transport with a deterministic subprocess fixture reproducing OpenCode's
// process and JSONL event interface. Offline: no inference, no network.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runTrial: realRunTrial } = require('../scripts/iso/conductor-benchmark');
const { createFakeSpawn, EVENTS } = require('./helpers/fake-opencode');

// Test mode is an explicit opt-in: the production authorization context rejects
// injected clocks and trust unless this flag is set.
process.env.CONDUCTOR_TEST_MODE = '1';

// Deterministic clock: eligibility is evaluated at a fixed instant so the test
// never depends on wall-clock drift. Trust is injected explicitly here; the
// production allowlist is never widened for tests.
const FIXED_NOW = Date.parse('2026-12-23T00:30:00.000Z');
const FIXTURE_TRUST = ['test-synthetic-fixture'];
const FIXTURE_ROUTES = [{
  model: 'openrouter/nvidia/nemotron-3.5-super-vl:free',
  classification: 'PREVENTIVE_REMOTE',
  providerSidePreventiveControl: 'account-zero-spend-lock',
  noPaidFallback: true,
  quotaState: 'healthy',
  provenance: { source: 'test-synthetic-fixture', verifiedAt: '2026-12-23T00:00:00.000Z', maxAgeMs: 3600000 }
}];
const runTrial = (opts) => realRunTrial({ routeRegistry: FIXTURE_ROUTES, provider: 'openrouter', nowMs: FIXED_NOW, trustedSources: FIXTURE_TRUST, testMode: true, ...opts });

const TASK = path.join(__dirname, '..', 'fixtures', 'tasks', 'T4-implementation.md');
const LIMITS = { calls: 20, tokens: 100000, deadlineMs: 60000 };
const readResult = (outDir) => JSON.parse(fs.readFileSync(path.join(outDir, 'result.json'), 'utf8'));

describe('benchmark entry point (offline subprocess fixture)', () => {
  it('C: Conductor-controlled dispatch through the real entry point', async () => {
    // Planning-first: the Architect dispatch opens the queue.
    const spawnImpl = createFakeSpawn([
      { events: EVENTS.successWithTests },
      { events: EVENTS.successWithTests },
      { events: EVENTS.successWithTests },
      { events: EVENTS.reviewerAccept }
    ]);
    const r = await runTrial({ env: 'C', taskFile: TASK, trial: 1, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 0);
    const result = readResult(r.outDir);
    assert.equal(result.outcome, 'accepted');
    assert.deepEqual(result.roles, ['Architect', 'Builder', 'Verifier', 'Reviewer'], 'role-specific execution, planning first');
    // Working directory is the isolated trial workspace for every dispatch.
    for (const rec of spawnImpl.record) assert.equal(rec.opts.cwd, path.join(r.outDir, 'workspace'));
    // Task content goes through PROMPT.md, never the shell argv.
    assert.ok(spawnImpl.record.every((rec) => !rec.argv.join(' ').includes('boundary fix')));
    // Equivalent raw evidence for C.
    for (let i = 1; i <= 4; i++) assert.ok(fs.existsSync(path.join(r.outDir, `dispatch-${i}.jsonl`)), `dispatch-${i}.jsonl`);
  });

  it('A and B: direct execution preserves raw evidence', async () => {
    for (const env of ['A', 'B']) {
      const spawnImpl = createFakeSpawn([{ events: EVENTS.successWithTests }]);
      const r = await runTrial({ env, taskFile: TASK, trial: 2, live: true, spawnImpl, limits: LIMITS });
      assert.equal(r.code, 0, env);
      assert.ok(fs.existsSync(path.join(r.outDir, 'raw.jsonl')), `${env} raw.jsonl`);
      assert.equal(spawnImpl.record[0].opts.cwd, path.join(r.outDir, 'workspace'), `${env} workspace cwd`);
    }
  });

  it('delayed completion is awaited', async () => {
    const spawnImpl = createFakeSpawn([
      { events: EVENTS.successWithTests, delayMs: 25 },
      { events: EVENTS.successWithTests, delayMs: 25 },
      { events: EVENTS.reviewerAccept, delayMs: 25 }
    ]);
    const r = await runTrial({ env: 'C', taskFile: TASK, trial: 3, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 0);
    assert.equal(readResult(r.outDir).outcome, 'accepted');
  });

  it('process failure is classified, not accepted', async () => {
    const spawnImpl = createFakeSpawn([{ events: [{ type: 'step_start', timestamp: 1000 }], code: 1 }]);
    const r = await runTrial({ env: 'C', taskFile: TASK, trial: 4, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 1);
    assert.notEqual(readResult(r.outDir).outcome, 'accepted');
  });

  it('malformed accounting is refused (no step_finish cost)', async () => {
    const spawnImpl = createFakeSpawn([{ events: EVENTS.noCost }]);
    const r = await runTrial({ env: 'C', taskFile: TASK, trial: 5, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 1);
    assert.notEqual(readResult(r.outDir).outcome, 'accepted');
  });

  it('trial-wide deadline kills a hanging process', async () => {
    const spawnImpl = createFakeSpawn([{ events: [{ type: 'step_start', timestamp: 1000 }], hang: true }]);
    const r = await runTrial({ env: 'A', taskFile: TASK, trial: 6, live: true, spawnImpl, limits: { ...LIMITS, deadlineMs: 80 } });
    assert.equal(r.code, 1);
    assert.match(String(readResult(r.outDir).killed), /deadline/i);
    if (process.platform === 'win32') {
      // Tree termination is pid-scoped: only the trial's process is targeted.
      const tk = spawnImpl.record.find((rec) => rec.cmd === 'taskkill');
      assert.ok(tk, 'taskkill invoked on the deadline path');
      assert.deepEqual(tk.argv.slice(0, 2), ['/PID', '1001']);
      assert.ok(tk.argv.includes('/T'), 'descendant termination is requested');
      assert.ok(!tk.argv.includes('/IM'), 'never targets by image name (would hit unrelated processes)');
    } else {
      // POSIX transports terminate the child directly; taskkill is the
      // Windows tree-termination mechanism and must not be invoked here.
      assert.ok(!spawnImpl.record.some((rec) => rec.cmd === 'taskkill'), 'taskkill is Windows-only');
    }
  });

  it('mid-stream token budget kills the process', async () => {
    const spawnImpl = createFakeSpawn([{ events: EVENTS.hugeTokens }]);
    const r = await runTrial({ env: 'A', taskFile: TASK, trial: 7, live: true, spawnImpl, limits: { ...LIMITS, tokens: 1000 } });
    assert.equal(r.code, 1);
    assert.match(String(readResult(r.outDir).killed), /budget exceeded/i);
  });

  it('observed non-zero cost kills the process', async () => {
    const spawnImpl = createFakeSpawn([{ events: EVENTS.paid }]);
    const r = await runTrial({ env: 'A', taskFile: TASK, trial: 8, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 1);
    assert.match(String(readResult(r.outDir).killed), /non-zero cost/i);
  });

  it('spawn error is reported as a failed trial, not a crash', async () => {
    const spawnImpl = createFakeSpawn([{ spawnError: 'ENOENT opencode' }]);
    const r = await runTrial({ env: 'A', taskFile: TASK, trial: 9, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 1);
    assert.match(String(readResult(r.outDir).killed), /spawn error/i);
  });

  it('unsupported acceptance claim (silent reviewer) is not accepted', async () => {
    const spawnImpl = createFakeSpawn([
      { events: EVENTS.successWithTests }, { events: EVENTS.successWithTests }, { events: EVENTS.reviewerSilent }
    ]);
    const r = await runTrial({ env: 'C', taskFile: TASK, trial: 10, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 1);
    assert.notEqual(readResult(r.outDir).outcome, 'accepted');
  });

  it('trial-wide deadline discriminates from per-dispatch limits', async () => {
    const spawnImpl = createFakeSpawn([{ events: [{ type: 'step_start', timestamp: 1000 }], hang: true }]);
    const started = Date.now();
    const r = await runTrial({ env: 'A', taskFile: TASK, trial: 13, live: true, spawnImpl,
      limits: { ...LIMITS, deadlineMs: 60000 }, deadlineAt: Date.now() + 80 });
    const elapsed = Date.now() - started;
    assert.equal(r.code, 1);
    assert.match(String(readResult(r.outDir).killed), /deadline/i);
    assert.ok(elapsed < 5000, `trial deadline must bound execution (took ${elapsed}ms against a 60000ms per-dispatch limit)`);
  });

  it('A and B: failed transport exit is NOT misclassified as success', async () => {
    for (const env of ['A', 'B']) {
      const failed = await runTrial({ env, taskFile: TASK, trial: 20, live: true, spawnImpl: createFakeSpawn([{ events: [{ type: 'step_start', timestamp: 1000 }], code: 1 }]), limits: LIMITS });
      assert.equal(failed.code, 1, `${env}: nonzero exit must yield code 1`);
      assert.equal(readResult(failed.outDir).exitCode, 1);

      const missing = await runTrial({ env, taskFile: TASK, trial: 21, live: true, spawnImpl: createFakeSpawn([{ events: [], code: null }]), limits: LIMITS });
      assert.equal(missing.code, 1, `${env}: missing exit status must fail closed`);

      const ok = await runTrial({ env, taskFile: TASK, trial: 22, live: true, spawnImpl: createFakeSpawn([{ events: EVENTS.successWithTests }]), limits: LIMITS });
      assert.equal(ok.code, 0, `${env}: legitimate success still passes`);
    }
  });

  it('the real route registry refuses every listed route before any process starts', async () => {
    const { routes } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'evidence', 'conductor-route-registry.json'), 'utf8'));
    const { models } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'evidence', 'zero-cost-models.json'), 'utf8'));
    assert.ok(models.length > 0 && routes.length > 0);
    for (const model of models) {
      const spawnImpl = createFakeSpawn([]);
      const r = await realRunTrial({ env: 'A', taskFile: TASK, trial: 30, live: true, model, spawnImpl, limits: LIMITS, testMode: true, nowMs: FIXED_NOW, trustedSources: FIXTURE_TRUST });
      assert.equal(r.code, 2, model);
      assert.equal(r.gate.eligible, false, model);
      assert.equal(spawnImpl.record.length, 0, `${model}: nothing may be spawned`);
    }
  });

  it('a loopback gateway or cloud tag is never a local route', () => {
    const { evaluateRouteEligibility } = require('../src/harness/route-eligibility');
    const provenance = { source: 'local-route:127.0.0.1', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 };
    const check = (model, baseURL, over = {}) => evaluateRouteEligibility({ model, localRuntimeAvailable: () => true,
      registry: [{ model, classification: 'PREVENTIVE_LOCAL', baseURL, noPaidFallback: true, provenance, ...over }] }).eligible;
    assert.equal(check('ollama-local/llama3.2:3b', 'http://127.0.0.1:11434/v1'), true);
    assert.equal(check('omniroute/openrouter/paid-model', 'http://127.0.0.1:20128/v1'), false);
    assert.equal(check('ollama-local/llama3.2:3b', 'http://127.0.0.1:20128/v1'), false);
    assert.equal(check('ollama-local/big:cloud', 'http://127.0.0.1:11434/v1'), false);
    assert.equal(check('ollama-local/big:120b-cloud', 'http://127.0.0.1:11434/v1'), false);
    assert.equal(check('ollama-local/llama3.2:3b', 'http://127.0.0.1.evil.example:11434/v1'), false);
    assert.equal(check('ollama-local/llama3.2:3b', 'http://127.0.0.1:11434/v1', { noPaidFallback: undefined }), false);
  });

  it('no credential reaches the child and the provider must be explicit', async () => {
    const { childEnv } = require('../scripts/iso/opencode-transport');
    const env = childEnv({ PATH: 'x', OPENROUTER_API_KEY: 'k', OMNIROUTE_API_KEY: 'k', GROQ_API_KEY: 'k', GOOGLE_API_KEY: 'k', GH_TOKEN: 'k', AWS_SECRET_ACCESS_KEY: 'k', HOME: 'h' }, 'C:/iso');
    assert.deepEqual(Object.keys(env).sort(), ['HOME', 'PATH', 'PONYTAIL_DEFAULT_MODE', 'USERPROFILE']);
    assert.equal(env.USERPROFILE, 'C:/iso');

    const noProvider = createFakeSpawn([]);
    const r = await realRunTrial({ env: 'A', taskFile: TASK, trial: 40, live: true, model: 'openrouter/nvidia/nemotron-3.5-super-vl:free', routeRegistry: FIXTURE_ROUTES, nowMs: FIXED_NOW, trustedSources: FIXTURE_TRUST, testMode: true, spawnImpl: noProvider, limits: LIMITS });
    assert.equal(r.code, 1);
    assert.match(String(readResult(r.outDir).killed), /no provider selected/i);
    assert.equal(noProvider.record.length, 0);

    const wrongProvider = createFakeSpawn([]);
    const w = await realRunTrial({ env: 'A', taskFile: TASK, trial: 41, live: true, provider: 'ollama-local', model: 'openrouter/nvidia/nemotron-3.5-super-vl:free', routeRegistry: FIXTURE_ROUTES, nowMs: FIXED_NOW, trustedSources: FIXTURE_TRUST, testMode: true, spawnImpl: wrongProvider, limits: LIMITS });
    assert.equal(w.code, 1);
    assert.match(String(readResult(w.outDir).killed), /does not belong to provider/i);
    assert.equal(wrongProvider.record.length, 0);
  });

  it('refuses without live approval and for unlisted models', async () => {
    assert.equal((await runTrial({ env: 'A', taskFile: TASK, trial: 11, live: false, spawnImpl: createFakeSpawn([]), limits: LIMITS })).code, 2);
    assert.equal((await runTrial({ env: 'A', taskFile: TASK, trial: 12, live: true, model: 'openrouter/unknown', spawnImpl: createFakeSpawn([]), limits: LIMITS })).code, 2);
  });
});
