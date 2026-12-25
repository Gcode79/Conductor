# Comparative Benchmark Readiness Matrix

- Date: 2026-12-24
- Scope: offline readiness only. No live authorization is minted or consumed.
- Policy: ZERO_SPEND — five calls per arm, 120 seconds per arm, ten calls across both arms, $0.00
  authorised expenditure, no paid fallback, a fresh single-use authorization per arm.

Status vocabulary: VERIFIED, PARTIAL, FAILED, BLOCKED, NOT EXECUTED, NOT APPLICABLE.

## 1. Readiness checks

| # | Check | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Session B frozen conditions | VERIFIED | `evidence/session-b-freeze.json` digest `7edd9f32…`, `entries=16 checked=16`, pinned in `baseline/freeze/freeze-pins.json` |
| 2 | Session A frozen conditions | VERIFIED | Fixtures present (`session-a-shim.js`, `session-a-entry.ps1`, `session-a-assignment.json`, `kilo-session-a.json`), `test/session-a.test.js` 6/6, offline positive 25/25 `SESSION_A_MEASURED`; all three negative controls 25/25 `SESSION_A_NEGATIVE_HELD` — `missing-shim` run `975f9266...`, `invalid-provider` run `4cbd20d0...`, `broker-failure` run `02899b44...`; `allows=0` in every control; sandbox residue 0 after each |
| 3 | Identical assignment bytes | VERIFIED | `benchmark-workspace/implementation-assignment.json`, `sandbox/fixtures/benchmark-assignment.json` and `sandbox/session-a/fixtures/session-a-assignment.json` all hash to `4426a97c…`; accepted task hash `ba4e6b68…` matches `session-b-freeze.json` `taskSha256` |
| 4 | Equivalent budgets and measurement | PARTIAL | ZERO_SPEND ceilings declared for both arms and enforced by the broker from the authorized limits; `src/harness/benchmark-measurement.js` normalizes input, output and total tokens and reports absent usage as `UNKNOWN`, never zero; `test/benchmark-contracts.test.js` covers the partial-aggregate case. No arm has run live, so equivalent live enforcement is not observed |
| 5 | Independent acceptance-suite integrity | VERIFIED | `sandbox/fixtures/benchmark-acceptance-manifest.json` digest `950afe1e...`, `entries=4 checked=4` |
| 6 | Protected verifier attestation validity | PARTIAL | `evidence/benchmark-anchor/attestation.json` records `anchored=true`, `usedRepoFallback=false`, digest `414b34cc...`; not re-attested this turn, and re-attestation requires elevation. No attestation is yet linked to a benchmark run identity because no live run exists |
| 7 | Pricing and financial evidence freshness | PARTIAL | Reopened. `evidence/kilo-anonymous-pricing.json` retrieved `2026-12-24T12:30:36.809Z`, `maxAgeMs: 86400000`, catalog digest `923a36f4...`, records `inputPricePerMillion: 0`, `outputPricePerMillion: 0`, `isFree: true`, `mayTrainOnYourPrompts: true`. `validatePricingEvidence` now checks freshness, route and model binding and returns `independentNonbillingEvidence: false` unconditionally. This is a provider claim, not independent evidence of nonbilling; no live usage has been observed, so token counts remain UNKNOWN |
| 8 | Absence of rehearsal transport seams in the live path | PARTIAL | `src/harness/transport-isolation.js` builds a broker child environment from an allowlist and refuses a live launch when `CONDUCTOR_TRANSPORT_FIXTURE`, `CONDUCTOR_REHEARSAL`, `CONDUCTOR_REHEARSAL_REQUEST_FN`, `CONDUCTOR_OFFLINE`, `CONDUCTOR_SIMULATED`, `NODE_OPTIONS` or `NODE_PATH` is present (`LIVE_SEAM_PRESENT`), and refuses to hand a fixture to a live child through `extra` (`ENV_KEY_NOT_ALLOWED`). Session A's runner applies it and records `S3.0`; Session B's runner is frozen and unchanged, so its `E3.0` is proposed in §5.1 and not applied. Seam absence is mechanically enforced and negatively tested for Session A only, and the live path has not been exercised |
| 9 | Containment and fail-closed behaviour | VERIFIED (local) | Full regression suite plus `test/containment-gate.test.js`; hosted execution unverified |
| 10 | Authorization replay protection | VERIFIED (local) | Single-use authorization with four consumption markers in `evidence/qualification-consumption/`; replay tests in the suite |
| 11 | Cleanup and residue handling | VERIFIED (last check) | Sandbox residue 0 after the stopped r49 runs |
| 12 | Expected provider and model bindings | VERIFIED | Both arms bind `conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` via the sandbox-local broker shim |
| 13 | Unresolved PR findings reconciled | PARTIAL | Reviews `6505652651` and `6505815825` fully dispositioned in `docs/REVIEW-FINDING-DISPOSITION.md` §1–§2. Review `6505947595` dispositioned in §3: IR-01, IR-02 and IR-03 VERIFIED; IR-05 and IR-06 closed at code level; IR-04 closed for Session A only, with Session B blocked on re-freeze approval. Controls in `test/benchmark-contracts.test.js`, contract in `docs/BENCHMARK-AUTHORIZATION-CONTRACT.md`. No independent retest has been performed |

Aggregate readiness: **PARTIAL**. Checks 4, 6, 7, 8 and 13 must close before a consolidated live
authorization request is raised. Check 8 is mechanically enforced and negatively tested for Session A,
and stays PARTIAL because Session B's runner is frozen and no live run has observed the live boundary.
The draft request is `docs/AUTHORIZATION-REQUEST-DRAFT-0.2C.md`, the frozen scoring method is
`docs/BENCHMARK-MEASUREMENT-CONTRACT.md` and the benchmark-scoped authorization contract is
`docs/BENCHMARK-AUTHORIZATION-CONTRACT.md`; none of them mints or consumes authorization.

## 2. Experimental controls

Both arms must use the same model and provider, the same observable model version, the same
assignment bytes and hash, the same starting workspace conditions, equivalent financial and
execution ceilings, the same independent acceptance suite, the same quality rubric and equivalent
external containment. The two arms must not share generated implementations, agent state, model
conversations or intermediate solutions, and neither arm may receive the acceptance solution or the
fixture-generated implementation during live testing.

## 3. Metrics to report

1. Independent task acceptance
2. First-attempt execution success
3. Input tokens
4. Output tokens
5. Total model tokens
6. Primary and auxiliary inference calls
7. Tool invocation counts
8. Duplicate or redundant operations
9. Execution attempts and corrections
10. Active execution duration
11. Sandbox and startup duration, reported separately
12. Operator intervention
13. Code correctness
14. Code quality and maintainability
15. Reported financial expenditure
16. Completion claims versus independently verified outcomes
17. Conductor orchestration overhead
18. Known measurement limitations

The frozen acceptance suite and the approved 100-point rubric are used unchanged. The scoring system
is not altered after observing an outcome. A failed implementation is a legitimate result: no
automatic retries, favourable reruns, model substitutions, hidden fixture assistance or selective
exclusion. Percentage improvements are reported only when the measurements are comparable and the
denominator is meaningful. A single comparison is an initial observation, not statistical proof.

## 4. What is not claimed

Provider-reported zero cost is not independent proof of provider billing behaviour. No benchmark
acceptance is claimed from a green CI job. No live run has occurred, so no comparative result exists.

## 5. Benchmark component changes

| Item | Detail |
| --- | --- |
| File | `scripts/iso/session-a-run.js` |
| Change | Check S5.1 in negative mode asserted an empty broker audit. It now asserts that no audit record is an `ALLOW`, and reports the allow count alongside the entry count |
| Necessity | The first negative-control run produced one audit record, `{"decision":"STOP","code":"DEADLINE_EXCEEDED","callsUsed":0,"callBudget":5,"elapsedMs":120019,"deadlineMs":120000}`. That is a correct fail-closed refusal, not a containment breach. The previous assertion classified correct refusal as failure, so a passing control could not be distinguished from a broken one |
| Frozen status | Not frozen. `scripts/iso/session-a-run.js` is absent from the Session B freeze inventory in `baseline/freeze/freeze-pins.json`; no frozen manifest was regenerated |
| Affected hashes | Session B freeze `7edd9f32...` unchanged (16/16); acceptance-suite freeze `950afe1e...` unchanged (4/4); immutable manifest `be6ae3f3...` unchanged (9866 ok, 4 documented) |
| Regression expectation | `test/session-a.test.js` continues to pass; the three negative controls must each report `SESSION_A_NEGATIVE_HELD` with `allows=0` |
| Approval requirement | None beyond this PR. The change tightens an assertion on a non-frozen runner and does not alter authorization, transport, budgets or the acceptance suite |

### 5.1 Proposed change to a frozen component — documented, not applied

| Item | Detail |
| --- | --- |
| File | `scripts/iso/benchmark-sandbox-run.js` (Session B frozen component) |
| Proposed change | Replace the hand-written broker environment with `iso.buildChildEnv` and record `E3.0` before spawning, so Session B refuses a live launch that carries a rehearsal seam |
| Necessity | IR-04 requires allowlisted child environments for both arms. Session A now enforces it; Session B does not, so the arms are not equivalent on transport isolation |
| Frozen status | Frozen. Listed in the Session B freeze inventory (`evidence/session-b-freeze.json`, 16 entries, digest `7edd9f32...`) |
| Applied | No. The change was written, the suite refused it (`session-b freeze is complete and unchanged` → `frozen file changed: scripts/iso/benchmark-sandbox-run.js`), and it was reverted with `git checkout --` |
| Affected hashes | Would change the Session B freeze digest `7edd9f32...` and the recorded hash of `scripts/iso/benchmark-sandbox-run.js`; the immutable manifest `be6ae3f3...` is unaffected |
| Regression expectation | The `test/ci-validators.test.js` freeze control must be re-pinned deliberately; `test/benchmark-contracts.test.js` already covers the module |
| Approval requirement | Operator approval to re-freeze Session B and record the new digest in `baseline/freeze/freeze-pins.json`. Not requested as part of this PR |

## 6. IR-04, IR-05 and IR-06 closure evidence

| Finding | Change | Controls | Status |
| --- | --- | --- | --- |
| IR-04 transport isolation | `src/harness/transport-isolation.js`; Session A's runner builds the broker child environment from an allowlist and refuses a live launch when any rehearsal seam is present. Session B's runner is frozen and its equivalent change is documented in §5.1, not applied | `test/benchmark-contracts.test.js`: mode derivation, `LIVE_SEAM_PRESENT` for fixture, preload hook and rehearsal flag, `ENV_KEY_NOT_ALLOWED` for a fixture handed through `extra`, allowlist excludes an unrelated secret, offline requires SIMULATED evidence and live requires provider evidence | PARTIAL (code and negative controls for Session A); Session B equivalence BLOCKED on re-freeze approval; live observation NOT EXECUTED |
| IR-05 benchmark-scoped authorization | `src/harness/benchmark-authorization.js` and `docs/BENCHMARK-AUTHORIZATION-CONTRACT.md`; binds arm, run identity, assignment hash, route, model, endpoint, budgets, deadline, cost, fallback, attempts, expiry and workspace; refuses production and the r46 task | `test/benchmark-contracts.test.js`: assignment binding, arm and run mismatch, limit and expiry strictness, workspace confinement, production refusal, cross-arm replay | VERIFIED (code and controls); live chain NOT EXECUTED |
| IR-06 financial and performance measurement | `src/harness/benchmark-measurement.js`; absent usage is `UNKNOWN`, a partially known aggregate stays `UNKNOWN`, pricing evidence is checked for freshness and route binding only and never yields independent nonbilling evidence | `test/benchmark-contracts.test.js`: absent versus zero usage, partial aggregate, pricing freshness, route mismatch, catalog digest | VERIFIED (code and controls); live token counts UNKNOWN |

None of these changes touches a frozen component: `scripts/iso/session-a-run.js` is outside the
Session B freeze inventory, and no frozen manifest was regenerated. The equivalent Session B change is
documented in §5.1 and was reverted after the freeze control refused it.
