# Strategic Development Roadmap — Revision 0.2C

- Date: 2026-12-24
- Status: additive revision. Supersedes nothing.
- Preserved prior versions: `docs/ROADMAP-BACKLOG.md` (revision 0.2B, unchanged except the C-001
  criteria correction and the C-082 addition recorded below), `docs/CHECKPOINT-0.2B-r46.md`,
  `docs/CHECKPOINT-0.2B-r49c.md`, `docs/CHECKPOINT-0.2B-r49d.md`,
  `docs/OPERATIONAL-ACCEPTANCE-0.2B-r46.md`, `docs/GITHUB-MIGRATION-REPORT.md`,
  `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md`.
- Positioning: **Intelligence is supplied by the model. Reliability is engineered into Conductor.**

This revision adds requirements. It does not implement them. Nothing in P3–P5 is started by being
written down here.

## 0. What changed in this revision

| Change | Reason |
| --- | --- |
| C-001 acceptance criteria corrected to four deviations | The authorized README test-count correction is a fourth deviation; the frozen manifest is unchanged and not rebaselined. |
| C-082 added to the backlog document | The content-addressed evidence requirement existed as issue #21 but not in the document, which is why the document showed 19 C-IDs against a reported 20. |
| Requirements C-110…C-160 added | Layers 1–5, unified resource invocation, domain quality, efficiency and governance requirements from this directive. |
| Capability classification added (§2) | Prior revisions mixed qualified, unverified, proposed and superseded items. |

## 1. Reconciliation of historical blockers

| Historical blocker | Current evidence | Disposition |
| --- | --- | --- |
| Repository migration blocked | `main` and `review/independent-github-findings` both present on `Gcode79/Conductor`; 37,572 tracked paths; fresh-clone fetch reproduced the same commit | Resolved |
| Pull request could not be created | PR #1 open, draft, mergeable clean, head `95f7f43` | Resolved |
| Integrity validator accepted aggregate counts | Exact set equality now required; demonstrated false acceptance refused | Resolved in code, hosted run unverified |
| Benchmark validator accepted failed verdicts | Versioned schema, accepted verdict, mandatory checks, recomputed digests, trusted verifier binding | Resolved in code, hosted run unverified |
| Session B freeze accepted an empty `files` object | Pinned digest, pinned entry count, pinned path inventory | Resolved in code, hosted run unverified |
| Backlog issues could not be created | Repository metadata reports 21 open issues (20 backlog + PR #1); issue content is not readable through the connector (`403`) | Partially resolved; content unverified |
| Classic GitHub Project unavailable | `404` on the Projects endpoint | Open limitation |
| Branch protection / rulesets unavailable | `403` (no `administration`), rulesets require Pro or a public repo | Open limitation |
| Hosted workflow execution | Zero Actions runs observed | Not executed |

Obsolete blockers are not revived: the migration, the pull request and the three validator defects
are not reported as missing work.

## 2. Capability classification

### 2.1 Qualified

| Capability | Evidence |
| --- | --- |
| r46 operational baseline | `docs/OPERATIONAL-ACCEPTANCE-0.2B-r46.md`, live E2E, `proof.txt` SHA-256 `565339bc…` |
| r49c benchmark sandbox qualification | `docs/CHECKPOINT-0.2B-r49c.md`, run `0217d5c0`, 29/29, `anchorSource PROTECTED_ATTESTED` |
| Session B freeze | `evidence/session-b-freeze.json`, digest `7edd9f32…`, `checked=16 changed=0` |
| Protected trust anchor | `evidence/benchmark-anchor/attestation.json`, digest `414b34cc…`, `anchored=true`, `usedRepoFallback=false` |
| Deny-by-default single-use authorization | ADR 0002, authorization consumption markers (4) |
| Independent acceptance separate from implementation tests | ADR 0004, `sandbox/fixtures/benchmark-acceptance.js` |

### 2.2 Implemented but incompletely verified

| Capability | Gap |
| --- | --- |
| Manifest integrity validator (`scripts/ci/manifest-integrity.js`) | Unit and local CLI verified; no hosted Actions run |
| Benchmark evidence validator (`scripts/ci/benchmark-evidence.js`) | Unit and local CLI verified; no hosted Actions run; no conforming evidence record exists yet |
| Freeze validator (`scripts/ci/freeze-integrity.js`) | Unit and local CLI verified; no hosted Actions run |
| History enumeration guard | Independently retested within declared scan coverage; pattern scan is not secret detection |
| Authorization inventory | Independently retested within declared path scope; not proof of absent key representations |
| Session A offline positive path | 25/25 `SESSION_A_MEASURED`; negative controls were interrupted and not completed |

### 2.3 Proposed (not implemented)

C-082 and C-110…C-160 below.

### 2.4 Historical or superseded

| Item | Status |
| --- | --- |
| r48 containment incident (unauthorized provider dispatch via spike, zero reported cost) | Recorded and superseded by r49 controls |
| Rehearsal transport seams | Must be absent from the live path; verified offline, not yet exercised live |
| `BENCHMARK_EVIDENCE=UNAVAILABLE` as a green job | Superseded: informational only, never acceptance |

### 2.5 Unresolved risks

- No branch protection: force-push to `main` is not mechanically prevented.
- Secret scanning, push protection, CodeQL, Dependabot and plan entitlements are unreadable.
- Entropy-based secret detection has not been performed; only pattern scanning.
- Benchmark evidence is absent from the committed tree.
- Hosted workflows have never executed.

### 2.6 Future commercial development

Paid financial profiles, subscription and enterprise-managed provider support, and commercial
qualification remain future product requirements. They are not authorization to spend money during
this project. ZERO_SPEND remains in force.

## 3. Universal execution architecture

The five layers are a description of responsibilities, not a mandate for new components. Each layer
names its existing owner; no competing policy engine, broker, financial evaluator, ledger or
verifier is created.

| Layer | Responsibility | Existing owner |
| --- | --- | --- |
| 1 Intent and requirements | objective, deliverables, domain standards, constraints, acceptance criteria, capabilities, required evidence | `src/core/intent.js`, `src/core/capability.js` |
| 2 Planning and resource selection | dependency-aware planning, role selection, selective skill/tool invocation, context minimisation, recorded rationale | `src/core/scheduler.js`, `src/core/roles.js` |
| 3 Governed execution | provider-independent contracts, broker-mediated requests, tool permission enforcement, financial policy, budget and deadline enforcement, idempotency, bounded recovery | `src/core/policy.js`, `src/core/runtime.js`, `src/core/containment-gate.js`, `scripts/iso/file-broker.js`, `scripts/iso/benchmark-broker.js`, `scripts/iso/benchmark-authorize.js` |
| 4 Independent verification | artifact verification, domain acceptance, trusted verifier binding, regression and adversarial testing, evidence-backed classification | `src/core/verifier.js`, `sandbox/fixtures/benchmark-acceptance.js`, `scripts/ci/*` |
| 5 Accountability and optimisation | traceable history, token and resource accounting, cost per verified task, recovery measurement, optimisation recommendations | `src/core/ledger.js`, `src/core/evidence.js`, `src/core/canonical.js` |

## 4. Requirement register

Issue numbers are not readable through the GitHub connector (`403`, no `issues` permission), so each
row names its milestone and the backlog item it extends. Issue linkage is recorded as unverified
rather than asserted.

| ID | Requirement | Milestone | Acceptance criteria (measurable) | Deps | Risk | Evidence | Authz | Regression |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C-110 | Layer 1 intent contract | M9 | A run refuses to start when objective, deliverables, constraints, acceptance criteria or required evidence is absent; each field is recorded in the ledger | C-050 | M | schema test plus negative controls | none | `test/intent.test.js` |
| C-111 | Layer 2 selection rationale | M6 | Every selected role, skill and tool has a recorded rationale; an unselected available resource is recorded as considered-and-rejected | C-050, C-120 | M | ledger record plus test | none | scheduler tests |
| C-112 | Layer 3 execution contract | M9 | A provider adapter passes a shared contract covering request shape, streaming, tool-call encoding, continuation, usage reporting and refusal | C-070 | H | conformance suite output | none | adapter tests |
| C-113 | Layer 4 verification binding | M9 | No completion is reported without a trusted, anchored, non-self verifier bound to recomputed artifact bytes | C-080, C-081 | H | verifier tests plus negative controls | none | `test/adversarial-accountability.test.js` |
| C-114 | Layer 5 accountability accounting | M3 | Every run reports tokens, calls, tool invocations, attempts, durations and cost per verified task from recorded data, not estimates | C-020 | M | ledger export plus test | none | ledger tests |
| C-120 | Unified resource selection and invocation | M6 | One mechanism discovers authorised resources, matches them to task requirements, selects the smallest sufficient set, and never activates every available skill | C-050 | H | selection tests plus negative controls | none | new suite |
| C-121 | Pre-invocation permission validation | M10 | A resource whose permissions are not authorised for the task is refused before invocation, and the refusal is recorded | C-120 | H | denial tests | none | containment tests |
| C-122 | Mandatory resource usage verification | M6 | A task that declares a mandatory resource fails when that resource was not invoked; the check is mechanical, not a claim | C-120 | M | negative control | none | new suite |
| C-123 | Resource overhead accounting | M3 | Each resource invocation records token, time and financial overhead attributable to it | C-114 | M | ledger fields plus test | none | ledger tests |
| C-130 | Domain quality: software architecture | M9 | Modularity, dependency integrity, input validation, interface contracts, failure handling, concurrency and security boundaries each have a check with a pass/fail result | C-113 | M | rubric plus results | none | new suite |
| C-131 | Domain quality: frontend and visual design | M9 | Design-system consistency, responsive layout, typography, accessibility, hierarchy, screenshot review and cross-viewport validation are each evidenced; a compiling build is not acceptance | C-113 | M | screenshots plus rubric | none | new suite |
| C-132 | Domain quality: motion and animation | M9 | Timing, continuity, frame pacing, reduced-motion behaviour and resource consumption are observed, not inferred from source | C-113 | M | playback evidence plus rubric | none | new suite |
| C-133 | Domain quality: backend and systems | M9 | API correctness, authn/authz, data integrity, failure recovery, utilisation, performance regression and concurrency reliability each have a check | C-113 | H | results plus rubric | none | new suite |
| C-134 | Domain quality: research and analysis | M9 | Sources are verified, citations resolve, calculations reproduce, and fact, inference and uncertainty are labelled separately | C-113 | M | source register plus recomputation | none | new suite |
| C-135 | Subjective assessment labelling | M9 | Any judgement that is not mechanically decidable is labelled subjective and carries a documented rubric | C-130…C-134 | L | rubric record | none | new suite |
| C-140 | Duplicate tool-call prevention within steps | M4 | Redundant invocations inside a step are detected while legitimate retries, changed external state, intentional verification and side-effecting calls are preserved | C-040 | H | scenario tests | none | `test/mechanical-limits.test.js` |
| C-141 | Context deduplication measurement | M5 | Context reuse is reported only from provider-reported consumption; a reference to prior context is never counted as a saving | C-060 | M | provider usage records | none | new suite |
| C-142 | Progress-aware recovery | M7 | A repeated failed approach is identified by task identity, intended outcome, failure evidence and material progress; renaming or a new session does not reset the budget | C-090 | H | recovery tests | none | `test/adversarial-recovery.test.js` |
| C-143 | Evidence-based termination | M7 | Success is reported only when acceptance is independently satisfied; success, partial, failure, interruption, refusal and unverified remain distinct | C-091 | H | outcome tests | none | `test/regressions.test.js` |
| C-144 | Cost per verified task | M3 | Cost includes primary inference, planning, auxiliary calls, verification, recovery, corrections and tool execution; a cheaper failed task is not reported as more efficient | C-114 | M | ledger aggregation plus test | none | ledger tests |
| C-150 | Benchmark evidence schema v1 | M2 | `conductor.benchmark-evidence/v1` validated: accepted verdict, mandatory checks present once and satisfied, artifact digests recomputed, trusted anchored non-self verifier, every run qualifying | C-010 | H | `test/ci-validators.test.js` | none | full suite |
| C-151 | Benchmark readiness gate | M2 | All offline readiness checks in §5 pass before a live authorization is requested | C-010, C-150 | H | readiness matrix | live authorization | full suite |
| C-160 | Governance traceability | M11 | Requirement, milestone, commit, pull request, test and evidence are linked for every accepted item; unavailable controls are recorded as limitations | none | M | traceability table | none | n/a |

## 5. Comparative benchmark (P1/P2)

The comparative Kilo benchmark is the next operational milestone and is not delayed behind the
proposed optimisations. It measures the current qualified baseline before any optimisation lands.

- Session A — native Kilo, no Conductor orchestration or completion enforcement.
- Session B — the frozen Conductor-governed path, unchanged.
- Assignment hash `ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8`, with the
  disclosure that the assignment was reconstructed and accepted rather than recovered byte-for-byte.
- ZERO_SPEND: five calls per arm, 120 seconds per arm, ten calls across both arms, $0.00 authorised
  expenditure, no paid fallback, a fresh single-use authorization per arm.

Readiness status, controls and the metric list are in `docs/BENCHMARK-READINESS-MATRIX.md`. No live
authorization is minted or consumed under this revision.

## 6. Prioritised development sequence

| Order | Priority | Item | State |
| --- | --- | --- | --- |
| 1 | P0 | Resolve PR #1 integrity and false-acceptance defects | Implemented, locally verified, hosted run unverified |
| 2 | P1 | Independently verified comparative benchmark readiness | Partial — see readiness matrix |
| 3 | P2 | Execute the comparative benchmark after its specific live authorization | Not executed |
| 4 | P3 | Resource selection, duplicate prevention, context optimisation, bounded recovery (C-140…C-144) | Proposed |
| 5 | P4 | Shared conformance architecture for popular platforms (C-070, C-112) | Proposed |
| 6 | P5 | Domain quality standards and commercial qualification (C-130…C-135, C-100) | Proposed |

C-082 remains design-only and is sequenced after the benchmark.

## 7. Explicitly not started

No P3–P5 implementation, no content-addressed evidence implementation, no workflow activation, no
live inference, no production activation, no frozen-manifest regeneration, no history rewrite, no
credential rotation, and no modification of unrelated repositories. Adding a requirement to this
document is not authorization to implement it.
