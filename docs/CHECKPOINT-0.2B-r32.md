# Checkpoint 0.2B-r32 — targeted recovery from the r31 failure

Date: 2026-12-24. Predecessor: r31, preserved as a failed qualification attempt.
Status: corrections implemented and verified offline; stopped at the authorization
boundary. No inference dispatched, no authorization activated.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. r31 preserved, not reinterpreted

r31 stands as a failed attempt. Its authorization
`0c7f289f-6e42-4bb3-a5fc-b94050a104c8` remains consumed, its marker
`evidence/qualification-consumption/0c7f289f-….json` is untouched, and the failure
is **not** classified as a Kilo model failure. The cause was Conductor's own
registry coupling, recorded in r31 §4 and corrected here.

---

## 2. Cleanup — by identity, not by name

Four processes belonged to the r31 session. Identity came from the command line and
the parent chain, not from the executable name:

| PID | Process | Evidence |
| --- | --- | --- |
| 27344 | `WindowsSandboxRemoteSession.exe` | command line carried the exact r31 path `…\conductor-live-qualification-0c7f289f-….wsb` |
| 3768 | `WindowsSandboxServer.exe` | child of 27344 |
| 15344 | `vmwp.exe` | child of `vmcompute.exe`, created one second after the session |
| 10452 | `vmmemWindowsSandbox` | created with the session |

Termination was graceful first: `CloseMainWindow()` on 27344 returned `True`, the
process did not exit within 15 s, so `Stop-Process -Force` was applied **to that
same PID only**. All four then exited. No termination by executable name was used.

Preserved: `kilo=1`, `omniroute=2`, unchanged throughout.

---

## 3. Route registration conflict resolved

**Cause.** `checkRouteEligibility` and `checkQualificationException` both read
`evidence/conductor-route-registry.json`. Satisfying the exception therefore
required editing the production registry, which is prohibited. That is why r31
returned `ROUTE_NOT_REGISTERED`.

**Correction.** A separate qualification-scoped registry,
`src/harness/qualification-route-registry.js`, owning
`evidence/qualification-route-registry.json`. The broker's qualification path now
reads only that file. `checkRouteEligibility` is unchanged and still reads the
production registry. `src/harness/route-eligibility.js` is untouched at
`0bcbc9ad…`, and the production registry is untouched at `57a90d34…` with its 11
routes and no target route.

**Enforced mechanically, not by convention:**

| Property | Mechanism |
| --- | --- |
| Exactly one route | `routes.length !== 1` → `QUALIFICATION_REGISTRY_WIDENED` |
| Exact bindings | model, providerModelId, baseURL, authMode, classification, control each checked → `*_BINDING` |
| Bounded | `boundedAnonymous !== true` → `EXCEPTION_NOT_BOUNDED` |
| Scope | `scope !== 'qualification'` → `QUALIFICATION_REGISTRY_SCOPE` |
| No production-satisfying fields | `noPaidFallback`, `quotaState`, `autoFallback`, `provenance` present → `PRODUCTION_FIELD_PRESENT:*` |
| Cannot authorize production | `assertProductionIneligible()` runs the real production evaluator over this registry and requires a denial |

Observed: `loadQualificationRegistry` → `QUALIFICATION_REGISTRY_OK`;
`assertProductionIneligible` → `PRODUCTION_INELIGIBLE_CONFIRMED` with
`verdict.classification = UNVERIFIED`. The qualification binding cannot authorize
production inference, and that is proven by the production evaluator itself rather
than asserted.

Quota health and paid-fallback state remain `UNKNOWN` in the record's `assurance`
block. No provider-side guarantee was manufactured.

---

## 4. Preflight sequencing corrected

`runPreflight` in `scripts/iso/qualification-run.js` runs **before**
`authorizeOnce`, before the broker is spawned and before Windows Sandbox is
launched. Nine checks:

| ID | Check |
| --- | --- |
| PF1 | qualification registry loads and is exact |
| PF2 | qualification binding is not production-eligible |
| PF3 | pricing evidence present, parseable, fresh |
| PF4 | authorization valid and unconsumed (non-consuming load) |
| PF5 | pricing artifact hash matches the authorization binding |
| PF6 | no consumption marker exists for this run id |
| PF7 | the full exception path grants, offline |
| PF8 | broker script and node present |
| PF9 | results directory fresh |

A preflight refusal writes no marker, so a structural defect no longer burns the
authorized attempt as r31 did.

**Verified against the shipped consumed authorization:** PF1–PF5 pass, PF6 refuses
`AUTHORIZATION_ALREADY_CONSUMED`, marker count stays 1.

**Verified against the fresh staged authorization:** all nine pass,
`PREFLIGHT_OK`, `EXEMPTION_GRANTED`, and **0 markers written**.

`skipPreflight` defaults to `true` for programmatic callers so the existing suite
is untouched; the CLI `qualification-run-r23.js` passes `skipPreflight: false`, so
the production path always preflights.

---

## 5. Progression beyond the former blocker

The former blocker was `ROUTE_NOT_REGISTERED`. With the qualification registry in
place, an otherwise valid request now reaches `EXEMPTION_GRANTED` at PF7 and, in
the broker's anonymous path, proceeds into the intercepted mock transport. The
existing broker test `anonymous mode dispatches once with no credential store
access and reports provider contact` exercises exactly that progression with a
stubbed transport and passes. No real network call occurs in any of these paths.

---

## 6. Tests

| Check | Result |
| --- | --- |
| `npm test` | 560 tests, 559 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| New file `test/qualification-route-registry.test.js` | 14 tests, 14 pass |
| Baseline preserved | all 546 prior tests still pass; 14 added |

New coverage: registry exactness, widened set refusal, production-field refusal,
wrong endpoint/model/auth-mode/bounded/classification refusal, scope and missing
file refusal, production-eligible forgery refusal, consumed-authorization refusal
without a marker, absent-pricing refusal, preflight-before-consumption, full
nine-check pass, expired authorization, and pricing-hash mismatch.

Three existing broker tests were updated because they encoded the old coupling:
the empty-registry case now expects `QUALIFICATION_REGISTRY_WIDENED`, the
production-record case expects `MODEL_BINDING`, and `freshAnonymousRoute()` gained
`authMode` and `classification`. Each still asserts denial before dispatch and no
record written. No assertion was weakened or removed.

---

## 7. Preservation

| Item | State |
| --- | --- |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED — same pre-existing set, not regenerated |
| `route-eligibility.js` | `0bcbc9ad…` unchanged |
| Production route registry | `57a90d34…` unchanged, 11 routes, target absent |
| Trust store | not written by this revision; non-elevated read is denied by design, so hash re-verification needs an elevated read (not performed this turn) |
| r31 consumption marker | present and untouched |
| r31 results directory | preserved |
| Kilo / OmniRoute | untouched |
| Scheduled tasks | none registered |

---

## 8. Fresh authorization prepared, not activated

| Field | Value |
| --- | --- |
| Staged at | `evidence/kilo-anonymous-qualification-authorization.PENDING.json` |
| runId | `4cfd1b57-f814-430c-84a2-65a3d6606cb8` |
| expiresAt | `2026-12-25T13:01:08.273Z` |
| maxCalls / deadlineMs | 5 / 120000 |
| pricingArtifactSha256 | bound to the current pricing file |
| Validation | `{"ok":true,"code":"AUTHORIZED","consumed":false}` |
| Markers | 1 (r31 only) |

Not activated. The active path still holds the consumed r31 artifact, which is
preserved as evidence; activation would replace it at the operator's instruction.

---

## 9. Requested authorization

One further live qualification attempt, using run id
`4cfd1b57-f814-430c-84a2-65a3d6606cb8`, with the same five-call cap, 120-second
deadline, primary purpose only, anonymous authentication and $0.00 financial
authorization. Preflight now runs first, so a structural defect costs nothing.

---

## 10. Not authorized by this revision

Inference; authorization activation; production activation; registry modification;
financial safeguard changes; credential changes; firewall changes; further
development.
