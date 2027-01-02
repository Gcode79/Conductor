# Security Review Findings and Corrections (Conductor Beta 0.2A)

**Reviewer:** Independent security-reviewer subagent (read-only, inspected actual source)
**Verdict:** CONDITIONAL PASS — containment PASS, acceptance/audit integrity required fixes
**Date:** 2026-12-22

## Findings and disposition

| ID | Severity | Finding | Disposition | Regression test |
|---|---|---|---|---|
| H1 | HIGH | Reviewer rejection not persisted; append failures ignored | **FIXED** — reviewer gate runs before `step_succeeded`; rejection persisted as `step_rejected`; every append checked via `ap()` and aborts the run on refusal | `regressions.test.js` H1 |
| H2 | HIGH | Ledger replay returned `accepted` without re-running the review gate | **FIXED** — `run_finished` outcome recorded in the ledger; replay returns the recorded outcome or fails closed (`blocked`) | `regressions.test.js` H2, H2b |
| M1 | MEDIUM | Reviewer verdict defaulted to accept | **FIXED** — missing verdict defaults to reject; the mock adapter now states `reviewVerdict: 'accept'` explicitly | `regressions.test.js` M1 |
| M2 | MEDIUM | Boundary-change guard fail-open and never invoked | **FIXED** — `attemptBoundaryChange` fails closed unless `allowBoundaryChanges === true`; the runtime refuses non-immutable policies before execution | `regressions.test.js` M2, `policy.test.js` |
| M3 | MEDIUM | `runId` used unsanitized in a filesystem path | **FIXED** — runId allowlisted `[A-Za-z0-9._-]`, no `..` | `regressions.test.js` M3 |
| M4 | MEDIUM | Atomic write durability/concurrency gaps | **MITIGATED** — fsync added where available (disabled by the Node permission model; documented), rename atomicity retained. Single-writer constraint documented as a limitation | ledger tests |
| M5 | MEDIUM | Unkeyed hash chain; truncation accepted | **DOCUMENTED LIMITATION** — the chain detects corruption and edits, not a deliberate adversary with write access; HMAC/anchor requires key management outside Beta scope | — |
| M6 | MEDIUM | Policy identity not bound to ledger | **FIXED** — `policyHash` recorded in `run_created` | `regressions.test.js` M6 |
| L1 | LOW | Unnormalized resource matching | **FIXED** — separators normalized; `..` segments rejected | policy tests |
| L2 | LOW | Resource scope optional | **FIXED** — a resource is required for every policy decision | policy tests |
| L3 | LOW | Verifier allowed to accept | **FIXED** — `reviewDisposition` requires the Reviewer role | evidence tests |
| L4 | LOW | Role contracts declarative only | **FIXED** — runtime checks `roles.canPerform` before dispatch | suite |
| L5 | LOW | Producer identity adapter-reported | **FIXED** — trusted identity comes from the runtime's dispatch record, not the adapter result | ORC-011 |
| L6 | LOW | Destructive-intent rejection is keyword-only | **DOCUMENTED LIMITATION** — a pre-filter, not a safety boundary | — |
| L7 | LOW | Raw task text persisted | **FIXED** — only `intentHash` is stored | `regressions.test.js` M6 |

## Post-correction status

- Full suite: exit 0, 0 failures (101 tests across 12 test files; final candidate fingerprint in `evidence/traces/candidate-fingerprint.txt`).
- Containment verified independently by the reviewer: no network, child_process, credential or shell path in `src/`.
- Remaining documented limitations: M4 concurrency (single-writer), M5 tamper model, L6 keyword filter.
