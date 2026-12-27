'use strict';

// Read-only, static identification of an explicitly selected installed VS Code
// extension. Never imports the extension, SDK, Kilo executable or config.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const EXTENSION_ID = 'kilocode.kilo-code';
// Exact release tags whose source contract has been reviewed. No range or
// native acceptance is implied by being on this list.
const SOURCE_CANDIDATES = Object.freeze({
  '7.11.2': '162fb5f87d7eae6a20ab92a45e65e8c0d4420633',
  '7.11.3': 'aa27ed15d30ed35ef30056381b4cb3090ad472f3'
});
const MANIFEST_LIMIT = 2 * 1024 * 1024;
const ENTRY_LIMIT = 64 * 1024 * 1024;

function result(code, evidence = {}) {
  return {
    schema: 'conductor.kilo-extension-inspection/1',
    ok: code === 'EXTENSION_CANDIDATE_IDENTIFIED',
    code,
    target: 'VSCODE_EXTENSION',
    nativeHostQualification: 'NOT_VERIFIED',
    operationalReady: false,
    execution: 'DISABLED',
    authorization: 'NONE',
    independentAcceptance: 'NOT_EVALUATED',
    ...evidence
  };
}

function refuse(code) {
  throw Object.assign(new Error(code), { inspectionCode: code });
}

function samePath(a, b) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function checkedRoot(root) {
  if (typeof root !== 'string' || !path.isAbsolute(root) ||
      root.includes('\0') || (process.platform === 'win32' && !/^[A-Za-z]:[\\/]/.test(root))) {
    refuse('EXTENSION_ROOT_REQUIRED');
  }
  const absolute = path.resolve(root);
  const stat = fs.lstatSync(absolute);
  if (!stat.isDirectory() || stat.isSymbolicLink() ||
      !samePath(fs.realpathSync(absolute), absolute)) refuse('EXTENSION_ROOT_UNTRUSTED');
  return absolute;
}

function entryParts(value) {
  if (typeof value !== 'string') refuse('EXTENSION_ENTRY_INVALID');
  const parts = value.replace(/^\.\//, '').split('/');
  if (parts.some(p => !/^[A-Za-z0-9_.-]+$/.test(p) || p === '.' || p === '..' ||
      p.endsWith('.') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)) ||
      !/\.(?:js|cjs|mjs)$/i.test(parts.at(-1))) refuse('EXTENSION_ENTRY_INVALID');
  return parts;
}

function readFile(root, parts, limit) {
  let target = root;
  let stat;
  for (const [i, part] of parts.entries()) {
    target = path.join(target, part);
    stat = fs.lstatSync(target);
    if (stat.isSymbolicLink() || (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) ||
        !samePath(fs.realpathSync(target), target)) refuse('EXTENSION_FILE_UNTRUSTED');
  }
  if (stat.size <= 0 || stat.size > limit) refuse('EXTENSION_FILE_SIZE_INVALID');
  const file = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const before = fs.fstatSync(file);
    if (!before.isFile() || before.dev !== stat.dev || before.ino !== stat.ino ||
        before.size !== stat.size || before.mtimeMs !== stat.mtimeMs) refuse('EXTENSION_FILE_CHANGED');
    const bytes = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < bytes.length) {
      const read = fs.readSync(file, bytes, offset, bytes.length - offset, offset);
      if (!read) refuse('EXTENSION_FILE_CHANGED');
      offset += read;
    }
    const after = fs.fstatSync(file);
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs ||
        after.ctimeMs !== before.ctimeMs) refuse('EXTENSION_FILE_CHANGED');
    return bytes;
  } finally {
    fs.closeSync(file);
  }
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function inspectExtension(root) {
  try {
    root = checkedRoot(root);
    const manifestBytes = readFile(root, ['package.json'], MANIFEST_LIMIT);
    let manifest;
    try {
      manifest = JSON.parse(manifestBytes.toString('utf8').replace(/^\uFEFF/, ''));
    } catch {
      return result('EXTENSION_MANIFEST_INVALID');
    }
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest) ||
        typeof manifest.publisher !== 'string' || typeof manifest.name !== 'string' ||
        (manifest.publisher + '.' + manifest.name).toLowerCase() !== EXTENSION_ID ||
        typeof manifest.engines?.vscode !== 'string' || !manifest.engines.vscode.trim()) {
      return result('EXTENSION_IDENTITY_REFUSED');
    }
    if (typeof manifest.version !== 'string' || !Object.hasOwn(SOURCE_CANDIDATES, manifest.version)) {
      return result('EXTENSION_VERSION_UNQUALIFIED');
    }
    const main = readFile(root, entryParts(manifest.main), ENTRY_LIMIT);
    // A static snapshot does not prove a live extension or trusted OS identity.
    // Read the manifest again so an ordinary concurrent update is detected.
    if (!manifestBytes.equals(readFile(root, ['package.json'], MANIFEST_LIMIT))) {
      return result('EXTENSION_FILE_CHANGED');
    }
    return result('EXTENSION_CANDIDATE_IDENTIFIED', {
      extensionId: EXTENSION_ID,
      version: manifest.version,
      reviewedSourceCommit: SOURCE_CANDIDATES[manifest.version],
      manifestSha256: sha256(manifestBytes),
      entrySha256: sha256(main)
    });
  } catch (error) {
    // Do not echo filesystem paths, manifest fields, exceptions or file content.
    return result(error.inspectionCode || 'EXTENSION_FILE_UNAVAILABLE');
  }
}

function inspectArgs(args) {
  if (args.length !== 2 || args[0] !== '--extension-root') return result('EXTENSION_ARGUMENTS_REFUSED');
  return inspectExtension(args[1]);
}

if (require.main === module) {
  const report = inspectArgs(process.argv.slice(2));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.ok ? 0 : 1;
}

module.exports = { inspectExtension, inspectArgs };
