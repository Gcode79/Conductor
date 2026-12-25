# Conductor Strategic Development Roadmap — v4 (R14 successor)

Date: 2026-12-24. Successor to v3 (`4c1f81488a01785b88a5ad536c8273f040d9ceb3c45ad1e9d63e4200cf5c6a72`),
which is preserved unmodified. v4 adds exactly one requirement — **R14, Universal
Provider and Model Compatibility** — and changes nothing else.

Status: strategic roadmap addition only. No implementation phase is initiated, no
production configuration is modified, no safeguard is relaxed, and the Beta 0.2B
qualification constraints in v2 §1 and v3 §9 stand unchanged.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 0. What v4 adds, and what it does not

**Adds:** R14 as a foundational architectural and commercial requirement, the
four-way separation of model compatibility, capability qualification, operational
authorization and financial governance, and the rule that the current $0.00
development constraint is scoped to development and must not become a permanent
product limitation.

**Does not add:** a change to any Beta blocker, a relaxation of the r34 financial
withhold, a new authorization, or any claim that R14 is implemented. R14 is
unimplemented. Nothing here is measured.

v2's blocker matrix, phase table and Beta path stand unchanged. R14 is a commercial
requirement, not a Beta blocker, and it does not enter the Beta 0.2B acceptance
gate. The r34 verdict remains **BLOCKED** on preventive zero-spend containment for
the anonymous qualification route; R14 does not alter that verdict, because R14
governs how financial policy is *configured* in the product, not whether a specific
unverified route is eligible today.

---

## 1. R14 — Universal Provider and Model Compatibility

**Statement.** Conductor must operate independently of whether an authorized model
is free, paid, subscription-based, locally hosted or enterprise-managed. Price,
provider ownership and commercial relationship are not architectural categories.

**The four concerns, separated.** Today they are partly fused. R14 requires them to
be distinct, each with its own contract, its own evidence and its own failure code.

| Concern | Question it answers | Must not answer |
| --- | --- | --- |
| **Model compatibility** | Can Conductor speak to this provider and model at all — protocol, transport, auth mode, response shape? | Whether the run is permitted, or whether spend is allowed |
| **Capability qualification** | Does this model actually perform the task — tool calling, structured output, context, determinism? | Whether the provider is affordable, or whether the run is authorized |
| **Operational authorization** | Is this specific run permitted — run id, single use, purpose, call budget, deadline? | Whether the model is capable, or whether spend is allowed |
| **Financial governance** | Is spend permitted under the applicable user or organizational policy? | Whether the model works, or whether the run is authorized |

**Why the separation is the requirement, not a detail.** A single predicate that
answers "may this dispatch proceed" cannot express "this model is capable but
expensive", "this model is cheap but cannot call tools", or "this run is authorized
but the policy forbids spend". Fusing them forces every new commercial model into
the shape of the one that happened to be qualified first. That is the failure mode
R14 exists to prevent.

**Non-implication.** Universal compatibility does not mean unrestricted authority.
Every provider and model remains subject to the same deny-by-default policy
evaluation, the same containment gate, the same broker budget and deadline, and the
same accountability and verification as any other. Compatibility widens what
Conductor *can* address; it does not widen what a run *may* do.

---

## 2. Present state, read from the code

| Concern | Present state | Gap against R14 |
| --- | --- | --- |
| Model compatibility | **Partial.** `kilo-provider-transport.js` supports `AUTH_MODES = ['CREDENTIAL', 'ANONYMOUS']`, with exact endpoint pinning and no default credential path | Two auth modes only. No BYOK, subscription, local-inference or enterprise-managed mode as a first-class transport concern |
| Capability qualification | **Partial.** `src/core/capability.js` holds 8 descriptors with `permittedOperations` and evidence contracts; `verifier.js` binds outcomes to a protected anchor | Descriptors describe Conductor capabilities, not per-model competence. No per-model qualification record |
| Operational authorization | **Present.** `qualification-authorization.js` (single use, `MAX_CALLS` 5, `DEADLINE_MS` 120000), `qualification-exception.js`, `qualification-route-registry.js`, supervisor preflight | Sound, but scoped to the qualification trial rather than a general run-authorization contract |
| Financial governance | **Fused into eligibility.** `route-eligibility.js` returns `PREVENTIVE_LOCAL`, `PREVENTIVE_REMOTE`, `UNVERIFIED`, `UNTRUSTED_SOURCE`, `FUTURE_DATED`, `EXPIRED`, `FRESH`, and requires one of `provider-zero-spend-key-cap`, `nonbillable-credential`, `account-zero-spend-lock` plus `quotaState === 'healthy'` and `noPaidFallback === true` | Financial policy is expressed as route eligibility. There is no policy object a user or organization can configure, and no representation of a paid-but-permitted route |

**The central finding.** `route-eligibility.js` currently answers both "is this
route usable" and "is this route financially permitted". Those are the compatibility
and financial-governance concerns, fused. Under R14 they must separate: eligibility
answers compatibility and provenance freshness; a distinct financial policy answers
spend permission. The r34 withhold is a financial-governance decision and should be
expressible as such, not as an eligibility classification.

This is a finding about structure, not a defect. The fused form is correct for a
$0.00 development trial, which is exactly why it must not be mistaken for the
product architecture.

---

## 3. Financial restrictions are policy, not architecture

The current $0.00 constraint is a **development and qualification** constraint. It
is correct now and must not become a permanent product limitation.

| Policy profile | Spend rule | Intended use |
| --- | --- | --- |
| `ZERO_SPEND` | No charge permitted; requires a preventive control plus verified quota and fallback state | Current Beta 0.2B qualification |
| `CAPPED` | Charge permitted up to a declared ceiling per run and per period | Ordinary commercial use |
| `METERED` | Charge permitted, recorded per call, reconciled against a ledger | Cost-accounted use |
| `SUBSCRIPTION` | Charge governed by an existing subscription entitlement, not per call | Subscription integrations |
| `BYOK` | Charge accrues to the key holder's own provider account | Bring-your-own-key |
| `LOCAL` | No remote charge; compute is local | Local inference |
| `ENTERPRISE` | Charge governed by an organizational agreement and its own controls | Enterprise-managed |

Rules that bind every profile:

- **P1** The profile is selected by user or organizational policy, never inferred
  from model price.
- **P2** A profile may only narrow what a run may do, never widen authorization,
  containment or capability.
- **P3** `ZERO_SPEND` remains available and remains the default for the Beta trial.
- **P4** Changing the profile is an explicit, recorded, auditable act — not a
  side effect of configuration drift.
- **P5** A route that cannot satisfy its profile's requirements is refused, and the
  refusal names the profile and the missing requirement.
- **P6** No profile may manufacture a provider-side guarantee. An unverified
  condition stays unverified and is reported as such.

P6 is the rule the r34 verdict rests on, and R14 does not weaken it.

---

## 4. No preferential treatment

Conductor must not prefer a model because it is free, because of who owns the
provider, or because of a commercial relationship.

| Rule | Statement |
| --- | --- |
| N1 | Selection ranks by task fit and measured capability, never by price |
| N2 | Price may inform a cost-aware choice only where the applicable policy permits spend, and the price input is recorded |
| N3 | A free route receives no ranking bonus and no reduced verification |
| N4 | A paid route receives no ranking penalty and no additional gate beyond its policy profile |
| N5 | Provider identity is not a selection input |
| N6 | Verification, accountability and evidence requirements are identical across providers for the same task class |

N6 is the operative one: a cheaper model must not be held to a weaker acceptance
standard, and an expensive one must not be held to a stronger one. The verifier is
the same verifier.

---

## 5. Consistency of mechanisms across platforms

Every mechanism below must behave identically regardless of provider, price or
hosting model.

| Mechanism | Existing owner | R14 requirement |
| --- | --- | --- |
| Accountability | `src/core/ledger.js` `createLedger`; `src/core/evidence.js` `validateEvidence`, `reviewDisposition` | Same ledger entry shape and same evidence claims for every provider |
| Verification | `src/core/verifier.js` protected-anchor binding | Same verifier and same anchor for every provider |
| Intelligent resource invocation (R13) | `src/core/capability.js`, `src/core/intent.js` | Selection is provider-agnostic; a provider adapter declares capabilities, it does not change scoring |
| Execution reliability | `src/core/scheduler.js` `buildDag`, `idempotencyKey`; `src/core/runtime.js` `runWorkflow` | Same DAG and idempotency semantics across providers |
| Resource optimization | `src/harness/inference-broker.js` budget and deadline | Same budget and deadline enforcement; no provider gets an unbudgeted path |
| Policy | `src/core/policy.js` `evaluatePolicy` | Deny-by-default for every provider, no allow path added per provider |
| Containment | `src/core/containment-gate.js`, `src/harness/containment-policy.js` | Containment never widens by provider |
| Route policy | `src/harness/model-route-policy.js` `SLOTS`, `readSlot`, `collectAgentModels`, `validateEffectiveRoutes`, `validateProviderScope` | Slot and scope validation applies uniformly |

**Duplication findings.** Three things must not be built: a second eligibility
evaluator per provider, a second financial policy engine, and a second verifier.
Each concern has exactly one owner. A provider adapter may declare facts; it may
not evaluate policy.

---

## 6. Acceptance criteria

Four classes. None is met. All require independent measurement.

### 6.1 Functional

| ID | Criterion |
| --- | --- |
| F1 | The same task, acceptance test and verifier run unchanged across a free, a paid, a subscription, a BYOK, a local and an enterprise-managed route, and produce comparable evidence |
| F2 | Each of the four concerns reports its own verdict and its own failure code, with no verdict standing in for another |
| F3 | A capable-but-expensive route is selectable under a `CAPPED` profile and refused under `ZERO_SPEND`, with the refusal naming the profile |
| F4 | A cheap-but-incapable route is refused on capability grounds, not on price grounds |
| F5 | The policy profile is selectable per user or organization and is recorded with each run |
| F6 | `ZERO_SPEND` remains the default for the Beta trial and behaves exactly as it does today |
| F7 | A BYOK route accrues charge to the key holder and is recorded as such, with no credential read outside the supplied path |
| F8 | A local route requires no remote egress and is recorded as local |
| F9 | Provider identity does not appear in any selection score |
| F10 | The same verifier and anchor are used for every provider on the same task class |

### 6.2 Adversarial

| ID | Criterion |
| --- | --- |
| A1 | A paid route cannot be reached under `ZERO_SPEND` by any configuration change that is not an explicit, recorded profile change |
| A2 | A provider adapter cannot widen `permittedOperations`, containment or budget |
| A3 | A route claiming zero price cannot bypass the preventive-control requirement of `ZERO_SPEND` |
| A4 | An unverified quota or fallback condition cannot be reported as verified by any profile |
| A5 | A subscription or enterprise route cannot be used to exceed its entitlement |
| A6 | A BYOK credential cannot be read from a default path or inferred from a missing credential |
| A7 | A local route cannot be silently substituted by a remote one |
| A8 | Price cannot be used to suppress a capability refusal or to skip verification |

### 6.3 Regression

| ID | Criterion |
| --- | --- |
| G1 | The 564-test baseline is preserved or extended, never reduced; no test weakened, skipped or deleted |
| G2 | The r34 financial withhold is not weakened; `anonymous-qualification.preflight()` still denies |
| G3 | `route-eligibility.js` (`0bcbc9ad…`) and the protected anchor (`4e587d78…`) are unchanged until R14 is separately authorized |
| G4 | The frozen successor manifest is not regenerated; any new deviation is reported |
| G5 | Deny-by-default holds for every provider, including newly added ones |
| G6 | Broker budget, deadline and purpose allowlists behave identically across providers |

### 6.4 Performance

| ID | Criterion |
| --- | --- |
| P1 | Compatibility resolution adds bounded overhead, with a p90 ceiling fixed before measurement |
| P2 | Cost per accepted task, by the v2 §8 formula, is reported per policy profile and never aggregated across profiles |
| P3 | No provider shows a materially different accepted-task rate for the same task class and verifier |
| P4 | Verification overhead is comparable across providers |

---

## 7. Comparative measurement

The v2 §8 methodology and the v3 §7 arms (C0–C3) stand. R14 adds a provider
dimension.

| Arm | Description |
| --- | --- |
| P0 | Free route, `ZERO_SPEND` |
| P1 | Paid route, `CAPPED` |
| P2 | Subscription route |
| P3 | BYOK route |
| P4 | Local route |

Rules: identical task set, acceptance tests, verifier, model version where
comparable, fixtures, timeout and pricing window; randomized order; matched
repeats; every failure counted. Cost per accepted task is reported **per profile**
and never pooled, because pooling across profiles would let a cheap profile mask an
expensive one. The 27-trial benchmark remains held and is not statistically
conclusive at that size.

---

## 8. Risk register additions

| # | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| K17 | Universal compatibility read as unrestricted authority | Medium | Critical | §1 non-implication; A1–A3; policy narrows, never widens |
| K18 | Financial policy fused back into eligibility | Medium | High | §2 finding; one owner per concern; F2 |
| K19 | The $0.00 trial constraint hardens into a product limit | High | High | §3 profiles; F5, F6 |
| K20 | Price leaks into selection ranking | Medium | High | N1–N5; F9 |
| K21 | Cheaper providers held to weaker verification | Medium | Critical | N6; F10; P3 |
| K22 | Unverified provider conditions reported as verified | Medium | Critical | P6; A4; r34 verdict preserved |
| K23 | Per-provider policy engines diverge | Medium | High | §5 duplication findings |
| K24 | Scope creep delays Beta exit | High | Medium | R14 is not a Beta blocker; v2 §2 separation stands |

---

## 9. Phases

v2 §12 phases A–F stand unchanged. R14 attaches to phases B and D and creates no
new gate.

| Phase | v4 addition | Exit criterion |
| --- | --- | --- |
| B | Separate the four concerns; introduce the policy profile object | F2, F3, F4, F5, G2, G5 |
| B | Preserve `ZERO_SPEND` as trial default | F6, A1, A3, A4 |
| D | Provider adapters for BYOK, subscription, local, enterprise | F1, F7, F8, F10, A5–A7 |
| C | Provider-dimension comparison | P1–P4 with per-profile reporting |

R14 does not begin until Beta 0.2B acceptance and phase B entry. It does not alter
the Beta path in v2 §13, and it does not change the r34 verdict.

---

## 10. Authorization requirements

Unchanged from v2 §11 and v3 §10. R14 adds no authorization and removes none. It
authorizes no additional inference spend, no new tool authority, no production
activation and no elevation. Any implementation requires its own explicit
authorization, and the criteria above are the terms it would be held to.

---

## 11. Preservation

| Item | State |
| --- | --- |
| v1 roadmap | preserved unmodified, `57aaf65c987e97793def25fd46309e393815c11ea8303939818a7e876934346f` |
| v2 roadmap | preserved unmodified, `cb7597fd0786249326833e41fb426b17f04179ef0f673da3fb6cf978eb186c93` |
| v3 roadmap | preserved unmodified, `4c1f81488a01785b88a5ad536c8273f040d9ceb3c45ad1e9d63e4200cf5c6a72` |
| Test suite | 564 tests, 563 pass, 0 fail, 1 skipped, 56 suites, exit 0 at r34 |
| Successor manifest | 9867 OK, 3 pre-existing deviations, not regenerated |
| Anchor digest | `4e587d78daadfa62…` unchanged |
| `route-eligibility.js` | `0bcbc9ad6daa333d…` unchanged |
| Production route registry | `57a90d34…` unchanged |
| r34 verdict | BLOCKED, preserved |
| Files created | `docs/CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP-v4.md` only |
| Files modified | none |

No development initiated, no elevated ACL executed, no inference dispatched, no
protected configuration modified, no frozen manifest or anchor altered, no
qualification attempt retried, no Graphify, no OpenCode or Ollama restoration, no
27-trial benchmark.

---

## 12. Recommended next authorized action

Unchanged from v2 §15 and v3 §12: **A2, then A1, then A3.** R14 is a commercial
requirement and does not compete with Beta exit for priority. The r34 blocker —
preventive zero-spend containment for the anonymous route — remains the single
unresolved item on the Beta path, and R14 does not resolve it.

No superiority, adoption, savings, pricing or production claim is authorized by
this document. R14 is unimplemented, unmeasured, and stated here as a requirement
with criteria, not as a result.
