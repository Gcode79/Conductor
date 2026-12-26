'use strict';
// Extended dependency resolution (2026-12-25). The static tracer only followed
// literal require/path.join references, so fixtures reached through environment
// variables and Windows Sandbox mapped folders were invisible. These controls pin
// the allowlisted environment resolution, the safe .wsb parser and the guest-to-
// host translation. Every fixture is synthetic and lives under the gitignored
// sandbox/generated tree; no Sandbox is launched and no host environment is read.
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const closure = require('../scripts/ci/dependency-closure');

const TMP_ROOT = path.join(__dirname, '..', 'sandbox', 'generated');
let TMP;
before(() => {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  TMP = fs.mkdtempSync(path.join(TMP_ROOT, 'test-extres-'));
});
after(() => { fs.rmSync(TMP, { recursive: true, force: true }); });

function tree(files) {
  const dir = fs.mkdtempSync(path.join(TMP, 'tree-'));
  for (const [rel, body] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, body);
  }
  return dir;
}

const WSB = (body) => `<Configuration>\n${body}\n</Configuration>`;

describe('extended resolution - environment references', () => {
  const resolve = (over) => closure.resolveEnvironmentReference({
    root: TMP,
    env: {},
    allowlist: [],
    ...over
  });

  it('1. resolves a known allowlisted fixture reference', () => {
    const r = resolve({
      expression: 'process.env.CONDUCTOR_FIXTURE_DIR',
      env: { CONDUCTOR_FIXTURE_DIR: 'sandbox/fixtures' },
      allowlist: ['CONDUCTOR_FIXTURE_DIR']
    });
    assert.equal(r.status, 'RESOLVED');
    assert.equal(r.method, 'env-allowlisted');
    assert.equal(r.resolvedPath, 'sandbox/fixtures');
  });

  it('1b. resolves an env value joined with a repository-relative suffix', () => {
    const r = resolve({
      expression: "path.join(process.env.CONDUCTOR_FIXTURE_DIR, 'entry.ps1')",
      env: { CONDUCTOR_FIXTURE_DIR: 'sandbox/fixtures' },
      allowlist: ['CONDUCTOR_FIXTURE_DIR']
    });
    assert.equal(r.status, 'RESOLVED');
    assert.equal(r.resolvedPath, 'sandbox/fixtures/entry.ps1');
  });

  it('2. classifies a missing variable as unresolved, not resolved', () => {
    const r = resolve({ expression: 'process.env.CONDUCTOR_ABSENT', allowlist: ['CONDUCTOR_ABSENT'] });
    assert.equal(r.status, 'UNRESOLVED');
    assert.equal(r.reason, 'ENV_MISSING');
  });

  it('2b. classifies an empty variable as unresolved', () => {
    const r = resolve({
      expression: 'process.env.CONDUCTOR_EMPTY',
      env: { CONDUCTOR_EMPTY: '' },
      allowlist: ['CONDUCTOR_EMPTY']
    });
    assert.equal(r.status, 'UNRESOLVED');
    assert.equal(r.reason, 'ENV_EMPTY');
  });

  it('3. classifies an unsupported expansion as unsupported', () => {
    for (const expression of ['process.env[`DYNAMIC_${x}`]', 'process.env[key]', '${UNCLOSED']) {
      const r = resolve({ expression, allowlist: ['DYNAMIC_'] });
      assert.equal(r.status, 'UNSUPPORTED', expression);
    }
  });

  it('4. refuses an environment value that traverses out of the checkout', () => {
    const r = resolve({
      expression: 'process.env.CONDUCTOR_ESCAPE',
      env: { CONDUCTOR_ESCAPE: '../../outside' },
      allowlist: ['CONDUCTOR_ESCAPE']
    });
    assert.equal(r.status, 'UNRESOLVED');
    assert.equal(r.reason, 'ENV_PATH_ESCAPES_ROOT');
  });

  it('5. refuses a sensitive variable without reading its value', () => {
    const r = resolve({
      expression: 'process.env.CONDUCTOR_API_KEY',
      env: { CONDUCTOR_API_KEY: 'sk-live-should-never-be-read' },
      allowlist: ['CONDUCTOR_API_KEY']
    });
    assert.equal(r.status, 'SENSITIVE');
    assert.equal(r.resolvedPath, null);
    assert.equal(JSON.stringify(r).includes('sk-live'), false);
  });

  it('5b. refuses a variable that is not on the allowlist', () => {
    const r = resolve({
      expression: 'process.env.USERPROFILE',
      env: { USERPROFILE: 'C:/Users/someone' },
      allowlist: ['CONDUCTOR_FIXTURE_DIR']
    });
    assert.equal(r.status, 'EXTERNAL');
    assert.equal(r.reason, 'ENV_NOT_ALLOWLISTED');
  });

  it('5c. never enumerates the host environment', () => {
    // A proxy that fails the test if any key is enumerated or read.
    let touched = 0;
    const env = new Proxy({}, {
      ownKeys() { touched += 1; return []; },
      get() { touched += 1; return undefined; },
      has() { touched += 1; return false; }
    });
    const r = resolve({ expression: 'process.env.CONDUCTOR_FIXTURE_DIR', env, allowlist: ['CONDUCTOR_FIXTURE_DIR'] });
    assert.equal(r.status, 'UNRESOLVED');
    assert.equal(touched, 1, 'only the allowlisted name may be read');
  });

  it('6. normalises Windows and POSIX separators identically', () => {
    const win = resolve({
      expression: 'process.env.CONDUCTOR_FIXTURE_DIR',
      env: { CONDUCTOR_FIXTURE_DIR: 'sandbox\\fixtures' },
      allowlist: ['CONDUCTOR_FIXTURE_DIR']
    });
    const posix = resolve({
      expression: 'process.env.CONDUCTOR_FIXTURE_DIR',
      env: { CONDUCTOR_FIXTURE_DIR: 'sandbox/fixtures' },
      allowlist: ['CONDUCTOR_FIXTURE_DIR']
    });
    assert.equal(win.resolvedPath, posix.resolvedPath);
  });

  it('7. treats a case-only difference as a different path', () => {
    const r = resolve({
      expression: 'process.env.CONDUCTOR_FIXTURE_DIR',
      env: { CONDUCTOR_FIXTURE_DIR: 'Sandbox/Fixtures' },
      allowlist: ['CONDUCTOR_FIXTURE_DIR']
    });
    assert.equal(r.status, 'RESOLVED');
    assert.notEqual(r.resolvedPath, 'sandbox/fixtures');
  });

  it('supports PowerShell and cmd variable syntax', () => {
    const ps = resolve({ expression: '$env:CONDUCTOR_FIXTURE_DIR', env: { CONDUCTOR_FIXTURE_DIR: 'sandbox/fixtures' }, allowlist: ['CONDUCTOR_FIXTURE_DIR'] });
    const cmd = resolve({ expression: '%CONDUCTOR_FIXTURE_DIR%', env: { CONDUCTOR_FIXTURE_DIR: 'sandbox/fixtures' }, allowlist: ['CONDUCTOR_FIXTURE_DIR'] });
    const sh = resolve({ expression: '${CONDUCTOR_FIXTURE_DIR}', env: { CONDUCTOR_FIXTURE_DIR: 'sandbox/fixtures' }, allowlist: ['CONDUCTOR_FIXTURE_DIR'] });
    for (const r of [ps, cmd, sh]) {
      assert.equal(r.status, 'RESOLVED');
      assert.equal(r.resolvedPath, 'sandbox/fixtures');
    }
  });
});

describe('extended resolution - wsb parsing', () => {
  it('8. resolves mapped folders with host and guest paths', () => {
    const r = closure.parseWsb({
      text: WSB(`
  <MappedFolders>
    <MappedFolder>
      <HostFolder>C:\\repo\\sandbox\\fixtures</HostFolder>
      <SandboxFolder>C:\\Conductor\\fixtures</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
  </MappedFolders>`)
    });
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.equal(r.mappings.length, 1);
    assert.equal(r.mappings[0].hostFolder, 'C:\\repo\\sandbox\\fixtures');
    assert.equal(r.mappings[0].sandboxFolder, 'C:\\Conductor\\fixtures');
    assert.equal(r.mappings[0].readOnly, true);
  });

  it('9. translates a guest path to its host path', () => {
    const parsed = closure.parseWsb({
      text: WSB(`
  <MappedFolders>
    <MappedFolder>
      <HostFolder>C:\\repo\\sandbox\\fixtures</HostFolder>
      <SandboxFolder>C:\\Conductor\\fixtures</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
  </MappedFolders>`)
    });
    const t = closure.translateGuestPath({ guestPath: 'C:\\Conductor\\fixtures\\entry.ps1', mappings: parsed.mappings });
    assert.equal(t.ok, true);
    assert.equal(t.hostPath, 'C:\\repo\\sandbox\\fixtures\\entry.ps1');
    assert.equal(t.readOnly, true);
  });

  it('9b. refuses a guest path with no mapping', () => {
    const t = closure.translateGuestPath({ guestPath: 'C:\\Elsewhere\\x.ps1', mappings: [] });
    assert.equal(t.ok, false);
    assert.equal(t.reason, 'NO_MAPPING');
  });

  it('10. reports conflicting mappings for the same guest folder', () => {
    const r = closure.parseWsb({
      text: WSB(`
  <MappedFolders>
    <MappedFolder><HostFolder>C:\\a</HostFolder><SandboxFolder>C:\\Conductor\\x</SandboxFolder></MappedFolder>
    <MappedFolder><HostFolder>C:\\b</HostFolder><SandboxFolder>C:\\Conductor\\x</SandboxFolder></MappedFolder>
  </MappedFolders>`)
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /AMBIGUOUS_MAPPING/.test(e)));
  });

  it('11. discovers a script referenced by the logon command', () => {
    const r = closure.parseWsb({
      text: WSB(`
  <MappedFolders>
    <MappedFolder><HostFolder>C:\\repo\\sandbox\\fixtures</HostFolder><SandboxFolder>C:\\Conductor\\fixtures</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand><Command>powershell.exe -NoProfile -File C:\\Conductor\\fixtures\\entry.ps1</Command></LogonCommand>`)
    });
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.deepEqual(r.commands.map((c) => c.guestPath), ['C:\\Conductor\\fixtures\\entry.ps1']);
    assert.equal(r.commands[0].hostPath, 'C:\\repo\\sandbox\\fixtures\\entry.ps1');
  });

  it('12. rejects malformed XML', () => {
    for (const text of ['<Configuration><MappedFolders>', 'not xml at all', '<Configuration></Other>']) {
      const r = closure.parseWsb({ text });
      assert.equal(r.ok, false, text);
      assert.ok(r.errors.some((e) => /MALFORMED_XML/.test(e)), text);
    }
  });

  it('13. rejects a document type declaration and entity declarations', () => {
    const xxe = `<?xml version="1.0"?><!DOCTYPE c [<!ENTITY x SYSTEM "file:///C:/Windows/win.ini">]><Configuration><LogonCommand><Command>&x;</Command></LogonCommand></Configuration>`;
    const r = closure.parseWsb({ text: xxe });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /EXTERNAL_ENTITY/.test(e)));
    assert.equal(JSON.stringify(r).includes('win.ini'), false);
  });

  it('13b. rejects an undefined entity reference', () => {
    const r = closure.parseWsb({ text: WSB('<LogonCommand><Command>&evil;</Command></LogonCommand>') });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /UNDEFINED_ENTITY/.test(e)));
  });

  it('13c. accepts the five predefined entities', () => {
    const r = closure.parseWsb({ text: WSB('<LogonCommand><Command>a &amp; b &lt; c</Command></LogonCommand>') });
    assert.equal(r.ok, true, r.errors.join('; '));
  });

  it('refuses a mapped folder that traverses out of its host root', () => {
    const r = closure.parseWsb({
      text: WSB('<MappedFolders><MappedFolder><HostFolder>C:\\repo\\..\\..\\Windows</HostFolder><SandboxFolder>C:\\Conductor\\x</SandboxFolder></MappedFolder></MappedFolders>')
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /PATH_TRAVERSAL/.test(e)));
  });

  it('refuses a trailing-space traversal segment', () => {
    const r = closure.parseWsb({
      text: WSB('<MappedFolders><MappedFolder><HostFolder>C:\\repo\\.. \\Windows</HostFolder><SandboxFolder>C:\\Conductor\\x</SandboxFolder></MappedFolder></MappedFolders>')
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /PATH_TRAVERSAL/.test(e)));
  });

  it('refuses a drive-relative host folder', () => {
    const r = closure.parseWsb({
      text: WSB('<MappedFolders><MappedFolder><HostFolder>C:foo</HostFolder><SandboxFolder>C:\\Conductor\\x</SandboxFolder></MappedFolder></MappedFolders>')
    });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => /PATH_TRAVERSAL/.test(e)));
  });

  it('accepts a UNC host folder', () => {
    const r = closure.parseWsb({
      text: WSB('<MappedFolders><MappedFolder><HostFolder>\\\\srv\\share\\x</HostFolder><SandboxFolder>C:\\Conductor\\x</SandboxFolder></MappedFolder></MappedFolders>')
    });
    assert.equal(r.ok, true, r.errors.join('; '));
  });

  it('never executes a command extracted from the XML', () => {
    const r = closure.parseWsb({ text: WSB('<LogonCommand><Command>calc.exe</Command></LogonCommand>') });
    assert.equal(r.ok, true);
    assert.equal(r.commands.length, 1);
    assert.equal(r.commands[0].guestPath, null);
    assert.equal(r.executed, false);
  });
});

describe('extended resolution - graph edges', () => {
  it('14. terminates on a recursive dependency cycle', () => {
    const dir = tree({
      'a.js': "require('./b');",
      'b.js': "require('./a');"
    });
    const c = closure.traceClosure({ root: dir, entries: ['a.js'] });
    assert.deepEqual([...c.files.keys()].sort(), ['a.js', 'b.js']);
  });

  it('15. detects a symlink escape', () => {
    const dir = tree({ 'a.js': "require('./link');", 'link.js': 'module.exports = 1;' });
    const c = closure.traceClosure({
      root: dir,
      entries: ['a.js'],
      realpath: (p) => (p.endsWith('link.js') ? path.join(TMP, 'outside.js') : p)
    });
    assert.ok(c.unresolved.some((u) => u.kind === 'escapes-checkout'));
  });

  it('16. classifies a runtime-generated path as unresolved, not dropped', () => {
    const dir = tree({ 'a.js': 'path.join(ROOT, `run-${id}`, "x.json")' });
    const c = closure.traceClosure({ root: dir, entries: ['a.js'] });
    assert.equal(c.unresolved.filter((u) => u.kind === 'path-join-dynamic').length, 1);
    assert.ok(c.unresolved.every((u) => u.kind === 'path-join-dynamic' || u.kind.startsWith('env:')));
  });

  it('17. records a credential dependency without exposing its contents', () => {
    const dir = tree({
      'a.js': "require(path.join(ROOT, 'evidence/qualification-authorization.key'));",
      'evidence/qualification-authorization.key': 'SECRET-MATERIAL-DO-NOT-PUBLISH'
    });
    const c = closure.traceClosure({ root: dir, entries: ['a.js'] });
    const edge = c.files.get('evidence/qualification-authorization.key');
    assert.equal(edge.sensitive, true);
    assert.equal(edge.sha256, null);
    assert.equal(edge.exclusionRationale, 'credential or authorization artifact; digest withheld');
    const row = closure.matrixRows(c).find((r) => r.path === 'evidence/qualification-authorization.key');
    assert.equal(row.sha256, null);
  });

  it('18. deduplicates a dependency reached twice while keeping both origins', () => {
    const dir = tree({
      'a.js': "require('./shared');",
      'b.js': "require('./shared');",
      'shared.js': 'module.exports = 1;'
    });
    const c = closure.traceClosure({ root: dir, entries: ['a.js', 'b.js'] });
    assert.equal([...c.files.keys()].filter((k) => k === 'shared.js').length, 1);
    assert.deepEqual([...c.files.get('shared.js').via].sort(), ['a.js', 'b.js']);
  });

  it('19. reports a missing dependency', () => {
    const dir = tree({ 'a.js': "require('./absent');" });
    const c = closure.traceClosure({ root: dir, entries: ['a.js'] });
    assert.ok(c.unresolved.some((u) => u.kind === 'unresolved' && u.target === 'absent'));
  });

  it('19b. reports a reference that resolves to a directory instead of dropping it', () => {
    const dir = tree({ 'a.js': "require('./sub');", 'sub/keep.txt': 'x' });
    const c = closure.traceClosure({ root: dir, entries: ['a.js', 'sub'] });
    assert.ok(c.unresolved.some((u) => u.kind === 'not-a-file' && u.target === 'sub'));
  });

  it('19c. treats an unresolvable real path as an escape, not as contained', () => {
    const dir = tree({ 'a.js': "require('./b');", 'b.js': 'module.exports = 1;' });
    const c = closure.traceClosure({
      root: dir,
      entries: ['a.js'],
      realpath: () => { throw new Error('EACCES'); }
    });
    assert.ok(c.unresolved.some((u) => u.kind === 'escapes-checkout'));
  });

  it('19d. detects a real directory junction that escapes the checkout', () => {
    const outsideDir = fs.mkdtempSync(path.join(TMP, 'outside-'));
    fs.writeFileSync(path.join(outsideDir, 'index.js'), 'module.exports = 1;');
    const dir = tree({ 'a.js': "require('./link');" });
    try {
      fs.symlinkSync(outsideDir, path.join(dir, 'link'), 'junction');
    } catch {
      return; // junction creation unavailable in this environment
    }
    const c = closure.traceClosure({ root: dir, entries: ['a.js'] });
    assert.ok(c.unresolved.some((u) => u.kind === 'escapes-checkout'));
  });

  it('20. produces deterministic output across repeated executions', () => {
    const dir = tree({
      'a.js': "require('./b');require('./c');",
      'b.js': "require('./c');",
      'c.js': 'module.exports = 1;'
    });
    const one = JSON.stringify(closure.matrixRows(closure.traceClosure({ root: dir, entries: ['a.js'] })));
    const two = JSON.stringify(closure.matrixRows(closure.traceClosure({ root: dir, entries: ['a.js'] })));
    assert.equal(one, two);
  });

  it('records a full edge for every dependency', () => {
    const dir = tree({ 'a.js': "require('./b');", 'b.js': 'module.exports = 1;' });
    const c = closure.traceClosure({ root: dir, entries: ['a.js'] });
    const edge = c.files.get('b.js');
    for (const key of ['rel', 'sha256', 'type', 'via', 'method', 'status']) {
      assert.ok(key in edge, key);
    }
    assert.equal(edge.status, 'RESOLVED');
    assert.equal(edge.method, 'require-relative');
  });
});
