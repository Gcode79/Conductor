'use strict';

// Benchmark broker deadline-clock tests (C-010 allows=0 diagnosis).
//
// The broker deadline bounds the inference burst from the FIRST request
// arrival, not from broker spawn: guest cold-start latency (sandbox boot
// tail, synchronous `kilo models`, kilo launch) consumed the whole
// spawn-clocked 120 s before any request could arrive on both live arms.
// A spawn integration test proves a request arriving after DEADLINE_MS
// of idle time is refused for its own defect (RUN_ID_MISMATCH), not for
// deadline — the spawn-clocked broker refused DEADLINE_EXCEEDED first.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { createBrokerClock } = require('../scripts/iso/benchmark-broker-lib');

const ROOT = path.join(__dirname, '..');
const TMP = path.join(__dirname, 'fixtures', `tmp-benchmark-broker-${process.pid}`);
const BROKER_SCRIPT = path.join(ROOT, 'scripts/iso/benchmark-broker.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForFile(file, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return true;
    await sleep(50);
  }
  return fs.existsSync(file);
}

describe('benchmark broker deadline clock', () => {
  it('runners load the leaf lib, never the broker script (shim load-order trap)', () => {
    // benchmark-broker.js transitively loads benchmark-shim.js, whose
    // contract caches its assignment task at load time. A runner that
    // requires the broker at top level poisons its own E0.5 preflight
    // (observed live in C-010 attempt 3). Runners must require the leaf.
    for (const f of ['scripts/iso/session-a-run.js', 'scripts/iso/benchmark-sandbox-run.js']) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.ok(src.includes("require(path.join(ROOT, 'scripts/iso/benchmark-broker-lib.js'))"), `${f} must require the leaf lib`);
      assert.ok(!src.includes("require(path.join(ROOT, 'scripts/iso/benchmark-broker.js'))"), `${f} must not require the broker script`);
    }
  });

  beforeEach(() => fs.rmSync(TMP, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(TMP, { recursive: true, force: true }));

  it('deadline runs from first request; startup cap bounds idle wait', () => {
    const clock = createBrokerClock({ startupCapMs: 600000, deadlineMs: 120000 });
    const t0 = 1000000;
    // Idle guest cold start: not expired until the startup cap.
    assert.equal(clock.expired(t0 + 119000, t0), false);
    assert.equal(clock.expired(t0 + 599000, t0), false);
    assert.equal(clock.expired(t0 + 601000, t0), true);
    assert.equal(clock.remainingMs(t0 + 300000), 120000);
    // First request at +300 s starts the 120 s inference window.
    clock.observeRequest(t0 + 300000, 1);
    assert.equal(clock.firstRequestAt(), t0 + 300000);
    assert.equal(clock.expired(t0 + 419000, t0), false);
    assert.equal(clock.expired(t0 + 421000, t0), true);
    assert.equal(clock.remainingMs(t0 + 360000), 60000);
    assert.equal(clock.remainingMs(t0 + 999000), 0);
    // No observation without a drained request.
    const fresh = createBrokerClock({ startupCapMs: 600000, deadlineMs: 120000 });
    fresh.observeRequest(t0, 0);
    assert.equal(fresh.firstRequestAt(), null);
  });

  it('spawned broker does not deadline-refuse a late first request', async () => {
    const brokerDir = path.join(TMP, 'broker');
    fs.mkdirSync(path.join(brokerDir, 'in'), { recursive: true });
    const runId = '11111111-2222-4333-8444-555555555555';
    const readyFile = path.join(TMP, 'broker-ready.txt');
    const proc = spawn(process.execPath, [BROKER_SCRIPT], {
      cwd: ROOT,
      env: {
        ...process.env,
        CONDUCTOR_BROKER_DIR: brokerDir,
        CONDUCTOR_RUN_ID: runId,
        CONDUCTOR_DEADLINE_MS: '500',
        CONDUCTOR_BROKER_STARTUP_CAP_MS: '8000',
        CONDUCTOR_MAX_CALLS_PER_RUN: '5',
        CONDUCTOR_BROKER_READY: readyFile
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    proc.stdout.on('data', () => {});
    let brokerStderr = '';
    proc.stderr.on('data', (d) => { brokerStderr += d; });
    try {
      assert.equal(await waitForFile(readyFile), true, 'broker ready file');
      await sleep(900); // idle past the 500 ms spawn-clocked deadline
      const reqPath = path.join(brokerDir, 'in', 'req1.json');
      const reqTmp = path.join(brokerDir, 'in', '.req1.tmp');
      fs.writeFileSync(reqTmp, JSON.stringify({
        runId: '99999999-2222-4333-8444-555555555555',
        model: 'kilo/nvidia/nemotron-3.5-super-vl:free',
        purpose: 'primary',
        messages: []
      }), 'utf8');
      fs.renameSync(reqTmp, reqPath); // atomic publish: broker never drains a partial file
      const outPath = path.join(brokerDir, 'out', 'req1.json');
      assert.equal(await waitForFile(outPath), true, `broker reply written (stderr: ${brokerStderr.slice(0, 300)})`);
      const reply = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      // Refused for THIS request's defect — proof the deadline clock had
      // not expired during idle startup (old behavior: DEADLINE_EXCEEDED).
      assert.equal(reply.code, 'RUN_ID_MISMATCH', `broker detail=${reply.detail} stderr=${brokerStderr.slice(0, 300)}`);
      assert.equal(reply.ok, false);
    } finally {
      try { proc.kill('SIGKILL'); } catch { /* already gone */ }
    }
  });

  it('spawned broker audit records the transport detail on provider failure', async () => {
    // C-010 attempt 4: Arm A's audit line carried code PROVIDER_FAILED with
    // no detail, so the provider rejection reason was not diagnosable from
    // the quoted record (the detail existed only in the broker out-body).
    // The audit line must carry the already-redacted, sliced detail.
    const brokerDir = path.join(TMP, 'broker');
    fs.mkdirSync(path.join(brokerDir, 'in'), { recursive: true });
    const runId = '11111111-2222-4333-8444-555555555555';
    const readyFile = path.join(TMP, 'broker-ready.txt');
    const fixturePath = path.join(TMP, 'provider-400-fixture.js');
    fs.writeFileSync(fixturePath, `'use strict';
function requestFn(options, onResponse) {
  const req = {
    on() { return req; },
    setTimeout() { return req; },
    destroy() {},
    write() { return true; },
    end() {
      const payload = JSON.stringify({ error: { message: 'tool_choice unsupported (fixture)' } });
      const res = {
        statusCode: 400,
        on(event, cb) {
          if (event === 'data') cb(Buffer.from(payload));
          if (event === 'end') cb();
          return res;
        }
      };
      setTimeout(() => onResponse(res), 0);
      return req;
    }
  };
  return req;
}
module.exports = { requestFn };
`, 'utf8');
    const assignmentPath = path.join(ROOT, 'sandbox/fixtures/benchmark-assignment.json');
    const task = JSON.parse(fs.readFileSync(assignmentPath, 'utf8')).task;
    const proc = spawn(process.execPath, [BROKER_SCRIPT], {
      cwd: ROOT,
      env: {
        ...process.env,
        CONDUCTOR_BROKER_DIR: brokerDir,
        CONDUCTOR_RUN_ID: runId,
        CONDUCTOR_DEADLINE_MS: '8000',
        CONDUCTOR_BROKER_STARTUP_CAP_MS: '8000',
        CONDUCTOR_MAX_CALLS_PER_RUN: '5',
        CONDUCTOR_BROKER_READY: readyFile,
        CONDUCTOR_TRANSPORT_FIXTURE: fixturePath,
        CONDUCTOR_BENCHMARK_ASSIGNMENT: assignmentPath
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    proc.stdout.on('data', () => {});
    let brokerStderr = '';
    proc.stderr.on('data', (d) => { brokerStderr += d; });
    try {
      assert.equal(await waitForFile(readyFile), true, 'broker ready file');
      const reqPath = path.join(brokerDir, 'in', 'req1.json');
      const reqTmp = path.join(brokerDir, 'in', '.req1.tmp');
      fs.writeFileSync(reqTmp, JSON.stringify({
        runId,
        model: 'kilo/nvidia/nemotron-3.5-super-vl:free',
        purpose: 'primary',
        messages: [{ role: 'user', content: task }]
      }), 'utf8');
      fs.renameSync(reqTmp, reqPath); // atomic publish: broker never drains a partial file
      const outPath = path.join(brokerDir, 'out', 'req1.json');
      assert.equal(await waitForFile(outPath), true, `broker reply written (stderr: ${brokerStderr.slice(0, 300)})`);
      const reply = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      assert.equal(reply.code, 'PROVIDER_FAILED', `broker detail=${reply.detail}`);
      const auditPath = path.join(brokerDir, 'broker-audit.jsonl');
      const deadline = Date.now() + 5000;
      let entry = null;
      while (Date.now() < deadline && !entry) {
        if (fs.existsSync(auditPath)) {
          entry = fs.readFileSync(auditPath, 'utf8').split('\n').filter(Boolean)
            .map((l) => JSON.parse(l)).find((e) => e.id === 'req1') || null;
        }
        if (!entry) await sleep(50);
      }
      assert.ok(entry, 'audit line for req1 written');
      assert.equal(entry.decision, 'FAIL');
      assert.equal(entry.code, 'PROVIDER_FAILED');
      assert.match(String(entry.detail), /provider status 400/);
    } finally {
      try { proc.kill('SIGKILL'); } catch { /* already gone */ }
    }
  });

  it('host done-waits outlast the guest window; entries drain kilo streams async (C-010 A20)', () => {
    // C-010 attempts 2-4: Arm B's guest entry was torn down mid-kilo-run —
    // result log ends at the kilo-run header, no B6 line, no kilo stream
    // files. Root cause: benchmark-sandbox-run waited only 180s for
    // benchmark-done.txt while the guest needs kilo models + the 150s
    // kilo window + entry tail after sandbox-ready (Arm A observed
    // ready-to-first-request alone at ~269s). Session A's done wait was
    // 400x500ms nominal — also shorter than the guest worst case.
    const benchRun = fs.readFileSync(path.join(ROOT, 'scripts/iso/benchmark-sandbox-run.js'), 'utf8');
    assert.ok(benchRun.includes('Date.now() + 840000'), 'benchmark runner done wait must be 840s');
    assert.ok(!benchRun.includes('doneDeadline = Date.now() + 180000'), 'benchmark runner must not regress to the 180s done wait');
    assert.ok(benchRun.includes('CONDUCTOR_BROKER_STARTUP_CAP_MS'), 'benchmark runner must raise the broker startup cap for live runs');
    const sessRun = fs.readFileSync(path.join(ROOT, 'scripts/iso/session-a-run.js'), 'utf8');
    assert.ok(sessRun.includes('waitFor(donePath, 1680)'), 'session-a runner done wait must be 1680x500ms nominal');
    assert.ok(sessRun.includes('CONDUCTOR_BROKER_STARTUP_CAP_MS'), 'session-a runner must raise the broker startup cap for live runs');
    // Guest entries: streams drained async from launch with a bounded
    // wait after exit/kill, so B6/A6 and the stream files are always
    // written even when kilo hangs and is killed.
    for (const f of ['sandbox/fixtures/benchmark-entry.ps1', 'sandbox/session-a/fixtures/session-a-entry.ps1']) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.ok(src.includes('ReadToEndAsync()'), `${f} must drain kilo streams async`);
      assert.ok(!src.includes('$kp.StandardOutput.ReadToEnd()'), `${f} must not block on ReadToEnd after WaitForExit`);
    }
  });

  it('runners fail fast when the sandbox never became ready (C-010 A22)', () => {
    // Attempt 6 Arm A: the sandbox never became ready (host launch
    // failure, no guest files at all) yet the runner polled the done
    // file for its full window (~35 min) before recording the foregone
    // fail. No guest => no done file possible => skip the poll.
    const sessRun = fs.readFileSync(path.join(ROOT, 'scripts/iso/session-a-run.js'), 'utf8');
    assert.ok(sessRun.includes('sandboxReady ? waitFor(donePath, 1680) : false'), 'session-a must skip the done wait when sandbox never ready');
    const benchRun = fs.readFileSync(path.join(ROOT, 'scripts/iso/benchmark-sandbox-run.js'), 'utf8');
    assert.ok(benchRun.includes('while (sandboxReady && Date.now() < doneDeadline)'), 'benchmark runner must skip the done wait when sandbox never ready');
  });
});
