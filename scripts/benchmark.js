'use strict';

// Reproducible benchmark report (async harness). Simulated results only - not
// real-agent performance or commercial evidence.
//
// Offline simulated benchmark: explicitly opts into the runtime's test mode
// (see scripts/demo.js). Production entry points must supply a real
// accountability context instead of copying this.
if (process.env.CONDUCTOR_TEST_MODE === undefined) process.env.CONDUCTOR_TEST_MODE = '1';

const fs = require('node:fs');
const path = require('node:path');
const benchmark = require('../src/harness/benchmark');

// Scratch output outside the tracked evidence tree (see scripts/demo.js).
const LEDGER = path.join(__dirname, '..', 'local-out', 'benchmark-ledgers');
const OUT = path.join(__dirname, '..', 'local-out', 'benchmark-results.json');

async function main() {
  const report = await benchmark.runAll({ ledgerDir: LEDGER });
  console.log('ORC  conductor  baseline  outcome        calls  case');
  for (const r of report.results) {
    console.log(`${r.id.padEnd(4)} ${(r.conductorCorrect ? 'PASS' : 'FAIL').padEnd(10)} ${String(r.baselineFooled === true ? 'FOOLED' : r.baselineOutcome || '-').padEnd(9)} ${String(r.conductor?.outcome || '-').padEnd(14)} ${String(r.conductor?.calls ?? '-').padEnd(6)} ${r.name}`);
  }
  console.log(`\nConductor: ${report.conductorPass}/${report.total} cases pass`);
  console.log(`Baseline fooled on: ${report.baselineFooledOn.join(', ') || 'none'}`);
  console.log(`Metrics (simulated): ${JSON.stringify(report.metricsComparison)}`);
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
  console.log(`\nSaved: ${OUT}`);
  return report.results.every((r) => r.conductorCorrect) ? 0 : 1;
}

main().then((code) => { process.exitCode = code; });
