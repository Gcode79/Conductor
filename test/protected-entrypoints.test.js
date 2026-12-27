'use strict';

// CLI restrictions are exercised locally with disposable synthetic paths.
// No operational controller directory, key, process, or provider is accessed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const controller = require('../scripts/controller-operational');
const launcher = require('../scripts/contained-agent-launch');
const ROOT = 'C:\\ProgramData\\Conductor\\controller';
const REQUEST = ROOT + '\\controller-request.json';
const DECISION = ROOT + '\\controller-decision.json';

test('controller CLI accepts only the fixed protected request and decision paths', () => {
  assert.equal(controller.parseArgs(['--request', REQUEST]).request, REQUEST);
  assert.equal(controller.parseArgs(['--request', REQUEST, '--out', DECISION]).out, DECISION);
  for (const args of [
    ['--request', 'other.json'], ['--request', REQUEST, '--out', 'other.json'],
    ['--request', REQUEST, '--controller-dir', ROOT + '\\nested'],
    ['--request', REQUEST, '--init-replay'], ['--request', REQUEST, '--allow-synthetic'],
    ['--request', REQUEST, '--request', REQUEST], ['--request'],
    ['--request', ROOT + '\\a\\..\\controller-request.json']
  ]) assert.throws(() => controller.parseArgs(args), { code: 'CONTROLLER_ARGUMENTS_REFUSED' });
});

test('launcher refuses any real launch before reading a request or policy', () => {
  let writes = 0;
  const result = launcher.evaluateLaunchArgs(['--request', 'nonexistent.json'], {
    loadPolicy() { throw Error('must not read policy'); },
    readRequest() { throw Error('must not read request'); },
    emit() { writes++; }
  });
  assert.equal(result.code, 'NATIVE_CONTAINMENT_LAUNCH_UNAVAILABLE');
  assert.equal(result.launched, false);
  assert.equal(writes, 0);
});

test('launcher cannot redirect output, policy directory, or supply ignored flags', () => {
  for (const args of [
    ['--request', 'x', '--dry-run', '--out', 'other'],
    ['--request', 'x', '--controller-dir', ROOT],
    ['--request', 'x', '--dry-run', '--allow-synthetic'],
    ['--request', 'x', '--request', 'y'], ['--request']
  ]) assert.throws(() => launcher.parseArgs(args), { code: 'LAUNCH_ARGUMENTS_REFUSED' });
});

test('a caller-declared token is only an unverified simulation even with a matching SID', () => {
  const policy = {
    controllerSid: 'S-1-5-80-1111',
    containment: { appContainerSid: 'S-1-15-2-1', capabilities: [] }
  };
  const request = { runId: 'run', instanceId: 'instance', observed: {
    appContainerSid: 'S-1-15-2-1', appContainerPresent: true, capabilities: [],
    agentSid: 'S-1-5-21-2', runId: 'run', instanceId: 'instance'
  } };
  const result = launcher.evaluateLaunchArgs(['--request', 'fixture.json', '--dry-run'], {
    loadPolicy: () => ({ ok: true, policy }),
    readRequest: () => request
  });
  assert.equal(result.ok, true);
  assert.equal(result.code, 'LAUNCH_DRY_RUN');
  assert.equal(result.launched, false);
  assert.equal(result.containmentVerified, false);
  assert.equal(result.observationSource, 'CALLER_FIXTURE');
});

test('decision publication is atomic, limited, and refuses a substituted file', () => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'protected-entrypoint-'));
  const target = path.join(dir, 'controller-decision.json');
  const payload = { schema: 'fixture', nonce: 'a' };
  if (process.permission) {
    // Node permission mode denies fsync. Verify refusal and cleanup rather
    // than silently weakening durable publication for the canonical suite.
    assert.throws(() => controller.publishDecision(target, payload), { code: 'CONTROLLER_DECISION_PUBLICATION_FAILED' });
    assert.deepEqual(fs.readdirSync(dir), []);
  } else {
    controller.publishDecision(target, payload);
    assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), payload);
    controller.publishDecision(target, { ...payload, nonce: 'b' });
    assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), { ...payload, nonce: 'b' });
    assert.deepEqual(fs.readdirSync(dir), ['controller-decision.json']);
    fs.unlinkSync(target);
  }
  fs.mkdirSync(target);
  assert.throws(() => controller.publishDecision(target, payload), { code: 'CONTROLLER_DECISION_PATH_UNTRUSTED' });
  assert.equal(fs.statSync(target).isDirectory(), true);
});

test('bounded protected read refuses oversize, directories and noncanonical paths', () => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'protected-read-'));
  const target = path.join(dir, 'request.json');
  fs.writeFileSync(target, '{"ok":true}');
  assert.equal(controller.readProtectedFile(target, 64).toString(), '{"ok":true}');
  assert.throws(() => controller.readProtectedFile(target, 3), { code: 'CONTROLLER_FILE_UNTRUSTED' });
  assert.throws(() => controller.readProtectedFile(dir, 64), { code: 'CONTROLLER_FILE_UNTRUSTED' });
  assert.throws(() => controller.readProtectedFile(dir + '/x/../request.json', 64), { code: 'CONTROLLER_FILE_UNTRUSTED' });
});
