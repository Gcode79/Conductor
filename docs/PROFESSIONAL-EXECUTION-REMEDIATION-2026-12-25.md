# Professional Execution Remediation and GitHub Synchronization — 2026-12-25

Principal Software Architect / Lead Software Engineer / Engineering Delivery Owner report.
Offline implementation only. No live inference, no authorization minted or consumed, no pricing
fetch, no elevation, no Sandbox launch, no commit, push, merge or production activation.

Independent verification authority remains Kilo. Nothing here is self-certified as operationally ready.

---

## 1. Before-and-after runtime execution maps

**Before (checkpoint state, reproduced by Kilo at `src/core/runtime.js:418`):**

```
step_started → evaluatePolicy → adapter.execute → validateStepAccountability
             → resolveInheritance → getSop → enforceRuntimeSop → step_succeeded
```

Activation ran after dispatch. The adapter payload was
`{invocationId, identity, capabilityId, inputs}` with `inputs = {candidateHash, text, workspace}` —
no role, no SOP, no skills, no context.

**After:**

```
step_started
  → evaluatePolicy                     (authorization, unchanged)
  → assembleContract                   R-01: classify → leadership → SOP → skills → context
      → step_contract_assembled        audit record written BEFORE dispatch
  → adapter.execute({ contract })      agent receives the professional contract
  → validateStepAccountability         (unchanged)
  → verifyContract                     digest/run/step/attempt binding
  → enforceFullSop                     R-03: all fourteen fields, nothing deferred
      → step_sop_enforced
  → evidence gate → reviewer gate → step_succeeded
```

A step that cannot be prepared is blocked before any adapter call. `step_contract_assembled` is a
ledger audit event (`src/core/ledger.js`), not a status transition.

## 2. Actual adapter payload evidence

Captured from a live `runWorkflow` with a spying adapter over the mock backend:

```
OUTCOME=accepted
DISPATCH role=Builder  leadership=principal-backend-engineer      sop=SOP-BACKEND-001 skills=implementation|api-validation ctxItems=17 digest=ecff8708039e
DISPATCH role=Verifier leadership=lead-quality-assurance-engineer sop=SOP-QA-001      skills=verification|negative-control   ctxItems=16 digest=4f5a2d704f1f
DISPATCH role=Reviewer leadership=principal-independent-reviewer  sop=SOP-REVIEW-001  skills=review|acceptance-criteria      ctxItems=14 digest=ac7bc0252a2d
```

Each invocation now carries `contract.leadershipRole`, `contract.sop`, `contract.skills` (name +
digest), `contract.context` (optimized, mandatory instructions retained) and `contract.digest`.

## 3. All twelve professional role resolution results

| Task kind | Leadership role | SOP |
|---|---|---|
| requirements | lead-product-manager | SOP-PM-001 |
| architecture | principal-software-architect | SOP-ARCH-001 |
| design | lead-product-designer | SOP-DESIGN-001 |
| frontend | lead-frontend-engineer | SOP-FRONTEND-001 |
| backend | principal-backend-engineer | SOP-BACKEND-001 |
| data | lead-database-architect | SOP-DATA-001 |
| security | lead-application-security-engineer | SOP-SEC-001 |
| devops | principal-devops-engineer | SOP-DEVOPS-001 |
| testing | lead-quality-assurance-engineer | SOP-QA-001 |
| performance | lead-performance-engineer | SOP-PERF-001 |
| reliability | lead-reliability-engineer | SOP-REL-001 |
| review | principal-independent-reviewer | SOP-REVIEW-001 |

`BASE_TO_LEADERSHIP` is no longer consulted by the dispatch path. `classifyTaskKind` derives the
discipline from the capability and the assignment text; ambiguous multidisciplinary assignments
return `TASK_DECOMPOSITION_REQUIRED` instead of picking an unrelated role. Base permission roles
remain the authorization boundary; leadership may not claim a prohibited operation
(`LEADERSHIP_PERMISSION_EXPANSION`).

## 4. Actual ECC skill activation evidence

`src/core/skill-activation.js` locates `SKILL.md`, reads the instructions, computes a SHA-256 digest
and returns the text for the agent's context. A mandatory skill that cannot be resolved blocks
dispatch (`SKILL_UNRESOLVED`); it never degrades to a name in a ledger.

All 18 logical SOP skill names resolve, via an explicit alias map to installed ECC skills
(`implementation→backend-patterns`, `api-validation→api-design`, `rendered-inspection→browser-qa`,
`negative-control→ai-regression-testing`, and so on). Unresolved count: **0**.

Because the offline suite runs under `--permission` with read scope limited to the repository, a
provenance-stamped snapshot of the 14 resolved skills is vendored at `skills/` with
`skills/PROVENANCE.json` recording byte counts and digests. Production resolution still prefers the
operator's ECC installation; the snapshot is the fallback inside the sandbox. No sandbox permission
was widened.

## 5. Mandatory SOP enforcement coverage

`enforceFullSop` checks every field the SOP declares against task-bound evidence and returns
`deferred: []` always:

| Field | Enforcement |
|---|---|
| requiredInputs | covered by contract inputs + reported inputs |
| prerequisiteChecks | runtime-owned checks + reported prerequisites |
| mandatorySkills | activated skill names from the contract, not a capability id |
| executionStages | every declared stage covered |
| requiredArtifacts | delegated to the evidence gate, which binds claim to candidate-bound bytes |
| verificationMechanisms | runtime gate + accountability + reported mechanisms |
| qualityRequirements | full coverage required |
| acceptanceCriteria | full coverage required |
| failureClassifications | conditional: inapplicable on a clean success, required once a failure occurs |
| correctionProcedures | conditional, same rule |
| escalationConditions | conditional, same rule |
| handoffRequirements | full coverage required |

A field that cannot be verified returns `SOP_REQUIREMENT_UNVERIFIED` and blocks acceptance. Artifact
presence is deliberately left to the evidence gate so its more specific classification is not
preempted.

## 6. Correction and reassignment traces

The existing bounded-correction loop is unchanged and still runs after a failed verification: the
step returns to its assigned professional leader, the contract is reassembled for the next attempt
with the same SOP, skills and acceptance criteria, and the attempt counter is bound into the contract
digest so a contract from attempt 1 cannot be replayed at attempt 2 (`CONTRACT_ATTEMPT_MISMATCH`).
Reassignment preserves requirements, context, quality standards and authorization; no path lowers the
acceptance target.

## 7. Adversarial and positive-control results

`test/professional-execution.test.js` — 20 tests, 20 pass, 0 fail, through the primary runtime and the
adapter boundary:

- adapter receives the professional contract before executing (positive control)
- a step that cannot be prepared is never dispatched (`SKILL_UNRESOLVED`, 0 invocations)
- a tampered contract fails verification (`CONTRACT_DIGEST_MISMATCH`)
- a contract from another run cannot be substituted (`CONTRACT_RUN_MISMATCH`)
- frontend / backend / data / devops each inherit their own role and SOP
- all twelve roles resolve through a task kind
- ambiguous multidisciplinary assignment requests decomposition
- leadership may not claim a prohibited operation
- fully evidenced step enforced with nothing deferred (positive control)
- non-empty but incorrect evidence refused
- missing mandatory execution stage blocks
- missing handoff requirements block
- a failure without its correction procedure is refused
- a caller-supplied SOP manifest cannot fabricate completion
- context optimization preserves mandatory instructions under a tight budget
- every SOP mandatory skill resolves with a digest
- an unresolved mandatory skill blocks activation

Previously remediated trust boundaries re-verified without re-auditing: F-01 `SNAPSHOT_REQUIRED`,
F-02 `EXECUTOR_RUN_ID_REQUIRED` with 0 adapter calls, F-03 native sandbox default with untrusted
content requiring a verified external boundary.

## 8. Full regression results

```
npm test → tests 1291, pass 1290, fail 0, skipped 1, exit 0
```

The single skip is `shim: stamps the trusted run id and refuses a caller-supplied mismatch`, skipped
because the suite runs under `--permission` without `--allow-net`. Benchmark gates remain fail-closed:
`BENCHMARK_ACCEPTANCE=FAIL`, `BENCHMARK_AUTHORIZATION=NOT_GRANTED`,
`BENCHMARK_CONTAINMENT=NEGATIVE_CONTROL_UNVERIFIED held=0 unverified=6`.

## 9. Exact changed-file inventory

Checkpoint inventory: **97 paths** — production 35, tests 31, fixtures 1, docs 14, config 1,
skills 15. Missing 0, forbidden 0. 82 inventory paths are individually modified or untracked; the 15
`skills/` paths are untracked as a directory.

New in this remediation:

- `src/core/execution-contract.js`
- `src/core/skill-activation.js`
- `src/adapters/compliance.js`
- `test/professional-execution.test.js`
- `skills/` (14 vendored `SKILL.md` + `PROVENANCE.json`)

Modified: `src/core/runtime.js`, `src/core/ledger.js`, `src/core/sop-registry.js`,
`src/adapters/mock-adapter.js`, `src/adapters/kilo-adapter.js`, `src/adapters/opencode-adapter.js`,
`test/runtime-sop.test.js`, `scripts/ci/stage-checkpoint.js`,
`docs/PRIMARY-RUNTIME-INTEGRATION-AND-GITHUB-CHECKPOINT-2026-12-25.md`.

Secret scan over all 97 inventory paths: 1 pattern hit, disclosed and non-secret —
`skills/api-design/SKILL.md:303` contains the illustrative header `Authorization: Bearer <token>` in
vendor API-design guidance. Bytes are kept identical to the ECC source so the digest stays faithful;
the hit is recorded in `skills/PROVENANCE.json` under `knownNonSecretSamples`. No credential,
authorization key or token is present in the inventory.

## 10. Updated candidate identity and manifest status

- HEAD `81ab51ee97b1b8f65d4eaf0684ab56d19655183b`, branch `review/independent-github-findings`
- Staged 10, raw staged 0, consumption markers 4
- Successor-13 `df12217c4f96c84f522cb8fcfcdfae350caf16ab5752829c8e76659b3ddaeb21`, 39 entries,
  mode `proposed`, `PROPOSED_NOT_ACCEPTED`

Successor-13 is **not invalidated**: all 39 pinned paths are byte-identical after this remediation
(0 changed). A successor-14 proposal was generated, found to differ in no pinned path, and discarded
rather than added as noise. No freeze was accepted on the operator's behalf.

## 11. GitHub checkpoint status

`node scripts/ci/stage-checkpoint.js` → `CHECKPOINT_INVENTORY=96`, `CHECKPOINT_STAGING=DRY_RUN`.
Nothing staged, committed or pushed. Checkpoint A documentation corrected to disclose retrospective
activation, static role mapping, deferred SOP fields and offline-only execution, with the historical
record preserved rather than rewritten.

Proposed commit groups: (A) existing reviewed implementation with corrected documentation,
(B) pre-execution activation and dynamic leadership, (C) complete SOP enforcement, ECC activation and
regression coverage.

## 12. Remaining genuine blockers

1. Operator authorization for the checkpoint commit and push to `review/independent-github-findings`.
2. Operator decision on successor-13 (`PROPOSED_NOT_ACCEPTED`).
3. Live pilot authorization: $0.00 ceiling, 3 calls per arm, 9 aggregate, route
   `kilo/nvidia/nemotron-3.5-super-vl:free`, 120 s per arm. Not dispatched.
4. Pricing metadata refresh remains a separate authorization; the artifact is stale and a historical
   `:free` designation is not current zero-cost evidence.
5. Elevated attestation (`ops-probe-run-v2.ps1`) unapproved and unexecuted.
6. Index removal of tracked raw benchmark artifacts remains a separate operator decision.
7. Synthetic adapters establish orchestration behaviour only. Premium model-driven delivery is not
   demonstrated and is not claimed.

## 13. Minimal targeted Kilo re-verification instructions

```
cd C:\Users\josho\Conductor\Beta-0.2A
node --test test/professional-execution.test.js        # 20/20
npm test                                               # 1291 / 1290 pass / 0 fail / 1 skipped
node scripts/ci/stage-checkpoint.js                    # 97 paths, DRY_RUN, 0 missing
node scripts/ci/cli.js freeze session-b-successor13    # PROPOSED_NOT_ACCEPTED, bytes verified
node scripts/ci/cli.js benchmark                       # ACCEPTANCE=FAIL, AUTHORIZATION=NOT_GRANTED
```

Then confirm in `src/core/runtime.js` that `assembleContract` precedes `adapter.execute`, that
`enforceFullSop` returns `deferred: []`, and that `classifyTaskKind` — not `BASE_TO_LEADERSHIP` —
selects the leadership role on the dispatch path.

---

Conductor orchestrates. Every agent inherits professional leadership before execution. SOPs govern
performance. Actual evidence establishes quality. Independent verification determines acceptance.
GitHub preserves engineering progress.

Intelligence is supplied by the model. Reliability and professional execution are engineered into
Conductor.
