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
//       LIVE: dispatches the conductor workflow through the real Kilo
//       binary (scripts/iso/kilo-transport.js), then runs the task's
//       deterministic checker + declared test expectations and appends
//       to sandbox/generated/domain-benchmark-results.jsonl (kept
//       separate from the protocol-5 comparison ledger).
//
// Live runs are operator-invoked on the operator machine only, like the
// protocol-5 combined arm: real home, --auto, scratch workspace. Run
// only after a seconds-long direct call validates the route (never burn
// a full deadline against a locked/cooldown credential).

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_WORKSPACE = path.join(ROOT, 'sandbox/generated/domain-benchmark-workspace');
const DEFAULT_RESULTS = path.join(ROOT, 'sandbox/generated/domain-benchmark-results.jsonl');
const DEFAULT_TIMEOUT_MS = 900000;

const { DOMAIN_TASKS, taskById, buildDomainTaskPrompt, sha256Hex } = require('./domain-benchmark-tasks');
const { collectDiagnostics, resolveKiloLogDir } = require('./conductor-only-run');

function parseArgs(argv = []) {
  const args = {
    task: null, model: null, agent: 'conductor',
    timeoutMs: DEFAULT_TIMEOUT_MS,
    workspace: DEFAULT_WORKSPACE, resultsPath: DEFAULT_RESULTS,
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
    else if (a === '--agent') args.agent = next();
    else if (a === '--timeout-ms') args.timeoutMs = Number(next());
    else if (a === '--workspace') args.workspace = next();
    else if (a === '--results') args.resultsPath = next();
    else if (a === '--tier' || a === '--max-cost') throw new Error(`${a} not supported here (free/local routes only; no silent spend)`);
    else throw new Error(`unknown argument "${a}"`);
  }
  if (!Number.isFinite(args.timeoutMs) || args.timeoutMs <= 0) throw new Error('--timeout-ms must be a positive number');
  return args;
}

function usage() {
  console.log(`usage: node scripts/iso/domain-benchmark-run.js (--list | --task <id> [--dry-run] [--model <provider/model>] [--agent conductor] [--timeout-ms ${DEFAULT_TIMEOUT_MS}] [--workspace <dir>] [--results <path>])`);
  console.log(`tasks: ${DOMAIN_TASKS.map((t) => t.id).join(', ')}`);
  return 0;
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

  const workspace = path.resolve(args.workspace);
  materialize(task, workspace);
  const prompt = buildDomainTaskPrompt(task.id);

  if (args.dryRun) {
    const verdict = task.check({});
    console.log(JSON.stringify({
      ok: false,
      stage: 'dry-run',
      task: task.id,
      domainId: task.domainId,
      sliceSource: task.sliceSource,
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

  const { createKiloTransport } = require('./kilo-transport');
  const transport = createKiloTransport({});
  const startedAt = Date.now();
  const raw = await transport.run({
    model: args.model,
    agent: args.agent,
    task: prompt,
    workspace,
    timeoutMs: args.timeoutMs,
    tier: 'free',
    // Operator-invoked live run in the real home (same rationale as the
    // protocol-5 combined arm): headless dispatch must not stall on
    // permission prompts. Scratch workspace only.
    auto: true,
  });
  const durationMs = Date.now() - startedAt;

  const events = Array.isArray(raw.events) ? raw.events : [];
  const dispatchOrder = [];
  for (const e of events) {
    if (e.type === 'tool_use' && e.part?.tool === 'task') {
      dispatchOrder.push(e.part?.state?.input?.subagent_type || e.part?.tool || 'task');
    }
  }
  const diagnostics = collectDiagnostics(events, { kiloLogDir: resolveKiloLogDir() });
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
    ok,
    durationMs,
    exitCode: raw.exitCode ?? null,
    killed: raw.killed || null,
    events: events.length,
    cost: raw.cost ?? null,
    costKnown: raw.costKnown ?? null,
    dispatchOrder,
    checker: verdict,
    tests,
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

module.exports = { parseArgs, materialize, readArtifacts, runTestExpectation, main, DEFAULT_WORKSPACE, DEFAULT_RESULTS };
