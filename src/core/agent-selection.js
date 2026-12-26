'use strict';

// Capability-based agent selection.
//
// Builds on the existing model-capability strategy rather than duplicating it:
// selectStrategy already decides scope, decomposition and correction budget from
// a verified descriptor. This module adds the assignment decision on top - which
// eligible agent should receive the task - using declared capability, available
// context, tool support, local task-performance evidence, reliability and the
// authorized financial constraint.
//
// A model's marketing description is never treated as competence. Performance
// comes from recorded local outcomes; with no evidence an agent is eligible but
// unproven, and the caller can see that in the score breakdown.

const modelCapability = require('../harness/model-capability');

const DEFAULT_WEIGHTS = Object.freeze({
  capability: 0.20,
  context: 0.15,
  tools: 0.15,
  performance: 0.40,
  reliability: 0.10
});

function evidenceKey(modelId, taskKind) {
  return `${modelId}::${taskKind}`;
}

function performanceOf(evidence, modelId, taskKind) {
  const store = evidence && typeof evidence === 'object' ? evidence : {};
  const rec = store[evidenceKey(modelId, taskKind)];
  if (!rec || !Number.isInteger(rec.attempts) || rec.attempts <= 0) {
    return { attempts: 0, accepted: 0, rate: null, proven: false };
  }
  const accepted = Number.isInteger(rec.accepted) ? rec.accepted : 0;
  return { attempts: rec.attempts, accepted, rate: accepted / rec.attempts, proven: true };
}

function scoreCandidate({ model, task, evidence, weights } = {}) {
  const strategy = modelCapability.selectStrategy({ model, task: task || {} });
  if (!strategy.ok) {
    return { ok: false, code: strategy.code, detail: strategy.detail, modelId: model && model.id };
  }
  const w = { ...DEFAULT_WEIGHTS, ...(weights || {}) };
  const kind = (task && task.kind) || 'general';

  const capabilityScore = model.coding === 'high' ? 1 : model.coding === 'medium' ? 0.6 : 0.3;
  const estimated = Number.isInteger(task && task.estimatedContextTokens) ? task.estimatedContextTokens : 0;
  const contextScore = estimated === 0 ? 1 : Math.max(0, Math.min(1, 1 - estimated / model.contextTokens));
  const toolsScore = model.toolCalling === 'reliable' ? 1 : model.toolCalling === 'unreliable' ? 0.5 : 0;
  const perf = performanceOf(evidence, model.id, kind);
  const performanceScore = perf.proven ? perf.rate : 0.5;
  const reliabilityScore = model.errorRecovery === 'strong' ? 1 : 0.4;

  const score = capabilityScore * w.capability
    + contextScore * w.context
    + toolsScore * w.tools
    + performanceScore * w.performance
    + reliabilityScore * w.reliability;

  return {
    ok: true,
    code: 'CANDIDATE_SCORED',
    detail: null,
    modelId: model.id,
    score: Math.round(score * 1000) / 1000,
    proven: perf.proven,
    attempts: perf.attempts,
    strategy: strategy.strategy,
    breakdown: {
      capability: capabilityScore,
      context: contextScore,
      tools: toolsScore,
      performance: performanceScore,
      reliability: reliabilityScore
    }
  };
}

// Deterministic: highest score wins, ties break on model id so the same inputs
// always produce the same assignment.
function selectAgent({ task, candidates, evidence, weights, exclude = [] } = {}) {
  const list = Array.isArray(candidates) ? candidates : [];
  if (list.length === 0) return { ok: false, code: 'NO_ELIGIBLE_AGENT', detail: 'no candidates supplied', blockers: ['no candidates'] };
  const excluded = new Set(Array.isArray(exclude) ? exclude : []);
  const scored = [];
  const refused = [];
  for (const model of list) {
    if (!model || excluded.has(model.id)) continue;
    const s = scoreCandidate({ model, task, evidence, weights });
    if (s.ok) scored.push(s);
    else refused.push({ modelId: s.modelId, code: s.code, detail: s.detail });
  }
  if (scored.length === 0) {
    return {
      ok: false,
      code: 'NO_ELIGIBLE_AGENT',
      detail: refused.map((r) => `${r.modelId}:${r.code}`).join(','),
      blockers: refused.map((r) => r.code),
      refused
    };
  }
  scored.sort((a, b) => (b.score - a.score) || (a.modelId < b.modelId ? -1 : 1));
  return {
    ok: true,
    code: 'AGENT_SELECTED',
    detail: null,
    selected: scored[0],
    ranked: scored,
    refused
  };
}

// Reassignment after a failed attempt: the failed agent is excluded, and the
// acceptance target is unchanged. No paid fallback is ever introduced.
function reassign({ task, candidates, evidence, exclude = [], weights } = {}) {
  const result = selectAgent({ task, candidates, evidence, weights, exclude });
  if (!result.ok) {
    return {
      ok: false,
      code: 'NO_SUITABLE_AGENT',
      detail: result.detail,
      blockers: result.blockers,
      paidFallback: false,
      acceptanceTarget: modelCapability.ACCEPTANCE_TARGET
    };
  }
  return { ...result, code: 'AGENT_REASSIGNED', paidFallback: false, acceptanceTarget: modelCapability.ACCEPTANCE_TARGET };
}

// Local task-performance evidence. Pure: returns a new store, never mutates.
function recordOutcome({ evidence, modelId, taskKind, accepted } = {}) {
  if (typeof modelId !== 'string' || modelId.length === 0) return { ok: false, code: 'EVIDENCE_MODEL_REQUIRED' };
  if (typeof taskKind !== 'string' || taskKind.length === 0) return { ok: false, code: 'EVIDENCE_TASK_REQUIRED' };
  const store = { ...(evidence && typeof evidence === 'object' ? evidence : {}) };
  const key = evidenceKey(modelId, taskKind);
  const prev = store[key] && Number.isInteger(store[key].attempts) ? store[key] : { attempts: 0, accepted: 0 };
  store[key] = {
    attempts: prev.attempts + 1,
    accepted: prev.accepted + (accepted === true ? 1 : 0)
  };
  return { ok: true, code: 'EVIDENCE_RECORDED', evidence: store, key };
}

module.exports = {
  DEFAULT_WEIGHTS,
  evidenceKey,
  performanceOf,
  scoreCandidate,
  selectAgent,
  reassign,
  recordOutcome
};
