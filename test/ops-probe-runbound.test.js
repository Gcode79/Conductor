'use strict';

// Offline controls for the run-bound attestation request. Nothing here reads the
// protected anchor, elevates, registers a task or executes a probe.

const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const runbound = require(path.join(ROOT, 'scripts/iso/ops-probe-runbound-payload.js'));

const ARM_A = '11111111-2222-4333-8444-555555555555';
const ARM_B = '66666666-7777-4888-8999-aaaaaaaaaaaa';

function request(over = {}) {
  return runbound.buildRequest({
    sourceCommit: 'a'.repeat(40),
    successorDigest: 'b'.repeat(64),
    anchorDigest: 'c'.repeat(64),
    armA: ARM_A,
    armB: ARM_B,
    operator: 'operator',
    challenge: crypto.randomBytes(32).toString('hex'),
    ...over
  });
}

test('run-bound request: a complete payload binds both arms and the reviewed state', () => {
  const payload = request();
  const v = runbound.validateRequest(payload);
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.code, 'REQUEST_BOUND');
  assert.strictEqual(payload.assignmentSha256, runbound.ASSIGNMENT_SHA256);
  assert.strictEqual(payload.acceptanceSuiteSha256, runbound.ACCEPTANCE_SUITE_SHA256);
});

test('run-bound request: one identity bound to both arms is refused', () => {
  assert.strictEqual(runbound.validateRequest(request({ armB: ARM_A })).code, 'REQUEST_ARM_REPLAY');
});

test('run-bound request: a missing or malformed arm identity is refused', () => {
  assert.strictEqual(runbound.validateRequest(request({ armA: 'not-a-uuid' })).code, 'REQUEST_ARMS');
  assert.strictEqual(runbound.validateRequest(request({ armB: '' })).code, 'REQUEST_ARMS');
});

test('run-bound request: the source commit and successor digest are strict', () => {
  assert.strictEqual(runbound.validateRequest(request({ sourceCommit: 'short' })).code, 'REQUEST_SOURCE');
  assert.strictEqual(runbound.validateRequest(request({ successorDigest: 'short' })).code, 'REQUEST_SUCCESSOR');
  assert.strictEqual(runbound.validateRequest(request({ anchorDigest: 'short' })).code, 'REQUEST_ANCHOR');
});

test('run-bound request: the assignment and suite bindings are not caller-selectable', () => {
  const payload = request();
  payload.assignmentSha256 = 'f'.repeat(64);
  assert.strictEqual(runbound.validateRequest(payload).code, 'REQUEST_ASSIGNMENT');
  const other = request();
  other.acceptanceSuiteSha256 = 'f'.repeat(64);
  assert.strictEqual(runbound.validateRequest(other).code, 'REQUEST_SUITE');
});

test('run-bound request: an expired or over-long deadline is refused', () => {
  const expired = request();
  expired.expiresAt = '2020-01-01T00:00:00.000Z';
  assert.strictEqual(runbound.validateRequest(expired).code, 'REQUEST_EXPIRED');
  assert.strictEqual(runbound.validateRequest(request({ deadlineSeconds: 301 })).code, 'REQUEST_DEADLINE');
  assert.strictEqual(runbound.validateRequest(request({ deadlineSeconds: 0 })).code, 'REQUEST_DEADLINE');
});

test('run-bound request: a malformed challenge is refused', () => {
  assert.strictEqual(runbound.validateRequest(request({ challenge: 'short' })).code, 'REQUEST_CHALLENGE');
});

test('run-bound request: the scope cannot be widened by a caller', () => {
  const payload = request();
  payload.scope = 'WRITE_PROTECTED_ANCHOR';
  assert.strictEqual(runbound.validateRequest(payload).code, 'REQUEST_SCOPE');
});
