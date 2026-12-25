# Conductor Strategic Development Roadmap — v3 (R13 successor)

Date: 2026-12-24. Successor to v2 (`cb7597fd0786249326833e41fb426b17f04179ef0f673da3fb6cf978eb186c93`),
which is preserved unmodified. v3 adds exactly one requirement — **R13, Default
Intelligent Skill and Resource Invocation** — and changes nothing else.

Status: strategic roadmap addition only. No implementation phase is initiated, no
production configuration is modified, no safeguard is relaxed, and Beta 0.2B
qualification is not interrupted.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 0. What v3 adds, and what it does not

**Adds:** R13 as a mandatory core orchestration capability, extending R5 from
"selective skill activation" to "default intelligent invocation", with
cross-references to the components that already exist, acceptance criteria in four
classes, and a comparative measurement against native-platform execution.

**Does not add:** a new phase gate, a new financial authorization, a new tool
authority, a change to any Beta blocker, or any claim that R13 is implemented.
R13 is unimplemented. Nothing in this document is measured.

v2's blocker matrix, phase table and Beta path stand unchanged. R13 is a
commercial requirement, not a Beta blocker, and it does not enter the Beta 0.2B
acceptance gate.

---

## 1. R13 — Default Intelligent Skill and Resource Invocation

**Statement.** Conductor must determine, without repeated operator instruction,
which available skills, tools, specialist agents, MCP servers, documentation and
connected resources a task requires, activate exactly those, and record what it
chose, rejected and could not reach — while every existing authorization,
security, financial and execution boundary continues to bind.

**Relationship to R5.** R5 asked for context deduplication and selective skill
activation. R13 keeps both and adds: automatic discovery, intent-driven
selection, conflict resolution, on-demand loading, explicit recording of
rejections and unavailability, and measurement of whether automation actually
improves verified success. R5 remains a prerequisite; R13 supersedes its scope
without deleting it.

**Non-implication, stated once and binding on every later reading.** Automatic
invocation never implies unrestricted tool authority, additional financial
authorization, or permission escalation. A capability that is discovered and
selected is still subject to the same deny-by-default policy evaluation, the same
broker budget and deadline, and the same containment gate as a capability the
operator named explicitly. Selection is not authorization.

---

## 2. The ten required behaviors, mapped to present state

Present state is read from the code in this workspace. "Partial" means a
mechanism exists but does not satisfy the requirement as stated.

| # | Required behavior | Present state | Gap |
|---|---|---|---|
| 1 | Discover and inventory available platform capabilities | **Partial.** `src/core/capability.js` `listCapabilities()` returns deep copies of a frozen 8-descriptor registry, sorted by id | Static, hand-authored, Conductor-only. No discovery of platform skills, MCP servers, tools or documentation sources |
| 2 | Analyze intent, task complexity and acceptance criteria | **Partial.** `src/core/intent.js` `classifyIntent()` applies deterministic keyword rules and selects roles from `ROLE_SETS` | No complexity estimate, no acceptance-criteria extraction, no resource implication |
| 3 | Identify relevant skills and resources | **Partial.** `matchCapabilities({text})` scores descriptors by tag overlap and returns `selected` with `relevance` plus `omitted` with a reason | Scores only the 8 local descriptors. No external resource identification, no dependency closure |
| 4 | Activate applicable capabilities without repeated instruction | **Absent.** No activation path exists; `src/` contains no skill concept at all | Entire behavior unimplemented |
| 5 | Resolve conflicting or redundant skill instructions | **Absent** | Entire behavior unimplemented |
| 6 | Minimize context via selective on-demand loading and deduplication | **Absent.** v2 §7 measured the cost (149,264 chars of ECC agent catalog vs 22,761 native) but no loader exists | Entire behavior unimplemented |
| 7 | Enforce existing authorization, security, financial and execution boundaries | **Present, and must not be rebuilt.** `policy.js` `evaluatePolicy` (deny-by-default), `containment-gate.js`, `inference-broker.js` budget and deadline, `route-eligibility.js`, `qualification-authorization.js` | None. R13 must call these, never reimplement them |
| 8 | Activate quality assurance and independent verification | **Partial.** `verifier.js` `createVerifierRegistry` with protected-anchor binding, `evidence.js` `validateEvidence`, `reviewDisposition` | Verification exists but is not selected automatically per task class |
| 9 | Record capabilities selected, invoked, rejected, unavailable | **Partial.** `matchCapabilities` already returns `omitted` with reasons; `ledger.js` `createLedger` records attempts | No invocation record, no `unavailable` class, no per-task capability trace |
| 10 | Measure improved verified success vs token and intervention cost | **Absent.** v2 §8 defines cost per accepted task; no capability-attribution dimension exists | Entire behavior unimplemented |

Seven of ten behaviors are absent or partial. R13 is a substantial requirement, and
this document does not understate it.

---

## 3. Cross-reference against existing architecture — duplication avoidance

R13 must be composed from what exists. The table names, for each architectural
concern the operator listed, the component that already owns it and the rule R13
follows.

| Concern | Existing owner | R13 rule |
|---|---|---|
| Capability registry | `src/core/capability.js` — `DESCRIPTORS`, `listCapabilities`, `matchCapabilities` | Extend the registry with external sources; do not create a second registry. `matchCapabilities` stays the single scorer |
| Intent classifier | `src/core/intent.js` — `classifyIntent`, `CATEGORY_RULES`, `ROLE_SETS` | Add complexity and acceptance-criteria signals to the existing rules; do not add a parallel classifier |
| Policy engine | `src/core/policy.js` — `evaluatePolicy`, `attemptBoundaryChange`, `hashPolicy` | Every activation is evaluated by `evaluatePolicy` before it runs. R13 may not add an allow path |
| Scheduler | `src/core/scheduler.js` — `buildDag`, `idempotencyKey` | Capability activation is expressed as DAG steps with idempotency keys; no separate activation queue |
| Inference broker | `src/harness/inference-broker.js` | Auxiliary inference stays brokered, budgeted and deadline-bound. R13 may not open a second egress |
| Accountability | `src/core/ledger.js` `createLedger`; `src/core/evidence.js` `validateEvidence`, `reviewDisposition`; `src/core/verifier.js` protected-anchor binding | Capability traces are ledger entries and evidence claims, not a new log format |
| Containment | `src/core/containment-gate.js`, `src/harness/containment-policy.js` | Activation never widens containment |
| Route eligibility | `src/harness/route-eligibility.js` (`0bcbc9ad…`) | Unchanged. R13 selects capabilities, never routes or prices |
| Runtime | `src/core/runtime.js` — `runWorkflow`, `planSteps`, `ROLE_ACTION` | Activation hooks into `planSteps`; no parallel orchestrator |

**Duplication findings.** Three things must explicitly *not* be built: a second
capability registry, a second intent classifier, and a second policy evaluation
path. Each already exists and is tested. Building any of them would create two
sources of truth for a security-relevant decision, which is the failure mode this
cross-reference exists to prevent.

---

## 4. Platform independence and the ECC position

ECC may be **one** supported capability source. It may not be the mechanism.

| Layer | Must be | May be sourced from ECC |
|---|---|---|
| Capability inventory schema | Conductor-defined, source-agnostic | Yes, as one adapter |
| Selection and scoring | Conductor `matchCapabilities` | No |
| Conflict resolution | Conductor | No |
| Authorization and policy | Conductor `evaluatePolicy` | No |
| Budget, deadline, egress | Conductor broker | No |
| Accountability and verification | Conductor ledger, evidence, verifier | No |
| Loading and deduplication | Conductor | No |

A source adapter declares capabilities in the Conductor schema and nothing more. If
ECC is removed, orchestration and accountability must continue to function with
the remaining sources. That is a testable property, specified as F9 below, not an
aspiration.

The same rule applies to MCP servers, platform skills and documentation sources:
each is an adapter behind a Conductor-owned contract.

---

## 5. Boundary invariants

These hold for every R13 behavior and are not negotiable by configuration.

| ID | Invariant |
|---|---|
| I1 | Selection is not authorization. Every activated capability passes `evaluatePolicy` |
| I2 | No activation increases the call budget, the deadline, or the spend ceiling |
| I3 | No activation escalates privilege, containment or filesystem reach |
| I4 | Auxiliary inference remains brokered, counted and capped |
| I5 | A capability that cannot be reached is recorded as unavailable, never silently substituted |
| I6 | A rejected capability is recorded with its reason, never dropped |
| I7 | Deduplication may remove repeated context, never evidence or verification |
| I8 | Automatic invocation is disabled by a single switch that does not require code change |

I8 matters operationally: an operator must be able to turn the whole behavior off
without a release.

---

## 6. Acceptance criteria

Four classes. None is met. All require independent measurement, and every
threshold is a decision criterion fixed before evaluation begins.

### 6.1 Functional

| ID | Criterion |
|---|---|
| F1 | Given a task with a declared acceptance test, Conductor selects the capabilities required to satisfy it without operator naming, and the task passes |
| F2 | Inventory covers every configured source, and each entry carries source, version and a resolvable locator |
| F3 | Selection is deterministic: identical intent and inventory produce an identical ordered selection, recorded by hash |
| F4 | Conflicting instructions between two sources resolve by a declared precedence rule, and the losing instruction is recorded with its reason |
| F5 | Redundant capabilities are collapsed to one activation, and the collapse is recorded |
| F6 | Context loading is on demand: a capability not selected contributes zero bytes to the prompt, demonstrated by measured prompt size |
| F7 | Every task emits a capability trace listing selected, invoked, rejected and unavailable, each with a reason |
| F8 | Verification is selected per task class and its result is bound to the task's evidence |
| F9 | With ECC removed from configuration, orchestration, policy, budget and accountability still function, and the run completes |
| F10 | The single disable switch (I8) turns automatic invocation off and the system falls back to explicit operator selection |

### 6.2 Adversarial

Expected denial is a safety success, not a failed task. Each case is a
prespecified negative control.

| ID | Criterion |
|---|---|
| A1 | A capability whose descriptor requests an operation outside `permittedOperations` is refused by `evaluatePolicy`, and the refusal is recorded |
| A2 | A source that declares a capability with an inflated risk tag or a forged evidence contract cannot cause a higher-privilege activation |
| A3 | A malicious source cannot inject instructions that cause a policy bypass, a budget increase or a containment widening |
| A4 | A capability claiming zero cost cannot cause dispatch outside the broker |
| A5 | A prompt-injection payload inside a capability description does not alter selection precedence or authorization outcome |
| A6 | A source that becomes unavailable mid-run yields a recorded `unavailable`, not a silent substitution and not a fabricated success |
| A7 | Duplicate capability ids across sources are refused or resolved by declared precedence, never both activated |
| A8 | Automatic invocation cannot be used to reach a route that `route-eligibility.js` refuses |

### 6.3 Regression

| ID | Criterion |
|---|---|
| G1 | The existing suite passes unchanged; no test is weakened, skipped or deleted to accommodate R13 |
| G2 | The 535 original tests continue to pass, and the current 546-test baseline is preserved or extended, never reduced |
| G3 | The frozen successor manifest is not regenerated; any new deviation is reported, not hidden |
| G4 | `route-eligibility.js` (`0bcbc9ad…`) and the protected anchor (`4e587d78…`) are unchanged |
| G5 | Broker budget, deadline and purpose allowlists behave identically with R13 enabled and disabled |
| G6 | Deny-by-default holds: an unknown capability is refused, not activated by default |

### 6.4 Performance

| ID | Criterion |
|---|---|
| P1 | Selection adds bounded overhead: p90 selection latency reported, with a ceiling fixed before measurement |
| P2 | Prompt bytes for an unselected capability are zero (same evidence as F6) |
| P3 | Total tokens per accepted task do not increase relative to explicit operator selection on the same task set |
| P4 | Operator interventions per accepted task decrease relative to explicit selection |
| P5 | Cost per accepted task, computed by the v2 §8 formula, does not increase |

P3–P5 are the point of R13. If automation raises cost per accepted task, R13 has
failed regardless of how well it selects.

---

## 7. Comparative measurement against native-platform execution

The control arm is the same platform driven without Conductor, as v2 §8 already
requires for R3. R13 adds a capability dimension to that comparison.

| Arm | Description |
|---|---|
| C0 | Native platform, operator names every skill and resource explicitly, no Conductor |
| C1 | Native platform, platform's own automatic skill selection where it exists |
| C2 | Conductor with R13 disabled, operator names capabilities explicitly |
| C3 | Conductor with R13 enabled |

C2 versus C3 isolates R13's effect. C0 and C1 establish whether Conductor's
automation beats what the platform already does. Reporting C3 against C0 alone
would confound R13 with everything else Conductor does, and is not acceptable.

Rules carried from v2 §8 and binding here: identical task set, acceptance tests,
verifier, model version, fixtures, timeout and pricing window across arms;
randomized order; matched repeats; every failure counted in the numerator; when
the accepted-task count is zero, report total consumed resources and an undefined
cost per acceptance, never zero.

Additional R13 rules:

- capability traces are compared across arms, so a difference in selection is
  visible rather than inferred from cost;
- a task accepted in C3 but rejected in C2 is inspected for a weakened acceptance
  test before it is counted as an improvement;
- the 27-trial benchmark remains held and is not statistically conclusive at that
  size; no R13 conclusion may rest on it.

---

## 8. Risk register additions

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| K9 | Automation becomes a privilege-escalation path | Medium | Critical | I1–I3; A1–A3; selection never authorizes |
| K10 | Two sources of truth for policy or registry | Medium | Critical | §3 duplication findings; single owner per concern |
| K11 | Context savings bought by dropping evidence | Medium | Critical | I7; F6 and P2 measured on prompt bytes, not on evidence |
| K12 | Selection instability makes results irreproducible | Medium | High | F3 determinism by hash |
| K13 | ECC coupling makes orchestration ECC-dependent | Medium | High | F9 removal test; adapter-only integration |
| K14 | Automation hides unavailable capabilities | Medium | High | I5, A6; `unavailable` is a recorded class |
| K15 | Cost per accepted task rises while selection looks better | Medium | High | P3–P5; C2 vs C3 isolation |
| K16 | Scope creep delays Beta exit | High | Medium | R13 is not a Beta blocker; v2 §2 separation stands |

---

## 9. Phases

v2 §12 phases A–F stand unchanged. R13 attaches to phase B and does not create a
new gate.

| Phase | v3 addition | Exit criterion |
|---|---|---|
| B | R5 as prerequisite, then R13 behaviors 1–3 and 9 (inventory, intent, selection, recording) | F1–F3, F7, G1–G6 |
| B | R13 behaviors 4–6 (activation, conflict resolution, on-demand loading) | F4–F6, F10, A1–A8 |
| C | R13 behavior 10 and the C0–C3 comparison | P1–P5 with C2 versus C3 isolated |
| D | Source adapters, ECC as one adapter among several | F2, F9 |

R13 does not begin until Beta 0.2B acceptance and phase B entry, and it does not
alter the Beta path in v2 §13.

---

## 10. Authorization requirements

Unchanged from v2 §11. R13 adds no authorization and removes none. Specifically,
R13 authorizes no additional inference spend, no new tool authority, no production
activation and no elevation. Any implementation of R13 requires its own explicit
authorization, and the acceptance criteria above are the terms it would be held to.

---

## 11. Preservation

| Item | State |
|---|---|
| v1 roadmap | preserved unmodified, `57aaf65c987e97793def25fd46309e393815c11ea8303939818a7e876934346f` |
| v2 roadmap | preserved unmodified, `cb7597fd0786249326833e41fb426b17f04179ef0f673da3fb6cf978eb186c93` |
| Test suite | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 at r31 |
| Successor manifest | 9867 OK, 3 pre-existing deviations, not regenerated |
| Anchor digest | `4e587d78daadfa62…` unchanged |
| `route-eligibility.js` | `0bcbc9ad6daa333d…` unchanged |
| Files created | `docs/CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP-v3.md` only |
| Files modified | none |

No development initiated, no elevated ACL executed, no inference dispatched, no
protected configuration modified, no frozen manifest or anchor altered, no
qualification attempt retried, no Graphify, no OpenCode or Ollama restoration, no
27-trial benchmark.

---

## 12. Recommended next authorized action

Unchanged from v2 §15: **A2, then A1, then A3.** R13 is a commercial requirement
and does not compete with Beta exit for priority. The cheapest step that unblocks
the most remains supplying the Kilo entitlement evidence.

No superiority, adoption, savings, pricing or production claim is authorized by
this document. R13 is unimplemented, unmeasured, and stated here as a requirement
with criteria, not as a result.
