'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseMode, canonicalPreflight, frozenPaths, frozenChanges, sanitizedEnv,
  summarizeTap, requirePassingSummary, validateIndexFlags, BASELINE,
} = require('../scripts/ci/local-quality');

const digest = 'a'.repeat(64);
const manifest = Buffer.from(digest + '  src/runtime.js\r\n' +
  digest + '  baseline/path with spaces.json\n');
const summary = (tests, pass, fail, skipped, todo = 0, cancelled = 0) =>
  '# tests ' + tests + '\n# pass ' + pass + '\n# fail ' + fail +
  '\n# cancelled ' + cancelled + '\n# skipped ' + skipped + '\n# todo ' + todo + '\n';

test('CI modes are closed and canonical requires deliberate isolated-host invocation', () => {
  assert.equal(parseMode(['--plan']), 'plan');
  assert.equal(parseMode(['--diagnostic']), 'diagnostic');
  assert.equal(parseMode(['--canonical', '--confirm-isolated']), 'canonical');
  for (const args of [[], ['--canonical'], ['--diagnostic', '--allow-net'],
    ['--plan', '--canonical'], ['--canonical --confirm-isolated'], ['--workflow', 'hosted']]) {
    assert.throws(() => parseMode(args), { code: 'CI_ARGUMENTS_REFUSED' });
  }
});

test('canonical environment requires Windows and Node 26 or newer', () => {
  assert.throws(() => canonicalPreflight('linux', '26.15.1'), { code: 'CI_WINDOWS_REQUIRED' });
  assert.throws(() => canonicalPreflight('win32', '24.24.0'), { code: 'CI_NODE_VERSION_REQUIRED' });
  assert.doesNotThrow(() => canonicalPreflight('win32', '26.15.1'));
});

test('frozen inventory rejects malformed, duplicate and traversal entries', () => {
  assert.deepEqual([...frozenPaths(manifest)], ['src/runtime.js', 'baseline/path with spaces.json']);
  for (const value of ['', 'broken', digest + '  ../escape',
    digest + '  /absolute', digest + '  C:/drive',
    digest + '  src/runtime.js\n' + digest + '  src/runtime.js']) {
    assert.throws(() => frozenPaths(Buffer.from(value)), { code: 'CI_FROZEN_MANIFEST_INVALID' });
  }
});

test('pin gate protects frozen paths case-insensitively on Windows and manifest itself', () => {
  assert.deepEqual(frozenChanges(manifest, ['src/RUNTIME.js', 'docs/new.md'], true),
    ['src/RUNTIME.js']);
  assert.deepEqual(frozenChanges(manifest, ['docs/new.md'], true), []);
  assert.deepEqual(frozenChanges(manifest, ['baseline/freeze/r10-successor-immutable.sha256'], true),
    ['baseline/freeze/r10-successor-immutable.sha256']);
  assert.equal(BASELINE.length, 40);
});

test('CI subprocess environment does not inherit keys, overrides, or NODE_OPTIONS', () => {
  const env = sanitizedEnv({ PATH: '/usr/bin', HOME: '/home/test', NODE_OPTIONS: '--allow-net',
    OPENROUTER_API_KEY: 'synthetic', CONDUCTOR_TRUSTED_OS_BOUNDARY: '1',
    GIT_INDEX_FILE: 'other', CONDUCTOR_TEST_MODE: '0', USERPROFILE: 'C:/Test' }, '/repo');
  assert.equal(env.PATH, '/usr/bin');
  assert.equal(env.USERPROFILE, 'C:/Test');
  assert.equal(env.CONDUCTOR_TEST_MODE, '1');
  assert.equal(env.CONDUCTOR_SKILL_ROOTS, require('node:path').join('/repo', 'skills'));
  for (const key of ['NODE_OPTIONS', 'OPENROUTER_API_KEY', 'CONDUCTOR_TRUSTED_OS_BOUNDARY', 'GIT_INDEX_FILE']) {
    assert.equal(env[key], undefined);
  }
});

test('canonical refuses suppressed index entries', () => {
  assert.doesNotThrow(() => validateIndexFlags('H src/a.js\0H src/b.js\0'));
  for (const value of ['h src/a.js\0', 'S src/a.js\0', 's src/a.js\0']) {
    assert.throws(() => validateIndexFlags(value), { code: 'CI_INDEX_MASKED' });
  }
});

test('test counts must be complete, nonzero and arithmetically consistent', () => {
  assert.deepEqual(summarizeTap(summary(168, 168, 0, 0)),
    { tests: 168, pass: 168, fail: 0, cancelled: 0, skipped: 0, todo: 0 });
  for (const output of ['not a test run', summary(0, 0, 0, 0), summary(10, 9, 0, 0)]) {
    assert.throws(() => summarizeTap(output), { code: 'CI_TEST_SUMMARY_INVALID' });
  }
});

test('failed, cancelled, incomplete, unexpectedly skipped and truncated runs refuse', () => {
  for (const output of [summary(168, 167, 1, 0), summary(168, 167, 0, 0, 1),
    summary(168, 167, 0, 0, 0, 1), summary(168, 167, 0, 1), summary(1, 1, 0, 0)]) {
    assert.throws(() => requirePassingSummary(output, 'diagnostic'), { code: 'CI_TEST_GATE_FAILED' });
  }
  assert.doesNotThrow(() => requirePassingSummary(summary(168, 168, 0, 0), 'diagnostic'));
  const skip = 'ok 23 - shim: stamps the trusted run id and refuses a caller-supplied mismatch # SKIP suite runs under --permission without --allow-net\n';
  assert.doesNotThrow(() => requirePassingSummary(skip + summary(1543, 1542, 0, 1), 'canonical'));
  assert.throws(() => requirePassingSummary('ok 23 - unexpected # SKIP other\n' +
    summary(1543, 1542, 0, 1), 'canonical'), { code: 'CI_TEST_GATE_FAILED' });
});
