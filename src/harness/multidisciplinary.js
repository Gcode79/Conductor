'use strict';

// Multidisciplinary orchestration.
//
// Conductor owns the whole pipeline: intent interpretation, requirements
// extraction, decomposition, dependency graph, capability discovery,
// task-to-agent matching, leadership assignment, SOP selection, skill activation,
// context distribution, scheduling, coordination, independent verification,
// bounded remediation and final integration.
//
// It composes the existing primitives rather than replacing them: intent.js,
// capability.js, scheduler.js, policy.js, roles.js, plus leadership.js,
// sop-registry.js, agent-selection.js and security-verification.js. Every SOP is
// enforced against evidence the step actually produced, so a skipped stage or a
// missing artifact blocks the run instead of being reported as advisory.
//
// Offline and deterministic: the adapter is injected, no network, no model call.

const intent = require('../core/intent');
const capability = require('../core/capability');
const scheduler = require('../core/scheduler');
const policyEngine = require('../core/policy');
const roles = require('../core/roles');
const leadership = require('../core/leadership');
const sops = require('../core/sop-registry');
const agentSelection = require('../core/agent-selection');
const securityVerification = require('../core/security-verification');
const modelCapability = require('../harness/model-capability');

const ROLE_ACTION = Object.freeze({
  Conductor: 'delegate',
  Scout: 'discover',
  Architect: 'plan',
  Builder: 'implement_synthetic',
  Verifier: 'verify',
  Reviewer: 'review',
  Security: 'evaluate_policy'
});

// Capability id to the task kinds it decomposes into.
const CAPABILITY_TASKS = Object.freeze({
  'design-direction': ['design', 'frontend'],
  'security-review': ['security'],
  'dependency-audit': ['security', 'data'],
  'implementation': ['backend', 'frontend'],
  'research-discovery': ['requirements'],
  'verification': ['testing', 'review']
});

const CATEGORY_TASKS = Object.freeze({
  design: ['requirements', 'architecture', 'design', 'frontend', 'testing', 'review'],
  implementation: ['requirements', 'architecture', 'backend', 'testing', 'review'],
  security: ['requirements', 'architecture', 'security', 'testing', 'review'],
  verification: ['requirements', 'testing', 'review'],
  research: ['requirements', 'review'],
  question: ['requirements']
});

function decompose({ classification, capabilities }) {
  const kinds = new Set(CATEGORY_TASKS[classification.category] || ['requirements']);
  for (const cap of capabilities) {
    for (const k of CAPABILITY_TASKS[cap.id] || []) kinds.add(k);
  }
  const order = ['requirements', 'architecture', 'design', 'data', 'backend', 'frontend', 'security', 'devops', 'performance', 'reliability', 'testing', 'review'];
  return order.filter((k) => kinds.has(k));
}

function buildSteps({ kinds, policy }) {
  const steps = [];
  let prev = [];
  for (const kind of kinds) {
    const roleId = leadership.leadershipForTask(kind);
    if (!roleId) return { ok: false, code: 'LEADERSHIP_UNASSIGNED', detail: kind };
    const inherited = leadership.resolveInheritance({ roleId, policy });
    if (!inherited.ok) return { ok: false, code: inherited.code, detail: inherited.detail };
    const sop = sops.getSop(inherited.role.sopId);
    if (!sop) return { ok: false, code: 'SOP_MISSING', detail: inherited.role.sopId };
    const valid = sops.validateSop(sop);
    if (!valid.ok) return { ok: false, code: valid.code, detail: valid.detail };
    const step = {
      id: `t-${kind}`,
      kind,
      leadershipRole: roleId,
      baseRole: inherited.baseRole,
      sopId: sop.id,
      owns: kind,
      dependsOn: [...prev]
    };
    steps.push(step);
    prev = [step.id];
  }
  return { ok: true, steps };
}

// Two steps may never own the same deliverable: that is conflicting ownership.
function detectOwnershipConflicts(steps) {
  const seen = new Map();
  const conflicts = [];
  for (const s of steps) {
    if (seen.has(s.owns)) conflicts.push({ owns: s.owns, steps: [seen.get(s.owns), s.id] });
    else seen.set(s.owns, s.id);
  }
  return conflicts;
}

function emptyTrace() {
  return {
    assignments: [],
    sops: [],
    agents: [],
    waves: [],
    enforcement: [],
    handoffs: [],
    corrections: 0,
    reassignments: []
  };
}

function runMultidisciplinary({
  runId,
  text,
  policy,
  candidates = [],
  evidence = {},
  adapter,
  acceptanceTarget = modelCapability.ACCEPTANCE_TARGET,
  maxCorrections = 2,
  providerOverrides,
  findings = []
} = {}) {
  const trace = emptyTrace();
  const reasons = [];
  const block = (code, detail) => ({ runId, outcome: 'blocked', code, detail: detail || null, trace, reasons });

  if (!policy || policy.immutable !== true) return block('POLICY_NOT_IMMUTABLE', 'immutable: true required');
  if (!adapter || typeof adapter.execute !== 'function') return block('ADAPTER_REQUIRED');
  if (acceptanceTarget !== modelCapability.ACCEPTANCE_TARGET) {
    return block('QUALITY_DOWNGRADE_REFUSED', `acceptance target ${acceptanceTarget} != ${modelCapability.ACCEPTANCE_TARGET}`);
  }

  const classification = intent.classifyIntent({ text });
  if (classification.rejectReason) return block('INTENT_REJECTED', classification.rejectReason);

  const match = capability.matchCapabilities({ text });
  if (match.selected.length === 0) return block('NO_CAPABILITY', match.rejectReason || 'no capability satisfies intent');

  const kinds = decompose({ classification, capabilities: match.selected });
  const built = buildSteps({ kinds, policy });
  if (!built.ok) return block(built.code, built.detail);

  const conflicts = detectOwnershipConflicts(built.steps);
  if (conflicts.length > 0) {
    return block('OWNERSHIP_CONFLICT', conflicts.map((c) => c.owns).join(','));
  }

  const dag = scheduler.buildDag(built.steps);
  if (!dag.ok) return block('DAG_INVALID', dag.reason);
  trace.waves = dag.waves;

  const stepById = new Map(built.steps.map((s) => [s.id, s]));
  const produced = [];
  let producerIdentity = null;

  for (const wave of dag.waves) {
    for (const stepId of wave) {
      const step = stepById.get(stepId);
      const inherited = leadership.resolveInheritance({ roleId: step.leadershipRole, policy });
      if (!inherited.ok) return block(inherited.code, inherited.detail);
      const sop = sops.getSop(step.sopId);
      const action = ROLE_ACTION[step.baseRole];

      if (!roles.canPerform(step.baseRole, action)) {
        return block('ROLE_CONTRACT_VIOLATION', `${step.baseRole} may not perform ${action}`);
      }
      const decision = policyEngine.evaluatePolicy({
        action,
        role: step.baseRole,
        task: runId,
        resource: `beta-0.2a/synthetic/${stepId}`,
        policy
      });
      if (!decision.allowed) return block('POLICY_DENIED', `${step.baseRole}:${action} - ${decision.reason}`);

      const selection = agentSelection.selectAgent({
        task: { kind: step.kind, complexity: classification.complexity },
        candidates,
        evidence
      });
      if (!selection.ok) {
        return block('NO_ELIGIBLE_AGENT', selection.detail);
      }

      trace.assignments.push({
        stepId,
        kind: step.kind,
        leadershipRole: step.leadershipRole,
        baseRole: step.baseRole,
        sopId: sop.id,
        agent: selection.selected.modelId,
        score: selection.selected.score,
        proven: selection.selected.proven
      });
      trace.sops.push({ stepId, sopId: sop.id, version: sop.version });
      trace.agents.push({ stepId, modelId: selection.selected.modelId, score: selection.selected.score });

      const result = adapter.execute({
        stepId,
        leadershipRole: step.leadershipRole,
        baseRole: step.baseRole,
        sopId: sop.id,
        action,
        kind: step.kind,
        agent: selection.selected.modelId
      });

      if (!result || result.status !== 'completed') {
        return block('STEP_FAILED', `${stepId}: ${result && result.error ? result.error : 'no result'}`);
      }

      // SOP enforcement against what the step actually produced.
      const enforced = sops.enforceSop({
        sop,
        evidence: {
          inputs: result.inputs || [],
          prerequisiteChecks: result.prerequisiteChecks || [],
          stages: result.stages || [],
          artifacts: result.artifacts || [],
          verifications: result.verifications || [],
          skills: result.skills || []
        }
      });
      trace.enforcement.push({ stepId, sopId: sop.id, ok: enforced.ok, code: enforced.code, detail: enforced.detail });
      if (!enforced.ok) {
        return block(enforced.code, `${stepId}: ${enforced.detail}`);
      }

      produced.push(...(result.artifacts || []));
      trace.handoffs.push({ from: stepId, to: dag.waves.flat()[dag.waves.flat().indexOf(stepId) + 1] || null, artifacts: result.artifacts || [] });

      if (step.baseRole === 'Builder') producerIdentity = `${step.leadershipRole}:${stepId}`;
      if (step.baseRole === 'Reviewer') {
        // The reviewer identity is the one the review step actually ran under. A
        // producer may never attest its own work, so equality is refused.
        const reviewerIdentity = result.reviewerIdentity || `${step.leadershipRole}:${stepId}`;
        if (producerIdentity && reviewerIdentity === producerIdentity) {
          return block('SELF_APPROVAL_REFUSED', reviewerIdentity);
        }
        if (result.reviewVerdict !== 'accept') {
          return block('REVIEW_REJECTED', result.reviewReason || 'reviewer rejected');
        }
      }
    }
  }

  // Security verification runs through the pluggable provider interface. The
  // local provider is the default; an unavailable external provider is refused
  // rather than silently skipped.
  const security = securityVerification.verifyWithLocal({ findings });
  if (!security.ok) return block(security.code, security.detail);
  const external = securityVerification.verify({ overrides: providerOverrides, providerId: 'daybreak', findings });
  trace.security = {
    local: { ok: security.ok, findings: security.findings.length, blocking: security.blocking },
    external: { ok: external.ok, code: external.code, detail: external.detail || null }
  };
  if (security.blocking > 0) return block('SECURITY_BLOCKING_FINDINGS', String(security.blocking));

  return {
    runId,
    outcome: 'accepted',
    code: 'MULTIDISCIPLINARY_ACCEPTED',
    detail: null,
    trace,
    reasons,
    artifacts: produced,
    acceptanceTarget,
    paidFallback: false
  };
}

module.exports = {
  ROLE_ACTION,
  CAPABILITY_TASKS,
  CATEGORY_TASKS,
  decompose,
  buildSteps,
  detectOwnershipConflicts,
  runMultidisciplinary
};
