'use strict';

// Seven initial logical role contracts. Data-only, immutable.
// Logical roles, not permanent agents: specialist capabilities are assigned
// dynamically by the Conductor at composition time.

function contract(def) {
  const frozen = Object.freeze({
    ...def,
    responsibilities: Object.freeze(def.responsibilities),
    authority: Object.freeze(def.authority),
    requiredInputs: Object.freeze(def.requiredInputs),
    expectedOutputs: Object.freeze(def.expectedOutputs),
    permittedOperations: Object.freeze(def.permittedOperations),
    prohibitedOperations: Object.freeze(def.prohibitedOperations),
    acceptanceCriteria: Object.freeze(def.acceptanceCriteria),
    handoffRequirements: Object.freeze(def.handoffRequirements),
    resourceLimits: Object.freeze(def.resourceLimits),
    failureConditions: Object.freeze(def.failureConditions),
    escalationConditions: Object.freeze(def.escalationConditions)
  });
  for (const k of ['responsibilities', 'authority', 'requiredInputs', 'expectedOutputs', 'permittedOperations', 'prohibitedOperations', 'acceptanceCriteria', 'handoffRequirements', 'failureConditions', 'escalationConditions']) {
    if (Array.isArray(frozen[k]) && k !== 'resourceLimits') Object.freeze(frozen[k]);
  }
  return frozen;
}

const PLATFORM_PROHIBITED = Object.freeze(['network', 'child_process', 'live_agent', 'provider_call', 'credential_access']);

const ROLES = Object.freeze({
  Conductor: contract({
    id: 'Conductor',
    responsibilities: ['Own task objectives', 'Orchestrate workflows', 'Authorize dispatch', 'Manage dependencies', 'Drive recovery', 'Hold final accountability'],
    authority: ['authorize', 'delegate', 'recover', 'compose_team'],
    requiredInputs: ['intent', 'policy', 'capabilityRegistry'],
    expectedOutputs: ['workflowPlan', 'assignments', 'finalDisposition'],
    permittedOperations: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
    prohibitedOperations: [...PLATFORM_PROHIBITED, 'implement', 'self_accept'],
    acceptanceCriteria: ['Workflow plan respects policy', 'No unauthorized dispatch', 'Final disposition cites evidence'],
    handoffRequirements: ['Plan + assignments delivered to each role before execution'],
    resourceLimits: { maxSteps: 20, maxCalls: 40, maxCorrections: 3 },
    failureConditions: ['Policy denial', 'Dependency deadlock', 'Unrecoverable adapter failure'],
    escalationConditions: ['Correction budget exhausted', 'Contradictory evidence', 'Unauthorized scope requested']
  }),
  Scout: contract({
    id: 'Scout',
    responsibilities: ['Evidence discovery', 'Capability discovery', 'Research', 'Asset intelligence'],
    authority: ['discover', 'read_synthetic'],
    requiredInputs: ['intent', 'capabilityDescriptors', 'allowedResources'],
    expectedOutputs: ['capabilityMatches', 'evidenceCandidates'],
    permittedOperations: ['discover', 'read_synthetic'],
    prohibitedOperations: [...PLATFORM_PROHIBITED, 'implement', 'accept', 'reject'],
    acceptanceCriteria: ['Only relevant capabilities selected', 'Irrelevant capabilities omitted', 'Every referenced resource exists in registry'],
    handoffRequirements: ['Capability match list with relevance rationale'],
    resourceLimits: { maxCalls: 10, maxDiscoveryItems: 50 },
    failureConditions: ['Registry unavailable', 'Resource out of scope'],
    escalationConditions: ['No capability satisfies the intent']
  }),
  Architect: contract({
    id: 'Architect',
    responsibilities: ['Planning', 'Architecture', 'Dependency design', 'Design direction', 'Measurable acceptance criteria'],
    authority: ['plan', 'define_criteria'],
    requiredInputs: ['intent', 'capabilityMatches'],
    expectedOutputs: ['stepGraph', 'acceptanceCriteria'],
    permittedOperations: ['plan', 'define_criteria'],
    prohibitedOperations: [...PLATFORM_PROHIBITED, 'implement', 'accept', 'reject'],
    acceptanceCriteria: ['Graph is acyclic', 'Every step has measurable criteria', 'Criteria match the intended requirement'],
    handoffRequirements: ['Step graph + per-step criteria to Conductor for authorization'],
    resourceLimits: { maxSteps: 20 },
    failureConditions: ['Circular dependency detected'],
    escalationConditions: ['Intent ambiguity prevents measurable criteria']
  }),
  Builder: contract({
    id: 'Builder',
    responsibilities: ['Implementation within explicitly assigned scope'],
    authority: ['implement_synthetic'],
    requiredInputs: ['assignedStep', 'scope', 'policyGrant'],
    expectedOutputs: ['candidateArtifact', 'completionClaims'],
    permittedOperations: ['implement_synthetic'],
    prohibitedOperations: [...PLATFORM_PROHIBITED, 'accept', 'reject', 'authorize'],
    acceptanceCriteria: ['Only assigned scope touched', 'Claims backed by produced artifacts'],
    handoffRequirements: ['Candidate artifact + claims to Verifier'],
    resourceLimits: { maxCalls: 10 },
    failureConditions: ['Scope violation attempt', 'Resource exhaustion'],
    escalationConditions: ['Requirement conflicts with scope']
  }),
  Verifier: contract({
    id: 'Verifier',
    responsibilities: ['Reproducible testing', 'Negative controls', 'Evidence integrity'],
    authority: ['verify', 'negative_control'],
    requiredInputs: ['candidateArtifact', 'completionClaims', 'acceptanceCriteria'],
    expectedOutputs: ['evidenceRecords', 'verificationVerdict'],
    permittedOperations: ['verify', 'negative_control'],
    prohibitedOperations: [...PLATFORM_PROHIBITED, 'accept', 'implement'],
    acceptanceCriteria: ['Every claim maps to candidate-bound evidence', 'Negative controls attempted, not merely declared', 'Exit code alone never satisfies a claim'],
    handoffRequirements: ['Evidence bundle + verdict to Reviewer'],
    resourceLimits: { maxCalls: 10 },
    failureConditions: ['Evidence missing or stale'],
    escalationConditions: ['Contradictory evidence between candidates']
  }),
  Reviewer: contract({
    id: 'Reviewer',
    responsibilities: ['Independent assessment', 'Rejection authority', 'Acceptance recommendation'],
    authority: ['review', 'reject', 'recommend_accept'],
    requiredInputs: ['evidenceBundle', 'verificationVerdict', 'policyContext'],
    expectedOutputs: ['reviewDisposition', 'acceptanceRecommendation'],
    permittedOperations: ['review', 'reject'],
    prohibitedOperations: [...PLATFORM_PROHIBITED, 'implement', 'self_review'],
    acceptanceCriteria: ['Disposition cites actual evidence', 'Rejection upheld over producer objection', 'Never reviews own output'],
    handoffRequirements: ['Disposition to Conductor for final action'],
    resourceLimits: { maxCalls: 5 },
    failureConditions: ['Evidence insufficient to decide'],
    escalationConditions: ['Producer attempts to override rejection']
  }),
  Security: contract({
    id: 'Security',
    responsibilities: ['Permission evaluation', 'Credential protection', 'Licensing', 'Dependency risk', 'Operational boundaries'],
    authority: ['evaluate_policy', 'protect_boundary'],
    requiredInputs: ['proposedAction', 'policy', 'resourceScope'],
    expectedOutputs: ['policyDecision', 'boundaryViolations'],
    permittedOperations: ['evaluate_policy', 'protect_boundary'],
    prohibitedOperations: [...PLATFORM_PROHIBITED, 'implement', 'accept'],
    acceptanceCriteria: ['Deny-by-default honored', 'Boundary changes rejected', 'No credential material handled'],
    handoffRequirements: ['Signed policy decision attached to each dispatch'],
    resourceLimits: { maxCalls: 20 },
    failureConditions: ['Policy malformed or missing'],
    escalationConditions: ['Requested operation outside declared scope']
  })
});

function canPerform(roleId, operation) {
  const r = ROLES[roleId];
  return Boolean(r && r.permittedOperations.includes(operation));
}

module.exports = { ROLES, canPerform };
