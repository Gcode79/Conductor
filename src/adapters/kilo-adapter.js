'use strict';

// Kilo execution adapter: the same adapter interface as the OpenCode adapter,
// implemented over the Kilo CLI. The orchestration runtime is unchanged - it
// still only calls adapterFactory() and adapter.execute(req).
//
// Differences from the OpenCode adapter, all fail-closed:
//   - the backend, provider and model must be named explicitly; there is no
//     implicit default and no fallback to another backend or provider;
//   - the financial gate runs BEFORE any process is created;
//   - synthetic (test-only) route approvals are refused in production mode.
//   - agentByRole maps Conductor roles to wired Kilo agent names
//     (scripts/wire-kilo.js); unmapped roles fall back to `agent`, then the
//     role id.
//   - when `tierRoutes` is supplied, route authorization comes from the model
//     tier registry instead: free/local routes stay zero-spend fail-closed,
//     while an explicitly registered paid route with spendAuthorized and a
//     maxCost cap completes within its cumulative spend budget. There is no
//     implicit tier fallback in either mode.

const { sha256 } = require('../core/canonical');
const { evaluateBudget, canDispatch } = require('../harness/budget-enforcement');
const { resolveTierRoute, effectiveRouteLimits, summarizeRoute } = require('../harness/model-tier-registry');
const { adapterTaskText } = require('../core/roles');
// Conduction-time premium gate: the standalone checker's lint is the
// single authority; the adapter applies it at mint time so defect
// classes it enforces cannot complete through conductor conduction.
const { scanPremiumLint } = require('../../scripts/check-round-bundle-media');

const BACKENDS = Object.freeze(['kilo', 'opencode', 'mock']);

// Explicit backend selection. An unset or unknown value is a refusal, never a
// default: silently choosing a backend would change the execution surface.
function selectBackend({ env = process.env } = {}) {
  const raw = env.CONDUCTOR_BACKEND;
  if (raw === undefined || String(raw).trim() === '') {
    return { ok: false, reason: 'CONDUCTOR_BACKEND is not set - refusing to choose a backend implicitly' };
  }
  const backend = String(raw).trim().toLowerCase();
  if (!BACKENDS.includes(backend)) {
    return { ok: false, reason: `unknown CONDUCTOR_BACKEND "${raw}" (supported: ${BACKENDS.join(', ')})` };
  }
  return { ok: true, backend };
}

function isProduction({ env = process.env } = {}) {
  return env.CONDUCTOR_ENV === 'production' || env.NODE_ENV === 'production';
}

// A route approval is only usable for real dispatch when its provenance is a
// live verification. Synthetic/test provenance is confined to offline tests.
function provenanceUsable({ provenance, production }) {
  const prov = provenance || {};
  const verifiedAtMs = Date.parse(prov.verifiedAt);
  if (!prov.source || !Number.isFinite(verifiedAtMs) || !Number.isFinite(prov.maxAgeMs)) {
    return { ok: false, reason: 'zero-cost provenance missing or malformed - refusing dispatch' };
  }
  if (Date.now() - verifiedAtMs > prov.maxAgeMs) {
    return { ok: false, reason: 'zero-cost provenance expired - refusing dispatch' };
  }
  if (production && /^(synthetic|test|fixture)/i.test(String(prov.source))) {
    return { ok: false, reason: `synthetic route approval (${prov.source}) is not permitted in production execution` };
  }
  return { ok: true };
}

function identityHash(req) {
  return `${req.identity.roleId}:${req.identity.stepId}:${req.identity.attempt}`;
}

// Agent-declared capability claims (fenced ```conductor-claims JSON in
// the final text, per the prompt output contract). Without this, live
// Kilo runs could never discharge capability evidence contracts — only
// the mock adapter's canned outputs could — so every live hero/physical/
// verification run failed the evidence gate and standalone checker
// rounds became the only working path. Parsing is fail-closed per
// entry: malformed blocks, unknown shapes, trivial contents, and
// duplicates are dropped; minted artifacts are candidate-bound and
// identity-stamped exactly like the generic text/tool artifacts, so
// the evidence gate (hash, candidate, identity, claimKey linkage)
// judges them identically.
function parseDeclaredClaims(finalText) {
  const m = String(finalText || '').match(/```conductor-claims\s*\n([\s\S]*?)```/);
  if (!m) return [];
  let parsed;
  try { parsed = JSON.parse(m[1]); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set();
  const out = [];
  for (const e of parsed) {
    if (out.length >= 20) break;
    if (!e || typeof e.claimType !== 'string' || !/^[a-z0-9_-]+$/i.test(e.claimType)) continue;
    if (typeof e.content !== 'string' || e.content.trim().length < 10) continue;
    const content = e.content.slice(0, 20000);
    const claimKey = typeof e.claimKey === 'string' && e.claimKey ? e.claimKey : `kilo-claim-${e.claimType}`;
    const dedupe = `${e.claimType} ${claimKey} ${sha256(content)}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({ claimType: e.claimType, claimKey, content });
  }
  return out;
}

function createKiloAdapter({
  transport, backend, model, provider, agent, agentByRole, zeroCostModels = [], zeroCostProvenance,
  limits = {}, deadlineAt, env = process.env, allowSynthetic = false, tierRoutes, premiumLintPins = null
} = {}) {
  if (!transport || typeof transport.run !== 'function') throw new Error('kilo adapter requires a transport');
  const invocations = [];

  // Construction-time validation: a misconfigured adapter never dispatches.
  const selected = selectBackend({ env });
  if (!selected.ok) throw new Error(selected.reason);
  if (backend !== undefined && backend !== selected.backend) {
    throw new Error(`adapter backend "${backend}" does not match CONDUCTOR_BACKEND "${selected.backend}"`);
  }
  if (selected.backend !== 'kilo') throw new Error(`kilo adapter cannot serve backend "${selected.backend}"`);
  if (!provider) throw new Error('kilo adapter requires an explicit provider');
  if (!model) throw new Error('kilo adapter requires an explicit model');
  if (!String(model).startsWith(`${provider}/`)) {
    throw new Error(`model "${model}" does not belong to provider "${provider}"`);
  }
  const production = isProduction({ env }) && !allowSynthetic;
  // Tier-registry authorization (when supplied) replaces the legacy zero-cost
  // allowlist as the route gate. Resolution failure is reported per-dispatch
  // as denied (same fail-closed posture as the allowlist), never at dispatch
  // time after a process exists. Without tierRoutes the adapter behaves
  // exactly as before (legacy zero-cost mode, tier 'free').
  const tierResolution = tierRoutes ? resolveTierRoute({ routes: tierRoutes, backend: 'kilo', model, provider }) : null;
  const tierRoute = tierResolution && tierResolution.ok ? tierResolution.route : null;
  const tier = tierRoute ? tierRoute.tier : (tierRoutes ? null : 'free');
  const effLimits = tierRoutes ? effectiveRouteLimits({ limits, route: tierRoute }) : limits;
  const spend = { cost: 0, tokens: 0, durationMs: 0 }; // cumulative across dispatches on this adapter

  async function execute(req) {
    const base = {
      invocationId: req.invocationId,
      identityHash: identityHash(req),
      artifacts: [],
      claims: [],
      consumption: { dispatches: 0, modelRequests: 0, toolCalls: 0, tokens: 0, durationMs: 0, bytes: 0, cost: 0 }
    };

    // 1. Tier/financial gate - before any process exists.
    if (tierRoutes) {
      if (!tierResolution.ok) return { ...base, status: 'denied', error: tierResolution.reason };
      if (tier === 'free' || tier === 'local') {
        const prov = provenanceUsable({ provenance: zeroCostProvenance, production });
        if (!prov.ok) return { ...base, status: 'denied', error: prov.reason };
      }
      // paid: the registry record itself is the authorization (spendAuthorized
      // + positive maxCost were validated at resolution); zero-cost
      // provenance does not apply to an explicitly capped paid route.
    } else {
      if (!zeroCostModels.includes(model)) {
        return { ...base, status: 'denied', error: `model ${model} is not in the verified zero-cost allowlist` };
      }
      const prov = provenanceUsable({ provenance: zeroCostProvenance, production });
      if (!prov.ok) return { ...base, status: 'denied', error: prov.reason };
    }

    // 2. Deadline and call budget - still before dispatch.
    if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
      return { ...base, status: 'budget_exceeded', error: 'trial-wide absolute deadline exceeded before dispatch' };
    }
    const pre = canDispatch({ limits: effLimits, consumed: { calls: invocations.length } });
    if (!pre.ok) return { ...base, status: 'budget_exceeded', error: pre.reason };

    // Per-role agent mapping (e.g. scripts/wire-kilo.js installs
    // conductor-builder/conductor-verifier/... into the Kilo config): a
    // mapped name wins, then the single-agent override, then the role id.
    const roleAgent = (agentByRole && agentByRole[req.identity.roleId]) || agent || req.identity.roleId;
    invocations.push({ stepId: req.identity.stepId, attempt: req.identity.attempt, role: req.identity.roleId, agent: roleAgent });
    base.consumption.dispatches = 1;

    // SOP-03: the runtime assembles the prompt (tools/skills/resources
    // provisioned by default); fall back to legacy construction when absent.
    const task = adapterTaskText(req);
    const raw = await transport.run({
      model,
      agent: roleAgent,
      task,
      role: req.identity.roleId,
      workspace: req.inputs?.workspace,
      deadlineAt,
      timeoutMs: effLimits.durationMs,
      tier,
      maxCost: tierResolution && tierResolution.ok ? tierResolution.budget.cost : undefined
    });
    base.consumption.modelRequests = 1;

    const events = Array.isArray(raw?.events) ? raw.events : [];
    let tokens = 0;
    let cost = 0;
    let costKnown = false;
    let tokensKnown = true;
    let completed = false;
    let finalText = '';
    let error = raw?.killed ? { type: raw.cancelled ? 'cancelled' : 'budget_exceeded', message: raw.killed } : null;
    let streamError = null;
    if (!error && raw?.exitCode !== 0) error = { type: 'process_exit', message: `transport exited ${raw.exitCode}` };
    const toolOutputs = [];
    let firstTs; let lastTs;

    for (const e of events) {
      if (typeof e.timestamp === 'number') { if (firstTs === undefined) firstTs = e.timestamp; lastTs = e.timestamp; }
      if (e.type === 'tool_use') {
        base.consumption.toolCalls += 1;
        const out = e.part?.state?.output;
        const command = String(e.part?.state?.input?.command || e.part?.tool || '');
        if (typeof out === 'string' && out.length > 0) toolOutputs.push({ tool: e.part?.tool || 'tool', command, output: out });
      }
      if (e.type === 'text' && typeof e.part?.text === 'string') finalText = e.part.text;
      if (e.type === 'step_finish') {
        completed = true;
        const tk = e.part?.tokens;
        if (tk && Number.isFinite(tk.input) && Number.isFinite(tk.output)) tokens += tk.input + tk.output;
        else tokensKnown = false;
        if (Number.isFinite(e.part?.cost)) { cost += e.part.cost; costKnown = true; }
      }
      if (e.type === 'error' && !streamError) streamError = e.error;
    }
    if (streamError) error = streamError;
    base.consumption.tokens = tokens;
    base.consumption.durationMs = firstTs !== undefined && lastTs !== undefined ? Math.max(0, lastTs - firstTs) : 0;
    base.consumption.bytes = finalText.length;
    base.consumption.cost = cost;
    if (costKnown) spend.cost += cost;
    spend.tokens += tokens;
    spend.durationMs += base.consumption.durationMs;

    if (error) {
      const type = String(error.type || 'unknown');
      if (type === 'budget_exceeded') return { ...base, status: 'budget_exceeded', error: error.message };
      const status = /interrupt|cancel/.test(type) ? 'interrupted' : 'failed';
      return { ...base, status, recoverable: /rate-limit|timeout|overload|interrupt|cancel/.test(type), error: `${type}: ${error.message}`, httpStatus: error.status };
    }
    if (!completed) return { ...base, status: 'interrupted', error: 'no completion accounting (no step_finish) - failing closed' };
    if (!costKnown) return { ...base, status: 'failed', error: 'cost accounting unavailable - failing closed' };
    if (tier === 'paid') {
      if (spend.cost > tierResolution.budget.cost) {
        return { ...base, status: 'budget_exceeded', error: `paid route spend budget exceeded: cumulative cost ${spend.cost} > maxCost ${tierResolution.budget.cost}` };
      }
      // Within the registered cap: an authorized paid dispatch completes and
      // its evidence is judged exactly like a free/local dispatch.
    } else if (cost > 0) return { ...base, status: 'failed', error: `non-zero cost observed (${cost}) - paid fallback refused` };
    if (!tokensKnown) return { ...base, status: 'budget_exceeded', error: 'token accounting unavailable - failing closed' };
    const post = evaluateBudget({ limits: effLimits, consumed: { calls: invocations.length, tokens: spend.tokens, durationMs: spend.durationMs, cost: spend.cost } });
    if (!post.ok) return { ...base, status: 'budget_exceeded', error: `budget exceeded during execution: ${post.violations.join('; ')}` };

    const declaredClaims = parseDeclaredClaims(finalText);
    // Conduction-time premium gate (Round 11 gate audit): a full HTML
    // document carrying a hero is linted before any artifact mints, so
    // the defect classes the standalone checker enforces cannot
    // complete through conductor conduction either. Ship-grade
    // defaults unless the dispatch pins say otherwise.
    for (const content of [finalText, ...declaredClaims.map((d) => d.content)]) {
      if (!/<!doctype\s+html|<html[\s>]/i.test(content)) continue;
      if (!/<section[^>]*class="[^"]*hero|<img[\s>]/i.test(content)) continue;
      const lint = scanPremiumLint(content, premiumLintPins || {});
      if (lint.failures.length > 0) {
        return { ...base, status: 'failed', error: `premium lint failed before minting: ${lint.failures.map((f) => f.kind).join(', ')}` };
      }
    }

    const artifacts = [];
    const claims = [];
    if (finalText.trim().length > 0) {
      const a = { id: `art-${req.identity.stepId}-text`, claimType: 'artifact_produced', claimKey: 'kilo-output-' + req.identity.roleId, kind: 'content', content: finalText, contentHash: sha256(finalText), producedByIdentityHash: identityHash(req), candidateHash: req.inputs?.candidateHash };
      artifacts.push(a);
      claims.push({ id: `claim-${req.identity.stepId}-text`, claimType: a.claimType, claimKey: a.claimKey, evidenceIds: [a.id] });
    }
    for (const [i, t] of toolOutputs.entries()) {
      const isTest = /\btest\b/i.test(t.command);
      const a = { id: `art-${req.identity.stepId}-tool${i}`, claimType: isTest ? 'test_executed' : 'tool_executed', claimKey: isTest ? 'key-test' : `key-${t.tool}`, kind: 'content', content: t.output, contentHash: sha256(t.output), producedByIdentityHash: identityHash(req), candidateHash: req.inputs?.candidateHash };
      artifacts.push(a);
      claims.push({ id: `claim-${req.identity.stepId}-tool${i}`, claimType: a.claimType, claimKey: a.claimKey, evidenceIds: [a.id] });
    }
    for (const [i, d] of declaredClaims.entries()) {
      const a = { id: `art-${req.identity.stepId}-claim${i}`, claimType: d.claimType, claimKey: d.claimKey, kind: 'content', content: d.content, contentHash: sha256(d.content), producedByIdentityHash: identityHash(req), candidateHash: req.inputs?.candidateHash };
      artifacts.push(a);
      claims.push({ id: `claim-${req.identity.stepId}-${d.claimType}`, claimType: d.claimType, claimKey: d.claimKey, evidenceIds: [a.id] });
    }
    let reviewVerdict;
    if (req.identity.roleId === 'Reviewer') {
      const m = finalText.match(/REVIEW:\s*(ACCEPT|REJECT)/i);
      reviewVerdict = m ? m[1].toLowerCase() : undefined;
    }

    return {
      ...base,
      status: 'completed',
      artifacts,
      claims,
      ...(req.identity.roleId === 'Reviewer' ? { reviewVerdict, reviewReason: reviewVerdict === 'accept' ? 'explicit reviewer approval in output' : 'no explicit approval in reviewer output' } : {})
    };
  }

  return {
    id: 'kilo',
    backend: 'kilo',
    capabilities: () => ['artifact_produced', 'test_executed', 'tool_executed'],
    execute,
    invocations: () => [...invocations],
    tier: () => tier,
    tierRoute: () => summarizeRoute(tierRoute),
    spend: () => ({ ...spend }),
    cancel: () => transport.cancel?.()
  };
}

module.exports = { createKiloAdapter, selectBackend, isProduction, provenanceUsable, parseDeclaredClaims, BACKENDS };
