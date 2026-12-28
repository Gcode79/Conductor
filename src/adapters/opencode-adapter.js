'use strict';

// OpenCode execution adapter: the Conductor adapter interface implemented over
// OpenCode with an ASYNCHRONOUS contract (transport.run returns a Promise, as
// the real OpenCode transport does). The runtime awaits completion before
// recording evidence or dispatching dependents.
//
// Evidence is derived from FACTS in the output stream only:
//   - non-empty final text        -> artifact_produced (key opencode-output)
//   - tool call with non-empty output -> test_executed (test command) or
//                                      tool_executed (other commands)
// An empty/missing output never becomes evidence, and no claim is created
// merely because a role is named Verifier.
// Accounting is fail-closed: missing completion, cost or token data is refused.
//
// Tier registry: when `tierRoutes` is supplied, route authorization comes
// from the model tier registry (see src/harness/model-tier-registry.js).
// free/local routes stay zero-spend fail-closed; an explicitly registered
// paid route (spendAuthorized + maxCost cap) completes within its cumulative
// spend budget and is judged on evidence exactly like any other dispatch.
// Without tierRoutes the historical verified-zero-cost mode applies.

const { sha256 } = require('../core/canonical');
const { evaluateBudget, canDispatch } = require('../harness/budget-enforcement');
const { resolveTierRoute, effectiveRouteLimits, summarizeRoute } = require('../harness/model-tier-registry');
const { checkProvenance, TRUSTED_PROVENANCE_SOURCES } = require('../harness/route-eligibility');

const ROLE_INSTRUCTIONS = Object.freeze({
  Builder: 'Implement the requested change in the workspace. Produce the candidate artifact.',
  Verifier: 'Verify the candidate by running the repository tests. Report commands and their outputs.',
  Reviewer: 'Review the candidate and its evidence. End with an explicit line "REVIEW: ACCEPT" or "REVIEW: REJECT <reason>".',
  Scout: 'Discover relevant resources and report what you found, with sources.',
  Architect: 'Plan the work: dependencies, steps and measurable acceptance criteria.',
  Security: 'Evaluate the request against policy. Report findings with file:line locations.',
  Conductor: 'Execute the task directly and report the result. Launch independent subagents in parallel in the same block and wait for every result; integrate in dependency order at a barrier — never advance on a member silence. Serialize only true dependencies (builder before verifier/reviewer) and never run parallel workers with overlapping write scopes.'
});

function identityHash(req) {
  return `${req.identity.roleId}:${req.identity.stepId}:${req.identity.attempt}`;
}

function createOpenCodeAdapter({ transport, model, provider, zeroCostModels = [], zeroCostProvenance, limits = {}, deadlineAt, nowMs, trustedSources = TRUSTED_PROVENANCE_SOURCES, tierRoutes }) {
  if (!transport || typeof transport.run !== 'function') throw new Error('opencode adapter requires a transport');
  const invocations = [];
  const tierResolution = tierRoutes ? resolveTierRoute({ routes: tierRoutes, backend: 'opencode', model, provider }) : null;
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

    // Route authorization - before any process exists.
    // Tier-registry mode: the registered record is the allowlist; free/local
    // tiers additionally require fresh trusted zero-cost provenance. Paid
    // tiers are authorized by the record itself (spendAuthorized + maxCost
    // validated at resolution) and need no zero-cost provenance.
    // Legacy mode (no tierRoutes): a CURRENTLY verified zero-cost route -
    // not a historical ledger entry, not the model's name.
    if (tierRoutes) {
      if (!tierResolution.ok) return { ...base, status: 'denied', error: tierResolution.reason };
      if (tier === 'free' || tier === 'local') {
        const prov = checkProvenance(zeroCostProvenance, nowMs ?? Date.now(), trustedSources);
        if (!prov.ok) {
          return { ...base, status: 'denied', error: `zero-cost provenance rejected (${prov.classification}): ${prov.reason} - refusing dispatch` };
        }
      }
    } else {
      if (!zeroCostModels.includes(model)) {
        return { ...base, status: 'denied', error: `model ${model} is not in the verified zero-cost allowlist` };
      }
      const prov = checkProvenance(zeroCostProvenance, nowMs ?? Date.now(), trustedSources);
      if (!prov.ok) {
        return { ...base, status: 'denied', error: `zero-cost provenance rejected (${prov.classification}): ${prov.reason} - refusing dispatch` };
      }
    }
    // Trial-wide absolute deadline: never restarted per dispatch.
    if (deadlineAt !== undefined && Date.now() >= deadlineAt) {
      return { ...base, status: 'budget_exceeded', error: 'trial-wide absolute deadline exceeded before dispatch' };
    }
    const pre = canDispatch({ limits: effLimits, consumed: { calls: invocations.length } });
    if (!pre.ok) return { ...base, status: 'budget_exceeded', error: pre.reason };

    invocations.push({ stepId: req.identity.stepId, attempt: req.identity.attempt, role: req.identity.roleId });
    base.consumption.dispatches = 1;

    // SOP-03: the runtime assembles the prompt (tools/skills/resources
    // provisioned by default); fall back to legacy construction when absent.
    const task = req.inputs?.prompt || `${ROLE_INSTRUCTIONS[req.identity.roleId] || ''}\n\nTASK:\n${req.inputs?.text || ''}`;
    const raw = await transport.run({
      model,
      task,
      role: req.identity.roleId,
      workspace: req.inputs?.workspace,
      deadlineAt,
      limits: effLimits,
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
    let error = raw?.killed ? { type: 'budget_exceeded', message: raw.killed } : null;
    let streamError = null;
    // Symmetry with A/B: a non-zero or missing process exit status is a failure,
    // even if the event stream looks complete (null !== 0 covers "missing").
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
    // A typed stream error carries better classification than a bare exit code.
    if (streamError) error = streamError;
    base.consumption.tokens = tokens;
    base.consumption.durationMs = firstTs !== undefined && lastTs !== undefined ? Math.max(0, lastTs - firstTs) : 0;
    base.consumption.bytes = finalText.length;
    base.consumption.cost = cost;
    if (costKnown) spend.cost += cost;
    spend.tokens += tokens;
    spend.durationMs += base.consumption.durationMs;

    // Fail-closed classification, in authority order.
    if (error) {
      const type = String(error.type || 'unknown');
      if (type === 'budget_exceeded') return { ...base, status: 'budget_exceeded', error: error.message };
      const status = /interrupt|cancel/.test(type) ? 'interrupted' : 'failed';
      return { ...base, status, recoverable: /rate-limit|timeout|overload|interrupt/.test(type), error: `${type}: ${error.message}`, httpStatus: error.status };
    }
    if (!completed) return { ...base, status: 'interrupted', error: 'no completion accounting (no step_finish) - failing closed' };
    if (!costKnown) return { ...base, status: 'failed', error: 'cost accounting unavailable - failing closed' };
    if (tier === 'paid') {
      if (spend.cost > tierResolution.budget.cost) {
        return { ...base, status: 'budget_exceeded', error: `paid route spend budget exceeded: cumulative cost ${spend.cost} > maxCost ${tierResolution.budget.cost}` };
      }
      // Within the registered cap: judged on evidence like any other tier.
    } else if (cost > 0) return { ...base, status: 'failed', error: `non-zero cost observed (${cost}) - paid fallback refused` };
    if (!tokensKnown) return { ...base, status: 'budget_exceeded', error: 'token accounting unavailable - failing closed' };
    const post = evaluateBudget({ limits: effLimits, consumed: { calls: invocations.length, tokens: spend.tokens, durationMs: spend.durationMs, cost: spend.cost } });
    if (!post.ok) return { ...base, status: 'budget_exceeded', error: `budget exceeded during execution: ${post.violations.join('; ')}` };

    // Evidence from facts only.
    const artifacts = [];
    const claims = [];
    if (finalText.trim().length > 0) {
      const a = { id: `art-${req.identity.stepId}-text`, claimType: 'artifact_produced', claimKey: 'opencode-output-' + req.identity.roleId, kind: 'content', content: finalText, contentHash: sha256(finalText), producedByIdentityHash: identityHash(req), candidateHash: req.inputs?.candidateHash };
      artifacts.push(a);
      claims.push({ id: `claim-${req.identity.stepId}-text`, claimType: a.claimType, claimKey: a.claimKey, evidenceIds: [a.id] });
    }
    for (const [i, t] of toolOutputs.entries()) {
      const isTest = /\btest\b/i.test(t.command);
      const a = { id: `art-${req.identity.stepId}-tool${i}`, claimType: isTest ? 'test_executed' : 'tool_executed', claimKey: isTest ? 'key-test' : `key-${t.tool}`, kind: 'content', content: t.output, contentHash: sha256(t.output), producedByIdentityHash: identityHash(req), candidateHash: req.inputs?.candidateHash };
      artifacts.push(a);
      claims.push({ id: `claim-${req.identity.stepId}-tool${i}`, claimType: a.claimType, claimKey: a.claimKey, evidenceIds: [a.id] });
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
    id: 'opencode', capabilities: () => ['artifact_produced', 'test_executed', 'tool_executed'], execute,
    invocations: () => [...invocations],
    tier: () => tier,
    tierRoute: () => summarizeRoute(tierRoute),
    spend: () => ({ ...spend })
  };
}

module.exports = { createOpenCodeAdapter, ROLE_INSTRUCTIONS };
