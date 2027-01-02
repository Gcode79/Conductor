'use strict';

// Conductor CLI: the deterministic offline entry point that executes the
// Conductor orchestration runtime (planning, dispatch, role selection,
// resource enforcement, verification, recovery) with the mock adapter.
// No inference, no network, no external services.
//
// Usage:
//   node scripts/conductor-cli.js --task "implement a small parser function"
//   node scripts/conductor-cli.js --task "..." --scenario r1=reviewer_rejection --budgets maxCorrections=1
//   node scripts/conductor-cli.js --task "..." --json
//   node scripts/conductor-cli.js --demo            (all six demonstration scenarios)
//
// Deterministic offline mock entry point: explicitly opts into the
// runtime's test mode (see scripts/demo.js). A production entry point must
// supply a real accountability context instead of copying this.
if (process.env.CONDUCTOR_TEST_MODE === undefined) process.env.CONDUCTOR_TEST_MODE = '1';

const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

const USAGE = 'usage: conductor-cli.js --task "<task>" [--scenario step=name ...] [--budgets k=v,...] [--json] | --demo';

function parseArgs(argv) {
  const args = { task: null, scenarioMap: {}, budgets: {}, json: false, demo: false };
  const needValue = (flag, v) => {
    if (v === undefined) throw new Error(`${flag} requires a value\n${USAGE}`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--task') args.task = needValue(a, argv[++i]);
    else if (a === '--json') args.json = true;
    else if (a === '--demo') args.demo = true;
    else if (a === '-h' || a === '--help') args.help = true;
    else if (a === '--scenario') {
      const raw = String(needValue(a, argv[++i]));
      const eq = raw.indexOf('=');
      if (eq <= 0 || eq === raw.length - 1) throw new Error(`--scenario expects step=name, got "${raw}"\n${USAGE}`);
      args.scenarioMap[raw.slice(0, eq)] = raw.slice(eq + 1);
    } else if (a === '--budgets') {
      for (const kv of String(needValue(a, argv[++i])).split(',')) {
        const eq = kv.indexOf('=');
        const value = eq > 0 ? Number(kv.slice(eq + 1)) : NaN;
        if (eq <= 0 || !Number.isInteger(value) || value < 0) {
          throw new Error(`--budgets expects key=non-negative-integer pairs, got "${kv}"\n${USAGE}`);
        }
        args.budgets[kv.slice(0, eq)] = value;
      }
    } else {
      throw new Error(`unknown argument "${a}"\n${USAGE}`);
    }
  }
  return args;
}

async function runOne({ task, scenarioMap = {}, budgets = {}, runId }) {
  // Scratch output outside the tracked evidence tree (see scripts/demo.js).
  const ledgerDir = path.join(__dirname, '..', 'local-out', 'conductor-runtime', 'ledgers');
  return await runtime.runWorkflow({
    runId,
    text: task,
    policy: basePolicy(),
    ledgerDir,
    adapterFactory: () => createMockAdapter({ scenarioMap }),
    budgets
  });
}

function brief(r) {
  return `${r.outcome.padEnd(9)} steps=${r.steps.map((s) => s.role).join('>') || '-'} calls=${r.metrics.simulatedExecutionCalls} recoveries=${r.metrics.recoveryAttempts} corrections=${r.metrics.correctionAttempts} dups=${r.metrics.duplicateExecutionsPrevented}`;
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`error: ${error.message}`);
    return 2;
  }
  if (args.help) {
    console.log(USAGE);
    console.log('  --demo                 run the six demonstration scenarios (non-zero exit if any misbehaves)');
    console.log('  --json                 print the full run result as JSON');
    return 0;
  }
  if (args.demo) {
    const scenarios = [
      { name: 'accepted: clean run', expect: 'accepted', scenarioMap: {} },
      { name: 'rejected: invalid evidence (repair exhausted)', expect: 'rejected', scenarioMap: { s1: 'invalid_evidence', s2: 'invalid_evidence', s3: 'invalid_evidence' } },
      { name: 'recovered: interrupted once', expect: 'accepted', scenarioMap: { s1: 'interrupted_once' } },
      { name: 'blocked: absolute deadline', expect: 'blocked', scenarioMap: { s1: 'slow' }, budgets: { deadlineMs: 1 } },
      { name: 'rejected: reviewer authority', expect: 'rejected', scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } },
      { name: 'blocked: cumulative budget', expect: 'blocked', scenarioMap: {}, budgets: { calls: 1 } }
    ];
    let n = 0;
    let failures = 0;
    for (const sc of scenarios) {
      const r = await runOne({ task: 'implement a small parser function', scenarioMap: sc.scenarioMap, budgets: sc.budgets, runId: `conductor-cli-demo-${++n}` });
      const ok = r.outcome === sc.expect;
      if (!ok) failures += 1;
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${sc.name.padEnd(38)} -> ${brief(r)}`);
    }
    return failures === 0 ? 0 : 1;
  }
  if (!args.task) {
    console.error(USAGE);
    return 2;
  }
  const r = await runOne({ task: args.task, scenarioMap: args.scenarioMap, budgets: args.budgets, runId: `conductor-cli-${Date.now()}` });
  if (args.json) console.log(JSON.stringify(r, null, 2));
  else { console.log(brief(r)); if (r.reasons.length) console.log('reasons:', r.reasons.join(' | ')); }
  return r.outcome === 'accepted' ? 0 : 1;
}

main().then((code) => { process.exitCode = code; });
