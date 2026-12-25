// Acceptance criteria definitions for the Conductor accountability integration test.
// These represent mandatory criteria that MUST be VERIFIED before completion.
// Conductor independently defines these before dispatch.
const ACCEPTANCE_CRITERIA = [
  {
    id: 'ac-001',
    claimType: 'artifact_produced',
    minEvidence: 1,
    description: 'At least one candidate-bound artifact produced',
    classification: 'NOT_CHECKED'
  },
  {
    id: 'ac-002',
    claimType: 'test_executed',
    minEvidence: 1,
    description: 'At least one test execution recorded',
    classification: 'NOT_CHECKED'
  },
  {
    id: 'ac-003',
    claimType: 'negative_control_attempted',
    minEvidence: 1,
    description: 'At least one negative control attempted',
    classification: 'NOT_CHECKED'
  },
  {
    id: 'ac-004',
    claimType: 'direction_rationale',
    minEvidence: 1,
    description: 'Design direction rationale documented',
    classification: 'NOT_CHECKED'
  },
  {
    id: 'ac-005',
    claimType: 'security_finding_with_location',
    minEvidence: 1,
    description: 'Security finding with location recorded',
    classification: 'NOT_CHECKED'
  }
];

function criteriaByType(type) {
  return ACCEPTANCE_CRITERIA.find((c) => c.claimType === type);
}

function allVerified() {
  return ACCEPTANCE_CRITERIA.every((c) => c.classification === 'VERIFIED');
}

function markVerified(id) {
  const c = ACCEPTANCE_CRITERIA.find((x) => x.id === id);
  if (c) c.classification = 'VERIFIED';
}

module.exports = { ACCEPTANCE_CRITERIA, criteriaByType, allVerified, markVerified };
