'use strict';

// Windows operability conformance (Linux-runnable): the contained-launcher
// plan matrix (win32 direct fallback, force-contained override, Node floor),
// the --diagnose probe contract, Kilo binary discovery against a synthetic
// extension tree, and the Kilo child-environment allowlist. Platform logic
// is injected or filesystem-synthetic so these run on any host.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { containedLaunchPlan } = require('../scripts/run-contained');
const kiloTransport = require('../scripts/iso/kilo-transport');

describe('contained launcher plan (scripts/run-contained.js)', () => {
  it('POSIX targets launch contained', () => {
    for (const platform of ['linux', 'darwin']) {
      const plan = containedLaunchPlan({ platform, target: 'test', nodeMajor: 26 });
      assert.equal(plan.mode, 'contained', platform);
      assert.equal(plan.allowChildProcess, true);
    }
    assert.equal(containedLaunchPlan({ platform: 'linux', target: 'demo', nodeMajor: 26 }).allowChildProcess, false);
  });

  it('win32 defaults to the direct runner (contained child exits immediately on win32 Node 26)', () => {
    for (const target of ['test', 'demo', 'benchmark', 'containment', 'cli']) {
      const plan = containedLaunchPlan({ platform: 'win32', target, nodeMajor: 26 });
      assert.equal(plan.mode, 'direct', target);
      assert.equal(plan.reason, 'win32-containment-unavailable');
    }
  });

  it('CONDUCTOR_REQUIRE_CONTAINMENT forces contained mode on win32', () => {
    const plan = containedLaunchPlan({ platform: 'win32', target: 'test', requireContainment: true, nodeMajor: 26 });
    assert.equal(plan.mode, 'contained');
  });

  it('Node floor and unknown targets are errors, never silent fallbacks', () => {
    assert.equal(containedLaunchPlan({ platform: 'linux', target: 'test', nodeMajor: 22 }).mode, 'error');
    assert.equal(containedLaunchPlan({ platform: 'win32', target: 'test', nodeMajor: 22 }).mode, 'error');
    assert.equal(containedLaunchPlan({ platform: 'linux', target: 'bogus', nodeMajor: 26 }).mode, 'error');
    assert.equal(containedLaunchPlan({ platform: 'linux', target: null, nodeMajor: 26 }).mode, 'error');
  });

  it('--diagnose prints platform evidence and contained probes (exit 0)', { timeout: 60000 }, () => {
    const script = path.join(__dirname, '..', 'scripts', 'run-contained.js');
    const r = spawnSync(process.execPath, [script, '--diagnose'], { encoding: 'utf8', timeout: 30000 });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /platform=/);
    assert.match(r.stdout, /probe-startup: exit=0 .*contained-probe-ok/);
  });
});

describe('kilo binary discovery (scripts/iso/kilo-transport.js)', () => {
  let tmp;
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'tmp-kilo-disc-')); });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const plantExe = (...segments) => {
    const exe = path.join(tmp, ...segments, 'bin', 'kilo.exe');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.writeFileSync(exe, '');
    return exe;
  };

  it('discovers the newest extension build under USERPROFILE', () => {
    plantExe('.vscode', 'extensions', 'kilocode.kilo-code-1.2.3');
    const newest = plantExe('.vscode', 'extensions', 'kilocode.kilo-code-2.10.0');
    plantExe('.vscode', 'extensions', 'kilocode.kilo-code-2.9.0');
    const found = kiloTransport.discoverKilo({ base: { USERPROFILE: tmp } });
    assert.equal(found.ok, true, found.reason);
    assert.equal(found.path, newest);
    assert.equal(found.source, 'discovered');
    assert.equal(found.candidates.length, 3);
  });

  it('explicit path wins and missing explicit path fails closed', () => {
    const explicit = path.join(tmp, 'custom', 'kilo.exe');
    fs.mkdirSync(path.dirname(explicit), { recursive: true });
    fs.writeFileSync(explicit, '');
    const found = kiloTransport.discoverKilo({ explicit, base: { USERPROFILE: tmp } });
    assert.equal(found.ok, true);
    assert.equal(found.path, explicit);
    assert.equal(found.source, 'explicit');
    const missing = kiloTransport.discoverKilo({ explicit: path.join(tmp, 'nope.exe'), base: { USERPROFILE: tmp } });
    assert.equal(missing.ok, false);
    assert.match(missing.reason, /does not exist/);
  });

  it('no extension tree -> not found (never a PATH guess)', () => {
    const found = kiloTransport.discoverKilo({ base: { USERPROFILE: tmp } });
    assert.equal(found.ok, false);
    assert.match(found.reason, /not found/);
  });
});

describe('kilo child environment isolation', () => {
  it('keeps win32 essentials, drops everything else (secrets never forwarded)', () => {
    const env = kiloTransport.childEnv({
      PATH: 'p', Path: 'p2', PATHEXT: '.EXE', SystemRoot: 'C:\\Windows', ComSpec: 'C:\\Windows\\cmd.exe',
      USERPROFILE: 'C:\\Users\\op', APPDATA: 'C:\\Users\\op\\AppData\\Roaming',
      KILO_API_KEY: 'sk-1', GITHUB_TOKEN: 't', MY_SECRET: 's', EDITOR: 'vim', NODE_OPTIONS: '--x'
    });
    assert.equal(env.PATH, 'p');
    assert.equal(env.SystemRoot, 'C:\\Windows');
    assert.equal(env.ComSpec, 'C:\\Windows\\cmd.exe');
    assert.equal(env.KILO_API_KEY, undefined);
    assert.equal(env.GITHUB_TOKEN, undefined);
    assert.equal(env.MY_SECRET, undefined);
    assert.equal(env.EDITOR, undefined);
    assert.equal(env.NODE_OPTIONS, undefined);
    assert.deepEqual(kiloTransport.leakedSecrets(env), []);
  });

  it('envHome overrides the profile roots for the isolated child home', () => {
    const home = path.join(os.tmpdir(), 'kilo-home-x');
    const env = kiloTransport.childEnv({ USERPROFILE: 'C:\\Users\\op', HOME: '/home/op' }, home);
    assert.equal(env.USERPROFILE, home);
    assert.equal(env.HOME, home);
    assert.ok(env.APPDATA.startsWith(home));
    assert.ok(env.XDG_CONFIG_HOME.startsWith(home));
  });

  it('version gate: verified range enforced', () => {
    assert.equal(kiloTransport.versionCompatible([7, 11, 0]).ok, true);
    assert.equal(kiloTransport.versionCompatible([7, 10, 9]).ok, false);
    assert.equal(kiloTransport.versionCompatible([8, 0, 0]).ok, false);
    assert.deepEqual(kiloTransport.parseVersion('kilo 7.11.2 (build x)'), [7, 11, 2]);
    assert.equal(kiloTransport.parseVersion('no version here'), null);
  });
});
