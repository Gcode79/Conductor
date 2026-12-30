'use strict';

// analyze-benchmark-ledgers.js — Phase 6 learning prep (offline, no quota).
//
// Reads the two operator ledgers and emits a deterministic summary with
// per-row outcome attribution, including resume and quota-DNF classes:
//   domain ledger:      sandbox/generated/domain-benchmark-results.jsonl
//                       (kind:'domain-benchmark' rows, see domain-benchmark-run.js)
//   comparison ledger:  sandbox/generated/conductor-comparison-results.jsonl
//                       (protocol-5 rows, see buildLedgerEntry in conductor-only-run.js)
//
// Usage (from the repo root on the operator machine):
//   node scripts/iso/analyze-benchmark-ledgers.js --domain sandbox/generated/domain-benchmark-results.jsonl --comparison sandbox/generated/conductor-comparison-results.jsonl
//   node scripts/iso/analyze-benchmark-ledgers.js --domain sandbox/generated/domain-benchmark-results.jsonl --out sandbox/generated/phase6-summary.json
//
// Attribution classes are heuristics derived from ledger fields only (no
// Kilo log access): a 0-event non-ok row is a startup null (the primary
// never got a first token — pool state, not arm signal); a stall-killed
// row with events is a mid-run stall; a checker-pass non-ok domain row
// failed elsewhere (tests/exit). Resume attribution counts rows whose
// ledger `resume` field is 'applied', split by outcome. The harness
// checker remains the only authority for pass/fail; this tool only
// organizes what the ledgers already recorded.

const fs = require('node:fs');
const path = require('node:path');

function parseArgs(argv) {
  const out = { domain: null, comparison: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--domain') out.domain = argv[++i] ?? null;
    else if (a === '--comparison') out.comparison = argv[++i] ?? null;
    else if (a === '--out') out.out = argv[++i] ?? null;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!out.domain && !out.comparison) {
    throw new Error('at least one of --domain or --comparison is required');
  }
  return out;
}

// Parse JSONL text into rows. Blank lines are skipped; malformed lines are
// collected as {line, error} (1-based) instead of failing the whole read —
// ledger integrity is itself a Phase 6 signal.
function parseJsonl(text) {
  const rows = [];
  const errors = [];
  String(text ?? '').split('\n').forEach((line, idx) => {
    if (!line.trim()) return;
    try {
      const value = JSON.parse(line);
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        errors.push({ line: idx + 1, error: 'line is not a JSON object' });
        return;
      }
      rows.push(value);
    } catch (e) {
      errors.push({ line: idx + 1, error: e.message });
    }
  });
  return { rows, errors };
}

function isStalled(e) {
  return typeof e.killed === 'string' && e.killed.startsWith('stalled');
}

function dispatchReaching(e) {
  if (Number.isFinite(e.events) && e.events > 0) return true;
  if (Array.isArray(e.dispatchOrder) && e.dispatchOrder.length > 0) return true;
  if (Array.isArray(e.dispatchOrderFromLog) && e.dispatchOrderFromLog.length > 0) return true;
  return false;
}

// Outcome attribution for one domain-ledger row (heuristic; see header).
function classifyDomainRow(e) {
  if (e.ok === true) return 'pass';
  if (e.events === 0) return 'startup-null';
  if (isStalled(e) && Number.isFinite(e.events) && e.events > 0) return 'mid-run-stall';
  if (e.checker && e.checker.pass === true) return 'checker-pass-not-ok';
  if (e.checker && e.checker.pass === false) return 'checker-fail';
  return 'other-fail';
}

// Outcome attribution for one comparison-ledger row (heuristic; see header).
function classifyComparisonRow(e) {
  if (e.ok === true) return 'pass';
  if (e.events === 0) return 'startup-null';
  if (isStalled(e) && Number.isFinite(e.events) && e.events > 0) return 'mid-run-stall';
  if (e.filesOk === true) return 'files-ok-not-ok';
  return 'other-fail';
}

// Defensive tests verdict. Domain rows: {expectedPass, pass, fail} counts
// (or null when the task has no test expectation). Comparison rows:
// {pass, fail} counts. Returns true/false, or null when unevaluated.
function testsPass(e) {
  const t = e.tests;
  if (!t || typeof t !== 'object') return null;
  if (typeof t.pass === 'boolean') return t.pass;
  if (Number.isFinite(t.expectedPass) && Number.isFinite(t.pass)) {
    return t.pass === t.expectedPass && t.fail === 0;
  }
  if (Number.isFinite(t.pass) && Number.isFinite(t.fail)) {
    return t.fail === 0 && t.pass > 0;
  }
  return null;
}

function medianDurationMs(durations) {
  const values = durations.filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) return null;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 1 ? values[mid] : Math.round((values[mid - 1] + values[mid]) / 2);
}

function bump(map, key) {
  map[key] = (map[key] || 0) + 1;
}

function summarizeDomainRows(rows) {
  const groups = new Map();
  const byArm = new Map();
  const totals = {
    rows: 0, okRuns: 0, checkerPassRuns: 0, checkerEvaluatedRuns: 0,
    dispatchReachingRuns: 0, startupNullRuns: 0, midRunStallRuns: 0,
    resumeAppliedRuns: 0, resumeAppliedOkRuns: 0, classifications: {},
  };
  for (const e of rows) {
    const arm = e.arm || 'unknown';
    const task = e.task || 'unknown';
    const key = `${arm}|${task}`;
    if (!groups.has(key)) {
      groups.set(key, {
        arm, task, runs: 0, okRuns: 0, checkerPassRuns: 0, checkerEvaluatedRuns: 0,
        testsPassRuns: 0, testsEvaluatedRuns: 0, dispatchReachingRuns: 0,
        startupNullRuns: 0, midRunStallRuns: 0, resumeAppliedRuns: 0,
        resumeAppliedOkRuns: 0, classifications: {}, durationsMs: [],
        firstTs: null, lastTs: null, models: new Set(),
      });
    }
    if (!byArm.has(arm)) {
      byArm.set(arm, { arm, runs: 0, okRuns: 0, checkerPassRuns: 0, dispatchReachingRuns: 0, startupNullRuns: 0 });
    }
    const g = groups.get(key);
    const a = byArm.get(arm);
    const cls = classifyDomainRow(e);
    const reaching = dispatchReaching(e);
    const checkerPass = Boolean(e.checker && e.checker.pass === true);
    const checkerEvaluated = Boolean(e.checker && typeof e.checker.pass === 'boolean');
    const tPass = testsPass(e);
    const resumeApplied = e.resume === 'applied';

    g.runs += 1; a.runs += 1; totals.rows += 1;
    if (e.ok === true) { g.okRuns += 1; a.okRuns += 1; totals.okRuns += 1; }
    if (checkerEvaluated) { g.checkerEvaluatedRuns += 1; totals.checkerEvaluatedRuns += 1; }
    if (checkerPass) { g.checkerPassRuns += 1; a.checkerPassRuns += 1; totals.checkerPassRuns += 1; }
    if (tPass !== null) { g.testsEvaluatedRuns += 1; if (tPass) g.testsPassRuns += 1; }
    if (reaching) { g.dispatchReachingRuns += 1; a.dispatchReachingRuns += 1; totals.dispatchReachingRuns += 1; }
    if (cls === 'startup-null') { g.startupNullRuns += 1; a.startupNullRuns += 1; totals.startupNullRuns += 1; }
    if (cls === 'mid-run-stall') { g.midRunStallRuns += 1; totals.midRunStallRuns += 1; }
    if (resumeApplied) {
      g.resumeAppliedRuns += 1; totals.resumeAppliedRuns += 1;
      if (e.ok === true) { g.resumeAppliedOkRuns += 1; totals.resumeAppliedOkRuns += 1; }
    }
    bump(g.classifications, cls);
    bump(totals.classifications, cls);
    if (Number.isFinite(e.durationMs)) g.durationsMs.push(e.durationMs);
    if (typeof e.ts === 'string') {
      if (g.firstTs === null || e.ts < g.firstTs) g.firstTs = e.ts;
      if (g.lastTs === null || e.ts > g.lastTs) g.lastTs = e.ts;
    }
    if (e.model) g.models.add(e.model);
  }
  const groupList = [...groups.values()]
    .sort((x, y) => `${x.arm}|${x.task}`.localeCompare(`${y.arm}|${y.task}`))
    .map((g) => ({
      arm: g.arm,
      task: g.task,
      runs: g.runs,
      okRuns: g.okRuns,
      checkerPassRuns: g.checkerPassRuns,
      checkerEvaluatedRuns: g.checkerEvaluatedRuns,
      testsPassRuns: g.testsPassRuns,
      testsEvaluatedRuns: g.testsEvaluatedRuns,
      dispatchReachingRuns: g.dispatchReachingRuns,
      startupNullRuns: g.startupNullRuns,
      midRunStallRuns: g.midRunStallRuns,
      resumeAppliedRuns: g.resumeAppliedRuns,
      resumeAppliedOkRuns: g.resumeAppliedOkRuns,
      classifications: g.classifications,
      medianDurationMs: medianDurationMs(g.durationsMs),
      firstTs: g.firstTs,
      lastTs: g.lastTs,
      models: [...g.models].sort(),
    }));
  return {
    totals,
    byArm: [...byArm.values()].sort((x, y) => x.arm.localeCompare(y.arm)),
    groups: groupList,
  };
}

function summarizeComparisonRows(rows) {
  const groups = new Map();
  const totals = {
    rows: 0, okRuns: 0, dispatchReachingRuns: 0, startupNullRuns: 0,
    midRunStallRuns: 0, resumeAppliedRuns: 0, resumeAppliedOkRuns: 0,
    negativeControlVerifiedRuns: 0, classifications: {},
  };
  for (const e of rows) {
    const protocolVersion = Number.isInteger(e.protocolVersion) ? e.protocolVersion : 'legacy';
    const arm = e.arm || 'unknown';
    const task = e.task || 'unknown';
    const model = e.model || 'unknown';
    const key = `${protocolVersion}|${arm}|${task}|${model}`;
    if (!groups.has(key)) {
      groups.set(key, {
        protocolVersion, arm, task, model, runs: 0, okRuns: 0,
        negativeControlVerifiedRuns: 0, filesOkRuns: 0, resultBlockRuns: 0,
        dispatchReachingRuns: 0, startupNullRuns: 0, midRunStallRuns: 0,
        resumeAppliedRuns: 0, resumeAppliedOkRuns: 0, classifications: {}, durationsMs: [],
      });
    }
    const g = groups.get(key);
    const cls = classifyComparisonRow(e);
    g.runs += 1; totals.rows += 1;
    if (e.ok === true) { g.okRuns += 1; totals.okRuns += 1; }
    if (e.negativeControlVerified === true) { g.negativeControlVerifiedRuns += 1; totals.negativeControlVerifiedRuns += 1; }
    if (e.filesOk === true) g.filesOkRuns += 1;
    if (e.resultBlockPresent === true) g.resultBlockRuns += 1;
    if (dispatchReaching(e)) { g.dispatchReachingRuns += 1; totals.dispatchReachingRuns += 1; }
    if (cls === 'startup-null') { g.startupNullRuns += 1; totals.startupNullRuns += 1; }
    if (cls === 'mid-run-stall') { g.midRunStallRuns += 1; totals.midRunStallRuns += 1; }
    if (e.resume === 'applied') {
      g.resumeAppliedRuns += 1; totals.resumeAppliedRuns += 1;
      if (e.ok === true) { g.resumeAppliedOkRuns += 1; totals.resumeAppliedOkRuns += 1; }
    }
    bump(g.classifications, cls);
    bump(totals.classifications, cls);
    if (Number.isFinite(e.durationMs)) g.durationsMs.push(e.durationMs);
  }
  const groupList = [...groups.values()]
    .sort((x, y) => `${x.protocolVersion}|${x.arm}|${x.task}|${x.model}`.localeCompare(`${y.protocolVersion}|${y.arm}|${y.task}|${y.model}`))
    .map((g) => ({
      protocolVersion: g.protocolVersion,
      arm: g.arm,
      task: g.task,
      model: g.model,
      runs: g.runs,
      okRuns: g.okRuns,
      negativeControlVerifiedRuns: g.negativeControlVerifiedRuns,
      filesOkRuns: g.filesOkRuns,
      resultBlockRuns: g.resultBlockRuns,
      dispatchReachingRuns: g.dispatchReachingRuns,
      startupNullRuns: g.startupNullRuns,
      midRunStallRuns: g.midRunStallRuns,
      resumeAppliedRuns: g.resumeAppliedRuns,
      resumeAppliedOkRuns: g.resumeAppliedOkRuns,
      classifications: g.classifications,
      medianDurationMs: medianDurationMs(g.durationsMs),
    }));
  return { totals, groups: groupList };
}

// Pure core: texts in, summary out. Either text may be null (ledger absent).
function analyzeLedgerTexts({ domainText = null, comparisonText = null } = {}) {
  const out = { domain: null, comparison: null };
  if (domainText !== null && domainText !== undefined) {
    const { rows, errors } = parseJsonl(domainText);
    out.domain = { parseErrors: errors, ...summarizeDomainRows(rows) };
  }
  if (comparisonText !== null && comparisonText !== undefined) {
    const { rows, errors } = parseJsonl(comparisonText);
    out.comparison = { parseErrors: errors, ...summarizeComparisonRows(rows) };
  }
  return out;
}

function readLedgerFile(p, label) {
  if (!fs.existsSync(p)) throw new Error(`${label} ledger not found: ${p}`);
  return fs.readFileSync(p, 'utf8');
}

function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    return 2;
  }
  let analysis;
  try {
    analysis = analyzeLedgerTexts({
      domainText: args.domain ? readLedgerFile(path.resolve(args.domain), 'domain') : null,
      comparisonText: args.comparison ? readLedgerFile(path.resolve(args.comparison), 'comparison') : null,
    });
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message }));
    return 1;
  }
  if (args.out) {
    const outPath = path.resolve(args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(analysis, null, 2) + '\n');
  }
  console.log(JSON.stringify(analysis, null, 2));
  return 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  parseArgs,
  parseJsonl,
  classifyDomainRow,
  classifyComparisonRow,
  testsPass,
  dispatchReaching,
  medianDurationMs,
  summarizeDomainRows,
  summarizeComparisonRows,
  analyzeLedgerTexts,
  main,
};
