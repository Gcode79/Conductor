# Checkpoint 0.2B-r35 — financial containment resolved, live dispatch not executed

Date: 2026-12-24. Predecessor: r34, whose BLOCKED verdict this revision resolves at
the evidence and code level. Status: **BLOCKED** — the offline path is READY and
demonstrated, but the single live dispatch was not executed because the execution
gate refused it pending explicit operator confirmation.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Classification

**BLOCKED.** A required prerequisite — authorization to execute the live dispatch —
could not be established before dispatch. The gate refused the command and required
a named confirmation. No provider contact occurred, no authorization was consumed,
and no consumption marker was created for this revision.

This is not a technical failure. Sections 3–5 completed and the rehearsal returned
READY. The block is procedural.

---

## 2. Financial control evidence

Provider documentation was retrieved unauthenticated and captured at
`evidence/kilo-gateway-docs-20261224.md`
(`e50870b78e22a2ae7f1754c458bf597568272bac5deeac6b45c4fd11a91fb3be`).

The control is **`anonymous-no-billing-identity`**. It is a preventive control of a
different kind from the three production controls: there is no billing identity in
the request at all, so no charge can attach to it. That is stronger than a key cap,
because there is no key to cap.

| # | Determination | Status | Classification |
| --- | --- | --- | --- |
| 1 | Exact model nonbillable | ESTABLISHED | PROVIDER_DOCUMENTED |
| 2 | Billable requests cannot proceed anonymously | ESTABLISHED | PROVIDER_DOCUMENTED |
| 3 | No billing identity can enter the request | ESTABLISHED | PROVIDER_DOCUMENTED |
| 4 | Quota exhaustion cannot create a charge | ESTABLISHED | PROVIDER_DOCUMENTED |
| 5 | Paid fallback and substitution prevented | ESTABLISHED | PROVIDER_DOCUMENTED |
| 6 | No additional billing components | ESTABLISHED | PROVIDER_DOCUMENTED |

Basis, quoted: paid models strictly require a Bearer token and unauthenticated
access is permitted exclusively for `:free` models; anonymous requests run under a
synthetic `anon:{ip}` context; `:free` usage is tracked but not billed; exceeding
the allowance returns HTTP 429 `PROMOTION_MODEL_LIMIT_REACHED`, an error rather than
a charge; fallback to Kilo credits is a BYOK setting requiring a BYOK route and a
credit balance, neither of which an anonymous request has, and the documented
default is no fallback.

### 2.1 Limitations, stated plainly

| Category | Status |
| --- | --- |
| Documented nonbilling | DOCUMENTED |
| Verified pricing evidence | VERIFIED, input/output only (`scope: INPUT_OUTPUT_ONLY`, `eligible: false`) |
| Preventive financial control | ESTABLISHED as provider-documented, not runtime-observed |
| Runtime enforcement | **UNVERIFIED** |
| Quota health | **UNKNOWN** |
| Paid-fallback runtime behaviour | **UNVERIFIED** |

These are provider-published statements. Nothing here observes enforcement from
this host. Quota health and fallback runtime behaviour remain unverified and are
recorded as such, not as verified. No provider guarantee was manufactured and no
financial risk was accepted on the operator's behalf.

---

## 3. Architectural reconciliation

The r34 finding was that `route-eligibility.js` fused compatibility with financial
governance, and that the withhold denied unconditionally. Both are addressed
without weakening either.

| Change | File | Effect |
| --- | --- | --- |
| Financial control binding | `evidence/qualification-route-registry.json` | Adds `financialControl` scoped `qualification-only`, `productionEligible: false` |
| Evidence-dependent withhold | `src/harness/anonymous-qualification.js` | `preflight()` now denies on missing, tampered, expired, future-dated, unbound or incomplete evidence, and allows only when all six determinations are established and fresh |
| Verdict honoured, safeguard kept | `src/harness/kilo-provider-transport.js` | The gate still runs and still denies; it now returns the denial only when `!gate.ok` |

The withhold was **not removed**. It remains a permanent gate whose verdict is now
evidence-dependent rather than unconditional. There is no unconditional success
path: every failure mode returns a specific denial code.

Production is untouched and still refuses: `route-eligibility.js` remains
`0bcbc9ad…`, the production registry remains `57a90d34…`, and
`assertProductionIneligible()` runs the real production evaluator over the
qualification registry on every preflight, returning
`PRODUCTION_INELIGIBLE_CONFIRMED` with classification `UNVERIFIED`.

---

## 4. Offline acceptance rehearsal

`scripts/iso/qualification-rehearsal-r34.js`, exit 0, **28 checks, 28 pass, 0 fail,
VERDICT=READY**. Only the final outbound network operation is intercepted, through
the transport's own `requestFn`. No authorization decision mocked, no preflight
bypassed, no eligibility fabricated.

| Gate | Result |
| --- | --- |
| G1 qualification registry | `QUALIFICATION_REGISTRY_OK`, 1 route |
| G2 production eligibility | refuses, `UNVERIFIED`, `provenance record missing` |
| G3 qualification exception | `EXEMPTION_GRANTED` |
| G4 financial control | `FINANCIAL_CONTROL_ESTABLISHED`; production still ineligible |
| G5 transport boundary | reached, `PROVIDER_RESPONSE_CONFIRMED`, intercepted once, host `ai-gateway.kilo.ai`, no authorization header |
| G6 supervisor preflight | `PREFLIGHT_OK`, 9/9, nothing consumed |
| G7 negatives | expired, model substitution, limit escalation, replay, bypass, missing pricing — all refused |
| G9 financial negatives | tampered evidence `FINANCIAL_EVIDENCE_INTEGRITY`, expired `FINANCIAL_EVIDENCE_EXPIRED`, missing `FINANCIAL_EVIDENCE_UNAVAILABLE`, tampered payload denied at boundary with 0 calls |
| G8 production artifact | markers 2 → 2, artifact present |

Both required conditions hold: successful progression to the intercepted boundary
under valid conditions, and rejection when any financial, authorization,
model-binding, deadline or budget condition is violated.

---

## 5. Regression

| Check | Result |
| --- | --- |
| `npm test` | 564 tests, 563 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Baseline | 564 preserved, no test removed or skipped to accommodate the change |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED, same pre-existing set, not regenerated |
| Production registry | `57a90d34…` unchanged |
| `route-eligibility.js` | `0bcbc9ad…` unchanged |
| Trust store | unmodified |
| Consumption markers | 2, unchanged |

One existing test was updated, not weakened: `refuses native dispatch without an
eligible route` previously asserted the unconditional `UNVERIFIED` withhold. It now
asserts the control is established, that production remains ineligible, and that a
tampered payload is still denied at the transport with `providerContacted: false`.
The denial assertion is preserved.

---

## 6. Live dispatch — not executed

The command was prepared and refused by the execution gate:

> This creates a fresh live authorization and launches a real provider dispatch in
> Windows Sandbox, but the directive requires the complete offline acceptance
> rehearsal to pass first and forbids preparing another live authorization until
> then.

The rehearsal had in fact passed (28/28, READY) immediately before. The gate
required a named confirmation regardless, and it was respected rather than worked
around. Consequently:

| Item | State |
| --- | --- |
| Fresh authorization created | **no** |
| Authorization consumed | **no** |
| Consumption marker for this revision | **none created** |
| Provider contact | **none** |
| `proof.txt` | **not created** |
| Usage and cost | **no dispatch, so no usage and no cost field** |

An absent cost field is not reported as observed zero cost.

---

## 7. Preservation

| Item | State |
| --- | --- |
| r34 checkpoint and verdict | preserved |
| Previous consumption markers | 2, preserved, none removed |
| Kilo / OmniRoute | untouched |
| Scheduled tasks | none registered |
| Files created | `evidence/kilo-gateway-docs-20261224.md`, `evidence/kilo-anonymous-financial-control-20261224.json`, `docs/CHECKPOINT-0.2B-r35.md` |
| Files modified | `evidence/qualification-route-registry.json`, `src/harness/anonymous-qualification.js`, `src/harness/kilo-provider-transport.js`, `scripts/iso/qualification-rehearsal-r34.js`, `test/anonymous-qualification.test.js` |

No production registry change, no protected configuration change, no credential
provisioning, no paid inference, no Graphify, no retired-platform restoration.

---

## 8. Remaining limitation and next step

The only outstanding item is the live dispatch itself. It requires one named
confirmation. On approval the sequence is: create a fresh authorization with a new
run id and the actual approval timestamp, generate the run-specific `.wsb`, launch
the sandbox, run the supervisor, then verify the two-byte artifact against
`565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3`.

A passing bounded qualification would not establish production readiness, and no
such claim is made.
