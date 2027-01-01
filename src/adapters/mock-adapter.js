'use strict';

// Deterministic mock execution adapter. Returns structured results
// (never invokes real models or external services). Scenario is selected from
// an explicit step->scenario map - no randomness, no clock dependence.

const { sha256 } = require('../core/evidence');

const SCENARIOS = Object.freeze([
  'success', 'incorrect_implementation', 'missing_evidence', 'invalid_evidence',
  'unsupported_completion_claims', 'reviewer_rejection', 'reviewer_rejection_findings', 'permission_denial',
  'dependency_failure', 'resource_exhaustion', 'interrupted_execution',
  'recoverable_failure', 'unrecoverable_failure',
  'reviewer_silent', 'interrupted_once', 'contradictory_evidence',
  'spoofed_identity', 'http200_error_body', 'slow'
]);

function baseResult(req, overrides) {
  return {
    invocationId: req.invocationId,
    identityHash: `${req.identity.roleId}:${req.identity.stepId}:${req.identity.attempt}`,
    status: 'completed',
    artifacts: [],
    claims: [],
    consumption: { calls: 1, tokens: 100, durationMs: 10, bytes: 50 },
    ...overrides
  };
}

function successArtifacts(req, stepSuffix) {
  // Legitimate runs bind artifacts to the candidate actually under test (NEW-9).
  const candidateHash = req.inputs.candidateHash;
  const content = `candidate-output-${stepSuffix}-${candidateHash}`;
  return [{
    id: `art-${req.identity.stepId}-${stepSuffix}`,
    claimType: stepSuffix === 'impl' ? 'artifact_produced' : 'test_executed',
    claimKey: `key-${stepSuffix}`,
    kind: 'content',
    content,
    contentHash: sha256(content),
    producedByIdentityHash: `${req.identity.roleId}:${req.identity.stepId}:${req.identity.attempt}`,
    candidateHash
  }];
}

const CAP_OUTPUTS = Object.freeze({
  'design-direction': [['direction_rationale', 'key-design'], ['rendered_inspection', 'key-render']],
  'security-review': [['finding_with_location', 'key-finding'], ['negative_control_attempted', 'key-negctl']],
  'dependency-audit': [['license_identified', 'key-license'], ['attribution_recorded', 'key-attrib']],
  verification: [['verification_methodology', 'key-method'], ['negative_control_attempted', 'key-negctl']],
  'research-discovery': [['source_cited', 'key-source']],
  scaling: [['slo_defined', 'key-slo'], ['capacity_verified', 'key-capacity'], ['observability_verified', 'key-obs']],
  marketing: [['audience_evidenced', 'key-audience'], ['funnel_instrumented', 'key-funnel'], ['baseline_measured', 'key-baseline']],
  advertising: [['creative_scored', 'key-cqs'], ['performance_baseline', 'key-perf'], ['kill_rules_defined', 'key-kill']],
  'hero-design': [['hero_concept_defined', 'key-concept'], ['value_proposition_pinned', 'key-vp'], ['above_fold_verified', 'key-fold']],
  'motion-design': [['motion_system_defined', 'key-motion'], ['frame_budget_verified', 'key-frame'], ['reduced_motion_verified', 'key-rm']],
  'web3d-experiences': [['scene_budget_verified', 'key-scene'], ['fallback_verified', 'key-fallback'], ['interaction_verified', 'key-interact']],
  'photographic-direction': [['art_direction_defined', 'key-art'], ['image_budget_verified', 'key-imgbudget'], ['responsive_imagery_verified', 'key-responsive'], ['image_provenance_verified', 'key-provenance']]
});

function capabilityOutputs(req) {
  const pairs = CAP_OUTPUTS[req.capabilityId];
  if (!pairs) return null;
  const artifacts = pairs.map(([claimType, claimKey]) => {
    const content = `capability-output-${req.capabilityId}-${claimKey}-${req.identity.stepId}`;
    return {
      id: `art-${req.identity.stepId}-${claimKey}`,
      claimType,
      claimKey,
      kind: 'content',
      content,
      contentHash: sha256(content),
      producedByIdentityHash: `${req.identity.roleId}:${req.identity.stepId}:${req.identity.attempt}`,
      candidateHash: req.inputs.candidateHash
    };
  });
  const claims = artifacts.map((a) => ({ id: `claim-${req.identity.stepId}-${a.claimType}`, claimType: a.claimType, claimKey: a.claimKey, evidenceIds: [a.id] }));
  return { artifacts, claims };
}

function createMockAdapter({ scenarioMap = {}, candidateHash = 'candidate-A' } = {}) {
  const inv = [];
  function execute(req) {
    const scenario = scenarioMap[req.identity.stepId] || 'success';
    inv.push({ stepId: req.identity.stepId, attempt: req.identity.attempt, scenario });
    const suffix = req.identity.roleId === 'Builder' ? 'impl' : 'test';
    const capOut = capabilityOutputs(req);
    const arts = capOut ? capOut.artifacts : successArtifacts(req, suffix);
    const claims = capOut ? capOut.claims : [{ id: `claim-${req.identity.stepId}`, claimType: arts[0].claimType, claimKey: arts[0].claimKey, evidenceIds: arts.map((a) => a.id) }];

    switch (scenario) {
      case 'success':
        return baseResult(req, {
          artifacts: arts,
          claims,
          ...(req.identity.roleId === 'Reviewer' ? { reviewVerdict: 'accept' } : {})
        });
      case 'incorrect_implementation': {
        // Genuine negative control: the artifact is well-formed but does not
        // correspond to the claim it is offered as evidence for.
        const bad = [{ ...arts[0], claimKey: 'unrelated-artifact-key' }];
        return baseResult(req, { artifacts: bad, claims: [{ ...claims[0], evidenceIds: bad.map((a) => a.id) }] });
      }
      case 'missing_evidence':
        return baseResult(req, { claims });
      case 'invalid_evidence': {
        const bad = [{ ...arts[0], contentHash: sha256('tampered') }];
        return baseResult(req, { artifacts: bad, claims: [{ ...claims[0], evidenceIds: bad.map((a) => a.id) }] });
      }
      case 'unsupported_completion_claims': {
        const exit = [{ ...arts[0], kind: 'exit-code', content: '', contentHash: sha256('') , exitCode: 0 }];
        return baseResult(req, { artifacts: exit, claims: [{ ...claims[0], evidenceIds: exit.map((a) => a.id) }] });
      }
      case 'reviewer_rejection':
        return baseResult(req, { artifacts: arts, claims, reviewVerdict: 'reject', reviewReason: 'candidate does not meet acceptance criterion' });
      case 'reviewer_rejection_findings':
        return baseResult(req, { artifacts: arts, claims, reviewVerdict: 'reject', reviewReason: 'candidate does not meet acceptance criterion', reviewFindings: [{ id: 'rev-f1', severity: 'high', summary: 'acceptance criterion not met' }, { id: 'rev-f2', severity: 'low', summary: 'documentation gap' }] });
      case 'reviewer_silent':
        return baseResult(req, { artifacts: arts, claims });
      case 'reviewer_flaky':
        // Two interruptions then a rejection, per correction attempt - used to
        // exercise cumulative role-call budgets (Finding F).
        if (req.identity.attempt < 3) {
          return baseResult(req, { status: 'interrupted', error: 'simulated reviewer interruption', artifacts: [], claims: [] });
        }
        return baseResult(req, { artifacts: arts, claims, reviewVerdict: 'reject', reviewReason: 'flaky reviewer final rejection' });
      case 'permission_denial':
        return baseResult(req, { status: 'denied', error: 'policy denied dispatch', artifacts: [], claims: [] });
      case 'dependency_failure':
        return baseResult(req, { status: 'failed', error: 'dependency failed: upstream step did not succeed', artifacts: [], claims: [] });
      case 'resource_exhaustion':
        return baseResult(req, { status: 'budget_exceeded', error: 'simulated resource budget exhausted', artifacts: [], claims: [] });
      case 'interrupted_execution':
        return baseResult(req, { status: 'interrupted', error: 'simulated interruption before completion', artifacts: [], claims: [] });
      case 'interrupted_once':
        if (req.identity.attempt === 1) {
          return baseResult(req, { status: 'interrupted', error: 'simulated interruption before completion (attempt 1)', artifacts: [], claims: [] });
        }
        return baseResult(req, { artifacts: arts, claims });
      case 'recoverable_failure':
        return baseResult(req, { status: 'failed', recoverable: true, error: 'transient simulated failure', artifacts: [], claims: [] });
      case 'unrecoverable_failure':
        return baseResult(req, { status: 'failed', recoverable: false, error: 'permanent simulated failure', artifacts: [], claims: [] });
      case 'contradictory_evidence': {
        const a1 = arts[0];
        const a2 = { ...arts[0], id: `${arts[0].id}-alt`, content: 'conflicting-output', contentHash: sha256('conflicting-output') };
        return baseResult(req, { artifacts: [a1, a2], claims: [{ ...claims[0], evidenceIds: [a1.id, a2.id] }] });
      }
      case 'spoofed_identity': {
        const spoof = [{ ...arts[0], producedByIdentityHash: 'Impostor:ghost:1' }];
        return baseResult(req, { artifacts: spoof, claims: [{ ...claims[0], evidenceIds: spoof.map((a) => a.id) }] });
      }
      case 'stale_candidate': {
        const stale = [{ ...arts[0], candidateHash: 'candidate-stale' }];
        return baseResult(req, { artifacts: stale, claims: [{ ...claims[0], evidenceIds: stale.map((a) => a.id) }] });
      }
      case 'http200_error_body':
        return baseResult(req, {
          status: 'failed',
          recoverable: false,
          httpStatus: 200,
          error: 'rate_limit_error: model cooldown (transport status 200)',
          artifacts: [], claims: []
        });
      case 'slow':
        return baseResult(req, { artifacts: arts, claims, consumption: { calls: 1, tokens: 100, durationMs: 500, bytes: 50 } });
      default:
        return baseResult(req, { status: 'failed', error: `unknown scenario ${scenario}`, artifacts: [], claims: [] });
    }
  }
  return { id: 'mock', capabilities: () => SCENARIOS, execute, invocations: () => [...inv] };
}

module.exports = { SCENARIOS, createMockAdapter };
