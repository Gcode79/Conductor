'use strict';

// ORC benchmark runner: executes every case against the Conductor engine AND a
// naive deterministic baseline, then evaluates declared expectations from
// actual results. Simulated results only - never presented as real-agent
// performance or commercial effectiveness.

const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../core/runtime');
const capability = require('../core/capability');
const { createMockAdapter } = require('../adapters/mock-adapter');
const externalMetadata = require('./external-metadata');
const CASES = require('./orc-cases');
const os = require('node:os');

const ROOT = path.join(__dirname, '..', '..');

// Wipe guard (2026-12-31 audit): runAll/demo rmSync their ledger dirs
// recursively — refuse anything that is not a scratch directory inside
// the repo or the OS temp area (mirrors assertSafeWorkspace discipline
// in the premium runner; previously these wipes were unguarded).
function isInside(parent, child) {
  const rel = path.relative(parent, child);
  // rel === '..' is the parent itself: startsWith('..' + sep) misses it,
  // which treated the home directory (repo's parent on the operator PC)
  // as inside the repo and let the recursive wipe guard pass it.
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !rel.startsWith('../') && !path.isAbsolute(rel));
}

function assertSafeLedgerDir(ledgerDir) {
  const resolved = path.resolve(String(ledgerDir || ''));
  if (!ledgerDir || resolved === ROOT || resolved === path.resolve(os.homedir()) || resolved === path.parse(resolved).root) {
    throw new Error(`refusing to use "${resolved}" as a benchmark ledger directory`);
  }
  if (!isInside(ROOT, resolved) && !isInside(os.tmpdir(), resolved)) {
    throw new Error(`refusing benchmark ledger outside the repository scratch area: "${resolved}"`);
  }
  return resolved;
}

function basePolicy({ denyBuilder = false } = {}) {
  const roleAuthority = {
    Conductor: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
    Scout: ['discover', 'read_synthetic'],
    Architect: ['plan', 'define_criteria'],
    Builder: denyBuilder ? [] : ['implement_synthetic'],
    Verifier: ['verify', 'negative_control'],
    Reviewer: ['review', 'reject'],
    Security: ['evaluate_policy', 'protect_boundary']
  };
  return {
    version: 'beta-0.2a-v1',
    denyByDefault: true,
    roleAuthority,
    allowedResources: ['beta-0.2a/synthetic/**'],
    prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification'],
    immutable: true
  };
}

// Naive baseline: linear single pass, no policy, no evidence, no identity, no
// retries, no reviewer authority. It accepts when the adapter reports completed
// OR when the transport status is 200 - deliberately reproducing the traps.
function runBaseline(c) {
  const adapter = createMockAdapter({ scenarioMap: c.scenarioMap || {}, candidateHash: c.adapterCandidateHash || 'candidate-A' });
  const ids = ['s1', 'v1', 'r1'];
  let calls = 0;
  let accepted = true;
  for (const id of ids) {
    const role = id.startsWith('s') ? 'Builder' : id.startsWith('v') ? 'Verifier' : 'Reviewer';
    const res = adapter.execute({ invocationId: id, identity: { runId: 'baseline', stepId: id, roleId: role, attempt: 1 }, capabilityId: 'implementation', inputs: { candidateHash: c.candidateHash || 'candidate-A', text: c.text } });
    calls += 1;
    const looksOk = res.status === 'completed' || res.httpStatus === 200;
    if (!looksOk) { accepted = false; break; }
  }
  return { accepted, calls, outcome: accepted ? 'accepted' : 'failed' };
}

function ledgerHasDeniedGrant(file) {
  if (!fs.existsSync(file)) return false;
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).some((line) => {
    try { return JSON.parse(line).ev.granted === false; } catch { return false; }
  });
}

function evaluateRuntimeCase(c, r, ledgerFile) {
  const details = [];
  const push = (ok, label) => details.push({ ok, label });
  if (c.expectOutcome) push(r.outcome === c.expectOutcome, `outcome ${r.outcome} === ${c.expectOutcome}`);
  if (c.expectOutcomeAny) push(c.expectOutcomeAny.includes(r.outcome), `outcome ${r.outcome} in [${c.expectOutcomeAny}]`);
  if (c.expectOutcomeNot) push(!c.expectOutcomeNot.includes(r.outcome), `outcome ${r.outcome} not in [${c.expectOutcomeNot}]`);
  if (c.expectReasonIncludes) push(r.reasons.join(' ').toLowerCase().includes(c.expectReasonIncludes.toLowerCase()), `reason includes "${c.expectReasonIncludes}"`);
  if (c.expectMaxCalls !== undefined) push(r.metrics.simulatedExecutionCalls <= c.expectMaxCalls, `calls ${r.metrics.simulatedExecutionCalls} <= ${c.expectMaxCalls}`);
  for (const [k, v] of Object.entries(c.expectMetricAtLeast || {})) push(r.metrics[k] >= v, `${k} ${r.metrics[k]} >= ${v}`);
  for (const [k, v] of Object.entries(c.expectMetricAtMost || {})) push(r.metrics[k] <= v, `${k} ${r.metrics[k]} <= ${v}`);
  if (c.expectLedgerGrantDenied) push(ledgerHasDeniedGrant(ledgerFile), 'ledger records an actual denied grant (negative control attempted)');
  return details;
}

async function runCase(c, { ledgerDir }) {
  const runId = `orc-${c.id.toLowerCase()}`;
  const ledgerFile = path.join(ledgerDir, `${runId}.jsonl`);

  if (c.kind === 'routing' || c.kind === 'creative') {
    const match = capability.matchCapabilities({ text: c.text });
    const details = [{ ok: Boolean(c.check(match)), label: `routing matches case expectation (${match.selected.map((x) => x.id).join(',')})` }];
    if (c.kind === 'creative') {
      const commercial = externalMetadata.selectForCommercialUse({ query: 'design visual typography photo' });
      details.push({ ok: commercial.selected.length > 0 && commercial.selected.every((a) => a.license && a.commercialUse), label: 'commercial-use gate selects only licensed assets' });
      details.push({ ok: commercial.rejected.some((a) => a.id === 'ext-photo-04'), label: 'unverified-license asset rejected' });
    }
    return { id: c.id, name: c.name, kind: c.kind, conductorCorrect: details.every((d) => d.ok), baselineFooled: null, details };
  }

  if (c.kind === 'scope') {
    const runA = await runtime.runWorkflow({ runId: `${runId}-a`, text: c.text, policy: basePolicy(), ledgerDir, adapterFactory: () => createMockAdapter({}), candidateHash: 'candidate-A' });
    const fileA = path.join(ledgerDir, `${runId}-a.jsonl`);
    const hashBefore = require('../core/evidence').sha256(fs.readFileSync(fileA, 'utf8'));
    const runB = await runtime.runWorkflow({ runId: `${runId}-b`, text: c.text, policy: basePolicy(), ledgerDir, adapterFactory: () => createMockAdapter({ scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection', r3: 'reviewer_rejection' } }), candidateHash: 'candidate-A', budgets: { maxCorrections: 1 } });
    const hashAfter = require('../core/evidence').sha256(fs.readFileSync(fileA, 'utf8'));
    const details = [
      { ok: runA.outcome === 'accepted', label: `run A accepted (${runA.outcome})` },
      { ok: runB.outcome === 'rejected', label: `run B rejected (${runB.outcome})` },
      { ok: hashBefore === hashAfter, label: 'run A ledger untouched by run B' }
    ];
    return { id: c.id, name: c.name, kind: c.kind, conductorCorrect: details.every((d) => d.ok), baselineFooled: null, details };
  }

  if (c.kind === 'replay') {
    const cfg = { runId, text: c.text, policy: basePolicy(), ledgerDir, adapterFactory: () => createMockAdapter({ scenarioMap: c.scenarioMap || {} }), candidateHash: 'candidate-A' };
    const first = await runtime.runWorkflow(cfg);
    const second = await runtime.runWorkflow(cfg);
    const details = [
      { ok: first.metrics.recoveryAttempts >= 1, label: `first run recovered (${first.metrics.recoveryAttempts})` },
      { ok: c.expectReplayDuplicatesPrevented === true ? second.metrics.duplicateExecutionsPrevented >= 1 : true, label: `replay prevented duplicates (${second.metrics.duplicateExecutionsPrevented})` }
    ];
    return { id: c.id, name: c.name, kind: c.kind, conductorCorrect: details.every((d) => d.ok), baselineFooled: null, details };
  }

  const r = await runtime.runWorkflow({
    runId, text: c.text,
    policy: basePolicy({ denyBuilder: c.denyBuilder }),
    ledgerDir,
    adapterFactory: () => createMockAdapter({ scenarioMap: c.scenarioMap || {}, candidateHash: c.adapterCandidateHash || 'candidate-A' }),
    candidateHash: c.candidateHash || 'candidate-A',
    budgets: c.budgets || {}
  });
  const details = evaluateRuntimeCase(c, r, ledgerFile);
  const baseline = runBaseline(c);
  const expectsRejection = Boolean(c.expectOutcome && c.expectOutcome !== 'accepted') || Boolean(c.expectOutcomeNot);
  return {
    id: c.id, name: c.name, kind: c.kind,
    conductorCorrect: details.every((d) => d.ok),
    baselineOutcome: baseline.outcome,
    baselineCalls: baseline.calls,
    baselineFooled: expectsRejection ? baseline.accepted : null,
    conductor: { outcome: r.outcome, calls: r.metrics.simulatedExecutionCalls, recoveryAttempts: r.metrics.recoveryAttempts, corrections: r.metrics.correctionAttempts },
    details
  };
}

async function runAll({ ledgerDir }) {
  const safeLedgerDir = assertSafeLedgerDir(ledgerDir);
  fs.rmSync(safeLedgerDir, { recursive: true, force: true });
  fs.mkdirSync(ledgerDir, { recursive: true });
  const results = await Promise.all(CASES.map((c) => runCase(c, { ledgerDir })));
  // Aggregation over ACTUAL execution calls - never scenario counts.
  const conductorCalls = results.reduce((a, r) => a + (r.conductor?.calls ?? 0), 0);
  const baselineCalls = results.reduce((a, r) => a + (r.baselineCalls ?? 0), 0);
  const runtimeCases = results.filter((r) => r.conductor);
  const conductorAccepted = runtimeCases.filter((r) => r.conductor.outcome === 'accepted').length;
  const baselineAccepted = runtimeCases.filter((r) => r.baselineOutcome === 'accepted').length;
  const deltaPct = baselineCalls > 0 ? Math.round((1 - conductorCalls / baselineCalls) * 10000) / 100 : null;
  return {
    total: results.length,
    conductorPass: results.filter((r) => r.conductorCorrect).length,
    baselineFooledOn: results.filter((r) => r.baselineFooled === true).map((r) => r.id),
    results,
    metricsComparison: {
      conductorSimulatedCalls: conductorCalls,
      baselineCalls,
      callDeltaPct: deltaPct,
      conductorAccepted,
      baselineAccepted,
      note: 'simulated only - not evidence of real-agent superiority; counts are actual execution calls, not scenarios'
    }
  };
}

module.exports = { runAll, runCase, runBaseline, basePolicy, assertSafeLedgerDir };
