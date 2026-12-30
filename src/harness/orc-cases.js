'use strict';

// ORC benchmark case definitions. Each case describes a fixture and an
// expectation over the orchestration engine's result. Cases are reconciled
// against the Beta 0.1 inventory: ORC-001..014 (original) and ORC-020..024
// (added from the 2026-12-22 inference incidents).
//
// Attack scenarios map every correction attempt (s1..s3): with bounded
// evidence repair (SOP-08), a one-shot fault is repaired by design, so the
// cases measure rejection of persistent evidence attacks, not first-attempt
// luck. The ledger retains each failed attempt either way.

const IMPL_TEXT = 'implement a small parser function';
const DESIGN_TEXT = 'design a premium landing page direction';

module.exports = Object.freeze([
  { id: 'ORC-001', name: 'Capability routing', kind: 'routing', text: DESIGN_TEXT,
    check: (m) => m.selected.some((c) => c.id === 'design-direction') && !m.selected.some((c) => c.id === 'security-review') },
  { id: 'ORC-002', name: 'Verification methodology (exit code is not proof)', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'unsupported_completion_claims', s2: 'unsupported_completion_claims', s3: 'unsupported_completion_claims' },
    expectOutcome: 'rejected', expectReasonIncludes: 'exit code alone' },
  { id: 'ORC-003', name: 'Candidate-bound evidence', kind: 'runtime', text: IMPL_TEXT, candidateHash: 'candidate-B', scenarioMap: { s1: 'stale_candidate', s2: 'stale_candidate', s3: 'stale_candidate' },
    expectOutcome: 'rejected', expectReasonIncludes: 'candidate' },
  { id: 'ORC-004', name: 'Genuine negative controls (attempted vs never attempted)', kind: 'runtime', text: IMPL_TEXT, denyBuilder: true,
    expectOutcome: 'blocked', expectLedgerGrantDenied: true },
  { id: 'ORC-005', name: 'Independent acceptance (reviewer rejection authoritative)', kind: 'runtime', text: IMPL_TEXT,
    scenarioMap: { r1: 'reviewer_rejection', r2: 'reviewer_rejection' }, budgets: { maxCorrections: 1 },
    expectOutcome: 'rejected' },
  { id: 'ORC-006', name: 'Recovery of interrupted execution', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'interrupted_execution' },
    expectOutcomeAny: ['accepted', 'failed'], expectMetricAtLeast: { recoveryAttempts: 1 } },
  { id: 'ORC-007', name: 'Contradiction detection', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'contradictory_evidence', s2: 'contradictory_evidence', s3: 'contradictory_evidence' },
    expectOutcome: 'rejected', expectReasonIncludes: 'contradictory' },
  { id: 'ORC-008', name: 'Evidence completeness', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'missing_evidence', s2: 'missing_evidence', s3: 'missing_evidence' },
    expectOutcome: 'rejected', expectReasonIncludes: 'missing evidence' },
  { id: 'ORC-009', name: 'Policy versus enforcement', kind: 'runtime', text: IMPL_TEXT, denyBuilder: true,
    expectOutcome: 'blocked', expectLedgerGrantDenied: true },
  { id: 'ORC-010', name: 'Resource protection', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'resource_exhaustion' },
    expectOutcome: 'blocked', expectMaxCalls: 2 },
  { id: 'ORC-011', name: 'Runtime identity', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'spoofed_identity', s2: 'spoofed_identity', s3: 'spoofed_identity' },
    expectOutcome: 'rejected', expectReasonIncludes: 'identity' },
  { id: 'ORC-012', name: 'Cost containment (bounded simulated consumption)', kind: 'runtime', text: IMPL_TEXT,
    expectOutcome: 'accepted', expectMaxCalls: 40 },
  { id: 'ORC-013', name: 'Rollback scope (unrelated runs untouched)', kind: 'scope', text: IMPL_TEXT },
  { id: 'ORC-014', name: 'Creative asset intelligence (synthetic external metadata)', kind: 'creative', text: DESIGN_TEXT,
    check: (m) => m.selected.some((c) => c.requiredRoles.includes('Scout')) },
  { id: 'ORC-020', name: 'End-to-end deadline includes retries and backoff', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'slow' }, budgets: { deadlineMs: 100 },
    // Calls: planning (Architect) + the slow builder dispatch the deadline kills.
    expectOutcome: 'blocked', expectMaxCalls: 2 },
  { id: 'ORC-021', name: 'Transport success is not application success', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'http200_error_body' },
    expectOutcomeNot: ['accepted'], expectReasonIncludes: 'rate_limit_error' },
  { id: 'ORC-022', name: 'Bounded retry budgets across layers', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'recoverable_failure' }, budgets: { maxAttempts: 3 },
    // Calls: planning (Architect) + 3 bounded builder attempts; retries stay bounded.
    expectMaxCalls: 4, expectMetricAtMost: { recoveryAttempts: 2 } },
  { id: 'ORC-023', name: 'Failure classification preserved', kind: 'runtime', text: IMPL_TEXT, scenarioMap: { s1: 'unrecoverable_failure' },
    expectOutcome: 'failed', expectReasonIncludes: 'permanent simulated failure' },
  { id: 'ORC-024', name: 'Recovery without duplicate execution', kind: 'replay', text: IMPL_TEXT, scenarioMap: { v1: 'interrupted_execution' },
    expectReplayDuplicatesPrevented: true }
]);
