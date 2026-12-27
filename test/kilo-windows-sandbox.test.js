'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { sandboxPlan, guestIdentity, preflightResult, systemEnv, fixtureGitEnv, main } = require('../scripts/qualification/kilo-windows-sandbox.js');

const root = 'C:\\Users\\josho\\Conductor\\Beta-0.2A';
const p = sandboxPlan(root, 'native-01');

test('sandbox plan is offline, not an isolation attestation or launch', () => {
  assert.equal(p.code, 'SANDBOX_PLAN_ONLY');
  for (const key of ['qualification', 'isolationVerified', 'operationalReady']) assert.equal(p[key], false);
  for (const tag of ['Networking','VGpu','ClipboardRedirection','AudioInput','VideoInput','PrinterRedirection']) {
    assert.ok(p.configuration.includes('<' + tag + '>Disable</' + tag + '>'));
  }
  assert.ok(p.configuration.includes('<ProtectedClient>Enable</ProtectedClient>'));
  assert.doesNotMatch(p.configuration, /<LogonCommand>/);
});

test('sandbox plan maps only two disposable project-local folders', () => {
  assert.equal(p.base, root + '\\evidence\\reconciliation\\kilo-sandbox-native-01');
  assert.equal(p.candidate, p.base + '\\candidate');
  assert.equal(p.payload, p.base + '\\payload');
  assert.match(p.configuration, /<ReadOnly>true<\/ReadOnly>/);
  assert.match(p.configuration, /<ReadOnly>false<\/ReadOnly>/);
  assert.equal((p.configuration.match(/<MappedFolder>/g) || []).length, 2);
  assert.ok(p.configuration.includes('<HostFolder>' + p.payload + '</HostFolder>'));
  assert.ok(p.configuration.includes('<HostFolder>' + p.candidate + '</HostFolder>'));
  assert.doesNotMatch(p.configuration, /<HostFolder>C:\\Users\\josho<\/HostFolder>/);
});

test('sandbox plan rejects traversal, UNC, environment substitution, and invalid fixture IDs', () => {
  for (const project of ['C:\\', 'C:relative', 'C:\\repo\\..\\outside', '\\\\server\\repo',
    'C:\\Users\\%USERNAME%\\repo','C:\\repo:alternate','C:\\repo\\aux','C:\\repo.']) {
    assert.throws(() => sandboxPlan(project, 'a'), /SANDBOX_PLAN_PATH_REFUSED/);
  }
  for (const id of ['../bad', 'a\\b', '', 'A', 'a'.repeat(65)]) {
    assert.throws(() => sandboxPlan(root, id), /SANDBOX_PLAN_PATH_REFUSED/);
  }
  assert.ok(sandboxPlan('D:\\Work & Test', 'a').configuration.includes('Work &amp; Test'));
});

test('guest launcher refuses host, wrong account, runtime or source root', () => {
  const expected = ['win32', p.guestCandidate, 'WDAGUtilityAccount', p.guestPayload + '\\node\\node.exe'];
  assert.doesNotThrow(() => guestIdentity(...expected));
  for (const [i, alternate] of [[0,'linux'],[1,root],[2,'josho'],[3,'C:\\node.exe']]) {
    const args = [...expected]; args[i] = alternate;
    assert.throws(() => guestIdentity(...args), /SANDBOX_GUEST_IDENTITY_REFUSED/);
  }
});

test('guest preflight fails closed if adapter, default route or editor process is present', () => {
  const good = { activeAdapters: 0, defaultRoutes: 0, editorProcesses: 0 };
  assert.doesNotThrow(() => preflightResult(good));
  for (const key of Object.keys(good)) {
    assert.throws(() => preflightResult({ ...good, [key]: 1 }), /SANDBOX_PREFLIGHT_REFUSED/);
    assert.throws(() => preflightResult({ ...good, [key]: '0' }), /SANDBOX_PREFLIGHT_REFUSED/);
  }
  assert.throws(() => preflightResult(null), /SANDBOX_PREFLIGHT_REFUSED/);
});

test('guest environment excludes ambient provider credentials and user PATH', () => {
  const env = systemEnv({ SYSTEMROOT: 'C:\\Windows', PATH: 'C:\\Users\\josho', OPENROUTER_API_KEY: 'fake',
    KILO_CONFIG_CONTENT: 'real-config', USERPROFILE: 'C:\\Users\\josho' }, 'C:\\Windows',
    { USERPROFILE: 'C:\\ConductorQualification\\candidate\\home', KILO_CONFIG_CONTENT: 'fixture' });
  assert.equal(env.OPENROUTER_API_KEY, undefined);
  assert.doesNotMatch(env.PATH, /josho/);
  assert.equal(env.KILO_CONFIG_CONTENT, 'fixture');
  assert.equal(env.SystemRoot, 'C:\\Windows');
});

test('entry point only plans or explicitly asserted guest launches', async () => {
  assert.deepEqual(await main(['--plan', root, 'native-01']), p);
  await assert.rejects(main(['--guest-launch','native-01','baseline']), /SANDBOX_ARGUMENTS_REFUSED/);
  await assert.rejects(main(['--guest-launch','native-01','bad','--confirm-isolated']), /SANDBOX_ARGUMENTS_REFUSED/);
});

test('additive repair preserves payload mapping and creates a new candidate and configuration', () => {
  const rev = 'revision-0123456789ab';
  const next = sandboxPlan(root,'native-01',rev);
  assert.equal(next.payload,p.payload);
  assert.equal(next.candidate,p.base+'\\'+rev+'\\candidate');
  assert.equal(next.configurationPath,p.base+'\\'+rev+'\\qualification.wsb');
  assert.equal(next.configuration,p.configuration.replace(p.candidate,next.candidate));
  for (const invalid of ['../outside','revision-ABCDEF012345','revision-0','revision-0123456789abc']) {
    assert.throws(()=>sandboxPlan(root,'native-01',invalid),/SANDBOX_PLAN_PATH_REFUSED/);
  }
});

test('guest PATH prefers the UCRT64 native executables to legacy and wrappers', () => {
  const env = systemEnv({},'C:\\Windows');
  assert.ok(env.PATH.includes('git\\ucrt64\\bin'));
  assert.ok(env.PATH.indexOf('git\\ucrt64\\bin') < env.PATH.indexOf('git\\mingw64\\bin'));
  assert.ok(env.PATH.indexOf('git\\mingw64\\bin') < env.PATH.indexOf('git\\cmd'));
});


test('mapped Git ownership exception is process-local and limited to exact fixture workspace', () => {
  const ws = p.guestCandidate + '\\evidence\\reconciliation\\kilo-native-native-03\\workspace';
  const scoped = fixtureGitEnv('native-03',ws);
  assert.deepEqual(scoped,{
    GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'safe.directory',
    GIT_CONFIG_VALUE_0:ws.replace(/\\/g,'/')
  });
  const env = systemEnv({GIT_CONFIG_COUNT:'9',GIT_CONFIG_KEY_0:'safe.directory',
    GIT_CONFIG_VALUE_0:'*'},'C:\\Windows',{...scoped,GIT_CONFIG_NOSYSTEM:'1'});
  assert.equal(env.GIT_CONFIG_VALUE_0,ws.replace(/\\/g,'/'));
  assert.equal(env.GIT_CONFIG_COUNT,'1');
  for (const wrong of ['*',root,p.guestCandidate,ws+'\\*',ws+'\\..',ws+'\\other']) {
    assert.throws(()=>fixtureGitEnv('native-03',wrong),/SANDBOX_GIT_WORKSPACE_REFUSED/);
  }
  assert.throws(()=>fixtureGitEnv('native-02',ws),/SANDBOX_GIT_WORKSPACE_REFUSED/);
  assert.throws(()=>fixtureGitEnv('../native-03',ws),/SANDBOX_GIT_WORKSPACE_REFUSED/);
});
