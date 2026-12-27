'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { safeRelative, parseTree, profileLike, editorExclude, checkInventory, localEnv, prepare, gitComponents, SOURCE } =
  require('../scripts/qualification/prepare-kilo-sandbox.js');

const hash = 'a'.repeat(40);
const required = SOURCE.filter(p => /\.[cm]?js$/.test(p));
const row = p => '100644 blob ' + hash + '\t' + p + '\0';
const base = required.map(row).join('');

test('host archive parser accepts only exact allowlisted regular blob paths', () => {
  const map = parseTree(base + row('src/core/test.js') + row('skills/test/SKILL.md'));
  assert.equal(map.size, required.length + 2);
  assert.equal(map.get('src/core/test.js'), hash);
  for (const raw of [row('config/real.json'), row('src/../outside'), row('src/auth.json'),
    row('src/Foo/a') + row('src/foo/b'), row('src/A') + row('src/a'),
    '120000 blob ' + hash + '\tsrc/link\0', '160000 commit ' + hash + '\tsrc/submodule\0']) {
    assert.throws(() => parseTree(base + raw), /HOST_SOURCE_TREE_REFUSED/);
  }
  assert.throws(() => parseTree(row('src/test.js')), /HOST_SOURCE_FILE_MISSING/);
});

test('host archive refuses Windows path traversal and invalid names', () => {
  for (const p of ['src//file','src/../file','src/C:stream','src/aux.txt','src/dir.','src/file%USER%','src\\x','/src']) {
    assert.equal(safeRelative(p),false);
  }
  assert.equal(safeRelative('src/core/roles.js'),true);
});

test('host payload filter excludes profile and credential material by path', () => {
  for (const p of ['vscode/data','vscode/globalStorage/db','kilo/auth.json','git/etc/gitconfig','x/.env.local','x/private.key']) {
    if (p === 'vscode/data') assert.equal(editorExclude('data'),true);
    else assert.equal(profileLike(p),true);
  }
  assert.equal(editorExclude('resources/app/extensions/git/package.json'),false);
  assert.equal(profileLike('git/mingw64/bin/git-credential-manager.exe'),false);
});

test('host payload inventory refuses duplicate or sensitive destination paths and oversized copies', () => {
  assert.equal(checkInventory([{dest:'node/node.exe',size:10}]),10);
  for (const f of [
    [{dest:'node/node.exe',size:1},{dest:'Node/NODE.EXE',size:1}],
    [{dest:'git/etc/gitconfig',size:1}],
    [{dest:'../file',size:1}],
    [{dest:'vscode/Code.exe',size:9*1024**3}],
    [{dest:'vscode/Code.exe',size:-1}]
  ]) assert.throws(() => checkInventory(f), /HOST_PAYLOAD|HOST_PROFILE/);
});

test('local Git subprocess environment excludes ambient credentials and config', () => {
  const env = localEnv('C:\\Windows','C:\\Program Files\\Git');
  assert.equal(env.GIT_CONFIG_NOSYSTEM,'1');
  assert.equal(env.GIT_CONFIG_GLOBAL,'NUL');
  assert.equal(env.GIT_TERMINAL_PROMPT,'0');
  assert.equal(env.OPENROUTER_API_KEY,undefined);
  assert.equal(env.KILO_CONFIG_CONTENT,undefined);
  assert.equal(env.GIT_SSH_COMMAND,undefined);
});

test('host preparer refuses malformed args before accessing any path', () => {
  assert.throws(() => prepare([]), /HOST_PREPARATION_ARGUMENTS_REFUSED/);
});



const root = require('node:path').resolve('git-fixture');
const missing = Object.assign(new Error('mandatory missing'), {code:'ENOENT'});
const directory = {isDirectory:()=>true,isFile:()=>false,isSymbolicLink:()=>false};
const file = {isDirectory:()=>false,isFile:()=>true,isSymbolicLink:()=>false};
function layout({runtime='ucrt64', absent=[], faults={}} = {}) {
  return p => {
    const rel = require('node:path').relative(root,p).replace(/\\/g,'/');
    if (faults[rel]) throw faults[rel];
    if (absent.includes(rel)) throw missing;
    if (rel.endsWith('/bin/git.exe')) {
      if (rel === runtime + '/bin/git.exe') return file;
      throw missing;
    }
    return directory;
  };
}

test('host selects actual UCRT64 native Git even when legacy directories remain', () => {
  const result = gitComponents(root,layout());
  assert.equal(result.runtime,'ucrt64');
  assert.deepEqual(result.present,['cmd','ucrt64/bin','ucrt64/libexec/git-core','usr/bin']);
  assert.deepEqual(result.absent,[]);
});

test('host accepts legacy native Git with optional helper directory absent', () => {
  const result = gitComponents(root,layout({runtime:'mingw64',absent:['mingw64/libexec/git-core']}));
  assert.equal(result.runtime,'mingw64');
  assert.deepEqual(result.present,['cmd','mingw64/bin','usr/bin']);
  assert.deepEqual(result.absent,['mingw64/libexec/git-core']);
});

test('Git component preflight never masks mandatory, permission or link errors', () => {
  assert.throws(() => gitComponents(root,layout({runtime:'neither'})), /HOST_GIT_NATIVE_BINARY_MISSING/);
  assert.throws(() => gitComponents(root,layout({absent:['cmd']})), /mandatory missing/);
  const denied = Object.assign(new Error('denied'), {code:'EACCES'});
  assert.throws(() => gitComponents(root,layout({faults:{'usr/bin':denied}})), /denied/);
  assert.throws(() => gitComponents(root,layout({faults:{'ucrt64/bin/git.exe':denied}})), /denied/);
  assert.throws(() => gitComponents(root, () => ({...file,isSymbolicLink:()=>true})),
    /HOST_GIT_NATIVE_BINARY_REFUSED/);
  assert.throws(() => gitComponents(root,p=>p.endsWith('git.exe') ? file : {...directory,isSymbolicLink:()=>true}),
    /HOST_GIT_COMPONENT_REFUSED/);
});
