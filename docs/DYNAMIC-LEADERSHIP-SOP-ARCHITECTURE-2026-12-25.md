# Dynamic leadership and premium SOP architecture — 2026-12-25

Status: **implemented and verified offline.** No live inference, no model dispatch, no credential creation, no network request, no elevation, no publication, no commit, push or merge, no production activation. F-01, F-02 and F-03 remediation from the previous assignment is preserved and still green.

Tested candidate: HEAD `81ab51ee97b1b8f65d4eaf0684ab56d19655183b`, branch `review/independent-github-findings`, successor-13 proposal `df12217c4f96c84f522cb8fcfcdfae350caf16ab5752829c8e76659b3ddaeb21` (39 entries, `PROPOSED_NOT_ACCEPTED`).

## 1. Existing capabilities reused

Nothing was replaced. The new modules compose what already existed:

| Existing module | Reused for |
| --- | --- |
| `src/core/roles.js` | Seven base execution contracts; every leadership role inherits one and may not widen its operations. |
| `src/core/policy.js` | Deny-by-default authorization of the base role action before any dispatch. |
| `src/core/intent.js` | Intent classification and reject-before-execute. |
| `src/core/capability.js` | Capability discovery and matching. |
| `src/core/scheduler.js` | DAG construction, cycle detection, topological waves. |
| `src/core/verifier.js`, `ledger.js`, `evidence.js` | Accountability, replay and evidence gating in the runtime path. |
| `src/harness/model-capability.js` | Strategy selection; agent selection builds on it rather than duplicating it. |
| `src/harness/observation-provenance.js` | Digest-bound acceptance evidence, unchanged. |
| `src/harness/engineering-executor.js`, `qualification-authorization.js` | Governed executor authorization, unchanged. |
| `src/harness/browser-probe.js`, `design-quality.js`, `backend-quality.js` | Rendered and code quality mechanisms the design and backend SOPs require. |
| `src/core/containment-gate.js` | Containment resolution referenced by the DevOps SOP. |

## 2. Runtime orchestration map

```
intent.classifyIntent ──► capability.matchCapabilities ──► decompose (task kinds)
        │                                                        │
        │                                                        ▼
        │                                        leadership.leadershipForTask
        │                                                        │
        │                                        leadership.resolveInheritance ──► policy authority (subset check)
        │                                                        │
        │                                        sop-registry.getSop + validateSop
        │                                                        │
        │                                        agent-selection.selectAgent (capability + local evidence)
        │                                                        │
        │                                        scheduler.buildDag ──► waves
        │                                                        │
        ▼                                                        ▼
   policy.evaluatePolicy ──► adapter.execute ──► sop-registry.enforceSop ──► review gate
                                                                              │
                                                        security-verification.verifyWithLocal
                                                                              │
                                                                    final integration
```

Entry point: `src/harness/multidisciplinary.js` → `runMultidisciplinary`. CLI consumer: `node scripts/ci/cli.js multidisciplinary`.

## 3. Dynamic role inheritance

`src/core/leadership.js` registers twelve task roles. Each declares ownership, responsibilities, domain expertise, SOP id, ECC skills, authorized tools, repository context, architectural constraints, deliverables, acceptance criteria and correction responsibilities, and inherits exactly one base contract.

| Professional role | Base role | SOP |
| --- | --- | --- |
| Lead Product Manager | Architect | SOP-PM-001 |
| Principal Software Architect | Architect | SOP-ARCH-001 |
| Lead Product Designer | Architect | SOP-DESIGN-001 |
| Lead Frontend Engineer | Builder | SOP-FRONTEND-001 |
| Principal Backend Engineer | Builder | SOP-BACKEND-001 |
| Lead Database Architect | Builder | SOP-DATA-001 |
| Lead Application Security Engineer | Security | SOP-SEC-001 |
| Principal DevOps Engineer | Builder | SOP-DEVOPS-001 |
| Lead Quality Assurance Engineer | Verifier | SOP-QA-001 |
| Lead Performance Engineer | Verifier | SOP-PERF-001 |
| Lead Reliability Engineer | Verifier | SOP-REL-001 |
| Principal Independent Reviewer | Reviewer | SOP-REVIEW-001 |

`resolveInheritance` refuses a role whose operations exceed its base role, and refuses a base role absent from the policy authority. Inheritance therefore cannot expand execution permissions or override operator authorization.

## 4. SOP registry and coverage

`src/core/sop-registry.js`, version `1.0.0`, twelve SOPs, one per professional role. Each declares the operator's fourteen items; "mandatory skills and authorized tools" is split into two separately enforced fields, giving fifteen machine-checked fields.

`enforceSop` blocks on: missing required input, failed prerequisite check, skipped execution stage, missing required artifact, skipped verification mechanism, inactive mandatory skill. It is called on every step in the execution path, and the result is recorded in the trace.

## 5. Agent-selection mechanism

`src/core/agent-selection.js`. Scores capability, available context, tool support, local task-performance evidence and reliability, with performance weighted highest (0.40) so demonstrated results outrank a marketing description. Deterministic, ties break on model id. `reassign` excludes the failed agent and keeps the acceptance target unchanged with `paidFallback: false`. `recordOutcome` is pure and accumulates per model and task kind.

## 6. Actual runtime consumers

- `runMultidisciplinary` calls `resolveInheritance`, `getSop`, `validateSop`, `enforceSop`, `selectAgent`, `buildDag`, `evaluatePolicy` and `verifyWithLocal` on every run.
- `node scripts/ci/cli.js multidisciplinary` exercises the same path from a real entry point and prints the trace.
- `test/multidisciplinary.test.js` drives the same function; there is no test-only enforcement path.

## 7. Demonstrated multidisciplinary execution trace

```
MULTIDISCIPLINARY_OUTCOME=accepted code=MULTIDISCIPLINARY_ACCEPTED
MULTIDISCIPLINARY_ASSIGNMENTS=8
  t-requirements  role=lead-product-manager                base=Architect sop=SOP-PM-001
  t-architecture  role=principal-software-architect        base=Architect sop=SOP-ARCH-001
  t-design        role=lead-product-designer               base=Architect sop=SOP-DESIGN-001
  t-backend       role=principal-backend-engineer          base=Builder   sop=SOP-BACKEND-001
  t-frontend      role=lead-frontend-engineer              base=Builder   sop=SOP-FRONTEND-001
  t-security      role=lead-application-security-engineer  base=Security  sop=SOP-SEC-001
  t-testing       role=lead-quality-assurance-engineer     base=Verifier  sop=SOP-QA-001
  t-review        role=principal-independent-reviewer      base=Reviewer  sop=SOP-REVIEW-001
MULTIDISCIPLINARY_WAVES=t-requirements > t-architecture > t-design > t-backend > t-frontend > t-security > t-testing > t-review
MULTIDISCIPLINARY_SOP_ENFORCED=8/8
MULTIDISCIPLINARY_SECURITY_LOCAL=true
MULTIDISCIPLINARY_SECURITY_EXTERNAL=PROVIDER_UNAVAILABLE
MULTIDISCIPLINARY_ACCEPTANCE=PASS
```

Eight distinct professional roles were assigned automatically from one sentence, with no operator role selection.

## 8. Targeted negative-control results

All fifteen controls pass (refused as intended):

| Control | Result |
| --- | --- |
| Missing SOP | `SOP_MISSING` |
| Skipped mandatory stage | `SOP_STAGE_SKIPPED` |
| Skipped verification | `SOP_VERIFICATION_SKIPPED` |
| Fabricated professional credentials | `LEADERSHIP_ROLE_UNKNOWN` |
| Fabricated evidence | `OBSERVATION_DIGEST_MISMATCH` |
| Conflicting task ownership | `OWNERSHIP_CONFLICT` |
| Unauthorized delegation | `LEADERSHIP_BASE_ROLE_UNGRANTED` / `POLICY_DENIED` |
| Self-approval | `SELF_APPROVAL_REFUSED` |
| Reviewer rejection | `REVIEW_REJECTED` |
| Attempted quality downgrade | `QUALITY_DOWNGRADE_REFUSED` |
| Mutable policy | `POLICY_NOT_IMMUTABLE` |
| No eligible agent | `NO_ELIGIBLE_AGENT` |
| Rejected intent | `INTENT_REJECTED` |
| Missing adapter | `ADAPTER_REQUIRED` |
| Failing step | `STEP_FAILED` |

## 9. Regression results

`npm test` → **1,255 tests, 1,254 pass, 0 fail, 1 skipped, exit 0**. New suites: leadership 13, SOP registry 18, agent selection and security 22, multidisciplinary 22. Freeze: successor-12 `superseded` byte-identical; successor-13 `PROPOSED_NOT_ACCEPTED`, 39/39 checked. Benchmark CLI unchanged: `runs=58 duplicates=0`, `NEGATIVE_CONTROL_UNVERIFIED`, `ACCEPTANCE=FAIL`, `AUTHORIZATION=NOT_GRANTED`.

## 10. Remaining implementation gaps

1. **Offline only.** The adapter is synthetic. No live model has driven this pipeline; the trace proves orchestration, not model-driven delivery.
2. **Daybreak unavailable.** Cloud access denied, workspace ineligible, local capability unverified. The interface accepts genuine findings once access, authorization, compatibility and zero-cost eligibility are established; nothing was scanned or uploaded.
3. **Performance evidence is empty.** `recordOutcome` exists and is tested, but no live outcomes have been recorded, so every agent is currently unproven.
4. **Parallel execution** is not enabled. Waves are computed and ordered, but steps run sequentially; parallelism needs workspace isolation that is not yet built.
5. **SOP enforcement is per step**, not yet wired into `runtime.js`'s `runWorkflow`; the multidisciplinary path is the enforcing consumer.
6. **Scoring usefulness** is unvalidated against real artifacts: the 95 target is a gate, not proof of excellence.

## 11. Updated candidate identity

HEAD `81ab51ee97b1b8f65d4eaf0684ab56d19655183b`, branch `review/independent-github-findings`, successor-13 `df12217c4f96c84f522cb8fcfcdfae350caf16ab5752829c8e76659b3ddaeb21`, 39 entries, `PROPOSED_NOT_ACCEPTED`.

## 12. Minimal independent verification for Kilo

```
cd C:\Users\josho\Conductor\Beta-0.2A
node scripts/ci/cli.js multidisciplinary
node --test test/leadership.test.js test/sop-registry.test.js test/agent-selection.test.js test/multidisciplinary.test.js
npm test
node scripts/ci/cli.js freeze session-b-successor13
```

Expected: `MULTIDISCIPLINARY_ACCEPTANCE=PASS` with 8 assignments and 8/8 SOP enforcement; 75 targeted tests pass; full suite 1,255/1,254/0/1; successor-13 `PROPOSED_NOT_ACCEPTED`.

## Operator decisions outstanding

1. Accept or reject successor-13.
2. Authorize the bounded Windows Sandbox launch for untrusted-content rendering (carried from F-03).
3. Authorize the pricing metadata refresh (separate, $0.00, not performed).
4. Authorize the live 3/3/3 pilot.
5. Decide the tracked raw-artifact index removal.

Intelligence is supplied by the model. Reliability and professional execution are engineered into Conductor.
