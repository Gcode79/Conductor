#!/usr/bin/env node
'use strict';
//
// domain-benchmark-run.js — live/dry runner for Slice 4 domain benchmark
// tasks (scripts/iso/domain-benchmark-tasks.js).
//
//   node scripts/iso/domain-benchmark-run.js --list
//   node scripts/iso/domain-benchmark-run.js --task <id> --dry-run
//       Materializes seed files, prints the conductor prompt and the
//       checker verdict on the (by-construction absent) artifacts.
//       Spawns nothing, spends nothing.
//   node scripts/iso/domain-benchmark-run.js --task <id> \
//       --model <provider/model> [--agent conductor] [--timeout-ms 900000]
//       [--arm combined|conductor-only|ecc-only] [--stall-ms <n>]
//       LIVE: dispatches the workflow through the real Kilo binary
//       (scripts/iso/kilo-transport.js), then runs the task's
//       deterministic checker + declared test expectations and appends
//       to sandbox/generated/domain-benchmark-results.jsonl (kept
//       separate from the protocol-5 comparison ledger).
//
// Arms (Phase 5): --arm combined (default; the Slice-4 mode — real
// home, --auto, conductor prompt), --arm conductor-only (isolated
// Conductor-only home, conductor prompt, no --auto), --arm ecc-only
// (isolated ECC home via --ecc-from/--ecc-skills-dir/--ecc-instructions,
// generic prompt, requires explicit --agent <ECC primary>). Isolated
// arms reuse conductor-only-run.js provisioning (fail-closed scans)
// and route via --import-provider-from <kilo.jsonc> (or
// --provider-config), plus optional --copy-auth-from <dir>.
// --stall-ms passes the transport stall watchdog through. --resume
// snapshots prior-attempt artifacts when they exist and pass the
// checker, restores them pinned, and runs verification-only;
// recorded resume=applied|miss|off in result and ledger.
//
// Live runs are operator-invoked on the operator machine only. Run
// only after a seconds-long direct call validates the route (never burn
// a full deadline against a locked/cooldown credential).

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_WORKSPACE = path.join(ROOT, 'sandbox/generated/domain-benchmark-workspace');
const DEFAULT_RESULTS = path.join(ROOT, 'sandbox/generated/domain-benchmark-results.jsonl');
const DEFAULT_TIMEOUT_MS = 900000;

const { DOMAIN_TASKS, DOMAIN_PROMPT_VERSION, taskById, buildDomainTaskPrompt, buildDomainResumePrompt, sha256Hex } = require('./domain-benchmark-tasks');
const { collectDiagnostics, resolveKiloLogDir, provisionConductorOnlyHome, provisionEccHome, extractProviderConfig, DEFAULT_HOME, ARMS } = require('./conductor-only-run');

function parseArgs(argv = []) {
  const args = {
    task: null, model: null, agent: 'conductor', agentExplicit: false,
    arm: 'combined', home: DEFAULT_HOME,
    providerConfigPath: null, importProviderFrom: null, copyAuthFrom: null,
    timeoutMs: DEFAULT_TIMEOUT_MS, stallMs: 0, resume: false,
    eccFroms: [], eccSkillsDirs: [], eccInstructions: [],
    workspace: DEFAULT_WORKSPACE, workspaceExplicit: false, resultsPath: DEFAULT_RESULTS,
    dryRun: false, list: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} requires a value`);
      return argv[++i];
    };
    if (a === '--list') args.list = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--task') args.task = next();
    else if (a === '--model') args.model = next();
    else if (a === '--agent') { args.agent = next(); args.agentExplicit = true; }
    else if (a === '--arm') args.arm = next();
    else if (a === '--home') args.home = next();
    else if (a === '--provider-config') args.providerConfigPath = next();
    else if (a === '--import-provider-from') args.importProviderFrom = next();
    else if (a === '--copy-auth-from') args.copyAuthFrom = next();
    else if (a === '--ecc-from') args.eccFroms.push(next());
    else if (a === '--ecc-skills-dir') args.eccSkillsDirs.push(next());
    else if (a === '--ecc-instructions') args.eccInstructions.push(next());
    else if (a === '--timeout-ms') args.timeoutMs = Number(next());
    else if (a === '--stall-ms') args.stallMs = Number(next()) || 0;
    else if (a === '--resume') args.resume = true;
    else if (a === '--workspace') { args.workspace = next(); args.workspaceExplicit = true; }
    else if (a === '--results') args.resultsPath = next();
    else if (a === '--tier' || a === '--max-cost') throw new Error(`${a} not supported here (free/local routes only; no silent spend)`);
    else throw new Error(`unknown argument "${a}"`);
  }
  if (!Number.isFinite(args.timeoutMs) || args.timeoutMs <= 0) throw new Error('--timeout-ms must be a positive number');
  if (!ARMS.includes(args.arm)) throw new Error(`--arm must be one of ${ARMS.join('|')}, got "${args.arm}"`);
  if (args.arm === 'ecc-only' && !args.agentExplicit) throw new Error('--arm ecc-only requires --agent <ECC primary agent name> (see `kilo agent list`)');
  if (args.providerConfigPath && args.importProviderFrom) throw new Error('pass only one provider source: --provider-config XOR --import-provider-from');
  return args;
}

function usage() {
  console.log(`usage: node scripts/iso/domain-benchmark-run.js (--list | --task <id> [--dry-run] [--model <provider/model>] [--agent conductor] [--arm combined|conductor-only|ecc-only] [--home <dir>] [--ecc-from <dir>] [--ecc-skills-dir <dir>] [--ecc-instructions <file>] [--provider-config <file>] [--import-provider-from <kilo.jsonc>] [--copy-auth-from <dir>] [--timeout-ms ${DEFAULT_TIMEOUT_MS}] [--stall-ms <n>] [--resume] [--workspace <dir>] [--results <path>])`);
  console.log(`tasks: ${DOMAIN_TASKS.map((t) => t.id).join(', ')}`);
  return 0;
}

// Phase 5 arm wiring (pure): prompt audience follows the arm
// (ecc-only = generic, otherwise conductor), --auto only in the real
// home (combined), isolated arms provision a scratch home.
function resolveArmConfig(args) {
  return {
    audience: args.arm === 'ecc-only' ? 'generic' : 'conductor',
    auto: args.arm === 'combined',
    isolated: args.arm !== 'combined',
  };
}

function materialize(task, workspace) {
  fs.mkdirSync(workspace, { recursive: true });
  for (const name of task.artifacts) fs.rmSync(path.join(workspace, name), { force: true });
  for (const [name, content] of Object.entries(task.seedFiles)) {
    fs.writeFileSync(path.join(workspace, name), content);
  }
}

function readArtifacts(task, workspace) {
  const files = {};
  const present = {};
  for (const name of task.artifacts) {
    const file = path.join(workspace, name);
    if (fs.existsSync(file)) {
      const content = fs.readFileSync(file, 'utf8');
      files[name] = content;
      present[name] = { exists: true, bytes: Buffer.byteLength(content, 'utf8'), sha256: sha256Hex(content) };
    } else {
      present[name] = { exists: false };
    }
  }
  return { files, present };
}

// Domain resume snapshot: the workspace artifacts from a prior
// attempt, taken only when every artifact exists AND the
// deterministic checker passes on them (the domain analogue of
// the conductor runner's byte-pin match). Returns null otherwise
// (caller records resume=miss and runs full).
function snapshotDomainArtifacts(task, workspace) {
  const { files, present } = readArtifacts(task, workspace);
  if (!task.artifacts.every((n) => present[n].exists)) return null;
  const verdict = task.check(files);
  return verdict.pass ? { files, verdict } : null;
}

function restoreDomainArtifacts(task, workspace, files) {
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(workspace, name), content);
  }
  const after = readArtifacts(task, workspace);
  return { files: after.files, verdict: task.check(after.files) };
}

function runTestExpectation(task, workspace) {
  if (!task.testExpect) return null;
  const testRun = spawnSync(process.execPath, ['--test', task.testExpect.file], { cwd: workspace, encoding: 'utf8', timeout: 120000 });
  const out = `${testRun.stdout || ''}\n${testRun.stderr || ''}`;
  const passM = out.match(/\bpass\s+(\d+)/);
  const failM = out.match(/\bfail\s+(\d+)/);
  return {
    file: task.testExpect.file,
    expectedPass: task.testExpect.pass,
    pass: passM ? Number(passM[1]) : null,
    fail: failM ? Number(failM[1]) : null,
  };
}

async function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    return 2;
  }
  if (args.list) {
    for (const t of DOMAIN_TASKS) {
      console.log(`${t.id} [${t.domainId}] (${t.sliceSource}) artifacts: ${t.artifacts.join(', ')}`);
    }
    return 0;
  }
  if (!args.task) return usage();
  const task = taskById(args.task);
  if (!task) {
    console.error(JSON.stringify({ ok: false, error: `--task must be one of ${DOMAIN_TASKS.map((t) => t.id).join('|')}, got "${args.task}"` }));
    return 2;
  }

  // Per-arm default workspaces (isolated arms): resume snapshots are
  // producer-blind, so a shared default workspace would let one
  // arm's --resume snapshot another arm's artifact. Combined keeps
  // the historical base path; explicit --workspace is the
  // operator's own isolation responsibility.
  const workspace = args.workspaceExplicit
    ? path.resolve(args.workspace)
    : path.resolve(args.arm === 'combined' ? DEFAULT_WORKSPACE : `${DEFAULT_WORKSPACE}-${args.arm}`);
  const armCfg = resolveArmConfig(args);
  // Domain resume (mirrors the conductor runner's 4c-1 contract):
  // snapshot prior-attempt artifacts only on a full checker pass,
  // restore them after materialize, re-check, and only then run
  // the verification-only resume prompt. Recorded honestly as
  // resume=applied|miss|off (rows before this change may carry
  // the retired resume=unsupported marker).
  let resumeState = 'off';
  let resumeSnapshot = null;
  if (args.resume) {
    resumeSnapshot = snapshotDomainArtifacts(task, workspace);
    resumeState = resumeSnapshot ? 'applied' : 'miss';
  }
  materialize(task, workspace);
  if (resumeSnapshot) {
    const restored = restoreDomainArtifacts(task, workspace, resumeSnapshot.files);
    if (!restored.verdict.pass) {
      resumeState = 'miss';
      resumeSnapshot = null;
      materialize(task, workspace);
    }
  }
  const prompt = resumeState === 'applied'
    ? buildDomainResumePrompt(task.id, { audience: armCfg.audience })
    : buildDomainTaskPrompt(task.id, { audience: armCfg.audience });

  if (args.dryRun) {
    const verdict = task.check({});
    console.log(JSON.stringify({
      ok: false,
      stage: 'dry-run',
      task: task.id,
      domainId: task.domainId,
      sliceSource: task.sliceSource,
      arm: args.arm,
      resume: resumeState,
      seedFiles: Object.keys(task.seedFiles),
      artifacts: task.artifacts,
      promptChars: prompt.length,
      checker: { pass: verdict.pass, failures: verdict.failures },
      note: 'dry-run: artifacts absent by construction, nothing spawned, zero quota spent. Failures above are the expected missing-artifact list.',
      workspace,
    }, null, 2));
    return 0;
  }

  if (!args.model) {
    console.error(JSON.stringify({ ok: false, error: '--model <provider/model> is required for live runs (no implicit route)' }));
    return 2;
  }

  // Isolated arms need a provider route inside the scratch home:
  // import the operator's provider fragment (or a standalone
  // --provider-config file) exactly as conductor-only-run does;
  // contents are never printed. Combined runs in the real home and
  // ignores both (its config already routes).
  let providerConfig = null;
  if (args.importProviderFrom) {
    try {
      const parsed = JSON.parse(fs.readFileSync(args.importProviderFrom, 'utf8').replace(/^\uFEFF/, ''));
      providerConfig = extractProviderConfig(parsed, args.model);
    } catch (e) {
      console.error(JSON.stringify({ ok: false, stage: 'provision', arm: args.arm, error: `provider import failed: ${e.message}` }));
      return 1;
    }
  }
  if (args.providerConfigPath) {
    try { providerConfig = JSON.parse(fs.readFileSync(args.providerConfigPath, 'utf8')); }
    catch (e) {
      console.error(JSON.stringify({ ok: false, stage: 'provision', arm: args.arm, error: `provider config unreadable: ${e.message}` }));
      return 1;
    }
  }

  // Phase 5 isolated arms: provision the scratch home (fail-closed
  // scans inside the provisioners); combined keeps the real home.
  let provisioned = null;
  let envHome = null;
  try {
    if (args.arm === 'conductor-only') {
      provisioned = provisionConductorOnlyHome({ home: args.home, model: args.model, providerConfig, copyAuthFrom: args.copyAuthFrom });
      envHome = provisioned.home;
    } else if (args.arm === 'ecc-only') {
      provisioned = provisionEccHome({ home: args.home, model: args.model, providerConfig, eccFroms: args.eccFroms, eccSkillsDirs: args.eccSkillsDirs, eccInstructions: args.eccInstructions, copyAuthFrom: args.copyAuthFrom });
      envHome = provisioned.home;
    }
  } catch (e) {
    console.error(JSON.stringify({ ok: false, stage: 'provision', arm: args.arm, error: e.message }));
    return 1;
  }

  const { createKiloTransport } = require('./kilo-transport');
  const transport = createKiloTransport(envHome ? { envHome } : {});
  const startedAt = Date.now();
  const raw = await transport.run({
    model: args.model,
    agent: args.agent,
    task: prompt,
    workspace,
    timeoutMs: args.timeoutMs,
    stallMs: args.stallMs,
    tier: 'free',
    // Combined runs in the operator's REAL home (same rationale as the
    // protocol-5 combined arm): headless dispatch must not stall on
    // permission prompts. Isolated arms never approve (no prompts
    // arise there by construction). Scratch workspace only.
    auto: armCfg.auto,
  });
  const durationMs = Date.now() - startedAt;

  const events = Array.isArray(raw.events) ? raw.events : [];
  const dispatchOrder = [];
  for (const e of events) {
    if (e.type === 'tool_use' && e.part?.tool === 'task') {
      dispatchOrder.push(e.part?.state?.input?.subagent_type || e.part?.tool || 'task');
    }
  }
  const diagnostics = collectDiagnostics(events, { kiloLogDir: resolveKiloLogDir(envHome) });
  const { files, present } = readArtifacts(task, workspace);
  const verdict = task.check(files);
  const tests = runTestExpectation(task, workspace);
  const testsOk = !tests || (tests.pass === tests.expectedPass && tests.fail === 0);
  const ok = raw.exitCode === 0 && !raw.killed && verdict.pass && testsOk;

  const entry = {
    kind: 'domain-benchmark',
    ts: new Date().toISOString(),
    task: task.id,
    domainId: task.domainId,
    sliceSource: task.sliceSource,
    model: args.model,
    agent: args.agent,
    arm: args.arm,
    promptVersion: DOMAIN_PROMPT_VERSION,
    resume: resumeState,
    ok,
    durationMs,
    exitCode: raw.exitCode ?? null,
    killed: raw.killed || null,
    events: events.length,
    cost: raw.cost ?? null,
    costKnown: raw.costKnown ?? null,
    dispatchOrder,
    dispatchOrderFromLog: diagnostics.dispatchOrderFromLog ?? null,
    checker: verdict,
    tests,
    normalizedAgents: provisioned?.normalizedAgents ?? null,
    artifacts: present,
  };
  const resultsPath = path.resolve(args.resultsPath);
  let ledgerError = null;
  try {
    fs.mkdirSync(path.dirname(resultsPath), { recursive: true });
    fs.appendFileSync(resultsPath, JSON.stringify(entry) + '\n');
  } catch (e) {
    ledgerError = e.message;
  }

  console.log(JSON.stringify({
    ok,
    stage: 'complete',
    task: task.id,
    domainId: task.domainId,
    model: args.model,
    agent: args.agent,
    arm: args.arm,
    promptVersion: DOMAIN_PROMPT_VERSION,
    resume: resumeState,
    isolation: { home: envHome, normalizedAgents: provisioned?.normalizedAgents ?? null },
    run: {
      exitCode: raw.exitCode ?? null,
      killed: raw.killed || null,
      events: events.length,
      cost: raw.cost ?? null,
      costKnown: raw.costKnown ?? null,
      durationMs,
    },
    diagnostics,
    dispatchOrderObserved: dispatchOrder,
    checker: verdict,
    tests,
    files: present,
    ledger: { path: resultsPath, appended: !ledgerError, error: ledgerError },
    workspace,
  }, null, 2));
  return ok ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    process.exit(1);
  });
}

module.exports = { parseArgs, materialize, readArtifacts, snapshotDomainArtifacts, restoreDomainArtifacts, runTestExpectation, resolveArmConfig, main, DEFAULT_WORKSPACE, DEFAULT_RESULTS };
