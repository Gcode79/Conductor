# Conductor Strategic Development Roadmap — v2 (Reconciled)

Version: 2.0 (proposed, reconciled)
Date: 2026-12-23
Status: **PROPOSED — not authorized for execution**
Supersedes: v1.0 `CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP.md` (preserved unmodified)
Baseline: checkpoint r17, 435/435 tests
Authority: read-only reconciliation; this document only

> **Intelligence is supplied by the model. Reliability is engineered into Conductor.**

v1 is preserved byte-for-byte. This successor corrects four defects in it and
ingests the operator-supplied proposal. Nothing protected was modified.

---

## 0. What v1 got wrong

| # | v1 defect | Correction | Evidence |
|---|---|---|---|
| 1 | B3 claimed "broker budget hardcoded to 8; no wall-clock deadline" | **OBSOLETE.** The broker enforces a 5-call default and a 120 s monotonic deadline, with atomic permanent reservation and cancellation | `scripts/iso/file-broker.js:72-84,155-212`; 19 tests in `test/mechanical-limits.test.js` |
| 2 | B5 listed AppContainer infeasibility as an active blocker | **HISTORICAL.** Windows Sandbox is the qualified containment mechanism | `docs/CHECKPOINT-0.2B-r14.md`; `sandbox/results/run3/run4/run5` |
| 3 | Competitive differentiation asserted as established | **WITHDRAWN.** Reclassified as hypothesis pending qualification | §5 below |
| 4 | Claimed `live-entry.ps1` "must be written first" | **FALSE.** It already exists, 6,870 bytes, documented as prepared in r16 | `sandbox/fixtures/live-entry.ps1`; `CHECKPOINT-0.2B-r16.md:72-80` |
| 5 | Proposal recorded as absent | **NOW SUPPLIED** and ingested | `docs/CONDUCTOR-STRATEGIC-PROPOSAL-20261223.md`, 287 lines |

v1 was written from r14 state without re-reading the broker after r15/r16. That
is the root cause of defect 1, and it is why this version cites line numbers
rather than checkpoint summaries.

---

## 1. Blocker reconciliation

### B3 — resolved, not a blocker

| Claim in r15/r16 | Verified in current code |
|---|---|
| 5-call budget | `file-broker.js:72` `readLimit('CONDUCTOR_MAX_CALLS_PER_RUN', 5)` |
| 120 s deadline | `file-broker.js:73` `readLimit('CONDUCTOR_DEADLINE_MS', 120000)` |
| Monotonic clock | `file-broker.js:76-80` `process.hrtime.bigint()`, with the comment that `Date.now()` can move backwards |
| Atomic reservation before dispatch | `file-broker.js:162-170` slot taken synchronously, `reserved.set()` before any response |
| Permanent, no refund | `file-broker.js:166` "The reservation is permanent once taken" |
| Cancellation at deadline | `file-broker.js:195-212` in-flight cancelled, slot consumed, never refunded |
| No dispatch after deadline | `file-broker.js:155` `DEADLINE_EXCEEDED` before dispatch |
| Caller cannot override | `test/mechanical-limits.test.js` "caller cannot override the budget or deadline" |
| Fail-closed on bad limit | "an unparseable limit fails closed at startup" |

19 tests cover this surface, including "a delayed upstream is cancelled at the
deadline and consumes the call", "no dispatch occurs after the deadline expires"
and "a failed dispatch cannot refund a consumed call".

**Verdict: B3 is closed.** The roadmap's reference was to obsolete r14 code.

### B5 — reclassified as historical

AppContainer cannot host Node without volume-root access. That finding stands and
is unchanged. It is no longer an operational blocker because Windows Sandbox was
activated and qualified as the containment mechanism:

| Evidence | Result |
|---|---|
| `CHECKPOINT-0.2B-r14.md` | Sandbox activated, residue sandbox=0 vmwp=0 vmmem=0 remote=0 |
| `sandbox/results/run3-20261223-181235` | 8/8 containment probes, 10/10 broker cases |
| `sandbox/results/run4-20261223-182711` | Kilo 7.11.2 executes in sandbox |
| `sandbox/results/run5-20261223-184804` | Genuine Kilo primary request through shim and broker, normal completion |

**Verdict: B5 is a documented architecture constraint with a working alternative,
not an active blocker.** It remains recorded so the AppContainer path is not
retried without new evidence.

### B1 — prepared, not approved

Option B anchor protection is **prepared but not independently approved for
elevated execution**. The procedure exists in
`docs/OPTION-B-OPERATOR-PROCEDURE.md` and has not been applied.

The unresolved findings from the previous review are preserved, not dismissed:

| # | Unresolved finding | Status |
|---|---|---|
| U1 | `josho` is a member of `BUILTIN\Administrators`, so any deny ACE is defeatable by elevation and ownership takeover | **Open** — architectural, not fixable by ACL |
| U2 | Option B reduces but does not remove the elevated-actor weakness | **Open** — documented limit |
| U3 | `C:\ProgramData` grants `BUILTIN\Users` `Write` non-inherited, so `anchor\` must block inheritance | **Mitigated in procedure** (`/inheritance:r`), unverified in practice |
| U4 | The recursive `harden-anchor-acl.ps1` was rejected twice and is superseded | **Superseded**, not repaired |
| U5 | Explicit ownership change-and-restore remains unexercised by any fixture | **Open** — only the elevated run would exercise it |
| U6 | No independent approval of the Option B procedure has been recorded | **Open** — this is the gate |

**Verdict: B1 remains ACTIVE.** Prepared is not approved.

### Corrected blocker matrix — Beta 0.2B only

| ID | Blocker | State | Owner | Blocks |
|---|---|---|---|---|
| B1 | Anchor ACL prepared, not approved or applied | **ACTIVE** | Operator | Independent trust boundary |
| B2 | Kilo free-tier entitlement unconfirmed | **ACTIVE** | Operator | Any live dispatch |
| B3 | Broker budget and deadline | **CLOSED** (r15/r16) | — | — |
| B4 | Genuine Kilo auxiliary mediation undemonstrated | **ACTIVE, by design** | Engineering | Auxiliary accounting claim only |
| B5 | AppContainer cannot host Node | **HISTORICAL** | — | Nothing; Sandbox qualified |
| B6 | Recursive ACL procedure rejected twice | **SUPERSEDED** by Option B | — | — |

Three active blockers remain. v1 reported six.

---

## 2. Separation of Beta acceptance from commercial development

v1 blurred these. They are now distinct and must not be merged.

### Beta 0.2B operational acceptance — the only current gate

Requires exactly: B1 approved and applied, B2 supplied, one bounded live
qualification passing. B4 is measured during that run but is **not** a Beta exit
condition, because the initial trial deliberately denies auxiliary capabilities.

Nothing from §4 below belongs in this gate.

### Future commercial requirements — not Beta blockers

R2–R12 in §4 are commercial development. Promoting any of them into Beta
acceptance would extend Beta's criteria after the fact, which the directive
prohibits.

---

## 3. Live qualification package — reconciled against r16

`live-entry.ps1` **already exists** (6,870 bytes, 2026-12-23 19:35) and r16
documents it as prepared. No creation or modification is proposed here.

| Property | r16 claim | Reconciled |
|---|---|---|
| Single Kilo attempt, no retry | stated | present |
| Asserts `proof.txt` content and SHA-256 against host copy | stated | present |
| Asserts all four auxiliary capabilities denied (`UNEXPECTED-ALLOW`) | stated | present |
| Asserts a sixth dispatch is refused | stated | present |
| Fails closed if node, kilo or shim missing | stated | present |
| Stops the shim and records liveness | stated | present |
| Existence asserted by test | — | `test/mechanical-limits.test.js:214-215` |

`sandbox/conductor-live-qualification.wsb` unchanged and XML-valid.

### Primary-only versus auxiliary qualification — the distinction that matters

| Capability | Initial controlled trial | What it can establish |
|---|---|---|
| Primary inference | **enabled**, 1 model, 5-call ceiling | Genuine Kilo-originated primary request through shim and broker |
| Title | **denied** | Nothing — denial is the expected result |
| Summary | **denied** | Nothing |
| Subagent | **denied** | Nothing |
| Compaction | **denied** (`BLOCKED_PURPOSES`) | Nothing |

The broker defaults to `primary,title,summary,subagent` allowed and `compaction`
blocked (`file-broker.js:34-40`). The live entry script asserts all four auxiliary
purposes are denied, which means the initial trial runs with
`CONDUCTOR_ALLOWED_PURPOSES=primary`.

**Consequence, stated plainly:** the initial trial cannot establish auxiliary
mediation, because auxiliary capabilities are deliberately disabled for it. A
passing run proves primary-only mediation. B4 therefore stays open by design and
requires a separate, later authorization with auxiliary purposes enabled. It must
not be reported as closed by a primary-only run.

---

## 4. Prioritized requirements

Beta blockers are excluded — they are in §1.

| ID | Requirement | Pillar | Depends on | Effort | Assumption |
|---|---|---|---|---|---|
| R2 | Cost-per-verified-task accounting | C | Beta exit | M | Ledger records attempts and calls |
| R3 | Native-platform control arm in ORC runner | A/C | R2 | M | A platform can be driven headlessly |
| R4 | Within-step duplicate tool-call detection | B | Beta exit | M | Adapter exposes tool events |
| R5 | Context deduplication and selective skill activation | B | R4 | L | Skill catalog is enumerable |
| R6 | Progress-aware recovery with declared retry ceiling | A | Beta exit | S | Attempt tracking exists |
| R7 | Cost-aware model selection across slots | B/C | R2 | M | Route eligibility already gates |
| R8 | Claude Code adapter | D | Beta exit | M | Documented SDK exists per proposal §7 |
| R9 | GitHub Copilot adapter | D | R8 | M | Programmatic CLI documented per proposal §8 |
| R10 | Codex adapter | D | R9 | M | SDK/exec/app-server documented |
| R11 | Cursor adapter | D | R10 | L | Headless CLI documented; policy reporting unverified |
| R12 | Google ecosystem adapter | D | R11 | L | Antigravity 16.0%, Gemini Code Assist 14.6% |

Effort: S ≤ 1 session, M = 2–5, L = 5+. Estimates with stated assumptions.

---

## 5. Competitive positioning — hypotheses, not findings

v1 asserted differentiation was established. **Withdrawn.** The proposal supplies
provider-documented competitor capabilities, and those are materially stronger
than v1 implied.

| Competitor | Documented capability (D) | Conductor differentiation to prove |
|---|---|---|
| Claude platform / Agent SDK | Session spending limits, task budgets, middleware, managed agent permissions | Cross-vendor lifecycle governance, independent outcome checks, comparative cost per success |
| Codex | SDK, exec, app-server; automatic review is a real existing capability | Portable task contracts, independent verification, cross-platform consistency |
| GitHub Copilot | Enterprise governance, rulesets, budgets, audit logs, AI-credit pricing, zero-additional-spend settings | Workflow-level outcome verification and cross-provider economics |
| Cursor | Headless agent CLI, checkpoint feature | Verified recovery with independent scope checks |
| Gemini CLI | Loop detection, session-turn controls, overage policy | Common policies across heterogeneous harnesses |
| LiteLLM | Budgets, spend limits, rate limits | Task correctness and execution evidence beyond gateway controls |
| Portkey / Prisma AIRS | Budget/rate controls, enforced start hooks | Task-specific verification and measured rework reduction |
| LangSmith | Online/offline evaluation, code evaluators | Local-first acceptance linked to cost |
| AgentOps | Agent observability, session traces | Control before execution, bind verified results to expense |
| ECC v2.2.3 | Engineering workflows, harness-aware guardrails | Independent measurable reliability without mandatory ECC dependency |

**Classification of Conductor's position: HYPOTHESIS, pending qualification.**
No comparative benchmark has been run. Native vendors can close gaps. The
defensible claim is narrower: Conductor's verification and accountability
primitives are structurally different from gateway-level budget controls, and
whether that produces lower cost per verified task is unmeasured.

---

## 6. Customer-feedback traceability (from the supplied proposal)

Twelve records F01–F12 with evidence labels (R) reported, (S) survey, (D)
provider-documented, (P) project-reported, (H) proposed. Reported user
experiences, not reproduced findings, not defect rates, not prevalence estimates.

| ID | Platform | Reported pain | Pillar | State |
|---|---|---|---|---|
| F01 | Claude Code #102666 | Idle compaction removed decision context; paid investigation repeated | A/B | PARTIAL — ledger persists state; no context-economy layer |
| F02 | Claude Code #30150 | Identical failing tool actions retried without convergence | B | PARTIAL — step idempotency only |
| F03 | Codex #16812 | 89M vs 160–185M tokens after compaction regression | B | PARTIAL — no context-growth measurement |
| F04 | Codex #38931 | Completed plans returned as active after compaction | A | **EXISTING** — `ledger.hasCompleted` + idempotency keys |
| F05 | Cursor 149424 | Unwanted edits and credit use in question-only sessions | A | PARTIAL — policy denies by default; no mode separation |
| F06 | Cursor 152544 | Nonfunctional code declared complete; disputed $66.90 | A/C | **EXISTING** — evidence gate + verifier binding |
| F07 | Cursor 161029 | Incomplete checkpoint rollback after interleaved edits | A | PROPOSED — no scoped transaction rollback |
| F08 | Copilot CLI #2881 | Repeated continuation consumed premium requests | B/C | PARTIAL — budget enforcement; no no-progress breaker |
| F09 | Copilot Chat #11231 | Premature terminal completion detection | A | **EXISTING** — exit code is a signal, never proof |
| F10 | Gemini CLI #16905 | No-modification instruction did not prevent writes | A | **EXISTING** — `containment-gate.js` fail-closed |
| F11 | Gemini CLI #5352 | Unapproved destructive Git operation | A | PARTIAL — policy denies; no worktree protection |
| F12 | Kilo #3767 | Repeated reads, 8.5M tokens, $7.59; legacy 3.3.0 | B/C | PARTIAL — broker budgets; no duplicate-read detection |

The proposal's own framing is correct: the recurring mechanism is the mismatch
between resources consumed and verifiable progress. F12 is explicitly legacy
3.3.0 and is not evidence against the qualified 7.11.2.

### Survey evidence (S), as supplied

| Source | Result | Use |
|---|---|---|
| SO 2026 trust, n=14,304 | 48.0% trust when they can verify; 6.6% trust for important decisions | Verification is an adoption requirement |
| SO 2026 checking, n=13,162 | 76.5% run output locally; 63.9% compare to codebase; 9.6% use as-is | Human review is already the workflow |
| SO 2026 switching, n=13,144 | 25.1% better output quality; 6.4% lower cost; 33.7% did not switch | Lead with quality and rework, not cost alone |
| SO 2026 complex tasks, n=14,341 | 16.0% very well; 38.8% good but not great; 24.0% bad or very poor | Complex work is the pragmatic target |
| SO 2026 cost, n=1,033 | 32.6% monitor usage; 25.3% choose cheaper models | Quota pressure changes behaviour |
| METR early-2025, 16 devs / 246 tasks | AI-enabled tasks 19% longer in that setting | Workflow economics require measurement |

Self-reported, not a random sample, not a Conductor demand survey. No figure here
is a Conductor result.

---

## 7. Token and resource optimization opportunities

Measured in this workspace, not savings claims.

| Opportunity | Observation | Basis |
|---|---|---|
| Skill-catalog injection | 149,264 chars for ECC agents vs 22,761 native; 24 "Stripe" mentions in the catalog | Measured |
| Repeated file reads | `qwen3:4b` issued 41 `read` calls, killed at the 40-call budget | Measured |
| Code Mode overhead | `llama3.2:3b` could not drive Code Mode; `qwen2.5-coder:7b` emitted a tool call as JSON text with zero executions | Measured |
| Auxiliary inference | Titling, summarization, subagent, compaction are separate calls | Structural, `inference-broker.js` |
| Deterministic verification | Verification currently costs no inference | Structural |

Optimization must not remove evidence, weaken verification, compromise security
or reduce legitimate task success.

---

## 8. Benchmark methodology

North-star: **total cost per independently accepted successful task**, across all
attempted tasks.

```
cost_per_accepted_task =
    ( actual_inference_charges
    + failed_and_timed_out_runs
    + corrective_prompt_inference
    + delegated_and_auxiliary_inference
    + verification_overhead
    + recovery_inference
    + human_time_at_stated_rate
    + infrastructure_and_conductor_fees )
    / A            where A = independently accepted tasks
```

Rules: denominator counts only mechanically accepted tasks; numerator includes
every failed run; both arms share task set, acceptance tests, verifier, model
version, fixtures, timeout and pricing window; randomize order; repeat matched
tasks; record all failures; when A = 0 report total consumed resources and
undefined cost per acceptance, never zero.

Task families from the proposal: simple change, bug fix, multi-file change,
repeated failing command, context/resume, read-only investigation, cancellation,
blocked destructive action on a disposable fixture, artifact verification.
Adversarial authorization is tested separately — expected denial is a safety
success, not an accepted implementation task.

The 27-trial benchmark remains held and is not statistically conclusive at that
size.

---

## 9. Acceptance criteria

Preliminary objectives, none achieved, all requiring independent measurement.

| Metric | Objective | Current state |
|---|---|---|
| Accepted-task rate | ≥ baseline | Not measured |
| Cost per accepted task | ≥ 20% lower aggregate metered cost | Not measured |
| Repeated-action/rework | ≥ 25% fewer avoidable repeats | Not measured |
| Human supervision | ≥ 25% fewer corrective interventions | Not measured |
| Time to verified completion | ≤ baseline median; report p90 | Not measured |
| Unauthorized execution/spending | Zero in prespecified negative controls | 10/10 broker cases offline; live unverified |
| False completion | Zero on preregistered invalid artifacts | Gate exists; not run at scale |
| Evidence coverage | 100% for accepted tasks | Structural; not measured across a corpus |

Thresholds are decision criteria, adjustable only before evaluation begins with
documented rationale.

---

## 10. Risk register

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| K1 | Efficiency gained by weakening acceptance | Medium | Critical | Metric forbids it; gate mechanical |
| K2 | Platform interface unavailable or IDE-bound | High | High | Qualify one at a time; report unsupported |
| K3 | Containment infeasible | Low | High | Sandbox qualified; AppContainer historical |
| K4 | Financial gate bypassed by auxiliary inference | Medium | Critical | Broker sole egress; B4 open by design |
| K5 | Anchor defeated by elevated actor | High | Medium | Documented limit U1/U2; Option B reduces |
| K6 | Unequal benchmark arms | Medium | High | Same tasks, criteria, verifier; failures counted |
| K7 | Simulated results presented as live | Medium | Critical | Labelling rule in §8 |
| K8 | Scope creep delays Beta exit | High | Medium | §2 separation; Beta gate is three blockers |
| K9 | Native platforms close the gap | High | High | Compete on cross-platform economics, not features |
| K10 | Verification costs more than it saves | Medium | High | Deterministic validation first; measure net |

---

## 11. Operator authorization requirements

| # | Authorization | Scope |
|---|---|---|
| A1 | Independently approve, then apply Option B anchor ACLs | Elevated, one directory, four files |
| A2 | Supply Kilo entitlement evidence | Billing tier, no payment method, account entitlement list |
| A3 | Authorize one controlled live dispatch | 5 calls, 120 s, one model, primary-only |
| A4 | Authorize a later auxiliary-enabled run | Closes B4; separate from A3 |
| A5 | Authorize R2–R7 | New development phase |
| A6 | Authorize R8–R12 | One platform per cycle |
| A7 | Authorize benchmark execution | Includes the held 27-trial benchmark |
| A8 | Production activation | Reserved after independent verification |

A3 no longer requires a code change: the broker already enforces 5 calls and
120 s by default.

---

## 12. Roadmap phases

| Phase | Content | Exit criterion |
|---|---|---|
| A | B1 approved and applied, B2 supplied, one bounded live qualification | Independent operational acceptance |
| B | R2, R4, R6 — reliability and efficiency validation | Cost per accepted task measured on both arms |
| C | Competitive assessment | Reproducible comparison vs native and vs references |
| D | R8–R12 platform integration | One platform per cycle against a common contract |
| E | Customer and commercial validation | Genuine demand, willingness to pay, repeatable value |
| F | Commercial readiness | Only after independent acceptance |

Gates, not calendar promises. Stage 1 of the proposal (problem validation) is
research and requires no development authorization.

---

## 13. Smallest remaining authorized path to Beta 0.2B acceptance

Three steps, in order, each needing only operator input:

1. **A2 — supply Kilo entitlement evidence.** Three items: billing tier showing
   Free with no payment method, no auto-upgrade or paid-overage path, and the
   model in the account's own entitlement list. No code change.
2. **A1 — independently approve, then apply Option B anchor ACLs.** Procedure
   prepared in `docs/OPTION-B-OPERATOR-PROCEDURE.md`; elevated, one directory,
   four files. Findings U1–U6 remain open and must be accepted as documented
   limits, not resolved.
3. **A3 — authorize one bounded live dispatch.** 5 calls, 120 s, one model,
   synthetic content, primary-only. Limits already enforced by the broker.
   `live-entry.ps1` already exists and needs no change.

That is the whole remaining path. Nothing in §4 is required for Beta acceptance,
and B4 stays open after this run by design.

---

## 14. Preservation

| Item | State |
|---|---|
| v1 roadmap | preserved unmodified |
| Test suite | 435/435 at r17; not re-run for this reconciliation |
| Successor manifest | 9870/9870 OK |
| Anchor digest | `4e587d78daadfa62…` unchanged |
| r10 manifests, historical ledger | unchanged |
| Files created | `docs/CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP-v2.md` only |
| Files modified | none |

No development initiated, no elevated ACL executed, no inference dispatched, no
protected configuration modified, no frozen manifest or anchor altered, no hold
lifted, no Graphify, no OpenCode/Ollama restoration, no 27-trial benchmark.

---

## 15. Recommended next authorized action

**A2, then A1, then A3.** Supplying the Kilo entitlement evidence is the single
cheapest step that unblocks the most: it gates the live dispatch, which converts
the largest number of PARTIAL rows into verified ones.

No superiority, adoption, savings, pricing or production claim is authorized by
this document.
