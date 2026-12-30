'use strict';

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  parseJsonl,
  classifyDomainRow,
  classifyComparisonRow,
  testsPass,
  medianDurationMs,
  summarizeDomainRows,
  summarizeComparisonRows,
  analyzeLedgerTexts,
} = require('../scripts/iso/analyze-benchmark-ledgers');

// Fixtures mirror the real ledger row shapes:
// domain rows from domain-benchmark-run.js main(); comparison rows from
// buildLedgerEntry in conductor-only-run.js.
const MODEL = 'omniroute/gemini/gemini-3.1-flash-lite';

function domainRow(overrides = {}) {
  return {
    kind: 'domain-benchmark',
    ts: '2026-12-30T01:15:00.000Z',
    task: 'frontend-component-a11y',
    domainId: 'frontend-engineering',
    sliceSource: 'frozen',
    model: MODEL,
    agent: 'orchestrator',
    arm: 'ecc-only',
    promptVersion: 3,
    resume: 'miss',
    ok: false,
    durationMs: 181678,
    exitCode: 1,
    killed: 'stalled: no output for 180000ms',
    events: 0,
    cost: 0,
    costKnown: false,
    dispatchOrder: [],
    dispatchOrderFromLog: [],
    checker: { pass: false, failures: ['component.html: missing'] },
    tests: null,
    normalizedAgents: 68,
    artifacts: {},
    ...overrides,
  };
}

function comparisonRow(overrides = {}) {
  return {
    protocolVersion: 5,
    label: 'slugify',
    arm: 'combined',
    agent: null,
    task: 'slugify',
    model: MODEL,
    tier: 'standard',
    ok: false,
    durationMs: 601000,
    exitCode: null,
    killed: 'timeout',
    events: 12,
    cost: null,
    costKnown: false,
    dispatchOrder: ['conductor-builder'],
    dispatchOrderFromLog: ['conductor-builder', 'conductor-verifier'],
    negativeControlVerified: false,
    eccHitsInHome: null,
    eccInEventStream: null,
    filesOk: true,
    tests: { pass: 4, fail: 0 },
    resultBlockPresent: false,
    quotesPresent: null,
    resume: null,
    ...overrides,
  };
}

describe('parseJsonl', () => {
  test('parses rows, skips blanks, collects malformed lines with numbers', () => {
    const text = [JSON.stringify({ a: 1 }), '', '  ', '{not json', JSON.stringify({ b: 2 }), '[1,2]'].join('\n');
    const { rows, errors } = parseJsonl(text);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0], { a: 1 });
    assert.equal(errors.length, 2);
    assert.equal(errors[0].line, 4);
    assert.equal(errors[1].line, 6);
    assert.match(errors[1].error, /not a JSON object/);
  });

  test('empty text yields no rows and no errors', () => {
    assert.deepEqual(parseJsonl(''), { rows: [], errors: [] });
    assert.deepEqual(parseJsonl('\n\n'), { rows: [], errors: [] });
  });
});

describe('classifyDomainRow', () => {
  test('ok row is pass', () => {
    assert.equal(classifyDomainRow(domainRow({ ok: true, events: 42, killed: null })), 'pass');
  });

  test('0-event row is startup-null even when stall-killed', () => {
    assert.equal(classifyDomainRow(domainRow()), 'startup-null');
  });

  test('stall-killed row with events is mid-run-stall', () => {
    assert.equal(classifyDomainRow(domainRow({ events: 10 })), 'mid-run-stall');
  });

  test('checker-pass but not ok is checker-pass-not-ok', () => {
    const row = domainRow({
      events: 30, killed: null, exitCode: 1,
      checker: { pass: true, failures: [] },
      tests: { expectedPass: 6, pass: 3, fail: 3 },
    });
    assert.equal(classifyDomainRow(row), 'checker-pass-not-ok');
  });

  test('completed run with checker fail is checker-fail', () => {
    const row = domainRow({ events: 30, killed: null, exitCode: 1 });
    assert.equal(classifyDomainRow(row), 'checker-fail');
  });
});

describe('classifyComparisonRow', () => {
  test('files-ok non-ok row is files-ok-not-ok', () => {
    assert.equal(classifyComparisonRow(comparisonRow()), 'files-ok-not-ok');
  });

  test('0-event row is startup-null', () => {
    assert.equal(classifyComparisonRow(comparisonRow({ events: 0, filesOk: false })), 'startup-null');
  });
});

describe('testsPass', () => {
  test('null tests unevaluated', () => {
    assert.equal(testsPass({ tests: null }), null);
    assert.equal(testsPass({}), null);
  });

  test('domain counts against expectedPass', () => {
    assert.equal(testsPass({ tests: { expectedPass: 6, pass: 6, fail: 0 } }), true);
    assert.equal(testsPass({ tests: { expectedPass: 6, pass: 3, fail: 3 } }), false);
    assert.equal(testsPass({ tests: { expectedPass: 6, pass: 6, fail: 1 } }), false);
  });

  test('comparison counts without expectedPass', () => {
    assert.equal(testsPass({ tests: { pass: 4, fail: 0 } }), true);
    assert.equal(testsPass({ tests: { pass: 0, fail: 4 } }), false);
  });

  test('boolean pass passes through', () => {
    assert.equal(testsPass({ tests: { pass: true } }), true);
    assert.equal(testsPass({ tests: { pass: false } }), false);
  });
});

describe('medianDurationMs', () => {
  test('odd, even, empty, and non-finite filtering', () => {
    assert.equal(medianDurationMs([30, 10, 20]), 20);
    assert.equal(medianDurationMs([10, 20]), 15);
    assert.equal(medianDurationMs([]), null);
    assert.equal(medianDurationMs([null, 100, undefined]), 100);
  });
});

describe('summarizeDomainRows', () => {
  test('groups by arm|task with resume, dispatch, and quota attribution', () => {
    const rows = [
      // frontend ecc complete (ok:true, full chain)
      domainRow({
        ok: true, events: 42, killed: null, exitCode: 0, durationMs: 460515,
        checker: { pass: true, failures: [] },
        ts: '2026-12-30T01:15:00.000Z',
        dispatchOrder: ['tdd-guide'],
        dispatchOrderFromLog: ['tdd-guide', 'e2e-runner', 'code-reviewer'],
      }),
      // frontend ecc attempt 1: dispatch-reaching mid-run stall, checker fail
      domainRow({ events: 25, durationMs: 326883, ts: '2026-12-30T00:58:00.000Z', dispatchOrderFromLog: ['tdd-guide'] }),
      // frontend conductor startup nulls x2 (different arm group)
      domainRow({ arm: 'conductor-only', agent: 'conductor', ts: '2026-12-30T01:20:43.000Z' }),
      domainRow({ arm: 'conductor-only', agent: 'conductor', ts: '2026-12-30T01:27:00.000Z' }),
      // nurture ecc resume-applied completion
      domainRow({
        task: 'nurture-suppression', arm: 'ecc-only', ok: true, resume: 'applied',
        events: 20, killed: null, exitCode: 0, durationMs: 281692,
        checker: { pass: true, failures: [] }, ts: '2026-12-29T17:58:00.000Z',
      }),
      // backend conductor checker-pass tests-fail (pin class)
      domainRow({
        task: 'backend-failing-test-fix', arm: 'conductor-only', agent: 'conductor',
        events: 35, killed: null, exitCode: 1, durationMs: 317129,
        checker: { pass: true, failures: [] },
        tests: { expectedPass: 6, pass: 6, fail: 0 },
        ts: '2026-12-30T00:52:00.000Z',
      }),
    ];
    const s = summarizeDomainRows(rows);
    assert.equal(s.totals.rows, 6);
    assert.equal(s.totals.okRuns, 2);
    assert.equal(s.totals.startupNullRuns, 2);
    assert.equal(s.totals.midRunStallRuns, 1);
    assert.equal(s.totals.resumeAppliedRuns, 1);
    assert.equal(s.totals.resumeAppliedOkRuns, 1);
    assert.equal(s.totals.classifications['checker-pass-not-ok'], 1); // backend row: checker pass, ok false
    assert.equal(s.totals.checkerPassRuns, 3);

    const frontendEcc = s.groups.find((g) => g.arm === 'ecc-only' && g.task === 'frontend-component-a11y');
    assert.equal(frontendEcc.runs, 2);
    assert.equal(frontendEcc.okRuns, 1);
    assert.equal(frontendEcc.dispatchReachingRuns, 2);
    assert.equal(frontendEcc.medianDurationMs, Math.round((326883 + 460515) / 2));
    assert.equal(frontendEcc.firstTs, '2026-12-30T00:58:00.000Z');
    assert.equal(frontendEcc.lastTs, '2026-12-30T01:15:00.000Z');
    assert.deepEqual(frontendEcc.models, [MODEL]);

    const frontendConductor = s.groups.find((g) => g.arm === 'conductor-only' && g.task === 'frontend-component-a11y');
    assert.equal(frontendConductor.runs, 2);
    assert.equal(frontendConductor.startupNullRuns, 2);
    assert.equal(frontendConductor.dispatchReachingRuns, 0);
    assert.equal(frontendConductor.classifications['startup-null'], 2);

    const backend = s.groups.find((g) => g.task === 'backend-failing-test-fix');
    assert.equal(backend.testsEvaluatedRuns, 1);
    assert.equal(backend.testsPassRuns, 1);
    assert.equal(backend.checkerPassRuns, 1);
    assert.equal(backend.okRuns, 0);

    const eccArm = s.byArm.find((a) => a.arm === 'ecc-only');
    assert.equal(eccArm.runs, 3);
    assert.equal(eccArm.okRuns, 2);
  });
});

describe('summarizeComparisonRows', () => {
  test('groups by protocol|arm|task|model with resume attribution', () => {
    const rows = [
      comparisonRow({ ok: true, killed: null, negativeControlVerified: true, resultBlockPresent: true, resume: 'applied' }),
      comparisonRow({ events: 0, filesOk: false, dispatchOrder: [], dispatchOrderFromLog: [], killed: 'stalled: no output for 180000ms' }),
      comparisonRow({ arm: 'conductor-only', task: 'median3', label: 'median3', events: 0, filesOk: false, dispatchOrder: [], dispatchOrderFromLog: [] }),
    ];
    const s = summarizeComparisonRows(rows);
    assert.equal(s.totals.rows, 3);
    assert.equal(s.totals.okRuns, 1);
    assert.equal(s.totals.resumeAppliedRuns, 1);
    assert.equal(s.totals.resumeAppliedOkRuns, 1);
    assert.equal(s.totals.negativeControlVerifiedRuns, 1);
    assert.equal(s.totals.startupNullRuns, 2);
    const combined = s.groups.find((g) => g.arm === 'combined');
    assert.equal(combined.runs, 2);
    assert.equal(combined.classifications['pass'], 1);
    assert.equal(combined.classifications['startup-null'], 1);
    const conductor = s.groups.find((g) => g.arm === 'conductor-only');
    assert.equal(conductor.protocolVersion, 5);
    assert.equal(conductor.startupNullRuns, 1);
  });
});

describe('analyzeLedgerTexts', () => {
  test('null inputs stay null; parse errors surface per ledger', () => {
    const out = analyzeLedgerTexts({ domainText: null, comparisonText: '{"ok":true}\nbroken\n' });
    assert.equal(out.domain, null);
    assert.equal(out.comparison.totals.rows, 1);
    assert.equal(out.comparison.parseErrors.length, 1);
    assert.equal(out.comparison.parseErrors[0].line, 2);
  });
});

describe('CLI', () => {
  const scratch = path.join(__dirname, '..', 'sandbox', 'generated', 'analyze-ledgers-test');
  const script = path.join(__dirname, '..', 'scripts', 'iso', 'analyze-benchmark-ledgers.js');

  function runCli(args) {
    return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  }

  test('analyzes a domain ledger fixture and writes --out summary', () => {
    try {
      fs.mkdirSync(scratch, { recursive: true });
      const ledgerPath = path.join(scratch, 'domain.jsonl');
      const outPath = path.join(scratch, 'summary.json');
      const lines = [
        domainRow({ ok: true, events: 42, killed: null, checker: { pass: true, failures: [] } }),
        domainRow({ ts: '2026-12-30T01:20:43.000Z' }),
      ].map((r) => JSON.stringify(r));
      fs.writeFileSync(ledgerPath, lines.join('\n') + '\n');
      const res = runCli(['--domain', ledgerPath, '--out', outPath]);
      assert.equal(res.status, 0, res.stderr);
      const summary = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      assert.equal(summary.domain.totals.rows, 2);
      assert.equal(summary.domain.totals.okRuns, 1);
      assert.equal(summary.domain.totals.startupNullRuns, 1);
      assert.equal(summary.comparison, null);
      const stdout = JSON.parse(res.stdout);
      assert.equal(stdout.domain.totals.rows, 2);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test('missing ledger file exits 1 with ok:false', () => {
    const res = runCli(['--domain', path.join(scratch, 'does-not-exist.jsonl')]);
    assert.equal(res.status, 1);
    const body = JSON.parse(res.stderr);
    assert.equal(body.ok, false);
    assert.match(body.error, /not found/);
  });

  test('no ledger arguments exits 2', () => {
    const res = runCli([]);
    assert.equal(res.status, 2);
  });
});
