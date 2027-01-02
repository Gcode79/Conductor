'use strict';

// Conductor-driven benchmark entry (configuration C path) and the guarded
// entry for A/B. GATED: refuses to run without live approval; refuses models
// absent from the verified zero-cost allowlist UNLESS the model is an
// explicitly registered paid tier route (spendAuthorized + maxCost cap in
// the tier registry - see src/harness/model-tier-registry.js). No route ever
// falls back across tiers implicitly.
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
const { resolveTierRoute, effectiveRouteLimits, summarizeRoute } = require('../../src/harness/model-tier-registry');
const { benchmarkRunsDir } = require('./benchmark-artifacts');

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
    else if (argv[i] === '--tier-registry') a.tierRegistry = argv[++i];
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

async function runTrial({ env, taskFile, trial, model = 'openrouter/nvidia/nemotron-3.5-super-vl:free', provider, live = false, spawnImpl, limits = LIMITS, deadlineAt: deadlineOverride, routeRegistry, tierRoutes, localRuntimeAvailable, envHome: envHomeOverride, nowMs, trustedSources, testMode = false }) {
  if (!live) { console.error('live inference is gated: pass --live-approved only after isolation, adapter behavior and zero-cost safeguards are verified'); return { code: 2 }; }
  if (!['A', 'B', 'C'].includes(env) || !taskFile || !trial) { console.error('usage: --env A|B|C --task-file <file> --trial <n> [--model <m>] --live-approved'); return { code: 2 }; }
  // Authorization context: production rejects injected clock/trust outright, so
  // a synthetic fixture can never authorise a production dispatch.
  const auth = resolveAuthorizationContext({ testMode, nowMs, trustedSources });
  if (!auth.ok) { console.error(`refusing: ${auth.reason}`); return { code: 2, auth }; }
  const allow = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', 'zero-cost-models.json'), 'utf8'));
  const registry = tierRoutes ?? routeRegistry ?? JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', 'conductor-route-registry.json'), 'utf8')).routes;
  const record = registry.find((r) => r && r.model === model);
  // Tier-registry resolution engages when a tierRoutes table is supplied or
  // the route record carries a tier. Legacy records (no tier) keep the exact
  // historical zero-cost behavior below.
  const tierResolution = (tierRoutes || (record && record.tier))
    ? resolveTierRoute({ routes: registry, backend: 'opencode', model, provider })
    : null;
  if (tierResolution && !tierResolution.ok) {
    console.error(`refusing: ${tierResolution.reason}`);
    return { code: 2, gate: { eligible: false, classification: tierResolution.code, reason: tierResolution.reason } };
  }
  const isPaidTier = Boolean(tierResolution && tierResolution.ok && tierResolution.tier === 'paid');
  if (!isPaidTier && !allow.models.includes(model)) { console.error(`refusing: ${model} is not in the verified zero-cost allowlist`); return { code: 2 }; }
  let gate;
  let probe;
  if (isPaidTier) {
    // Explicitly authorized paid route: the registry record (spendAuthorized
    // + maxCost cap, validated above) is the authorization. The preventive
    // zero-cost gate does not apply - and never silently upgrades a free
    // route to paid: this branch is reachable only for a record that was
    // registered as paid up front.
    gate = { eligible: true, classification: 'PAID_AUTHORIZED', reason: `registered paid route with maxCost ${tierResolution.budget.cost}`, tier: 'paid' };
  } else {
    if (localRuntimeAvailable === undefined && record && record.classification === 'PREVENTIVE_LOCAL') {
      probe = await probeLocalRuntime(record.baseURL, model);
    }
    gate = evaluateRouteEligibility({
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
  }
  // Per-route budget intersects the trial limits (tighter bound wins).
  const effLimits = tierResolution && tierResolution.ok
    ? effectiveRouteLimits({ limits, route: tierResolution.route })
    : limits;
  const tierSummary = tierResolution && tierResolution.ok ? summarizeRoute(tierResolution.route) : null;

  const trialId = `${env}-${path.basename(taskFile, '.md')}-trial${trial}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  // Trial outputs land in the gitignored artifact store (F-03/H6);
  // the migrated historical tranche stays verifiable via
  // baseline/freeze/benchmark-runs-artifact-manifest.json.
  const outDir = path.join(benchmarkRunsDir(), trialId);
  if (fs.existsSync(outDir)) { console.error(`refusing to overwrite existing trial evidence: ${outDir}`); return { code: 2 }; }
  fs.mkdirSync(outDir, { recursive: true });
  const workspace = path.join(outDir, 'workspace');
  // Trial-wide absolute deadline: fixed once, never restarted per dispatch.
  const deadlineAt = deadlineOverride ?? (Date.now() + (effLimits.deadlineMs ?? effLimits.durationMs ?? limits.deadlineMs));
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
  const transport = createLiveTransport({
    envHome, model, provider, limits: effLimits, rawDir: outDir, spawnImpl,
    tier: tierSummary ? tierSummary.tier : 'free',
    maxCost: tierSummary ? tierSummary.budget.cost : undefined
  });
  const started = Date.now();

  if (env === 'C') {
    const r = await runtime.runWorkflow({
      runId: trialId,
      text: task,
      policy: basePolicy(),
      ledgerDir: path.join(outDir, 'ledger'),
      workspace,
      adapterFactory: () => createOpenCodeAdapter({
        transport, model, provider, zeroCostModels: allow.models, zeroCostProvenance: provenance, deadlineAt,
        limits: effLimits, nowMs: auth.nowMs, trustedSources: auth.trustedSources,
        ...(tierResolution ? { tierRoutes: registry } : {})
      }),
      budgets: (() => {
        const b = {};
        if (effLimits.calls !== undefined) b.calls = effLimits.calls;
        if (effLimits.tokens !== undefined) b.tokens = effLimits.tokens;
        const dl = effLimits.deadlineMs ?? effLimits.durationMs;
        if (dl !== undefined) b.deadlineMs = dl;
        if (effLimits.cost !== undefined) b.cost = effLimits.cost;
        return b;
      })()
    });
    fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ trialId, env, outcome: r.outcome, metrics: r.metrics, reasons: r.reasons, roles: r.steps.map((s) => s.role), tier: tierSummary }, null, 2));
    console.log(`C ${trialId}: ${r.outcome} calls=${r.metrics.simulatedExecutionCalls}`);
    return { code: r.outcome === 'accepted' ? 0 : 1, trialId, outDir };
  }

  const res = await transport.run({ task, workspace, deadlineAt });
  fs.writeFileSync(path.join(outDir, 'raw.jsonl'), res.events.map((e) => JSON.stringify(e)).join('\n'));
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ trialId, env, killed: res.killed, exitCode: res.exitCode, durationMs: Date.now() - started, tier: tierSummary, cost: res.cost, cumulativeCost: res.cumulativeCost }, null, 2));
  console.log(`${env} ${trialId}: exit=${res.exitCode} killed=${res.killed || 'no'}`);
  const unsuccessful = Boolean(res.killed) || res.exitCode !== 0;
  return { code: unsuccessful ? 1 : 0, trialId, outDir };
}

async function main() {
  const a = args(process.argv.slice(2));
  let tierRoutes;
  if (a.tierRegistry) {
    const parsed = JSON.parse(fs.readFileSync(a.tierRegistry, 'utf8'));
    tierRoutes = Array.isArray(parsed) ? parsed : parsed.routes;
  }
  const r = await runTrial({ env: a.env, taskFile: a.taskFile, trial: a.trial, model: a.model, provider: a.provider, envHome: a.envHome, live: a.live, tierRoutes });
  return r.code;
}

module.exports = { runTrial, probeLocalRuntime, ROOT, LIMITS };

if (require.main === module) main().then((code) => { process.exitCode = code; });
