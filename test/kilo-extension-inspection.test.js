'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { inspectExtension, inspectArgs } = require('../scripts/inspect-kilo-extension');

function fixture(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'kilo-extension-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const manifest = { publisher: 'KiloCode', name: 'kilo-code', version: '7.11.2',
    engines: { vscode: '^1.90.0' }, main: './dist/extension.js', ...overrides };
  const bytes = JSON.stringify(manifest);
  const entry = 'throw new Error("must never be imported");';
  fs.mkdirSync(path.join(root, 'dist'));
  fs.writeFileSync(path.join(root, 'package.json'), bytes);
  fs.writeFileSync(path.join(root, 'dist', 'extension.js'), entry);
  return { root, bytes, entry, manifest };
}

function digest(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function denied(report, code) {
  assert.equal(report.ok, false);
  assert.equal(report.code, code);
  assert.equal(report.nativeHostQualification, 'NOT_VERIFIED');
  assert.equal(report.execution, 'DISABLED');
  assert.equal(report.operationalReady, false);
  assert.equal(report.authorization, 'NONE');
}

test('extension candidate identification hashes exact bytes without loading the code', t => {
  const { root, bytes, entry } = fixture(t);
  const report = inspectExtension(root);
  assert.equal(report.ok, true);
  assert.equal(report.code, 'EXTENSION_CANDIDATE_IDENTIFIED');
  assert.equal(report.target, 'VSCODE_EXTENSION');
  assert.equal(report.extensionId, 'kilocode.kilo-code');
  assert.equal(report.version, '7.11.2');
  assert.equal(report.reviewedSourceCommit, '162fb5f87d7eae6a20ab92a45e65e8c0d4420633');
  assert.equal(report.manifestSha256, digest(bytes));
  assert.equal(report.entrySha256, digest(entry));
  assert.equal(report.nativeHostQualification, 'NOT_VERIFIED');
  assert.equal(report.operationalReady, false);
  assert.equal(report.execution, 'DISABLED');
  assert.equal(report.authorization, 'NONE');
  assert.deepEqual(inspectArgs(['--extension-root', root]), report);
  assert.equal(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), bytes);
  assert.equal(fs.readFileSync(path.join(root, 'dist', 'extension.js'), 'utf8'), entry);
  assert.deepEqual(fs.readdirSync(root).sort(), ['dist', 'package.json']);
  assert.equal(JSON.stringify(report).includes(root), false);
  assert.equal(JSON.stringify(report).includes(entry), false);
});

test('version and extension identity must match the actual selected manifest', t => {
  for (const version of ['7.10.0', '7.11.4', '8.0.0', '7.11.2-snapshot', '7.11.3-snapshot', 'constructor', 7.11]) {
    denied(inspectExtension(fixture(t, { version }).root), 'EXTENSION_VERSION_UNQUALIFIED');
  }
  for (const overrides of [{ publisher: 'other' }, { name: 'kilo-code-v2' },
    { engines: {} }, { name: 'kilo-cli' }]) {
    denied(inspectExtension(fixture(t, overrides).root), 'EXTENSION_IDENTITY_REFUSED');
  }
});

test('relative root, nonexistent directory, missing entry and malformed JSON refuse', t => {
  denied(inspectExtension('.'), 'EXTENSION_ROOT_REQUIRED');
  const { root } = fixture(t);
  denied(inspectExtension(path.join(root, 'missing')), 'EXTENSION_FILE_UNAVAILABLE');
  fs.unlinkSync(path.join(root, 'dist', 'extension.js'));
  denied(inspectExtension(root), 'EXTENSION_FILE_UNAVAILABLE');
  fs.writeFileSync(path.join(root, 'package.json'), '{');
  denied(inspectExtension(root), 'EXTENSION_MANIFEST_INVALID');
});

test('entry may not escape, target an absolute or device path, or name a non-JS file', t => {
  for (const main of ['../outside.js', './dist/../extension.js', '/outside.js',
    'C:/outside.js', 'dist\\extension.js', './dist/CON.js', './dist/extension.js:stream',
    './dist/extension.js.', './dist/extension.txt', '', null]) {
    denied(inspectExtension(fixture(t, { main }).root), 'EXTENSION_ENTRY_INVALID');
  }
});

test('linked root and linked entry directory are refused without following their contents', t => {
  const { root } = fixture(t);
  const other = fixture(t).root;
  const link = path.join(root, 'linked-root');
  if (process.permission) {
    // Node permission mode does not allow creating links with scoped filesystem
    // grants. Exercise the refusal with a controlled stat fixture instead.
    // The same test exercises actual links without permission mode.
    const lstat = fs.lstatSync;
    const marked = new Set([root, path.join(root, 'dist')]);
    const mock = t.mock.method(fs, 'lstatSync', function (name, ...args) {
      const stat = lstat.call(this, name, ...args);
      if (marked.has(name)) stat.isSymbolicLink = () => true;
      return stat;
    });
    try {
      denied(inspectExtension(root), 'EXTENSION_ROOT_UNTRUSTED');
      marked.delete(root);
      denied(inspectExtension(root), 'EXTENSION_FILE_UNTRUSTED');
    } finally {
      mock.mock.restore();
    }
    return;
  }
  fs.symlinkSync(other, link, 'junction');
  denied(inspectExtension(link), 'EXTENSION_ROOT_UNTRUSTED');
  fs.rmSync(path.join(root, 'dist'), { recursive: true });
  fs.symlinkSync(path.join(other, 'dist'), path.join(root, 'dist'), 'junction');
  denied(inspectExtension(root), 'EXTENSION_FILE_UNTRUSTED');
});

test('empty and oversized manifests and entries refuse before reading unbounded bytes', t => {
  const { root, bytes } = fixture(t);
  const manifestPath = path.join(root, 'package.json');
  const entryPath = path.join(root, 'dist', 'extension.js');
  fs.truncateSync(manifestPath, 2 * 1024 * 1024 + 1);
  denied(inspectExtension(root), 'EXTENSION_FILE_SIZE_INVALID');
  fs.writeFileSync(manifestPath, bytes);
  fs.truncateSync(entryPath, 0);
  denied(inspectExtension(root), 'EXTENSION_FILE_SIZE_INVALID');
  fs.truncateSync(entryPath, 64 * 1024 * 1024 + 1);
  denied(inspectExtension(root), 'EXTENSION_FILE_SIZE_INVALID');
});

test('only the explicit extension-root command is accepted; no install or CLI option', () => {
  for (const args of [[], ['--install'], ['--kilo-cli', 'kilo'], ['--extension-root'],
    ['--extension-root', '/tmp', '--live'], ['--extension-root', '/tmp', '--allow-net']]) {
    denied(inspectArgs(args), 'EXTENSION_ARGUMENTS_REFUSED');
  }
});

test('the reported 7.11.3 extension is an explicit source-reviewed candidate, not a qualified host', t => {
  const { root, bytes, entry } = fixture(t, { version: '7.11.3',
    publisher: 'kilocode', engines: { vscode: '^1.105.1' } });
  const report = inspectExtension(root);
  assert.equal(report.code, 'EXTENSION_CANDIDATE_IDENTIFIED');
  assert.equal(report.version, '7.11.3');
  assert.equal(report.reviewedSourceCommit, 'aa27ed15d30ed35ef30056381b4cb3090ad472f3');
  assert.equal(report.manifestSha256, digest(bytes));
  assert.equal(report.entrySha256, digest(entry));
  assert.equal(report.nativeHostQualification, 'NOT_VERIFIED');
  assert.equal(report.operationalReady, false);
  assert.equal(report.execution, 'DISABLED');
  assert.equal(report.authorization, 'NONE');
});
