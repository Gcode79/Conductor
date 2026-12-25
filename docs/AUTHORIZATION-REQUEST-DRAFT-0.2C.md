# Consolidated Live Authorization Request — DRAFT ONLY

- Date: 2026-12-24
- Status: **DRAFT — NOT MINTED, NOT CONSUMED, NOT LAUNCHED.**
- Policy: ZERO_SPEND.
- Authority required: explicit operator approval of this consolidated request.

No authorization artifact has been minted for either arm. No live session has been launched. The
inference endpoint has not been contacted. The four existing consumption markers are unchanged.

## 1. Proposed scope

| Parameter | Session A | Session B |
| --- | --- | --- |
| Execution mechanism | Independent Kilo | Conductor-governed Kilo |
| Provider model | `nvidia/nemotron-3.5-super-vl:free` | Same |
| Route | `kilo/nvidia/nemotron-3.5-super-vl:free` | Same |
| Endpoint | `https://ai-gateway.kilo.ai/api/v1` | Same |
| Authentication | Anonymous | Anonymous |
| Maximum calls | 5 | 5 |
| Maximum inference duration | 120 seconds | 120 seconds |
| Maximum authorized expenditure | $0.00 | $0.00 |
| Attempts | 1 | 1 |
| Paid fallback | Prohibited | Prohibited |

Aggregate authorization: **ten maximum model calls, two independently authorized executions,
zero-dollar expenditure.**

## 2. Per-session requirements

Each arm requires, independently:

1. A distinct run ID, generated before launch and written to the results root.
2. A fresh single-use authorization signed over that run ID, the route, the model, the endpoint, the
   call ceiling, the deadline and the pricing artifact digest.
3. Atomic, persistent consumption recorded before any launch, with replay refused across both arms.
4. Verified financial evidence: the pricing artifact digest and its retrieval timestamp, recorded as a
   provider claim and not as independent proof of nonbilling.
5. Explicit consent for synthetic, non-confidential benchmark content under the provider's applicable
   data-use terms.

## 3. Data-use disclosure

The pricing artifact `evidence/kilo-anonymous-pricing.json` records
`mayTrainOnYourPrompts: true` for this route. The benchmark content is synthetic and
non-confidential by construction, and the assignment contains no operator, customer or credential
material. Approval of this request is approval to submit that synthetic content under those terms.

## 4. Preconditions that must close before minting

| # | Precondition | Current status |
| --- | --- | --- |
| 1 | Session A offline positive workflow | VERIFIED (25/25 `SESSION_A_MEASURED`) |
| 2 | Session A three negative controls | See `docs/BENCHMARK-READINESS-MATRIX.md` |
| 3 | Equivalent budgets and measurement across arms | PARTIAL — declared, not observed live |
| 4 | Fresh protected verifier attestation linked to benchmark evidence | PARTIAL — attestation fresh, run linkage absent |
| 5 | Absence of rehearsal transport seams in live mode | PARTIAL — argued from configuration |
| 6 | Benchmark-specific replay protection | VERIFIED (local) |
| 7 | Independent review findings reconciled | See `docs/REVIEW-FINDING-DISPOSITION.md` |

Minting is refused while any precondition above is PARTIAL, FAILED or BLOCKED.

## 5. Retained safeguards

- The r46 final transport gate is not weakened or bypassed.
- Deny-by-default single-use authorization with HMAC over run-bound parameters.
- Mechanical call and deadline ceilings enforced at the broker, not by the agent.
- Disposable benchmark workspace only; no production inference can be authorized by this contract.
- Consumption markers are never deleted to permit a retry.
- No paid fallback, no model substitution, no second attempt.

## 6. Approval block

- Operator approval of this consolidated request: **NOT GIVEN**
- Authorization minted for Session A: **NO**
- Authorization minted for Session B: **NO**
- Live session launched: **NO**
- Inference endpoint contacted: **NO**

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
