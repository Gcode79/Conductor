# Comparative Benchmark Readiness Matrix

- Date: 2026-12-24
- Scope: offline readiness only. No live authorization is minted or consumed.
- Policy: ZERO_SPEND — five calls per arm, 120 seconds per arm, ten calls across both arms, $0.00
  authorised expenditure, no paid fallback, a fresh single-use authorization per arm.

Status vocabulary: VERIFIED, PARTIAL, FAILED, BLOCKED, NOT EXECUTED, NOT APPLICABLE.

## 1. Readiness checks

| # | Check | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Session B frozen conditions | VERIFIED | Historical freeze `evidence/session-b-freeze.json` digest `7edd9f32...`, `entries=16`, preserved byte-identical and pinned `mode=historical`; successor-1 freeze `evidence/session-b-successor-freeze.json` digest `79c05863...`, `entries=22`, preserved byte-identical and pinned `mode=historical`; proposed successor-2 `evidence/session-b-successor2-freeze.proposed.json` digest `e333cb1b...`, `entries=32 checked=32`, pinned `mode=proposed` and reported `PROPOSED_NOT_ACCEPTED`. All three pins in `baseline/freeze/freeze-pins.json`; no manifest was regenerated. Offline positive 30/30 `BENCHMARK_SANDBOX_VERIFIED`, run `38d9551b...`, residue 0; all three negative controls `NEGATIVE_CONTROL_HELD` at 23/30 with 7 expected failures and `providerContacted=0` — `missing-shim` run `036628db...`, `invalid-provider` run `a03c15a4...`, `broker-failure` run `3958f079...`; residue 0 after each |
| 2 | Session A frozen conditions | VERIFIED | Fixtures present (`session-a-shim.js`, `session-a-entry.ps1`, `session-a-assignment.json`, `kilo-session-a.json`), `test/session-a.test.js` 6/6, offline positive 26/26 `SESSION_A_MEASURED` run `21decfed...`; all three negative controls 25/25 `SESSION_A_NEGATIVE_HELD` — `missing-shim` run `975f9266...`, `invalid-provider` run `4cbd20d0...`, `broker-failure` run `02899b44...`; `allows=0` in every control; sandbox residue 0 after each |
| 3 | Identical assignment bytes | VERIFIED | `benchmark-workspace/implementation-assignment.json`, `sandbox/fixtures/benchmark-assignment.json` and `sandbox/session-a/fixtures/session-a-assignment.json` all hash to `4426a97c…`; accepted task hash `ba4e6b68…` matches `session-b-freeze.json` `taskSha256` |
| 4 | Equivalent budgets and measurement | VERIFIED (local) | ZERO_SPEND ceilings declared for both arms and enforced by the broker from the authorized limits, not from a constant. `src/harness/benchmark-measurement.js` now summarizes every dispatch, not only the allows: refusals, unmeasured dispatches, permanent reservations and deadline cancellations are counted, absent usage stays `UNKNOWN`, and `reconcileArms` keeps a field `UNKNOWN` when either arm is unmeasured. The broker records numeric usage and cost and refuses to call a usage-less dispatch an allow. No arm has run live, so equivalent live enforcement is not observed |
| 5 | Independent acceptance-suite integrity | VERIFIED | `sandbox/fixtures/benchmark-acceptance-manifest.json` digest `950afe1e...`, `entries=4 checked=4` |
| 6 | Protected verifier attestation validity | PARTIAL | `evidence/benchmark-anchor/attestation.json` records `anchored=true`, `usedRepoFallback=false`, digest `414b34cc...`; not re-attested this turn, and re-attestation requires elevation. No attestation is yet linked to a benchmark run identity because no live run exists |
| 7 | Pricing and financial evidence freshness | PARTIAL | Reopened. `evidence/kilo-anonymous-pricing.json` retrieved `2026-12-24T12:30:36.809Z`, `maxAgeMs: 86400000`, catalog digest `923a36f4...`, records `inputPricePerMillion: 0`, `outputPricePerMillion: 0`, `isFree: true`, `mayTrainOnYourPrompts: true`. `validatePricingEvidence` now checks freshness, route and model binding and returns `independentNonbillingEvidence: false` unconditionally. This is a provider claim, not independent evidence of nonbilling; no live usage has been observed, so token counts remain UNKNOWN |
| 8 | Absence of rehearsal transport seams in the live path | VERIFIED (local) | `src/harness/transport-isolation.js` builds each broker child environment from an allowlist and refuses a live launch when `CONDUCTOR_TRANSPORT_FIXTURE`, `CONDUCTOR_REHEARSAL`, `CONDUCTOR_REHEARSAL_REQUEST_FN`, `CONDUCTOR_OFFLINE`, `CONDUCTOR_SIMULATED`, `NODE_OPTIONS` or `NODE_PATH` is present (`LIVE_SEAM_PRESENT`), and refuses to hand a fixture to a live child through `extra` (`ENV_KEY_NOT_ALLOWED`). Both runners now apply it and record `S3.0` / `E3.0`, and both boundary checks use `boundaryHolds`, which requires the exact `LIVE` boundary with confirmed provider contact for a live allow and the exact `SIMULATED` boundary for an offline allow, refusing an unrecognised value in either mode. The live path has not been exercised |
| 9 | Containment and fail-closed behaviour | VERIFIED (local) | Full regression suite plus `test/containment-gate.test.js`; hosted execution unverified |
| 10 | Authorization replay protection | VERIFIED (local) | Single-use authorization consumed through the shared atomic `O_EXCL` marker in `evidence/qualification-consumption/` (four markers preserved), not a per-results-directory check-then-write. Both runners consume only after every mandatory preflight gate has passed, and the live run identity is taken from the authenticated artifact rather than generated. Replay tests in `test/benchmark-contracts.test.js` |
| 11 | Cleanup and residue handling | VERIFIED (last check) | Sandbox residue 0 after the stopped r49 runs |
| 12 | Expected provider and model bindings | VERIFIED | Both arms bind `conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` via the sandbox-local broker shim |
| 13 | Unresolved PR findings reconciled | VERIFIED (local) | Reviews `6505652651`, `6505815825`, `6505947595`, `6506218481` and `6506393752` dispositioned in `docs/REVIEW-FINDING-DISPOSITION.md`. IR-01/IR-02 acceptance now parses the acceptance artifact and requires a passing verdict bound to the exact two-artifact inventory, a complete expected run inventory, bounded relative paths with realpath containment, failure precedence over availability and strict aggregate outcomes. IR-03 binds the run identity to the authenticated artifact and consumes atomically after every mandatory gate. IR-04 applies exact-boundary isolation to both arms before launch. IR-05 adds a benchmark-scoped gate inside the transport that requires authentication, consumption, current financial evidence and request binding, without removing the r46 gate. IR-06 measures every dispatch. No independent retest has been performed |

Aggregate readiness: **PARTIAL**. Checks 6 and 7 remain PARTIAL: no attestation is yet linked to a
benchmark run identity because no live run exists, and the zero-price claim is a provider statement
rather than independent evidence of nonbilling. Every offline check that can be closed without live
execution is now VERIFIED (local). No successor freeze is accepted: successor-1 is preserved as a
historical record and successor-2 is proposed only, pending explicit operator approval. The draft
request is `docs/AUTHORIZATION-REQUEST-DRAFT-0.2C.md`, the frozen scoring method is
`docs/BENCHMARK-MEASUREMENT-CONTRACT.md`, the benchmark-scoped authorization contract is
`docs/BENCHMARK-AUTHORIZATION-CONTRACT.md` and the run-bound attestation procedure is
`docs/ATTESTATION-RUN-BINDING-PROCEDURE.md`; none of them mints or consumes authorization.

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

### 5.1 Applied change to a frozen component — successor freeze

| Item | Detail |
| --- | --- |
| File | `scripts/iso/benchmark-sandbox-run.js` (Session B frozen component) |
| Proposed change | Replace the hand-written broker environment with `iso.buildChildEnv` and record `E3.0` before spawning, so Session B refuses a live launch that carries a rehearsal seam |
| Necessity | IR-04 requires allowlisted child environments for both arms. Session A now enforces it; Session B does not, so the arms are not equivalent on transport isolation |
| Frozen status | Frozen. Listed in the Session B freeze inventory (`evidence/session-b-freeze.json`, 16 entries, digest `7edd9f32...`) |
| Applied | Yes, under the successor freeze. The historical manifest `evidence/session-b-freeze.json` is preserved byte-identical (digest `7edd9f32...`, `entries=16`) and pinned `mode=historical`; the successor manifest `evidence/session-b-successor-freeze.json` (digest `79c05863...`, `entries=22 checked=22`) is pinned `mode=working-tree` |
| Affected hashes | The historical Session B freeze digest `7edd9f32...` is unchanged and still verifies as a record. The immutable manifest `be6ae3f3...` is unaffected and was not regenerated |
| Regression expectation | `test/ci-validators.test.js` validates the historical pin for byte-identity and the successor pin against every working-tree file; the six working-tree byte-drift regressions are preserved unchanged |
| Approval requirement | Covered by the single consolidated operator request; no separate re-freeze approval is raised |

## 6. IR-04, IR-05 and IR-06 closure evidence

| Finding | Change | Controls | Status |
| --- | --- | --- | --- |
| IR-04 transport isolation | `src/harness/transport-isolation.js`; both runners build the broker child environment from an allowlist, refuse a live launch when any rehearsal seam is present, and check the boundary with `boundaryHolds` | `test/benchmark-contracts.test.js`: mode derivation, `LIVE_SEAM_PRESENT` for fixture, preload hook and rehearsal flag, `ENV_KEY_NOT_ALLOWED` for a fixture handed through `extra`, allowlist excludes an unrelated secret, exact `LIVE` and `SIMULATED` boundaries, unrecognised boundary refused in both modes | VERIFIED (code and negative controls, both arms); live observation NOT EXECUTED |
| IR-05 benchmark-scoped authorization | `src/harness/benchmark-authorization.js`, `docs/BENCHMARK-AUTHORIZATION-CONTRACT.md`, and a benchmark-scoped gate inside `src/harness/kilo-provider-transport.js` that is honoured only for a non-qualification dispatch and falls through to the r46 gate when the scope is invalid | `test/benchmark-contracts.test.js`: assignment binding, arm and run mismatch, limit and expiry strictness, workspace confinement, production refusal, cross-arm replay, MAC verification, atomic shared consumption, artifact-derived run identity | VERIFIED (code and controls); live chain NOT EXECUTED |
| IR-06 financial and performance measurement | `src/harness/benchmark-measurement.js` and `scripts/iso/benchmark-broker.js`; absent usage is `UNKNOWN`, a usage-less dispatch is `UNMEASURED` rather than an allow, every dispatch is counted, and both arms reconcile to `UNKNOWN` when either is unmeasured | `test/benchmark-contracts.test.js`: absent versus zero usage, partial aggregate, all-dispatch counting, cross-arm reconciliation, pricing freshness, route mismatch, catalog digest | VERIFIED (code and controls); live token counts UNKNOWN |

The successor freeze is the only change to a frozen component. `scripts/iso/session-a-run.js` is
outside the Session B freeze inventory, and no frozen manifest was regenerated: the historical
manifest is preserved byte-identical and the successor manifest is additive.
