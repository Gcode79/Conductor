# Roadmap Backlog — Conductor Development

Traceable backlog for the Conductor Development project. Every item carries measurable acceptance
criteria, dependencies, risk classification and the evidence required for acceptance.

**Status of this document:** partially materialized on 2026-12-25, reconciled 2026-12-24. All 11
milestones (M1–M11) and the three risk labels (`risk:high`, `risk:medium`, `risk:low`) exist on
`Gcode79/Conductor`. Repository metadata reports 21 open issues, which is consistent with the 20
backlog issues plus PR #1; the issue list itself is **not readable** through the Abacus GitHub App
(`403`, no `issues` permission), so issue content and issue-to-requirement mapping are unverified
from this side. The classic GitHub Project could not be created (`404`). See
`docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` §0.1.

**No roadmap feature is implemented during the infrastructure assignment.** This is a backlog, not
a delivery record.

Risk: L = low (isolated), M = medium (orchestration or evidence paths), H = high (containment,
financial controls, authorization, trust anchors).

---

## Milestone 1 — Operational baseline preservation

### C-001 Preserve the r46 accepted baseline
- Risk: H
- Acceptance: `node scripts/ci/cli.js manifest` reports exact path set equality with `ok=9866
  failed=4 accepted=4 documented=4 errors=0` against the pinned manifest digest `be6ae3f3…` and
  pinned entry count 9870. The four deviations are `scripts/iso/file-broker.js`,
  `test/benchmarks.test.js`, `test/mechanical-limits.test.js` (historical, carried from r46) and
  `README.md` (authorized test-count correction). Each must remain distinguishable by its
  `rationale` and `authorization` fields in `baseline/freeze/documented-deviations.json`.
  `docs/CHECKPOINT-0.2B-r46.md` unchanged at its recorded hash; no ACL or protected trust file
  modified; the manifest is never regenerated or rebaselined.
- Dependencies: none
- Evidence: manifest check output, checkpoint hash comparison
- Note: corrected 2026-12-24. This item previously stated three deviations. The authorized README
  test-count correction is a fourth deviation and is recorded as such; the frozen manifest is
  unchanged.

### C-002 Preserve the Session B freeze
- Risk: H
- Acceptance: every file in `evidence/session-b-freeze.json` matches its pinned hash.
- Dependencies: none
- Evidence: freeze verification output

### C-003 Repository migration and governance
- Risk: M
- Acceptance: private repository contains the reviewed tree; no secret in committed content or
  history; local and remote commit hashes match; protected local hashes unchanged.
- Dependencies: operator GitHub authentication
- Evidence: `docs/GITHUB-MIGRATION-REPORT.md`

---

## Milestone 2 — Comparative execution benchmarking

### C-010 Execute the two-arm live comparative benchmark
- Risk: H
- Acceptance: one live execution per arm under fresh single-use authorizations, 5 calls and 120 s
  each, `$0.00` ceiling, combined maximum ten calls; both arms scored by the same frozen
  acceptance suite and 100-point rubric; a consolidated report records tokens, reported charges,
  attempts, tool invocations, duration with startup separated, operator intervention, and
  completion claims versus verified results.
- Dependencies: C-001, C-002, operator authorization per arm
- Evidence: `docs/` comparative report plus both evidence directories
- Note: an ordinary implementation failure is a measured outcome, not a retry trigger.

### C-011 Reconcile the reconstructed assignment with the original prompt
- Risk: M
- Acceptance: either the original operator-approved prompt is recovered and bound by hash, or the
  reconstruction is formally accepted as the contract with the disclosure retained. Task hash
  `ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8` is preserved either way.
- Dependencies: none
- Evidence: checkpoint section recording provenance

---

## Milestone 3 — Token and resource optimization

### C-020 Measure orchestration overhead
- Risk: M
- Acceptance: overhead attributable to Conductor (planning, verification, review) is measured
  separately from model time, on comparable workloads, with the measurement method stated.
- Dependencies: C-010
- Evidence: measurement record with method

### C-021 Report savings only where comparable
- Risk: L
- Acceptance: no savings claim is made across non-comparable measurements; a failed implementation
  is never classified as more efficient because it consumed fewer resources.
- Dependencies: C-020
- Evidence: report review checklist

---

## Milestone 4 — Duplicate tool-call prevention

### C-030 Detect and suppress redundant tool invocations
- Risk: M
- Acceptance: a repeated identical tool call within one step is detected and suppressed; the
  suppression is recorded in the ledger; no legitimate distinct call is suppressed.
- Dependencies: C-010
- Evidence: unit tests plus a recorded run showing suppression counts

---

## Milestone 5 — Context deduplication

### C-040 Deduplicate repeated context across steps
- Risk: M
- Acceptance: repeated context blocks are referenced rather than re-sent; token accounting shows
  the reduction; content equivalence is preserved.
- Dependencies: C-020
- Evidence: token accounting before and after on identical fixtures

---

## Milestone 6 — Automatic skill and resource invocation

### C-050 Deterministic skill selection
- Risk: M
- Acceptance: skill selection is deterministic for identical inputs; selection rationale is
  recorded; no selection depends on wall-clock or randomness.
- Dependencies: none
- Evidence: determinism test across repeated runs

---

## Milestone 7 — Bounded recovery

### C-060 Bounded recovery from interruption
- Risk: H
- Acceptance: an interrupted step resumes within `maxAttempts` and the absolute `deadlineMs`;
  exceeding either yields `budget_exceeded` or `failed`, never an unbounded retry.
- Dependencies: C-001
- Evidence: recovery scenario tests plus a recorded interrupted run

---

## Milestone 8 — Universal provider compatibility

### C-070 Adapter conformance suite
- Risk: M
- Acceptance: a provider adapter passes a shared conformance suite covering request shape,
  streaming, tool-call encoding, continuation normalisation, usage reporting and the refusal path.
- Dependencies: C-010
- Evidence: conformance results per adapter

### C-071 Provider compatibility intake
- Risk: L
- Acceptance: the provider-compatibility issue template is used and each report carries redacted
  payload evidence and no credential.
- Dependencies: none
- Evidence: issue records

---

## Milestone 9 — Independent verification

### C-080 Protected anchor verification in the runtime path
- Risk: H
- Acceptance: artifact verification reports `PROTECTED_ATTESTED` from the protected store, with no
  repository fallback, through the authorized elevated read-only probe.
- Dependencies: operator authorization for the elevated probe
- Evidence: attestation plus `BENCHMARK_ARTIFACTS_VERIFIED`

### C-081 Acceptance suite independence audit
- Risk: M
- Acceptance: the acceptance suite is shown to fail a deliberately weakened implementation, proving
  it does not merely mirror the implementation's own tests.
- Dependencies: none
- Evidence: mutation test record

---

## Milestone 10 — Security qualification

### C-090 Containment negative controls in CI where reproducible
- Risk: H
- Acceptance: negative controls that can run without Windows Sandbox are exercised in CI; those
  that cannot are documented as host-only and are not claimed to pass in CI.
- Dependencies: C-003
- Evidence: workflow results plus a documented host-only list

### C-091 Secret scanning and push protection status
- Risk: H
- Acceptance: availability of GitHub secret scanning and push protection is recorded as AVAILABLE
  or PLAN_RESTRICTED with evidence, and the local pattern scan is retained as defence in depth.
- Dependencies: operator GitHub authentication
- Evidence: capability matrix entry

---

## Milestone 11 — Commercial readiness

### C-100 Evidence-backed positioning
- Risk: M
- Acceptance: every public claim traces to a recorded measurement; no claim of universal
  compatibility, production readiness or demonstrated token savings beyond available evidence.
- Dependencies: C-010, C-020
- Evidence: claims-to-evidence register

### C-101 Licensing decision
- Risk: M
- Acceptance: licensing is confirmed by the operator. Existing state is MIT for original Conductor
  code with zero runtime dependencies; no new license is introduced without explicit authorization.
- Dependencies: operator decision
- Evidence: recorded decision

### C-082 Content-addressed evidence index
- Risk: M
- Acceptance: an additive content-addressed index reconstructs any adopted run byte-for-byte from
  SHA-256 objects and a versioned run manifest, detects missing or tampered content, binds each run
  to its source commit, and is verified independently. No historical evidence is deleted, relocated
  or rewritten. Storage savings are measured after adoption, never projected from the 77.1%
  repeated-path proportion.
- Dependencies: C-010 (comparative benchmark), separate implementation authorization
- Evidence: `docs/adr/0005-content-addressed-evidence-index.md`, round-trip reconstruction test
- Note: design only. Implementation is gated behind the frozen benchmark and a separate
  authorization. Tracked as GitHub issue #21.
