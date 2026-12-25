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

const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { basePolicy } = require('../src/harness/benchmark');

function parseArgs(argv) {
  const args = { task: null, scenarioMap: {}, budgets: {}, json: false, demo: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--task') args.task = argv[++i];
    else if (a === '--json') args.json = true;
    else if (a === '--demo') args.demo = true;
    else if (a === '--scenario') { const [k, v] = String(argv[++i]).split('='); args.scenarioMap[k] = v; }
    else if (a === '--budgets') { for (const kv of String(argv[++i]).split(',')) { const [k, v] = kv.split('='); args.budgets[k] = Number(v); } }
  }
  return args;
}

async function runOne({ task, scenarioMap = {}, budgets = {}, runId }) {
  const ledgerDir = path.join(__dirname, '..', 'evidence', 'conductor-runtime', 'ledgers');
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
  const args = parseArgs(process.argv.slice(2));
  if (args.demo) {
    const scenarios = [
      { name: 'accepted: clean run', scenarioMap: {} },
      { name: 'rejected: invalid evidence', scenarioMap: { s1: 'invalid_evidence' } },
      { name: 'recovered: interrupted once', scenarioMap: { s1: 'interrupted_once' } },
      { name: 'blocked: absolute deadline', scenarioMap: { s1: 'slow' }, budgets: { deadlineMs: 1 } },
      { name: 'rejected: reviewer authority', scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } },
      { name: 'blocked: cumulative budget', scenarioMap: {}, budgets: { calls: 1 } }
    ];
    let n = 0;
    for (const sc of scenarios) {
      const r = await runOne({ task: 'implement a small parser function', scenarioMap: sc.scenarioMap, budgets: sc.budgets, runId: `conductor-cli-demo-${++n}` });
      console.log(`${sc.name.padEnd(38)} -> ${brief(r)}`);
    }
    return 0;
  }
  if (!args.task) {
    console.error('usage: conductor-cli.js --task "<task>" [--scenario step=name ...] [--budgets k=v,...] [--json] | --demo');
    return 2;
  }
  const r = await runOne({ task: args.task, scenarioMap: args.scenarioMap, budgets: args.budgets, runId: `conductor-cli-${Date.now()}` });
  if (args.json) console.log(JSON.stringify(r, null, 2));
  else { console.log(brief(r)); if (r.reasons.length) console.log('reasons:', r.reasons.join(' | ')); }
  return r.outcome === 'accepted' ? 0 : 1;
}

main().then((code) => { process.exitCode = code; });
