'use strict';

// Single reproducible demonstration of the Conductor core (async runtime).
// Run under containment: npm run demo
//
// This is an offline, mock-adapter demonstration, so it explicitly opts
// into the runtime's test mode (the same opt-in scripts/run-tests.js uses).
// Without it the production accountability gate correctly blocks every
// scenario: this entry point supplies no accountability context. Production
// entry points must NOT copy this; they must supply a real context instead.
if (process.env.CONDUCTOR_TEST_MODE === undefined) process.env.CONDUCTOR_TEST_MODE = '1';

const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');
const { assertSafeLedgerDir } = require('../src/harness/benchmark');

// Scratch output, deliberately outside the tracked evidence tree: running
// the demo must not rewrite committed ledgers.
const LEDGER_DIR = path.join(__dirname, '..', 'local-out', 'demo-ledgers');

function makePolicy({ denyBuilder = false } = {}) {
  return {
    version: 'beta-0.2a-v1',
    denyByDefault: true,
    roleAuthority: {
      Conductor: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
      Scout: ['discover', 'read_synthetic'],
      Architect: ['plan', 'define_criteria'],
      Builder: denyBuilder ? [] : ['implement_synthetic'],
      Verifier: ['verify', 'negative_control'],
      Reviewer: ['review', 'reject'],
      Security: ['evaluate_policy', 'protect_boundary']
    },
    allowedResources: ['beta-0.2a/synthetic/**'],
    prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification'],
    immutable: true
  };
}

const SCENARIOS = [
  { name: 'accepted: clean run', expect: 'accepted', scenarioMap: {} },
  { name: 'rejected: invalid evidence (repair exhausted)', expect: 'rejected', scenarioMap: { s1: 'invalid_evidence', s2: 'invalid_evidence', s3: 'invalid_evidence' } },
  { name: 'recovered: interrupted execution', expect: 'accepted', scenarioMap: { s1: 'interrupted_once' } },
  { name: 'blocked: policy denial', expect: 'blocked', scenarioMap: {}, denyBuilder: true },
  { name: 'rejected: reviewer authority', expect: 'rejected', scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection' }, budgets: { maxCorrections: 1 } },
  { name: 'blocked: absolute deadline', expect: 'blocked', scenarioMap: { s1: 'slow' }, budgets: { deadlineMs: 100 } }
];

async function main() {
  assertSafeLedgerDir(LEDGER_DIR);
  fs.rmSync(LEDGER_DIR, { recursive: true, force: true });
  console.log('Conductor Beta 0.2A - offline demonstration (deterministic mock adapter)\n');
  let failures = 0;
  for (const [i, sc] of SCENARIOS.entries()) {
    const r = await runtime.runWorkflow({
      runId: `demo-${i + 1}`,
      text: 'implement a small parser function',
      policy: makePolicy({ denyBuilder: sc.denyBuilder }),
      ledgerDir: LEDGER_DIR,
      adapterFactory: () => createMockAdapter({ scenarioMap: sc.scenarioMap }),
      budgets: sc.budgets || {}
    });
    const ok = r.outcome === sc.expect;
    if (!ok) failures += 1;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${sc.name.padEnd(38)} outcome=${r.outcome.padEnd(9)} calls=${r.metrics.simulatedExecutionCalls} recoveries=${r.metrics.recoveryAttempts} corrections=${r.metrics.correctionAttempts}`);
  }
  console.log(`\n${SCENARIOS.length - failures}/${SCENARIOS.length} demonstrations behaved as expected.`);
  return failures === 0 ? 0 : 1;
}

main().then((code) => { process.exitCode = code; });
