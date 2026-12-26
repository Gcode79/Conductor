# Primary runtime integration and GitHub checkpoint — 2026-12-25

Status: **integrated and verified offline.** No live inference, no model dispatch, no credential change, no network request, no elevation, no commit, push, merge, release or production activation. Nothing was staged by this work; the index still holds the same 10 files it held at the start.

Baseline preserved: branch `review/independent-github-findings`, HEAD `81ab51ee97b1b8f65d4eaf0684ab56d19655183b`, successor-13 `df12217c4f96c84f522cb8fcfcdfae350caf16ab5752829c8e76659b3ddaeb21` (39/39 verified, `PROPOSED_NOT_ACCEPTED`), consumption markers 4.

## 1. Primary runtime integration map

`runWorkflow` in `src/core/runtime.js` now enforces leadership inheritance and SOP activation on every step, between the accountability gate and the reviewer gate:

> **Correction (2026-12-25, after independent review).** In the checkpoint described by this document, activation was **retrospective**: `adapter.execute` ran first and `resolveInheritance` / `getSop` / `enforceRuntimeSop` ran afterwards as audit records. Leadership was also a static one-title-per-base-role table, and seven SOP fields were reported as deferred rather than enforced. That state is preserved here as an accurate record of the checkpoint; it is superseded by `docs/PROFESSIONAL-EXECUTION-REMEDIATION-2026-12-25.md`, which moves activation before dispatch, derives leadership from the task and enforces all fourteen SOP fields.

```
intent.classifyIntent → capability.matchCapabilities → planSteps → scheduler.buildDag
  → policy.evaluatePolicy (step_authorized)
  → adapter.execute
  → verifier.validateStepAccountability
  → leadership.resolveInheritance          ← new
  → sopRegistry.getSop + enforceRuntimeSop ← new (step_sop_enforced)
  → reviewer gate (evidence.reviewDisposition)
  → ledger.markCompleted (step_succeeded)
  → evidence gate → acceptance
```

`BASE_TO_LEADERSHIP` maps each base execution role to exactly one professional contract: Conductor/Scout→Lead Product Manager, Architect→Principal Software Architect, Builder→Principal Backend Engineer, Verifier→Lead QA Engineer, Reviewer→Principal Independent Reviewer, Security→Lead Application Security Engineer. Inheritance is checked to be a subset of the base role's operations before use, so leadership never expands permissions.

`ledger.js` registers `step_sop_enforced` as an audit event that cannot alter step status and is locked once the run finishes.

## 2. Actual leadership and SOP execution paths

- `runWorkflow` calls `resolveInheritance`, `getSop` and `enforceRuntimeSop` on every dispatched step; a failure blocks the run before `step_succeeded`. In this checkpoint those calls run **after** `adapter.execute`, so they are compliance audit records, not pre-execution activation; see the correction in §1.
- Each executed step now carries `leadershipRole` and `sopId` in the returned step record.
- `runMultidisciplinary` (domain path) enforces the full fifteen-field SOP against domain artifacts.
- `node scripts/ci/cli.js multidisciplinary` exercises the domain path from a real entry point.

## 3. ECC skills reused and activated

Skills are activated by capability binding, not by name: the step's bound `capabilityId` is the activated skill recorded in the SOP facts. SOPs declare the mandatory skills per role (`requirements-extraction`, `architecture-review`, `design-direction`, `implementation`, `api-validation`, `schema-design`, `security-review`, `containment-review`, `verification`, `budget-enforcement`, `recovery`, `review`). An inactive mandatory skill blocks with `SOP_SKILL_INACTIVE`.

## 4. Targeted enforcement and negative-control results

Through the primary runtime (`test/runtime-sop.test.js`, 16 tests, all pass):

| Control | Result |
| --- | --- |
| Leadership role and SOP present on every step | pass |
| `step_sop_enforced` recorded per step | pass |
| Inheritance cannot widen base role | pass |
| Caller-supplied SOP manifest cannot fabricate completion | pass — forged `sopEvidence` ignored, enforcement reads runtime records |
| No activated skill | `SOP_SKILL_INACTIVE` |
| No executed verification | `SOP_VERIFICATION_SKIPPED` |
| No prerequisite check | `SOP_PREREQUISITE_MISSING` |
| Incomplete SOP | `SOP_INCOMPLETE` |
| Deferred domain fields reported, not claimed | pass |
| Self-approval | `SELF_APPROVAL_REFUSED` (domain) / reviewer rejection authoritative (runtime) |
| Missing evidence still classified by evidence gate | `rejected` + "missing evidence" |
| Mutable policy | blocked |
| Unauthorized delegation | blocked |
| GitHub SOP declares ten stages | pass |
| GitHub SOP blocks on sensitive staged artifact | `SOP_PREREQUISITE_MISSING` |

One real ordering defect was found and fixed during this work: an SOP artifact gate initially preempted the evidence gate's more specific "missing evidence" rejection (ORC-008). Artifact presence is enforced by the evidence gate, so the duplicate gate was removed rather than weakening either.

## 5. Complete regression results

`npm test` → **1,271 tests, 1,270 pass, 0 fail, 1 skipped, exit 0**. Previous baseline was 1,255/1,254/0/1; the 16 new runtime SOP tests account for the increase. Freeze: successor-13 39/39 verified.

## 6. Remaining genuine blockers

1. **Offline only.** The adapter is the deterministic mock. No live model has driven `runWorkflow`; the pilot is prepared but not dispatched.
2. **Domain SOP fields deferred in the runtime.** `executionStages`, `qualityRequirements`, `acceptanceCriteria` and the correction/escalation/handoff fields are enforced only by the domain path, and `enforceRuntimeSop` reports them as `deferred` rather than claiming them.
3. **Daybreak unavailable** — cloud access denied, workspace ineligible, local capability unverified. Never mandatory.
4. **Performance evidence empty** — every agent is unproven until live outcomes are recorded.
5. **Sequential execution** — waves are computed and ordered; parallelism is not enabled and no unsafe parallelism was introduced.
6. **Tracked raw artifacts** — 29,170 files under `evidence/benchmark-runs/` remain tracked; removal is a separate operator decision.
7. **Test residue** — `test/fixtures/tmp-limits-*` directories are modified/untracked test output and are explicitly excluded from the checkpoint inventory.

## 7. Updated candidate identity

HEAD `81ab51ee97b1b8f65d4eaf0684ab56d19655183b`, branch `review/independent-github-findings`, successor-13 `df12217c4f96c84f522cb8fcfcdfae350caf16ab5752829c8e76659b3ddaeb21`, 39 entries, `PROPOSED_NOT_ACCEPTED`. Working tree adds 77 checkpoint paths; nothing staged.

## 8. Exact proposed Git commit inventory

`node scripts/ci/stage-checkpoint.js` (dry run by default) declares 77 explicit paths: production 32, tests 30, fixtures 1, docs 13, config 1. It refuses missing paths, refuses any path matching `evidence/benchmark-runs/`, `evidence/qualification-consumption/`, the authorization key, `node_modules/`, `test/fixtures/tmp-*`, `.env`, `.pem` or `.key`, and never uses `git add -A`.

Proposed commits, in order:

1. `feat(core): dynamic professional leadership and enforced SOP registry`
   `src/core/leadership.js`, `src/core/sop-registry.js`, `src/core/agent-selection.js`, `src/core/security-verification.js`, `test/leadership.test.js`, `test/sop-registry.test.js`, `test/agent-selection.test.js`
2. `feat(runtime): enforce leadership inheritance and SOP activation in runWorkflow`
   `src/core/runtime.js`, `src/core/ledger.js`, `test/runtime-sop.test.js`
3. `feat(harness): multidisciplinary orchestration and observation provenance`
   `src/harness/multidisciplinary.js`, `src/harness/observation-provenance.js`, `src/harness/engineering-executor.js`, `src/harness/engineering-run.js`, `src/harness/engineering-lifecycle.js`, `src/harness/acceptance-contract.js`, `src/harness/design-quality.js`, `src/harness/backend-quality.js`, `src/harness/context-index.js`, `src/harness/model-capability.js`, `src/harness/browser-probe.js`, `src/harness/attestation-orchestration.js`, `src/harness/dependency-disposition.js`, `test/multidisciplinary.test.js`, `test/observation-provenance.test.js`, `test/engineering-*.test.js`, `test/acceptance-contract.test.js`, `test/design-quality.test.js`, `test/backend-quality.test.js`, `test/context-index.test.js`, `test/model-*.test.js`, `test/browser-probe.test.js`, `test/attestation-*.test.js`, `test/dependency-disposition.test.js`, `test/helpers/observation-fixture.js`
4. `feat(ci): benchmark evidence, roots and dependency closure`
   `scripts/ci/benchmark-evidence.js`, `scripts/ci/benchmark-roots.js`, `scripts/ci/dependency-closure.js`, `scripts/ci/cli.js`, `scripts/iso/benchmark-authorize.js`, `scripts/iso/benchmark-sandbox-run.js`, `scripts/iso/session-a-run.js`, `scripts/iso/ops-probe-runbound-payload.js`, `src/harness/anonymous-qualification.js`, `src/harness/benchmark-authorization.js`, `src/harness/benchmark-execution-record.js`, `src/harness/kilo-provider-transport.js`, `src/harness/qualification-authorization.js`, `test/benchmark-*.test.js`, `test/dependency-*.test.js`, `test/ops-probe-runbound.test.js`, `test/anonymous-qualification.test.js`, `test/ci-validators.test.js`, `test/qualification-route-registry.test.js`
5. `docs: qualification, remediation and runtime integration records`
   the 13 documentation paths
6. `chore(freeze): record successor-13 proposal and supersede successor-12`
   `baseline/freeze/freeze-pins.json`

## 9. Minimal Kilo independent verification

```
cd C:\Users\josho\Conductor\Beta-0.2A
node scripts/ci/stage-checkpoint.js
node scripts/ci/cli.js multidisciplinary
CONDUCTOR_TEST_MODE=1 node --test test/runtime-sop.test.js
npm test
node scripts/ci/cli.js freeze session-b-successor13
```

Expected: `CHECKPOINT_STAGING=DRY_RUN` with 77 paths and no forbidden path; `MULTIDISCIPLINARY_ACCEPTANCE=PASS`; 16/16 runtime SOP tests; 1,271/1,270/0/1; successor-13 `PROPOSED_NOT_ACCEPTED`.

## 10. Pilot readiness (prepared, not dispatched)

The pilot is wired to the primary runtime, not a fixture-only path: it calls `runWorkflow` with a live adapter factory, so leadership inheritance, SOP enforcement, accountability, the reviewer gate and the evidence gate all apply exactly as in production. Preparation only — no inference was dispatched, no authorization minted or consumed, $0.00 ceiling intact.

Pilot shape: one original objective, automatic multidisciplinary assignment, mandatory SOP execution, real frontend and backend artifacts, persistent data, browser-based visual and functional verification, independent review, bounded correction, minimal operator intervention. Arms remain 3/3/3 with one aggregate call of headroom.

## 11. Remaining operator authorization requirements

1. Accept or reject successor-13.
2. Authorize `node scripts/ci/stage-checkpoint.js --apply` plus the six commits and the push to `review/independent-github-findings`, with remote SHA confirmation.
3. Authorize the live pilot dispatch (3/3/3, $0.00, no paid fallback).
4. Authorize the bounded Windows Sandbox launch for untrusted rendering.
5. Authorize the pricing metadata refresh.
6. Decide the tracked raw-artifact index removal.

Intelligence is supplied by the model. Reliability and professional execution are engineered into Conductor.
