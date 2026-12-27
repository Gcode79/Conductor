#!/usr/bin/env node
'use strict';

// Protected Windows issuer composition. Request and decision are fixed local
// files; neither command-line flags nor request contents can select arbitrary
// privileged read/write destinations. Replay initialization is a separate
// operator provisioning operation. No synthetic route is available here.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createIssuer } = require('../src/harness/controller-issuer');
const { createReplayStore } = require('../src/harness/replay-store');
const { createWindowsObservationProvider } = require('../src/harness/windows-observation-provider');
const { loadControllerPolicy, PROTECTED_CONTROLLER_ROOT } = require('../src/harness/controller-policy');
const { createProbeRunner } = require('./probe-runner');
const { DESCRIPTOR_FILE, DECISION_FILE } = require('../src/harness/trusted-controller');

const REQUEST_PATH = path.win32.join(PROTECTED_CONTROLLER_ROOT, 'controller-request.json');
const DECISION_PATH = path.win32.join(PROTECTED_CONTROLLER_ROOT, DECISION_FILE);
const REPLAY_PATH = path.win32.join(PROTECTED_CONTROLLER_ROOT, 'replay-state.json');
const POLICY_PATH = path.win32.join(PROTECTED_CONTROLLER_ROOT, 'controller-policy.json');
const PROBE_PATH = path.win32.join(PROTECTED_CONTROLLER_ROOT, 'probe', 'trust-root-observation-probe.ps1');
const KEY_PATH = path.win32.join(PROTECTED_CONTROLLER_ROOT, 'channel.key');
const PUBLIC_PATH = path.win32.join(PROTECTED_CONTROLLER_ROOT, '..', 'keys', 'engineering-authorization.pub.pem');

function refused(code) { return Object.assign(new Error(code), { code }); }
function sameWindowsPath(value, expected) {
  return typeof value === 'string' && value.replace(/\//g, '\\').toLowerCase() === expected.toLowerCase();
}
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--request' && !out.request && sameWindowsPath(argv[i + 1], REQUEST_PATH)) {
      out.request = REQUEST_PATH; i += 1;
    } else if (argv[i] === '--out' && !out.out && sameWindowsPath(argv[i + 1], DECISION_PATH)) {
      out.out = DECISION_PATH; i += 1;
    } else throw refused('CONTROLLER_ARGUMENTS_REFUSED');
  }
  if (!out.request) throw refused('CONTROLLER_ARGUMENTS_REFUSED');
  return { ...out, out: DECISION_PATH };
}

function canonicalLocal(value) {
  return process.platform === 'win32' ? value.toLowerCase() : value;
}
function sameLocalPath(a, b) { return canonicalLocal(a) === canonicalLocal(b); }
function canonicalParent(filePath) {
  if (!sameLocalPath(filePath, path.resolve(filePath))) throw refused('CONTROLLER_FILE_UNTRUSTED');
  const parent = path.dirname(filePath);
  if (!sameLocalPath(fs.realpathSync(parent), parent)) throw refused('CONTROLLER_FILE_UNTRUSTED');
}

// Bounds the actual bytes and rejects link/reparse aliases. Real Windows ACL
// and identity protection are still prerequisites; this is not an OS boundary.
function readProtectedFile(filePath, maxBytes) {
  let fd;
  try {
    canonicalParent(filePath);
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > maxBytes ||
        !sameLocalPath(fs.realpathSync(filePath), filePath)) throw refused('CONTROLLER_FILE_UNTRUSTED');
    fd = fs.openSync(filePath, 'r');
    const opened = fs.fstatSync(fd);
    if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.nlink !== 1 ||
        opened.size !== stat.size) throw refused('CONTROLLER_FILE_UNTRUSTED');
    const buffer = Buffer.alloc(maxBytes + 1);
    let length = 0;
    while (length < buffer.length) {
      const count = fs.readSync(fd, buffer, length, buffer.length - length, null);
      if (!count) break;
      length += count;
    }
    if (length !== stat.size || length > maxBytes || fs.fstatSync(fd).size !== stat.size) {
      throw refused('CONTROLLER_FILE_UNTRUSTED');
    }
    return buffer.subarray(0, length);
  } catch { throw refused('CONTROLLER_FILE_UNTRUSTED'); }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}

function publishDecision(target, decision) {
  let temp, fd, ownsTemp = false;
  try {
    canonicalParent(target);
    if (fs.existsSync(target)) {
      const stat = fs.lstatSync(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 ||
          !sameLocalPath(fs.realpathSync(target), target)) throw refused('CONTROLLER_DECISION_PATH_UNTRUSTED');
    } else {
      // existsSync returns false for dangling symlinks.
      try { fs.lstatSync(target); throw refused('CONTROLLER_DECISION_PATH_UNTRUSTED'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    const body = JSON.stringify(decision) + '\n';
    if (Buffer.byteLength(body) > 65536) throw refused('CONTROLLER_DECISION_PATH_UNTRUSTED');
    temp = path.join(path.dirname(target), '.decision-' + crypto.randomUUID() + '.tmp');
    fd = fs.openSync(temp, 'wx', 0o600);
    ownsTemp = true;
    fs.writeFileSync(fd, body, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = undefined;
    fs.renameSync(temp, target);
    temp = undefined;
  } catch (error) {
    throw refused(error.code === 'CONTROLLER_DECISION_PATH_UNTRUSTED' || error.code === 'CONTROLLER_FILE_UNTRUSTED'
      ? 'CONTROLLER_DECISION_PATH_UNTRUSTED' : 'CONTROLLER_DECISION_PUBLICATION_FAILED');
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    if (temp !== undefined && ownsTemp) { try { fs.unlinkSync(temp); } catch { /* fail closed */ } }
  }
}

function emit(code, detail = {}) {
  process.stdout.write(JSON.stringify({ code, ...detail }) + '\n');
}

function main(argv = process.argv.slice(2)) {
  let args;
  try { args = parseArgs(argv); }
  catch (error) { emit(error.code, { ok: false }); return 3; }
  if (process.platform !== 'win32') { emit('CONTROLLER_PLATFORM_UNSUPPORTED', { ok: false }); return 4; }

  // Explicit checks before opening any keys or spawning a probe.
  let policyResult;
  try {
    readProtectedFile(POLICY_PATH, 65536);
    policyResult = loadControllerPolicy();
  } catch { emit('CONTROLLER_POLICY_UNAVAILABLE', { ok: false }); return 4; }
  if (!policyResult.ok) { emit(policyResult.code, { ok: false }); return 4; }
  const policy = policyResult.policy;
  if (!sameWindowsPath(policy.rootDir, path.win32.dirname(PROTECTED_CONTROLLER_ROOT)) ||
      !sameWindowsPath(policy.replay.storePath, REPLAY_PATH) ||
      !sameWindowsPath(policy.probe.path, PROBE_PATH) ||
      !Number.isSafeInteger(policy.probe.timeoutMs) || policy.probe.timeoutMs < 1 || policy.probe.timeoutMs > 20000) {
    emit('CONTROLLER_POLICY_SCOPE_REFUSED', { ok: false }); return 4;
  }
  let descriptor, channelKeyBytes, operatorPublicKey, request;
  try {
    descriptor = JSON.parse(readProtectedFile(path.join(PROTECTED_CONTROLLER_ROOT, DESCRIPTOR_FILE), 65536).toString('utf8'));
    channelKeyBytes = readProtectedFile(KEY_PATH, 4096);
    operatorPublicKey = readProtectedFile(PUBLIC_PATH, 4096);
    if (channelKeyBytes.length < 32 || !operatorPublicKey.length) throw Error('invalid key');
    readProtectedFile(REPLAY_PATH, 8 * 1024 * 1024);
  } catch { emit('CONTROLLER_UNPROVISIONED', { ok: false }); return 4; }
  try { request = JSON.parse(readProtectedFile(args.request, 65536).toString('utf8')); }
  catch { emit('CONTROLLER_REQUEST_INVALID', { ok: false }); return 3; }
  let result;
  try {
    const provider = createWindowsObservationProvider({ probePath: policy.probe.path,
      probeDigest: policy.probe.digest, dependencyDigests: policy.probe.dependencies,
      channelKeyBytes, timeoutMs: policy.probe.timeoutMs,
      runProbe: createProbeRunner() });
    const issuer = createIssuer({ descriptor, channelKeyBytes, operatorPublicKey,
      replayStore: createReplayStore({ storePath: REPLAY_PATH }), allowSynthetic: false,
      observe: provider.observe });
    result = issuer.handleRequest(request);
  } catch { emit('OBSERVATION_PROVIDER_UNAVAILABLE', { ok: false }); return 4; }
  if (!result.ok) { emit(result.code, { ok: false }); return 3; }
  // Never overwrite the previous decision on a refusal. Failure after replay
  // consumption requires operator recovery, not automatic retry or reset.
  try { publishDecision(args.out, result.decision); }
  catch (error) { emit(error.code, { ok: false }); return 4; }
  emit('CONTROLLER_DECISION_ISSUED', { ok: true, synthetic: result.synthetic });
  return 0;
}

if (require.main === module) process.exitCode = main();
module.exports = { parseArgs, main, readProtectedFile, publishDecision };
