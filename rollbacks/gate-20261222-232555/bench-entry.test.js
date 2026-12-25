'use strict';
// Exercises the REAL benchmark entry point (runTrial), launcher path and async
// transport with a deterministic subprocess fixture reproducing OpenCode's
// process and JSONL event interface. Offline: no inference, no network.
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runTrial } = require('../scripts/iso/conductor-benchmark');
const { createFakeSpawn, EVENTS } = require('./helpers/fake-opencode');

const TASK = path.join(__dirname, '..', 'fixtures', 'tasks', 'T4-implementation.md');
const LIMITS = { calls: 20, tokens: 100000, deadlineMs: 60000 };
const readResult = (outDir) => JSON.parse(fs.readFileSync(path.join(outDir, 'result.json'), 'utf8'));

describe('benchmark entry point (offline subprocess fixture)', () => {
  it('C: Conductor-controlled dispatch through the real entry point', async () => {
    const spawnImpl = createFakeSpawn([
      { events: EVENTS.successWithTests },
      { events: EVENTS.successWithTests },
      { events: EVENTS.reviewerAccept }
    ]);
    const r = await runTrial({ env: 'C', taskFile: TASK, trial: 1, live: true, spawnImpl, limits: LIMITS });
    assert.equal(r.code, 0);
    const result = readResult(r.outDir);
    assert.equal(result.outcome, 'accepted');
    assert.deepEqual(result.roles, ['Builder', 'Verifier', 'Reviewer'], 'role-specific execution');
    // Working directory is the isolated trial workspace for every dispatch.
    for (const rec of spawnImpl.record) assert.equal(rec.opts.cwd, path.join(r.outDir, 'workspace'));
    // Task content goes through PROMPT.md, never the shell argv.
    assert.ok(spawnImpl.record.every((rec) => !rec.argv.join(' ').includes('boundary fix')));
    // Equivalent raw evidence for C.
    for (let i = 1; i <= 3; i++) assert.ok(fs.existsSync(path.join(r.outDir, `dispatch-${i}.jsonl`)), `dispatch-${i}.jsonl`);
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
    // Tree termination is pid-scoped: only the trial's process is targeted.
    const tk = spawnImpl.record.find((rec) => rec.cmd === 'taskkill');
    assert.ok(tk, 'taskkill invoked on the deadline path');
    assert.deepEqual(tk.argv.slice(0, 2), ['/PID', '1001']);
    assert.ok(tk.argv.includes('/T'), 'descendant termination is requested');
    assert.ok(!tk.argv.includes('/IM'), 'never targets by image name (would hit unrelated processes)');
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

  it('refuses without live approval and for unlisted models', async () => {
    assert.equal((await runTrial({ env: 'A', taskFile: TASK, trial: 11, live: false, spawnImpl: createFakeSpawn([]), limits: LIMITS })).code, 2);
    assert.equal((await runTrial({ env: 'A', taskFile: TASK, trial: 12, live: true, model: 'openrouter/unknown', spawnImpl: createFakeSpawn([]), limits: LIMITS })).code, 2);
  });
});
