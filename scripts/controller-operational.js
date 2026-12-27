#!/usr/bin/env node
'use strict';

// Operational composition entry point for the protected controller.
//
// This is the wiring that was missing: the issuer's `observe` hook is bound to
// the genuine Windows observation provider, and the provider's probe path,
// digest and timeout come from protected controller policy rather than from the
// caller. There is no synthetic path here at all — `--allow-synthetic` is
// deliberately absent, so an operational invocation cannot be downgraded to a
// fixture.
//
// Exit codes:
//   0  decision issued
//   3  request refused (fail-closed, reason on stdout)
//   4  controller not provisioned, policy unavailable, or trust material absent
//
// Usage:
//   node scripts/controller-operational.js --request <req.json> [--out <decision.json>]
//        [--controller-dir <dir>] [--init-replay]

const fs = require('node:fs');
const path = require('node:path');

const { createIssuer } = require('../src/harness/controller-issuer');
const { createReplayStore } = require('../src/harness/replay-store');
const { createWindowsObservationProvider } = require('../src/harness/windows-observation-provider');
const { loadControllerPolicy, PROTECTED_CONTROLLER_ROOT } = require('../src/harness/controller-policy');
const { createProbeRunner } = require('./probe-runner');
const { DESCRIPTOR_FILE } = require('../src/harness/trusted-controller');

function parseArgs(argv) {
  const out = { controllerDir: PROTECTED_CONTROLLER_ROOT, initReplay: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--request') out.request = argv[++i];
    else if (arg === '--out') out.out = argv[++i];
    else if (arg === '--controller-dir') out.controllerDir = argv[++i];
    else if (arg === '--init-replay') out.initReplay = true;
  }
  return out;
}

function emit(payload, outPath) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  if (outPath) fs.writeFileSync(outPath, body, 'utf8');
  else process.stdout.write(body);
}

function readKey(filePath) {
  const raw = fs.readFileSync(filePath);
  return raw.length >= 32 ? raw : null;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.request) {
    emit({ ok: false, code: 'CONTROLLER_REQUEST_INVALID', detail: '--request is required' }, args.out);
    return 3;
  }

  // Policy first: without it there is no provider, no probe and no containment
  // expectation, so nothing downstream can be trusted.
  const policyResult = loadControllerPolicy({ controllerDir: args.controllerDir });
  if (!policyResult.ok) {
    emit({ ok: false, code: policyResult.code, detail: policyResult.detail }, args.out);
    return 4;
  }
  const policy = policyResult.policy;

  const descriptorPath = path.join(args.controllerDir, DESCRIPTOR_FILE);
  const channelKeyPath = path.join(args.controllerDir, 'channel.key');
  const operatorPublicKeyPath = path.join(args.controllerDir, '..', 'keys', 'engineering-authorization.pub.pem');

  let descriptor;
  let channelKeyBytes;
  let operatorPublicKey;
  try {
    descriptor = JSON.parse(fs.readFileSync(descriptorPath, 'utf8'));
    channelKeyBytes = readKey(channelKeyPath);
    operatorPublicKey = fs.readFileSync(operatorPublicKeyPath);
  } catch (err) {
    emit({ ok: false, code: 'CONTROLLER_UNPROVISIONED', detail: String(err && err.message) }, args.out);
    return 4;
  }
  if (!channelKeyBytes || !operatorPublicKey || operatorPublicKey.length === 0) {
    emit({ ok: false, code: 'CONTROLLER_UNPROVISIONED', detail: 'trust material is missing or too short' }, args.out);
    return 4;
  }

  const replayStore = createReplayStore({ storePath: policy.replay.storePath });
  if (args.initReplay) {
    try {
      replayStore.initialize();
    } catch (err) {
      if (!err || err.code !== 'REPLAY_STATE_EXISTS') {
        emit({ ok: false, code: (err && err.code) || 'REPLAY_STATE_UNAVAILABLE', detail: String(err && err.message) }, args.out);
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

  // The provider is constructed from policy, never from the request.
  let provider;
  try {
    provider = createWindowsObservationProvider({
      probePath: policy.probe.path,
      probeDigest: policy.probe.digest,
      channelKeyBytes,
      timeoutMs: policy.probe.timeoutMs,
      runProbe: createProbeRunner()
    });
  } catch (err) {
    emit({ ok: false, code: 'OBSERVATION_PROVIDER_UNAVAILABLE', detail: String(err && err.message) }, args.out);
    return 4;
  }

  const issuer = createIssuer({
    descriptor,
    channelKeyBytes,
    operatorPublicKey,
    replayStore,
    allowSynthetic: false,
    observe: provider.observe
  });

  const result = issuer.handleRequest(request);
  emit({ ...result, provider: { schema: provider.schema, protectedPath: provider.protectedPath } }, args.out);
  return result.ok ? 0 : 3;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { parseArgs, main };
