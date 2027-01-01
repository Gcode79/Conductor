'use strict';

// resolve-opencode (2026-12-31 audit): the binary is located from PATH
// argv-style — never shell:true, never cwd-relative (a workspace-local
// opencode.cmd must not shadow the real binary on Windows).

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolveOpencodeBinary, opencodeCommand } = require('../scripts/iso/resolve-opencode');

function fakePathDirs(t, filesByDir) {
  const root = fs.mkdtempSync(path.join(__dirname, '..', '.tmp-resolve-oc-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dirs = [];
  for (const [name, files] of Object.entries(filesByDir)) {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of files) fs.writeFileSync(path.join(dir, f), '');
    dirs.push(dir);
  }
  return { root, dirs };
}

describe('resolve-opencode', () => {
  it('linux: finds extensionless binary on PATH (argv spawn, no shell)', (t) => {
    const { dirs } = fakePathDirs(t, { bin: ['opencode'] });
    const env = { PATH: dirs.join(path.delimiter) };
    const resolved = resolveOpencodeBinary({ env, platform: 'linux', cwd: '/somewhere/else' });
    assert.equal(resolved, path.join(dirs[0], 'opencode'));
    const cmd = opencodeCommand(['--standalone', 'run'], { env, platform: 'linux', cwd: '/somewhere/else' });
    assert.deepEqual(cmd, { command: resolved, args: ['--standalone', 'run'] });
  });

  it('win32: native .exe preferred; lone .cmd wraps via cmd.exe /d /s /c with absolute path', (t) => {
    const both = fakePathDirs(t, { bin: ['opencode.cmd', 'opencode.exe'] });
    const envBoth = { PATH: both.dirs.join(path.delimiter) };
    assert.equal(
      resolveOpencodeBinary({ env: envBoth, platform: 'win32', cwd: 'C:\\elsewhere' }),
      path.join(both.dirs[0], 'opencode.exe'),
    );
    const cmdOnly = fakePathDirs(t, { bin: ['opencode.cmd'] });
    const envCmd = { PATH: cmdOnly.dirs.join(path.delimiter) };
    const cmd = opencodeCommand(['--standalone', 'debug', 'config'], { env: envCmd, platform: 'win32', cwd: 'C:\\elsewhere' });
    assert.equal(cmd.command, 'cmd.exe');
    assert.deepEqual(cmd.args.slice(0, 3), ['/d', '/s', '/c']);
    assert.equal(cmd.args[3], path.join(cmdOnly.dirs[0], 'opencode.cmd'));
  });

  it('never resolves from the current working directory', (t) => {
    const { dirs } = fakePathDirs(t, { wayout: ['opencode.exe'], ws: ['opencode.exe'] });
    const env = { PATH: [dirs[1], dirs[0]].join(path.delimiter) };
    const resolved = resolveOpencodeBinary({ env, platform: 'win32', cwd: dirs[1] });
    assert.equal(resolved, path.join(dirs[0], 'opencode.exe'));
    assert.equal(resolveOpencodeBinary({ env: { PATH: dirs[1] }, platform: 'win32', cwd: dirs[1] }), 'opencode');
    assert.equal(resolveOpencodeBinary({ env: {}, platform: 'linux', cwd: '/x' }), 'opencode');
  });
});
