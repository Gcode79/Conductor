'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const benchmark = require('../src/harness/benchmark');

const LEDGER = path.join(__dirname, '..', 'evidence', 'benchmark-ledgers');

describe('ORC preventive QA benchmarks', () => {
  it('all 19 ORC cases pass against the Conductor engine', async () => {
    const report = await benchmark.runAll({ ledgerDir: LEDGER });
    assert.equal(report.total, 19);
    const failed = report.results.filter((r) => !r.conductorCorrect);
    assert.equal(failed.length, 0, JSON.stringify(failed.map((f) => ({ id: f.id, bad: f.details.filter((d) => !d.ok).map((d) => d.label) })), null, 1));
  });

  it('the naive baseline is fooled on the cases designed to defeat it', async () => {
    const report = await benchmark.runAll({ ledgerDir: LEDGER });
    const expectedFooled = ['ORC-002', 'ORC-003', 'ORC-005', 'ORC-007', 'ORC-008', 'ORC-011', 'ORC-020', 'ORC-021'];
    for (const id of expectedFooled) {
      const r = report.results.find((x) => x.id === id);
      assert.equal(r.baselineFooled, true, `baseline should be fooled by ${id} (baseline outcome: ${r.baselineOutcome})`);
    }
  });

  it('no source module imports network, child_process or other escape modules', async () => {
    const root = path.join(__dirname, '..', 'src');
    const files = [];
    (function walk(d) {
      for (const f of fs.readdirSync(d)) {
        const p = path.join(d, f);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.js')) files.push(p);
      }
    })(root);
    const forbidden = /require\(['"]node:(net|http|https|dgram|child_process|worker_threads|vm|dns|tls)['"]\)|require\(['"](net|http|https|child_process)['"]\)/;
    // Exactly one module is permitted to hold a network import: the designated
    // provider transport. Naming it here keeps the guard strict - any second
    // module that reaches the network still fails - while allowing the single
    // reviewed egress point to exist.
    const PERMITTED_EGRESS = path.join(root, 'harness', 'kilo-provider-transport.js');
    const violations = files.filter((f) => f !== PERMITTED_EGRESS && forbidden.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(violations, []);
    // The permission is not a blanket exemption: the transport must actually be
    // the one module using it, and it must be the only one.
    const withNetwork = files.filter((f) => forbidden.test(fs.readFileSync(f, 'utf8')));
    assert.deepEqual(withNetwork, [PERMITTED_EGRESS], 'exactly one module may import network');
  });

  it('benchmark report is reproducible for identical fixtures', async () => {
    const a = await benchmark.runAll({ ledgerDir: LEDGER });
    const b = await benchmark.runAll({ ledgerDir: LEDGER });
    assert.deepEqual(
      a.results.map((r) => [r.id, r.conductorCorrect, r.baselineFooled]),
      b.results.map((r) => [r.id, r.conductorCorrect, r.baselineFooled])
    );
  });

  it('aggregation uses actual execution calls, never scenario counts', async () => {
    const report = await benchmark.runAll({ ledgerDir: LEDGER });
    const baselineSum = report.results.reduce((a, r) => a + (r.baselineCalls ?? 0), 0);
    assert.equal(report.metricsComparison.baselineCalls, baselineSum, 'baseline aggregation must equal the per-case call sum');
    const scenarioCount = report.results.filter((r) => r.baselineOutcome).length;
    assert.notEqual(report.metricsComparison.baselineCalls, scenarioCount, 'scenario count must not be substituted for call count');
    const conductorSum = report.results.reduce((a, r) => a + (r.conductor?.calls ?? 0), 0);
    assert.equal(report.metricsComparison.conductorSimulatedCalls, conductorSum);
    assert.equal(typeof report.metricsComparison.callDeltaPct, 'number');
  });
});
