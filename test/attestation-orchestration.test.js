'use strict';

// Offline controls for attestation orchestration policy (Kilo F-03).
//
// Every operating-system interface is injected: no scheduled task is registered,
// no process is stopped, no directory is created and no privilege is elevated.
// The fixtures are synthetic and live only in memory.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const orch = require(path.join(ROOT, 'src/harness/attestation-orchestration.js'));

const RUN_ID = '20261225T101500Z-7f3a91c4';
const AUTHORIZED = 'C:\\ProgramData\\Conductor\\attestation-evidence';
const TEMP = 'C:\\Users\\josho\\AppData\\Local\\Temp';

// ---------------------------------------------------------------- evidence

test('evidence destination: accepts a run-scoped path under the authorized root', () => {
  const r = orch.resolveEvidenceDestination({
    authorizedRoot: AUTHORIZED,
    runId: RUN_ID,
    tempRoot: TEMP
  });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'EVIDENCE_OK');
  assert.equal(r.path, path.win32.join(AUTHORIZED, RUN_ID));
});

test('evidence destination: refuses an absent authorized root', () => {
  const r = orch.resolveEvidenceDestination({
    authorizedRoot: null,
    runId: RUN_ID,
    tempRoot: TEMP
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EVIDENCE_ROOT_ABSENT');
});

test('evidence destination: refuses a relative authorized root', () => {
  const r = orch.resolveEvidenceDestination({
    authorizedRoot: 'evidence\\attestation',
    runId: RUN_ID,
    tempRoot: TEMP
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EVIDENCE_ROOT_NOT_ABSOLUTE');
});

test('evidence destination: refuses a root inside the temporary workspace', () => {
  const r = orch.resolveEvidenceDestination({
    authorizedRoot: path.win32.join(TEMP, 'ops-probe-evidence'),
    runId: RUN_ID,
    tempRoot: TEMP
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EVIDENCE_INSIDE_TEMP');
});

test('evidence destination: refuses a run id carrying traversal', () => {
  for (const runId of ['..\\escape', '../escape', 'a/../../b', 'a\\..\\..\\b']) {
    const r = orch.resolveEvidenceDestination({
      authorizedRoot: AUTHORIZED,
      runId,
      tempRoot: TEMP
    });
    assert.equal(r.ok, false, runId);
    assert.equal(r.code, 'EVIDENCE_RUN_ID_INVALID', runId);
  }
});

test('evidence destination: refuses a run id that is not a bounded token', () => {
  for (const runId of ['', '   ', 'run id with spaces', 'run:id', 'x'.repeat(129)]) {
    const r = orch.resolveEvidenceDestination({
      authorizedRoot: AUTHORIZED,
      runId,
      tempRoot: TEMP
    });
    assert.equal(r.ok, false, JSON.stringify(runId));
    assert.equal(r.code, 'EVIDENCE_RUN_ID_INVALID', JSON.stringify(runId));
  }
});

test('evidence destination: refuses a destination that escapes the root after join', () => {
  const r = orch.resolveEvidenceDestination({
    authorizedRoot: AUTHORIZED,
    runId: RUN_ID,
    tempRoot: TEMP,
    resolve: () => 'C:\\Windows\\System32'
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'EVIDENCE_PATH_TRAVERSAL');
});

// ---------------------------------------------------------------- cleanup

test('cleanup: success path stops, unregisters, removes the probe dir and retains evidence', () => {
  const plan = orch.planCleanup({
    taskRegistered: true,
    taskRunning: true,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID
  });
  assert.deepEqual(plan.steps.map((s) => s.action), [
    'STOP_TASK',
    'UNREGISTER_TASK',
    'KILL_PROCESS_TREE',
    'REMOVE_PROBE_DIR',
    'RETAIN_EVIDENCE'
  ]);
  assert.equal(plan.residue.length, 0);
  assert.equal(plan.clean, true);
});

test('cleanup: failure path performs the same ordered cleanup', () => {
  const plan = orch.planCleanup({
    taskRegistered: true,
    taskRunning: false,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID,
    outcome: 'FAILED'
  });
  assert.deepEqual(plan.steps.map((s) => s.action), [
    'STOP_TASK',
    'UNREGISTER_TASK',
    'KILL_PROCESS_TREE',
    'REMOVE_PROBE_DIR',
    'RETAIN_EVIDENCE'
  ]);
  assert.equal(plan.clean, true);
});

test('cleanup: timeout path still stops the task and kills the process tree', () => {
  const plan = orch.planCleanup({
    taskRegistered: true,
    taskRunning: true,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID,
    outcome: 'TIMEOUT'
  });
  const actions = plan.steps.map((s) => s.action);
  assert.ok(actions.includes('STOP_TASK'));
  assert.ok(actions.includes('KILL_PROCESS_TREE'));
  assert.equal(plan.clean, true);
});

test('cleanup: retained evidence is never reported as residue', () => {
  const plan = orch.planCleanup({
    taskRegistered: true,
    taskRunning: false,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID
  });
  assert.ok(!plan.residue.includes(AUTHORIZED + '\\' + RUN_ID));
  assert.equal(plan.retained, AUTHORIZED + '\\' + RUN_ID);
});

test('cleanup: an unregistered task is not reported as removed', () => {
  const plan = orch.planCleanup({
    taskRegistered: false,
    taskRunning: false,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID
  });
  const actions = plan.steps.map((s) => s.action);
  assert.ok(!actions.includes('UNREGISTER_TASK'));
  assert.equal(plan.clean, true);
});

test('cleanup: refuses to claim clean when the task is still running', () => {
  const plan = orch.planCleanup({
    taskRegistered: true,
    taskRunning: true,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID,
    stopFailed: true
  });
  assert.equal(plan.clean, false);
  assert.ok(plan.residue.includes('TASK_STILL_RUNNING'));
});

test('cleanup: refuses to claim clean when the probe dir survives', () => {
  const plan = orch.planCleanup({
    taskRegistered: true,
    taskRunning: false,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID,
    removeFailed: true
  });
  assert.equal(plan.clean, false);
  assert.ok(plan.residue.includes('PROBE_DIR_REMAINS'));
});

// ---------------------------------------------------------------- binding

const runbound = require(path.join(ROOT, 'scripts/iso/ops-probe-runbound-payload.js'));
const crypto = require('node:crypto');

const ARM_A = '11111111-2222-4333-8444-555555555555';
const ARM_B = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const NOW = Date.parse('2026-12-25T10:15:00.000Z');

function boundRequest(over = {}) {
  return runbound.buildRequest({
    sourceCommit: 'a'.repeat(40),
    successorDigest: 'b'.repeat(64),
    anchorDigest: 'c'.repeat(64),
    armA: ARM_A,
    armB: ARM_B,
    operator: 'operator',
    challenge: '7f3a91c4' + '0'.repeat(56),
    nowMs: NOW,
    ...over
  });
}

function binding(over = {}) {
  return {
    request: boundRequest(),
    runId: RUN_ID,
    payloadSha256: 'd'.repeat(64),
    sourceSha256: 'e'.repeat(64),
    evidenceSha256: 'f'.repeat(64),
    expected: {
      payloadSha256: 'd'.repeat(64),
      sourceSha256: 'e'.repeat(64),
      evidenceSha256: 'f'.repeat(64)
    },
    nowMs: NOW + 1000,
    ...over
  };
}

test('binding: accepts a request bound to one run, payload, source and evidence digest', () => {
  const r = orch.bindEvidence(binding());
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'BIND_OK');
  assert.equal(r.binding.runId, RUN_ID);
  assert.equal(r.binding.payloadSha256, 'd'.repeat(64));
});

test('binding: rejects a malformed request', () => {
  const r = orch.bindEvidence(binding({ request: null }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BIND_REQUEST_INVALID');
});

test('binding: rejects a run id that does not match the request run scope', () => {
  const r = orch.bindEvidence(binding({ runId: '20261225T101500Z-deadbeef' }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BIND_RUN_MISMATCH');
});

test('binding: rejects a payload digest mismatch', () => {
  const r = orch.bindEvidence(binding({ payloadSha256: '0'.repeat(64) }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BIND_PAYLOAD_MISMATCH');
});

test('binding: rejects a source digest mismatch', () => {
  const r = orch.bindEvidence(binding({ sourceSha256: '1'.repeat(64) }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BIND_SOURCE_MISMATCH');
});

test('binding: rejects an evidence digest mismatch', () => {
  const r = orch.bindEvidence(binding({ evidenceSha256: '2'.repeat(64) }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BIND_EVIDENCE_MISMATCH');
});

test('binding: rejects a replayed challenge already consumed', () => {
  const req = boundRequest();
  const first = orch.bindEvidence(binding({ request: req }));
  assert.equal(first.ok, true, first.code);
  const replay = orch.bindEvidence(binding({ request: req, consumed: [req.challenge] }));
  assert.equal(replay.ok, false);
  assert.equal(replay.code, 'BIND_REPLAY');
});

test('binding: rejects an expired request', () => {
  const r = orch.bindEvidence(binding({ nowMs: NOW + 400 * 1000 }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BIND_REQUEST_INVALID');
});

test('binding: rejects a non-hex digest rather than coercing it', () => {
  const r = orch.bindEvidence(binding({ payloadSha256: 'not-a-digest' }));
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BIND_PAYLOAD_MISMATCH');
});

// ---------------------------------------------------------------- timeout

test('timeout: accepts an independent Windows limit at or below the orchestrator deadline', () => {
  const r = orch.resolveTaskTimeout({
    orchestratorDeadlineSeconds: 240,
    taskExecutionLimitSeconds: 180,
    ceilingSeconds: 300
  });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'TIMEOUT_OK');
  assert.equal(r.task, 180);
  assert.equal(r.orchestrator, 240);
});

test('timeout: rejects an orchestrator deadline above the authorization ceiling', () => {
  const r = orch.resolveTaskTimeout({
    orchestratorDeadlineSeconds: 301,
    taskExecutionLimitSeconds: 180,
    ceilingSeconds: 300
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TIMEOUT_EXCEEDS_CEILING');
});

test('timeout: rejects a Windows limit above the authorization ceiling', () => {
  const r = orch.resolveTaskTimeout({
    orchestratorDeadlineSeconds: 240,
    taskExecutionLimitSeconds: 301,
    ceilingSeconds: 300
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TIMEOUT_EXCEEDS_CEILING');
});

test('timeout: rejects a Windows limit that outlives the orchestrator deadline', () => {
  const r = orch.resolveTaskTimeout({
    orchestratorDeadlineSeconds: 120,
    taskExecutionLimitSeconds: 180,
    ceilingSeconds: 300
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TIMEOUT_NOT_INDEPENDENT');
});

test('timeout: rejects a missing Windows limit', () => {
  const r = orch.resolveTaskTimeout({
    orchestratorDeadlineSeconds: 240,
    taskExecutionLimitSeconds: 0,
    ceilingSeconds: 300
  });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TIMEOUT_INVALID');
});

// ---------------------------------------------------------------- task name

test('task name: rejects a second-granularity name that can collide', () => {
  const r = orch.resolveTaskName({ runId: '20261225T101500Z', nonce: null });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TASK_NAME_COLLISION_RISK');
});

test('task name: accepts a run id carrying a nonce', () => {
  const r = orch.resolveTaskName({ runId: RUN_ID, nonce: '7f3a91c4' });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'TASK_NAME_OK');
  assert.ok(r.name.startsWith('ConductorOpsProbe-'));
  assert.ok(r.name.length <= 128);
});

test('task name: rejects a name longer than the platform limit', () => {
  const r = orch.resolveTaskName({ runId: RUN_ID, nonce: 'n'.repeat(200) });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TASK_NAME_INVALID');
});

// ---------------------------------------------------------------- registration

test('registration: rejects -Force overwrite of an existing task', () => {
  const r = orch.validateTaskRegistration({ force: true, existingTask: null });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TASK_FORCE_FORBIDDEN');
});

test('registration: rejects registration when the task name is taken', () => {
  const r = orch.validateTaskRegistration({ force: false, existingTask: { taskName: 'x' } });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'TASK_ALREADY_EXISTS');
});

test('registration: accepts a free task name without -Force', () => {
  const r = orch.validateTaskRegistration({ force: false, existingTask: null });
  assert.equal(r.ok, true, r.code);
  assert.equal(r.code, 'TASK_REGISTRATION_OK');
});

// ---------------------------------------------------------------- determinism

test('determinism: repeated evaluation of the same inputs yields identical output', () => {
  const once = JSON.stringify(orch.planCleanup({
    taskRegistered: true,
    taskRunning: true,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID
  }));
  const twice = JSON.stringify(orch.planCleanup({
    taskRegistered: true,
    taskRunning: true,
    probeDir: 'C:\\ProgramData\\Conductor-probe-x',
    evidenceDir: AUTHORIZED + '\\' + RUN_ID
  }));
  assert.equal(once, twice);
});
