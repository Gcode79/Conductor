#!/usr/bin/env node
'use strict';

// Executable entry point for the protected controller issuer.
//
// Runs offline, holds no network capability, and refuses unless the controller
// is provisioned. Exit codes are stable so a caller can distinguish refusal
// from absence:
//   0  decision issued
//   3  request refused (fail-closed, reason on stdout)
//   4  controller not provisioned or trust material unavailable
//
// Usage:
//   node scripts/controller-issuer.js --request req.json [--out decision.json]
//        [--controller-dir <dir>] [--allow-synthetic] [--init-replay]

const fs = require('node:fs');
const path = require('node:path');
const { createIssuer } = require('../src/harness/controller-issuer');
const { createReplayStore } = require('../src/harness/replay-store');
const { CONTROLLER_DIRECTORY, DESCRIPTOR_FILE } = require('../src/harness/trusted-controller');

function parseArgs(argv) {
  const out = { controllerDir: CONTROLLER_DIRECTORY, allowSynthetic: false, initReplay: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--request') out.request = argv[++i];
    else if (arg === '--out') out.out = argv[++i];
    else if (arg === '--controller-dir') out.controllerDir = argv[++i];
    else if (arg === '--allow-synthetic') out.allowSynthetic = true;
    else if (arg === '--observations') out.observations = argv[++i];
    else if (arg === '--init-replay') out.initReplay = true;
  }
  return out;
}

function readKey(filePath) {
  const raw = fs.readFileSync(filePath);
  return raw.length >= 32 ? raw : null;
}

function emit(payload, outPath) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  if (outPath) fs.writeFileSync(outPath, body, 'utf8');
  else process.stdout.write(body);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.request) {
    emit({ ok: false, code: 'CONTROLLER_REQUEST_INVALID', detail: '--request is required' }, args.out);
    return 3;
  }

  const descriptorPath = path.join(args.controllerDir, DESCRIPTOR_FILE);
  const channelKeyPath = path.join(args.controllerDir, 'channel.key');
  const operatorKeyPath = path.join(args.controllerDir, '..', 'keys', 'engineering-authorization.key');
  const operatorPublicKeyPath = path.join(args.controllerDir, '..', 'keys', 'engineering-authorization.pub.pem');
  const replayPath = path.join(args.controllerDir, 'replay-state.json');

  let descriptor;
  let channelKeyBytes;
  let operatorKeyBytes;
  let operatorPublicKey;
  try {
    descriptor = JSON.parse(fs.readFileSync(descriptorPath, 'utf8'));
    channelKeyBytes = readKey(channelKeyPath);
    if (fs.existsSync(operatorPublicKeyPath)) {
      operatorPublicKey = fs.readFileSync(operatorPublicKeyPath);
    } else {
      operatorKeyBytes = readKey(operatorKeyPath);
    }
  } catch (err) {
    emit({ ok: false, code: 'CONTROLLER_UNPROVISIONED', detail: String(err && err.message) }, args.out);
    return 4;
  }
  if (!channelKeyBytes || (!operatorPublicKey && !operatorKeyBytes)) {
    emit({ ok: false, code: 'CONTROLLER_UNPROVISIONED', detail: 'trust material is missing or too short' }, args.out);
    return 4;
  }

  const replayStore = createReplayStore({ storePath: replayPath });
  if (args.initReplay) {
    try {
      replayStore.initialize();
    } catch (err) {
      if (!err || err.code !== 'REPLAY_STATE_EXISTS') {
        emit({ ok: false, code: err && err.code ? err.code : 'REPLAY_STATE_UNAVAILABLE', detail: String(err && err.message) }, args.out);
        return 4;
      }
    }
  }

  let request;
  try {
    request = JSON.parse(fs.readFileSync(args.request, 'utf8'));
  } catch (err) {
    emit({ ok: false, code: 'CONTROLLER_REQUEST_INVALID', detail: String(err && err.message) }, args.out);
    return 3;
  }

  const issuer = createIssuer({
    descriptor,
    channelKeyBytes,
    operatorKeyBytes,
    operatorPublicKey,
    replayStore,
    allowSynthetic: args.allowSynthetic,
    observe: args.observations && args.allowSynthetic
      ? () => JSON.parse(fs.readFileSync(args.observations, 'utf8'))
      : undefined
  });

  const result = issuer.handleRequest(request);
  emit(result, args.out);
  return result.ok ? 0 : 3;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { parseArgs, main };
