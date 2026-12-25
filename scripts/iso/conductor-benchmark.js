'use strict';

// Conductor-driven benchmark entry (configuration C path) and the guarded
// entry for A/B. GATED: refuses to run without live approval, and refuses
// models absent from the verified zero-cost allowlist.
//
// C: Conductor runtime -> OpenCode adapter -> isolated OpenCode -> authorized model.
// A/B: same transport, workspace and budget guards, without Conductor orchestration.
//
// `runTrial` is exported so the real entry point can be exercised offline with a
// deterministic subprocess fixture (spawnImpl) that reproduces the JSONL interface.

const fs = require('node:fs');
const path = require('node:path');
const runtime = require('../../src/core/runtime');
const { resolveAuthorizationContext } = require('../../src/harness/authorization-context');
const { createOpenCodeAdapter } = require('../../src/adapters/opencode-adapter');
const { createLiveTransport } = require('./opencode-transport');
const { basePolicy } = require('../../src/harness/benchmark');
const { evaluateRouteEligibility } = require('../../src/harness/route-eligibility');

const ROOT = path.join(__dirname, '..', '..');
const LIMITS = { calls: 40, tokens: 200000, deadlineMs: 900000 };

function args(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--env') a.env = argv[++i];
    else if (argv[i] === '--task-file') a.taskFile = argv[++i];
    else if (argv[i] === '--trial') a.trial = Number(argv[++i]);
    else if (argv[i] === '--model') a.model = argv[++i];
    else if (argv[i] === '--provider') a.provider = argv[++i];
    else if (argv[i] === '--env-home') a.envHome = argv[++i];
    else if (argv[i] === '--live-approved') a.live = true;
  }
  return a;
}

async function probeLocalRuntime(baseURL, model) {
  const name = String(model).split('/').slice(1).join('/');
  try {
    const res = await fetch(`${baseURL.replace(/\/v1\/?$/, '')}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return { ok: false, reason: `tags status ${res.status}` };
    const body = await res.json();
    const names = (body.models || []).map((m) => m.name);
    return names.includes(name) ? { ok: true, models: names } : { ok: false, reason: `model ${name} not served (${names.join(',') || 'none'})` };
  } catch (err) {
    return { ok: false, reason: `local runtime unreachable: ${err.message}` };
  }
}

async function runTrial({ env, taskFile, trial, model = 'openrouter/nvidia/nemotron-3.5-super-vl:free', provider, live = false, spawnImpl, limits = LIMITS, deadlineAt: deadlineOverride, routeRegistry, localRuntimeAvailable, envHome: envHomeOverride, nowMs, trustedSources, testMode = false }) {
  if (!live) { console.error('live inference is gated: pass --live-approved only after isolation, adapter behavior and zero-cost safeguards are verified'); return { code: 2 }; }
  if (!['A', 'B', 'C'].includes(env) || !taskFile || !trial) { console.error('usage: --env A|B|C --task-file <file> --trial <n> [--model <m>] --live-approved'); return { code: 2 }; }
  // Authorization context: production rejects injected clock/trust outright, so
  // a synthetic fixture can never authorise a production dispatch.
  const auth = resolveAuthorizationContext({ testMode, nowMs, trustedSources });
  if (!auth.ok) { console.error(`refusing: ${auth.reason}`); return { code: 2, auth }; }
  const allow = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', 'zero-cost-models.json'), 'utf8'));
  if (!allow.models.includes(model)) { console.error(`refusing: ${model} is not in the verified zero-cost allowlist`); return { code: 2 }; }
  const registry = routeRegistry ?? JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', 'conductor-route-registry.json'), 'utf8')).routes;
  const record = registry.find((r) => r && r.model === model);
  let probe;
  if (localRuntimeAvailable === undefined && record && record.classification === 'PREVENTIVE_LOCAL') {
    probe = await probeLocalRuntime(record.baseURL, model);
  }
  const gate = evaluateRouteEligibility({
    model,
    registry,
    nowMs: auth.nowMs,
    trustedSources: auth.trustedSources,
    localRuntimeAvailable: localRuntimeAvailable ?? (probe ? () => probe.ok : undefined)
  });
  if (!gate.eligible) {
    const detail = probe && !probe.ok ? ` (${probe.reason})` : '';
    console.error(`refusing: ${model} failed the zero-cost gate (${gate.classification}): ${gate.reason}${detail}`);
    return { code: 2, gate };
  }

  const trialId = `${env}-${path.basename(taskFile, '.md')}-trial${trial}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const outDir = path.join(ROOT, 'evidence', 'benchmark-runs', trialId);
  if (fs.existsSync(outDir)) { console.error(`refusing to overwrite existing trial evidence: ${outDir}`); return { code: 2 }; }
  fs.mkdirSync(outDir, { recursive: true });
  const workspace = path.join(outDir, 'workspace');
  // Trial-wide absolute deadline: fixed once, never restarted per dispatch.
  const deadlineAt = deadlineOverride ?? (Date.now() + limits.deadlineMs);
  // Zero-cost provenance must be a CURRENT verification record, not a name or a
  // historical ledger entry. Prefer the record the gate just validated, then the
  // allowlist snapshot, then a normalized fallback.
  const provenance = (record && record.provenance && record.provenance.verifiedAt)
    ? record.provenance
    : (allow.provenance && typeof allow.provenance === 'object' && allow.provenance.verifiedAt)
      ? allow.provenance
      : { source: 'evidence/zero-cost-models.json', verifiedAt: allow.generatedAt, maxAgeMs: 86400000 };

  // Identical starting repository copy per trial.
  fs.cpSync(path.join(ROOT, 'fixtures', 'repo-template'), workspace, { recursive: true });
  const task = fs.readFileSync(taskFile, 'utf8');
  const envHome = envHomeOverride ?? (env === 'B' ? null : path.join(ROOT, 'session-state', 'iso', env));
  const transport = createLiveTransport({ envHome, model, provider, limits, rawDir: outDir, spawnImpl });
  const started = Date.now();

  if (env === 'C') {
    const r = await runtime.runWorkflow({
      runId: trialId,
      text: task,
      policy: basePolicy(),
      ledgerDir: path.join(outDir, 'ledger'),
      workspace,
      adapterFactory: () => createOpenCodeAdapter({ transport, model, zeroCostModels: allow.models, zeroCostProvenance: provenance, deadlineAt, limits, nowMs: auth.nowMs, trustedSources: auth.trustedSources }),
      budgets: limits
    });
    fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ trialId, env, outcome: r.outcome, metrics: r.metrics, reasons: r.reasons, roles: r.steps.map((s) => s.role) }, null, 2));
    console.log(`C ${trialId}: ${r.outcome} calls=${r.metrics.simulatedExecutionCalls}`);
    return { code: r.outcome === 'accepted' ? 0 : 1, trialId, outDir };
  }

  const res = await transport.run({ task, workspace, deadlineAt });
  fs.writeFileSync(path.join(outDir, 'raw.jsonl'), res.events.map((e) => JSON.stringify(e)).join('\n'));
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ trialId, env, killed: res.killed, exitCode: res.exitCode, durationMs: Date.now() - started }, null, 2));
  console.log(`${env} ${trialId}: exit=${res.exitCode} killed=${res.killed || 'no'}`);
  const unsuccessful = Boolean(res.killed) || res.exitCode !== 0;
  return { code: unsuccessful ? 1 : 0, trialId, outDir };
}

async function main() {
  const a = args(process.argv.slice(2));
  const r = await runTrial({ env: a.env, taskFile: a.taskFile, trial: a.trial, model: a.model, provider: a.provider, envHome: a.envHome, live: a.live });
  return r.code;
}

module.exports = { runTrial, probeLocalRuntime, ROOT, LIMITS };

if (require.main === module) main().then((code) => { process.exitCode = code; });
