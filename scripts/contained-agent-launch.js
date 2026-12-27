#!/usr/bin/env node
'use strict';

// Contained-agent launch entry point.
//
// Composes the existing pieces rather than introducing a parallel containment
// framework: createContainedLauncher for policy and broker gating, the
// AppContainer identity verifier for the security context, and the existing
// appcontainer launch probe for the actual profile creation.
//
// The launch is refused unless the observed AppContainer identity matches
// protected policy. Integrity level alone never authorizes a launch.
//
// Exit codes:
//   0  launched
//   3  refused (fail-closed, reason on stdout)
//   4  policy or trust material unavailable
//
// Usage:
//   node scripts/contained-agent-launch.js --request <launch.json> [--out <result.json>]
//        [--controller-dir <dir>] [--dry-run]

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { createContainedLauncher } = require('../src/harness/appcontainer-launcher');
const { verifyContainedIdentity } = require('../src/harness/contained-agent');
const { loadControllerPolicy, PROTECTED_CONTROLLER_ROOT } = require('../src/harness/controller-policy');

function parseArgs(argv) {
  const out = { controllerDir: PROTECTED_CONTROLLER_ROOT, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--request') out.request = argv[++i];
    else if (arg === '--out') out.out = argv[++i];
    else if (arg === '--controller-dir') out.controllerDir = argv[++i];
    else if (arg === '--dry-run') out.dryRun = true;
  }
  return out;
}

function emit(payload, outPath) {
  const body = `${JSON.stringify(payload, null, 2)}\n`;
  if (outPath) fs.writeFileSync(outPath, body, 'utf8');
  else process.stdout.write(body);
}

function defaultSpawn({ command, args, env, cwd }) {
  return spawn(command, args, { env, cwd, windowsHide: true, stdio: 'ignore', detached: false });
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.request) {
    emit({ ok: false, code: 'LAUNCH_REQUEST_INVALID', detail: '--request is required' }, args.out);
    return 3;
  }

  const policyResult = loadControllerPolicy({ controllerDir: args.controllerDir });
  if (!policyResult.ok) {
    emit({ ok: false, code: policyResult.code, detail: policyResult.detail }, args.out);
    return 4;
  }
  const policy = policyResult.policy;

  let request;
  try {
    request = JSON.parse(fs.readFileSync(args.request, 'utf8'));
  } catch (err) {
    emit({ ok: false, code: 'LAUNCH_REQUEST_INVALID', detail: String(err && err.message) }, args.out);
    return 3;
  }

  const identity = verifyContainedIdentity({
    policy,
    observed: request.observed,
    runId: request.runId,
    instanceId: request.instanceId
  });
  if (!identity.ok) {
    emit({ ok: false, code: identity.code, detail: identity.detail }, args.out);
    return 3;
  }

  const launcher = createContainedLauncher({
    mode: 'OPERATIONAL',
    containment: { required: true, verified: true, launcherId: policy.containment.launcherId },
    testMode: false,
    allowedModels: request.allowedModels || [],
    allowedPurposes: request.allowedPurposes || [],
    spawnImpl: args.dryRun ? null : defaultSpawn,
    parentEnv: process.env
  });

  if (args.dryRun) {
    emit({
      ok: true,
      code: 'LAUNCH_DRY_RUN',
      detail: null,
      containment: identity,
      decision: launcher.decision,
      command: request.command || null,
      args: request.args || []
    }, args.out);
    return 0;
  }

  const result = launcher.launch({
    command: request.command,
    args: request.args || [],
    purpose: request.purpose,
    model: request.model,
    cwd: request.cwd
  });

  emit({ ...result, containment: identity, decision: launcher.decision }, args.out);
  return result.ok ? 0 : 3;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { parseArgs, main };
