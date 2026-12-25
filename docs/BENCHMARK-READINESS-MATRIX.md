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
| 2 | Session A frozen conditions | PARTIAL | Fixtures present (`session-a-shim.js`, `session-a-entry.ps1`, `session-a-assignment.json`, `kilo-session-a.json`), `test/session-a.test.js` 6/6, offline positive 25/25 `SESSION_A_MEASURED`; negative controls were interrupted and not completed |
| 3 | Identical assignment bytes | VERIFIED | `benchmark-workspace/implementation-assignment.json`, `sandbox/fixtures/benchmark-assignment.json` and `sandbox/session-a/fixtures/session-a-assignment.json` all hash to `4426a97c…`; accepted task hash `ba4e6b68…` matches `session-b-freeze.json` `taskSha256` |
| 4 | Equivalent budgets and measurement | PARTIAL | ZERO_SPEND ceilings declared for both arms; no live enforcement observed because no arm has run |
| 5 | Independent acceptance-suite integrity | VERIFIED | `sandbox/fixtures/benchmark-acceptance-manifest.json` digest `950afe1e…`, `entries=4 checked=4` |
| 6 | Protected verifier attestation validity | PARTIAL | `evidence/benchmark-anchor/attestation.json` records `anchored=true`, `usedRepoFallback=false`, digest `414b34cc…`; not re-attested this turn, and re-attestation requires elevation |
| 7 | Pricing and financial evidence freshness | NOT APPLICABLE | ZERO_SPEND qualification has no pricing dependency and authorises $0.00 |
| 8 | Absence of rehearsal transport seams in the live path | PARTIAL | Offline fixtures intercept transport (`benchmark-transport-offline.js`, `benchmark-transport-fixture.js`); the live path has not been exercised, so seam absence is argued from configuration, not observed |
| 9 | Containment and fail-closed behaviour | VERIFIED (local) | Full regression suite plus `test/containment-gate.test.js`; hosted execution unverified |
| 10 | Authorization replay protection | VERIFIED (local) | Single-use authorization with four consumption markers in `evidence/qualification-consumption/`; replay tests in the suite |
| 11 | Cleanup and residue handling | VERIFIED (last check) | Sandbox residue 0 after the stopped r49 runs |
| 12 | Expected provider and model bindings | VERIFIED | Both arms bind `conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` via the sandbox-local broker shim |
| 13 | Unresolved PR findings reconciled | PARTIAL | Integrity, freeze and benchmark-acceptance defects corrected and locally tested; independent retest not yet performed |

Aggregate readiness: **PARTIAL**. Checks 2, 4, 6, 8 and 13 must close before a consolidated live
authorization request is raised.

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
