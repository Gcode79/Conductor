#!/usr/bin/env node
'use strict';

// The previous composition supplied ordinary child_process.spawn to the
// simulated launcher and accepted request.observed. Its current policy gate
// refused spawning, but neither could establish a Windows AppContainer.
// Do not provide an unrestricted fallback or treat dry-run observations as
// authoritative. A separately qualified native launcher must replace this
// refusal before operational execution can be considered.
const fs = require('node:fs');
const { verifyContainedIdentity } = require('../src/harness/contained-agent');
const { loadControllerPolicy } = require('../src/harness/controller-policy');

function argumentError() {
  return Object.assign(new Error('LAUNCH_ARGUMENTS_REFUSED'), { code: 'LAUNCH_ARGUMENTS_REFUSED' });
}

function parseArgs(argv) {
  const out = { dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--request' && out.request === undefined && typeof argv[i + 1] === 'string' &&
        argv[i + 1] && !argv[i + 1].startsWith('--')) out.request = argv[++i];
    else if (arg === '--dry-run' && !out.dryRun) out.dryRun = true;
    else throw argumentError();
  }
  if (!out.request) throw argumentError();
  return out;
}

function deny(code) {
  return { ok: false, code, launched: false, containmentVerified: false };
}

function readFixture(filename) {
  const stat = fs.lstatSync(filename);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 65536) throw Error('invalid fixture');
  const bytes = fs.readFileSync(filename);
  if (bytes.length > 65536) throw Error('invalid fixture');
  return JSON.parse(bytes.toString('utf8'));
}

function evaluateLaunchArgs(argv, { loadPolicy = loadControllerPolicy, readRequest = readFixture } = {}) {
  const args = parseArgs(argv);
  if (!args.dryRun) return deny('NATIVE_CONTAINMENT_LAUNCH_UNAVAILABLE');
  const policyResult = loadPolicy();
  if (!policyResult.ok) return deny(policyResult.code);
  let request;
  try { request = readRequest(args.request); }
  catch { return deny('LAUNCH_REQUEST_INVALID'); }
  if (!request || typeof request !== 'object') return deny('LAUNCH_REQUEST_INVALID');
  const identity = verifyContainedIdentity({ policy: policyResult.policy,
    observed: request.observed, runId: request.runId, instanceId: request.instanceId });
  if (!identity.ok) return deny(identity.code);
  return { ok: true, code: 'LAUNCH_DRY_RUN', observationSource: 'CALLER_FIXTURE',
    launched: false, containmentVerified: false, operationalQualification: false };
}

function main(argv = process.argv.slice(2)) {
  let result;
  try { result = evaluateLaunchArgs(argv); }
  catch (error) { result = deny(error.code || 'LAUNCH_REQUEST_INVALID'); }
  process.stdout.write(JSON.stringify(result) + '\n');
  return result.ok ? 0 : result.code === 'CONTROLLER_POLICY_UNAVAILABLE' ? 4 : 3;
}

if (require.main === module) process.exitCode = main();
module.exports = { parseArgs, evaluateLaunchArgs, main };
