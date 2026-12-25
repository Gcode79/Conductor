# Proposed ORC-020 … ORC-024 (from 2026-12-22 inference incidents)

**Status:** Proposed additions only — NOT implemented. To be reconciled against the existing ORC-001…ORC-014 requirements before any implementation.

## Additions

| ID | Acceptance requirement | Source incident |
|---|---|---|
| ORC-020 | End-to-end execution deadlines include retries and backoff | Run 2: 501 s actual vs 200 s declared timeout |
| ORC-021 | Distinguish transport success from application success | Run 2: HTTP 200 carrying `rate_limit_error` body |
| ORC-022 | Enforce bounded retry budgets across execution layers | 10 automatic retries across ~8 minutes |
| ORC-023 | Preserve accurate upstream failure classifications | Cooldown body vs alternating 200/429 statuses |
| ORC-024 | Recover from unavailable inference without duplicate execution or unauthorized expenditure | Inference blocked; ledger delta 0.00 |

## Reconciliation against existing cases (avoid duplication)

- **ORC-006 (Recovery)** already covers correcting recoverable failures. ORC-024 narrows it to *inference unavailability* plus two explicit properties (no duplicate execution, no unauthorized spend) → complementary, not duplicate.
- **ORC-009 (Policy vs enforcement)** covers declared-vs-demonstrated restrictions. ORC-021 is adjacent but distinct: transport vs application success is a *classification* defect, not a policy-enforcement one.
- **ORC-012 (Cost containment)** covers unauthorized simulated billable operations. ORC-024 overlaps partially; it adds the "no duplicate execution" clause.
- **ORC-020, ORC-022, ORC-023** have no existing counterpart in ORC-001…ORC-014.

## Notes for later implementation

- ORC-020/ORC-022 map naturally to the orchestration core's budget module (`src/core/budget.js`) and the scheduler's retry handling.
- ORC-021 maps to the evidence engine rule: an adapter result's `status` must come from the structured envelope, never from transport-level success alone.
- ORC-023 maps to adapter-interface normalization (`normalizeResult`) and the learned-taxonomy append in `learning.js`.
