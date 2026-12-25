# Conductor Strategic Development Roadmap

Version: 1.0 (proposed)
Date: 2026-12-23
Status: **PROPOSED — not authorized for execution**
Baseline: checkpoint r17, 435/435 tests passing
Author: prepared under read-only investigation authority

> **Intelligence is supplied by the model. Reliability is engineered into Conductor.**

This document is additive. It modifies no protected artifact, no manifest, no
trust anchor, no test assertion and no configuration. It records what exists,
what is proposed, and what remains unverified, and it separates those three
categories throughout.

---

## 0. Evidence status of this document

| Category | Meaning in this document |
|---|---|
| **EXISTING** | Present in the repository and covered by the 435-test suite |
| **PARTIAL** | Present but narrower than the pillar requires |
| **PROPOSED** | A requirement, not an implementation |
| **UNVERIFIED** | Claimed or assumed, not demonstrated in this session |

The strategic proposal `CONDUCTOR-STRATEGIC-PROPOSAL-20261223.md` is **absent**
from the workspace. It was searched for at the repository root and in `docs/`.
No content from it is used or implied. The research references in §2 are cited as
operator-supplied references; **none was fetched or independently verified in this
session**, and no statistic from them is reproduced here.

---

## 1. Executive strategic positioning

Conductor is an execution assurance, accountability and resource-optimization
layer that sits between a customer's task and whichever AI platform they already
pay for. It does not supply intelligence and does not compete with models. It
makes the resources a customer already buys produce independently verified
outcomes instead of repeated corrective cycles.

The commercial claim is narrow and testable: **total cost per independently
verified successful task**. Not tokens saved, not latency, not model quality —
the fully loaded resource cost of reaching a correct, verified result, including
the failures.

Three consequences follow, and they constrain the product:

1. **A model's declaration of success is never sufficient.** The completion gate
   must be mechanical and independent of the executing model.
2. **Failures count.** Any efficiency metric that excludes failed attempts is
   measuring the wrong thing.
3. **Platform independence is architectural, not aspirational.** Policy,
   scheduling, verification, evidence and financial control must not live inside
   any one platform's semantics.

What Conductor is not: another coding assistant, a model marketplace, a prompt
library, or an ECC extension. ECC and the platforms named in §6 are engineering
references and competitive benchmarks.

---

## 2. Customer-feedback traceability matrix

Every row maps a customer-reported problem to a Conductor pillar and to the
current implementation state. The "Evidence" column states exactly what backs the
classification.

| # | Customer-reported problem | Pillar | State | Evidence |
|---|---|---|---|---|
| 1 | Repeated corrective prompting | A | PARTIAL | `src/core/intent.js` classifies once per task; no corrective-prompt accounting exists |
| 2 | Incorrect or unsupported completion claims | A | **EXISTING** | `src/core/evidence.js` structural claim-to-evidence rules; `src/core/verifier.js` independent verifier binding; completion gate rejects unsupported `VERIFIED` |
| 3 | Context loss and repeated investigations | B | PARTIAL | `src/core/ledger.js` reconstructs state from an append-only hash chain; no context-deduplication layer |
| 4 | Unproductive tool-execution loops | B | PARTIAL | `src/core/runtime.js:223` counts `duplicateExecutionsPrevented` at step level via idempotency keys; no within-step tool-call loop detection |
| 5 | Unauthorized modifications | A/D | **EXISTING** | `src/core/policy.js` deny-by-default (application-level, explicitly not an OS boundary); `src/core/containment-gate.js` fail-closed dispatch gate |
| 6 | Inefficient model utilization | B/C | PARTIAL | `src/harness/model-route-policy.js` constrains primary/small/subagent/memory/compaction slots; no cost-aware model selection |
| 7 | Failed operations and repeated recovery attempts | A | PARTIAL | `src/core/runtime.js` attempt tracking with idempotency keys; no bounded-recovery policy with a declared retry ceiling |
| 8 | Excessive context injection | B | **PROPOSED** | No module exists. Measured once at 149,264 chars for ECC agents vs 22,761 for the native profile |
| 9 | Inadequate independent verification | A | **EXISTING** | `src/core/verifier.js` rejects self-verification and caller-supplied anchors (`ANCHOR_SELF_INCONSISTENT`, `MISSING_ANCHOR_SOURCE`) |
| 10 | Inconsistent reliability across models and platforms | D | PARTIAL | `src/adapters/` holds kilo, opencode (historical), mock, fixture-transport; only Kilo has been exercised end to end |
| 11 | Billing ambiguity and surprise cost | C | **EXISTING** | `src/harness/route-eligibility.js` pre-dispatch gate; `src/harness/budget-enforcement.js` calls/tokens/duration; `src/harness/inference-broker.js` single egress point |
| 12 | Auxiliary inference not accounted for | C | **EXISTING** | `src/harness/inference-broker.js` mediates titling, summarization, subagent and compaction separately from the primary call |

### Referenced incidents — status

The operator supplied six incident URLs (Claude Code #102666, Codex #16812,
Cursor forum 152544, Copilot CLI #2881, Gemini CLI #16905, Kilo #3767). **None was
fetched in this session.** They are recorded as historical customer reports, not
as reproduced findings, not as platform-wide defect rates, and not as current
unresolved vulnerabilities. Row 4 above is the only one with an independently
observed analogue in this workspace: Kilo `qwen3:4b` issued 41 `read` calls and
was killed at the 40-call budget, and `llama3.2:3b` could not drive Code Mode at
all. Those are single-model observations on this host, not platform claims.

---

## 3. Existing capability inventory

25 modules in `src/`, 32 test files, 435/435 passing at r17.

### Core (`src/core/`)

| Module | Capability | State |
|---|---|---|
| `scheduler.js` | Deterministic DAG, cycle detection, topological waves, idempotency keys. Pure, no I/O | EXISTING |
| `policy.js` | Deny-by-default evaluation. **Application-level only, explicitly not an OS boundary** | EXISTING |
| `evidence.js` | Structural claim-to-evidence validation. A successful exit code is a signal, never proof | EXISTING |
| `verifier.js` | Independent verifier identity binding; protected anchor loading with fail-closed codes | EXISTING |
| `ledger.js` | Hash-chained append-only JSONL with head checkpoint; detects edits and truncation. Single-writer, no cross-process locking | EXISTING |
| `capability.js` | Deterministic descriptor matching over declared tags. Offline | EXISTING |
| `intent.js` | Deterministic keyword intent and risk classification; selects roles, never a fixed team | EXISTING |
| `roles.js` | Seven immutable logical role contracts, assigned dynamically | EXISTING |
| `containment-gate.js` | Fail-closed enforcement point between orchestration and `adapter.execute()` | EXISTING |
| `runtime.js` | Orchestration loop, team composition, attempt and idempotency accounting | EXISTING |
| `canonical.js` | Canonical serialization for hashing | EXISTING |

### Harness (`src/harness/`)

| Module | Capability | State |
|---|---|---|
| `route-eligibility.js` | Pre-dispatch financial gate, fail-closed, no network | EXISTING |
| `budget-enforcement.js` | Calls, tokens, absolute duration at every dispatch boundary | EXISTING |
| `model-route-policy.js` | Constrains every model slot, not just the primary | EXISTING |
| `inference-broker.js` | Single authorized egress; mediates auxiliary requests | EXISTING |
| `authorization-context.js` | Injected clock and trusted-source resolution, isolated from production | EXISTING |
| `containment-policy.js` | Fail-closed containment selection; no silent degradation | EXISTING |
| `appcontainer-launcher.js` | AppContainer spawn path | PARTIAL — Node cannot start inside AppContainer without volume-root access |
| `benchmark.js` | ORC runner against engine and naive baseline; simulated only | EXISTING |
| `orc-cases.js` | 19 ORC cases | EXISTING |
| `external-metadata.js` | External metadata handling | EXISTING |

### Adapters (`src/adapters/`)

| Adapter | State |
|---|---|
| `kilo-adapter.js` | EXISTING — offline qualified, live dispatch held |
| `opencode-adapter.js` | HISTORICAL — retained for reference, platform retired by operator |
| `mock-adapter.js` | EXISTING |
| `fixture-transport.js` | EXISTING |

### Verified operational facts at r17

- 435/435 tests pass, exit 0.
- Successor manifest 9870/9870 OK.
- Anchor digest `4e587d78daadfa62…` unchanged.
- Windows Sandbox activated; 8/8 containment probes pass; 10/10 broker acceptance cases pass.
- Genuine Kilo-generated primary requests traverse shim → broker → mock; auxiliary traffic remains synthetic.

---

## 4. Competitive gap analysis

Classification per the directive's vocabulary. **No comparative benchmark has been
run**, so no row asserts Conductor superiority.

| Capability | Reference | Classification | Reasoning |
|---|---|---|---|
| Multi-provider routing and fallback | LiteLLM | **REJECT** as-is | Conductor's requirement is the inverse: prohibit fallback. Reuse the provider abstraction idea, not the fallback behaviour |
| Retries, timeouts, budget caps | Portkey | **IMPROVE** | Portkey caps spend per key; Conductor must cap per task and attribute per step, including auxiliary calls |
| Tracing and observability | AgentOps, LangSmith | **ADOPT** (concept) | Trace trees are the right shape for evidence; Conductor's ledger is the accountability record, not a trace viewer |
| Evaluation harness | LangSmith | **IMPROVE** | Conductor's ORC runner already compares against a naive baseline; it lacks a native-platform control arm |
| Native platform governance | Copilot, Cursor, Claude Code | **REQUIRES QUALIFICATION** | Each has its own permission and usage model; none verified here |
| Specialist delegation and skills | ECC | **ALREADY IMPLEMENTED** (contract) | `capability.js` + `roles.js` express delegation platform-independently; ECC is one supplier of descriptors |
| Independent verification | none of the above | **ALREADY IMPLEMENTED** | `verifier.js` identity binding is the strongest differentiator and has no direct analogue in the reference set |
| Mechanical completion gate | none of the above | **ALREADY IMPLEMENTED** | `evidence.js` + `containment-gate.js` |
| Context deduplication | none of the above | **PROPOSED** | Absent; the 149k-char measurement shows the exposure |
| Duplicate tool-call detection | none of the above | **PROPOSED** | Step-level idempotency exists; within-step detection does not |
| Cost-per-verified-task metric | none of the above | **PROPOSED** | The north-star metric does not yet exist as code |

The honest summary: Conductor's differentiation is concentrated in verification
and accountability, which the reference systems largely lack. Its gaps are
concentrated in resource optimization, where the reference systems are stronger.

---

## 5. Prioritized development requirements

Ordered by dependency, not by ambition. Each is PROPOSED unless marked.

| ID | Requirement | Pillar | Depends on | Effort | Assumption |
|---|---|---|---|---|---|
| R1 | Close Beta 0.2B operational blockers (§7) | A/C | — | S | Operator decisions, not code |
| R2 | Cost-per-verified-task accounting | C | R1 | M | Ledger already records attempts and calls |
| R3 | Native-platform control arm in the ORC runner | A/C | R2 | M | A platform can be driven headlessly |
| R4 | Within-step duplicate tool-call detection | B | R1 | M | Adapter exposes tool events |
| R5 | Context deduplication and selective skill activation | B | R4 | L | Skill catalog is enumerable |
| R6 | Bounded recovery policy with declared retry ceiling | A | R1 | S | Attempt tracking exists |
| R7 | Cost-aware model selection across slots | B/C | R2 | M | Route eligibility already gates |
| R8 | Claude Code adapter | D | R1 | M | Documented headless interface exists |
| R9 | GitHub Copilot adapter | D | R8 | M | Programmatic interface exists |
| R10 | Codex adapter | D | R9 | M | Programmatic interface exists |
| R11 | Cursor adapter | D | R10 | L | Interface may be IDE-only |
| R12 | Google ecosystem adapter | D | R11 | L | Unverified |

Effort: S ≤ 1 session, M = 2–5 sessions, L = 5+ sessions. These are estimates
with stated assumptions, not commitments.

---

## 6. Platform compatibility priorities

Order follows the directive; each is gated on verified interface availability,
which has **not** been established for any platform except Kilo.

| Rank | Platform | Adoption rationale | Programmatic interface | Status |
|---|---|---|---|---|
| 0 | Kilo | Existing investment; offline qualified | CLI verified 7.11.2 | **PARTIAL** — live dispatch held |
| 1 | Claude Code | Widely adopted; incident #102666 cited | Unverified | PROPOSED |
| 2 | GitHub Copilot | Widely adopted; incident #2881 cited | Unverified | PROPOSED |
| 3 | OpenAI Codex | Incident #16812 cited | Unverified | PROPOSED |
| 4 | Cursor | Incident 152544 cited | Unverified, likely IDE-bound | PROPOSED |
| 5 | Google ecosystem | Incident #16905 cited | Unverified | PROPOSED |

Each platform must be qualified against one common acceptance contract before the
next begins. A platform whose interface cannot support containment, permission
enforcement or usage visibility must be reported as unsupported rather than
simulated.

OpenCode and Ollama remain retired. Groq is not a dependency.

---

## 7. Dependencies and operational blockers

Inherited from r17. None is resolved by this document.

| # | Blocker | Owner | Blocks |
|---|---|---|---|
| B1 | Anchor ACL procedure unexecuted; Option B prepared, not applied | Operator | Independent trust anchor |
| B2 | Kilo free-tier entitlement unconfirmed (billing tier, no payment method, account entitlement list) | Operator | Any live dispatch |
| B3 | Broker budget hardcoded to 8; no wall-clock deadline | Authorization | Honest 5-call / 120 s claim |
| B4 | Genuine Kilo auxiliary mediation undemonstrated | Engineering | Pillar C auxiliary accounting claim |
| B5 | AppContainer cannot host Node without volume-root access | Architecture | Containment on this host |
| B6 | `harden-anchor-acl.ps1` rejected twice; superseded by Option B | Operator | — |

---

## 8. Token and resource optimization opportunities

Each is a measured or measured-adjacent observation, not a savings claim.

| Opportunity | Observation | Basis |
|---|---|---|
| Skill-catalog injection | 149,264 chars for ECC agents vs 22,761 for the native profile; the catalog carried 24 "Stripe" mentions | Measured in this workspace |
| Repeated file reads | `qwen3:4b` issued 41 `read` calls and hit the 40-call budget | Measured |
| Code Mode overhead | `llama3.2:3b` could not drive Code Mode at all; `qwen2.5-coder:7b` emitted a tool call as JSON text with zero executions | Measured |
| Auxiliary inference | Titling, summarization, subagent and compaction are separate billable calls | Structural, from `inference-broker.js` |
| Deterministic verification | Verification currently costs no inference; keep it that way | Structural |

Optimization must not remove evidence, weaken verification, compromise security
or reduce legitimate task success. Any optimization that lowers cost by lowering
acceptance is a regression, not an improvement.

---

## 9. Benchmark methodology

**North-star metric: total cost per independently verified successful task.**

```
cost_per_verified_task =
    ( primary_inference
    + failed_attempt_inference
    + corrective_prompt_inference
    + delegated_inference
    + auxiliary_inference
    + verification_overhead
    + recovery_inference
    + human_intervention_cost
    + infrastructure_cost )
    / count(independently_verified_successful_tasks)
```

Rules that make the metric honest:

1. Denominator counts only tasks that passed the mechanical completion gate.
2. Numerator includes every failed run that consumed resources.
3. Both arms run the same task set, same acceptance criteria, same verifier.
4. Arm A: native platform with its own controls. Arm B: same platform and model
   under Conductor.
5. Reported as a ratio with confidence bounds, never as a single point estimate.
6. Simulated results are labelled simulated and never presented as commercial
   effectiveness.

The decisive experiment: a cheaper model under Conductor versus a premium model
without it, compared on cost per verified task.

---

## 10. Measurable acceptance criteria

Preliminary objectives. **None is achieved.** Each requires independent measurement.

| Metric | Objective | Current state |
|---|---|---|
| Cost per verified successful task | ≥ 20% reduction | Not measured |
| Avoidable repetitive actions | ≥ 25% reduction | Not measured |
| Human corrective interventions | ≥ 25% reduction | Not measured |
| Verified task acceptance rate | ≥ native baseline | Not measured |
| Time to verified completion | ≤ native median | Not measured |
| Unauthorized execution | Zero in defined security tests | 10/10 broker cases pass offline; live unverified |
| False completion acceptance | Zero in adversarial tests | Gate exists; adversarial suite not run at scale |
| Mandatory evidence coverage | 100% for accepted tasks | Structural in `evidence.js`; not measured across a corpus |

---

## 11. Risk register

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| K1 | Efficiency gains achieved by weakening acceptance | Medium | Critical | Metric forbids it; gate is mechanical |
| K2 | Platform interface unavailable or IDE-bound | High | High | Qualify one at a time; report unsupported rather than simulate |
| K3 | Containment infeasible on this host | High | High | Option B anchor; Sandbox qualified; AppContainer blocked |
| K4 | Financial gate bypassed by auxiliary inference | Medium | Critical | Broker is sole egress; B4 must close |
| K5 | Anchor protection defeated by elevated actor | High | Medium | Documented limit; Option B reduces but does not remove |
| K6 | Benchmark compares unequal arms | Medium | High | Same tasks, criteria, verifier; failures counted |
| K7 | Simulated results presented as live | Medium | Critical | Labelling rule in §9 |
| K8 | Scope creep delays 0.2B closure | High | Medium | R1 precedes everything |

---

## 12. Operator authorization requirements

Nothing below is authorized by this document.

| # | Authorization needed | Scope |
|---|---|---|
| A1 | Apply Option B anchor ACLs | Elevated, one directory, four files |
| A2 | Supply Kilo entitlement evidence | Three items in §7 B2 |
| A3 | Authorize broker budget/deadline change | `CONDUCTOR_MAX_CALLS_PER_RUN` + deadline |
| A4 | Authorize one controlled live dispatch | 5 calls, 120 s, one model |
| A5 | Authorize R2–R7 implementation | New development phase |
| A6 | Authorize platform adapters R8–R12 | One at a time |
| A7 | Authorize benchmark execution | Includes the held 27-trial benchmark |
| A8 | Production activation | Reserved to operator after independent verification |

---

## 13. Roadmap phases

Proposed stages, not authorization to commence.

| Phase | Content | Exit criterion |
|---|---|---|
| A | Close 0.2B blockers B1–B6 | Live qualification passes once, bounded |
| B | Reliability and efficiency validation (R2, R4, R6) | Cost per verified task measured on both arms |
| C | Competitive superiority assessment | Reproducible comparison vs native and vs references |
| D | Platform integration (R8–R12) | One platform per cycle against a common contract |
| E | Customer and commercial validation | Genuine demand, willingness to pay, repeatable value |
| F | Commercial readiness | Only after independent acceptance |

---

## 14. Preservation statement

| Item | State |
|---|---|
| Test suite | 435/435 pass, exit 0, unchanged |
| Successor manifest | 9870/9870 OK |
| Anchor digest | `4e587d78daadfa62…` unchanged |
| r10 manifests, historical ledger | unchanged |
| Protected configurations | unchanged |
| Files created by this document | `docs/CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP.md` only |
| Files modified | none |

No production activation, no live inference, no paid inference, no financial
restriction lifted, no protected configuration modified, no frozen manifest or
trust anchor changed, no test assertion altered, no software installed, no retired
platform restored, no Graphify invocation, no 27-trial benchmark started, no
implementation phase initiated.

---

## 15. Recommended next authorized action

**Close B3 and B2, then run one bounded live qualification.** That is the smallest
step that converts the largest number of PARTIAL rows into verified ones, and it
is the prerequisite for every measurement in §9 and §10. Strategic work in §5
should not begin before Phase A exits.
