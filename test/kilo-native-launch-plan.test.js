'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { plan } = require('../scripts/qualification/kilo-native-launch-plan.js');

const get = phase => plan(['--plan', 'test-fixture', phase]);

test('native launch plan is non-executing and non-authoritative', () => {
  const p = get('baseline');
  assert.equal(p.code, 'NATIVE_LAUNCH_PLAN_ONLY');
  assert.equal(p.qualification, false);
  assert.equal(p.isolationVerified, false);
  assert.equal(p.operationalReady, false);
  assert.equal(p.baselineScope, 'CLEAN_KILO_NO_ECC');
});

test('phase configuration changes only the Conductor registration', () => {
  const plugins = phase => JSON.parse(get(phase).env.KILO_CONFIG_CONTENT).plugin;
  for (const phase of ['baseline', 'loaded', 'removed']) {
    const entries = plugins(phase);
    assert.equal(fileURLToPath(entries[0][0]), path.join(get(phase).repository, 'scripts', 'qualification', 'kilo-catalog-witness.mjs'));
    assert.deepEqual(entries[0][1], { fixtureId: 'test-fixture', phase });
    assert.equal(entries.length, phase === 'loaded' ? 2 : 1);
  }
  assert.equal(fileURLToPath(plugins('loaded')[1][0]), path.join(get('loaded').repository, 'plugins', 'kilo', 'conductor.js'));
  assert.deepEqual(plugins('loaded')[1][1], { mode: 'offline' });
});

test('all phase state is project-local with one workspace and distinct profiles', () => {
  const phases = ['baseline', 'loaded', 'removed'].map(get);
  assert.equal(new Set(phases.map(p => p.workspace)).size, 1);
  assert.equal(new Set(phases.map(p => p.profile)).size, 3);
  for (const p of phases) {
    const base = path.join(p.repository, 'evidence', 'reconciliation', 'kilo-native-test-fixture');
    for (const target of [p.workspace, p.profile, p.output, p.userData, p.extensions]) {
      assert.ok(target.startsWith(base + path.sep));
    }
    for (const key of ['HOME','USERPROFILE','APPDATA','LOCALAPPDATA','XDG_CONFIG_HOME','XDG_DATA_HOME','XDG_CACHE_HOME','XDG_STATE_HOME','TEMP','TMP','GIT_CONFIG_GLOBAL']) {
      assert.ok(p.env[key].startsWith(p.profile + path.sep));
    }
    assert.deepEqual(p.args, ['--new-window', '--user-data-dir', p.userData, '--extensions-dir', p.extensions, p.workspace]);
  }
});

test('plan does not copy ambient credentials or enable background package fetches', () => {
  const p = get('loaded');
  assert.equal(p.env.OPENROUTER_API_KEY, undefined);
  assert.equal(p.env.PATH, undefined);
  assert.equal(p.env.KILO_SERVER_PASSWORD, undefined);
  assert.equal(p.env.KILO_DISABLE_DEFAULT_PLUGINS, '1');
  assert.equal(p.env.KILO_DISABLE_MODELS_FETCH, '1');
  assert.equal(p.env.KILO_DISABLE_PROJECT_CONFIG, '1');
  assert.equal(p.env.CONDUCTOR_NATIVE_WITNESS, '1');
});

test('rejects path escapes, unsupported modes, phases, and extra arguments', () => {
  for (const args of [[], ['--launch','a','baseline'], ['--plan','../x','loaded'],
    ['--plan','a/b','baseline'], ['--plan','a','other'], ['--plan','a','removed','--launch'],
    ['--plan','a'.repeat(65),'baseline']]) {
    assert.throws(() => plan(args), /NATIVE_PLAN_ARGUMENTS_REFUSED/);
  }
});
