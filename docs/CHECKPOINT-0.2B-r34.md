# Checkpoint 0.2B-r34 — end-to-end authorization reconciliation

Date: 2026-12-24. Predecessor: r33, preserved as a failed attempt without provider
contact. Status: **BLOCKED.** The complete offline execution path is demonstrated,
and it terminates at a financial requirement that cannot be satisfied under the
approved requirements.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Verdict

**BLOCKED — unresolved financial requirement: preventive zero-spend containment at
the final transport boundary.**

The qualification path reaches the transport boundary and is denied there by a
permanent financial withhold. That withhold is correct and was not weakened. Input
and output pricing alone do not establish financial eligibility, and no approved
control establishes it either.

---

## 2. Gate-by-gate trace

Every authorization decision between operator approval and outbound dispatch, in
execution order. Verified by `scripts/iso/qualification-rehearsal-r34.js`
(23 checks, 23 pass, exit 0).

| # | Gate | Module | Input | Decision | Evidence |
| --- | --- | --- | --- | --- | --- |
| G1 | Qualification registry | `qualification-route-registry.js` | `evidence/qualification-route-registry.json` | `QUALIFICATION_REGISTRY_OK`, 1 route | G1.1, G1.2 |
| G2 | Production eligibility | `route-eligibility.js` | `evidence/conductor-route-registry.json` | **refuses**, `UNVERIFIED`, reason `provenance record missing` | G2.1, G2.2 |
| G3 | Qualification exception | `qualification-exception.js` | qualification registry + authorization + pricing | `EXEMPTION_GRANTED` | G3.1 |
| G4 | Anonymous withhold | `anonymous-qualification.js` | production registry | **denies** `UNVERIFIED` | G4.1–G4.3 |
| G5 | Transport boundary | `kilo-provider-transport.js:504` | request + `requestFn` | **`DENIED_BEFORE_DISPATCH`**, `providerContacted=false`, intercepted transport invoked 0 times | G5.1–G5.4 |
| G6 | Supervisor preflight | `qualification-run.js` | disposable authorization | `PREFLIGHT_OK`, 9/9 checks, 0 consumed | G6.1–G6.3 |
| G7 | Negative controls | multiple | expired, substituted, escalated, replayed, bypassed, missing evidence | all refused | G7.1–G7.6 |
| G8 | Production artifact | — | markers + active artifact | unchanged, 2 markers, artifact present | G8.1, G8.2 |

### 2.1 The inconsistency, resolved

Two evaluators read **different** registries and reach **different** verdicts for
the same route:

- `route-eligibility.js` reads the production registry and refuses with
  `UNVERIFIED` because the route has no provenance record.
- `qualification-exception.js` reads the qualification registry and grants
  `EXEMPTION_GRANTED`.

Both are correct within their own contract. The reconciliation is that they are
**sequential, not alternative**: the exception grants route-level permission, and
the transport-level withhold independently requires financial verification. Passing
G3 does not and must not satisfy G4. That is the consistent contract, and it is why
r33 reached the boundary and was denied there rather than earlier.

### 2.2 Correction to the r33 root-cause statement

r33 attributed the denial to the final line
`return deny('QUOTA_FALLBACK_AND_OPERATOR_APPROVAL_UNVERIFIED')`. The rehearsal
shows the withhold actually denies **earlier**, at the production-eligibility step,
returning `UNVERIFIED` because the route's provenance record is missing. The final
`QUOTA_FALLBACK` line is unreachable while provenance is unverified. The outcome is
the same — no dispatch — but the precise gate is G4's eligibility check, not its
last statement. Recorded as a correction, not a reinterpretation.

---

## 3. Financial decision readiness

| Category | Status | Basis |
| --- | --- | --- |
| Documented nonbilling | **Documented, not enforced** | `:free` models are stated as zero cost; a policy statement, not a runtime control |
| Verified pricing evidence | **Verified, input/output only** | `evaluateAnonymousPricingEvidence` returns `ok:true`, `eligible:false`, `scope:INPUT_OUTPUT_ONLY` |
| Preventive financial controls | **Absent for this route** | Production requires one of `provider-zero-spend-key-cap`, `nonbillable-credential`, `account-zero-spend-lock`; none is established for anonymous access |
| Unverified quota conditions | **Unverified** | `quotaState` is `UNKNOWN`; production requires `healthy` |
| Unverified upstream paid-fallback | **Unverified** | `noPaidFallback` is `UNKNOWN`; production requires `true` |

**Conclusion.** Input/output pricing at zero does not establish zero-spend
containment. A zero price is a statement about the tariff, not a control that
prevents a charge. The approved requirements demand a preventive control plus
verified quota health and verified absence of paid fallback. None of the three is
established, so the route is reported as **financially unqualified** and the denial
is preserved.

---

## 4. Offline rehearsal

`scripts/iso/qualification-rehearsal-r34.js`, exit 0, 23/23.

Only the final outbound network operation is intercepted, through the transport's
own `requestFn` injection point. No authorization decision is mocked, no preflight
bypassed, no eligibility fabricated, no financial gate replaced with a success
fixture.

| Requirement | Result |
| --- | --- |
| Every applicable gate exercised | G1–G8 all executed |
| Path reaches the transport boundary | yes — G5 reached and denied there |
| Missing financial evidence prevents the boundary | yes — G4 denies, G5.3 shows 0 intercepted calls |
| Production remains ineligible | yes — G2.1 `UNVERIFIED` |
| Replayed authorization rejected | yes — G7.4 `AUTHORIZATION_REPLAY` |
| Expired evidence rejected | yes — G7.1 `AUTHORIZATION_EXPIRED` |
| Model substitution rejected | yes — G7.2 `AUTHORIZATION_MODEL` |
| Fallback/limit escalation rejected | yes — G7.3 `AUTHORIZATION_LIMITS` |
| Production artifact unconsumed | yes — G8.1 markers 2 → 2, G8.2 artifact present |

Disposable authorizations and isolated fixtures only; every temp directory removed.

---

## 5. Tests and preservation

| Check | Result |
| --- | --- |
| `npm test` | 564 tests, 563 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Baseline | 564 preserved, no test weakened or removed |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED, same pre-existing set, not regenerated |
| Production registry | `57a90d34…` unchanged |
| `route-eligibility.js` | `0bcbc9ad…` unchanged |
| Trust store | unmodified |
| Consumption markers | 2, unchanged |
| Kilo / OmniRoute | untouched |

New file: `scripts/iso/qualification-rehearsal-r34.js`. No existing file modified.

---

## 6. What would unblock it

One of the following, each requiring its own authorization and none of which is a
code change to the withhold:

1. A provider-side preventive control for the anonymous route — a zero-spend key
   cap, a nonbillable credential, or an account-level zero-spend lock — evidenced
   rather than asserted.
2. Verified quota health and verified absence of paid fallback for the route.
3. An explicit operator decision to accept unverified quota and fallback risk for
   one trial, recorded as an accepted risk rather than as verified eligibility.

Option 3 is the only one available without provider cooperation, and it is a
financial-risk acceptance, not a technical fix. It is not authorized here.

---

## 7. Not authorized by this revision

Live qualification; preparing or activating another authorization; weakening
`anonymous-qualification.preflight()`; production activation; registry
modification; provider substitution; paid inference; further development.
