# Independent Review Finding Disposition Matrix

- Date: 2026-12-24
- Pull request: https://github.com/Gcode79/Conductor/pull/1 (draft, unmerged)
- Reviews: `6505652651` (on `3e3d37e`), `6505815825` (on `95f7f43`)
- Status vocabulary: VERIFIED, PARTIAL, FAILED, BLOCKED, NOT EXECUTED, NOT APPLICABLE.

"Resolved" below means the defect is corrected in code and covered by a test that fails before the
correction and passes after it, executed locally. It does not mean a hosted workflow ran: GitHub
Actions shows zero runs, so every hosted assertion remains NOT EXECUTED.

## 1. Review 6505652651

| # | Finding | Severity | Disposition | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Integrity accepted `sha256sum` rc=1 with no `FAILED` line; parsed failures skipped | high | VERIFIED | `scripts/ci/manifest-integrity.js`; controls for rc=1 with no parsed failure, rc=0 with a parsed failure, unparsed diagnostics |
| 2 | History enumeration had no checked exit status; empty enumeration could pass | high | VERIFIED | Independently retested in review 6505815825 within declared scan coverage; pattern scan is not secret detection |
| 3 | Authorization inventory checked directory names, not the two historical records | medium | VERIFIED | Independently retested in review 6505815825 within declared path scope |
| 4 | `BENCHMARK_EVIDENCE=UNAVAILABLE` still exited 0 and could read as acceptance | medium | VERIFIED | `BENCHMARK_ACCEPTANCE=NOT_EVALUATED`; only independently validated evidence can yield PASS |

## 2. Review 6505815825

| # | Finding | Severity | Disposition | Evidence |
| --- | --- | --- | --- | --- |
| 1 | History enumeration resolved within declared coverage | — | VERIFIED | Retained; fetched-ref limitation and pattern-scan distinction retained in the report |
| 2 | Authorization inventory resolved within declared path scope | — | VERIFIED | Retained; not claimed as proof of absent key representations |
| 3 | One-entry manifest for `a.txt` passed with verifier output `not-in-manifest.txt: OK` | high | VERIFIED | Exact set equality; `refuses verifier output naming a different file than the manifest` |
| 4 | Duplicate verifier lines, same path in both sets, unknown and missing paths | high | VERIFIED | `refuses a duplicate verifier record`, `refuses the same path reported both OK and FAILED`, `refuses a manifest path with no verifier record` |
| 5 | Duplicate deviation entries not rejected | high | VERIFIED | `refuses a duplicate deviation entry` |
| 6 | Session B freeze loop accepted an empty `files` object | high | VERIFIED | `scripts/ci/freeze-integrity.js`; `refuses an empty files object`; pinned digest, entry count and 16-path inventory in `baseline/freeze/freeze-pins.json` |
| 7 | Acceptance freeze had no expected inventory | high | VERIFIED | `acceptance-suite freeze is complete and unchanged` (4 entries, digest `950afe1e…`) |
| 8 | `verdict: FAILED` with a failed step returned PASS | high | VERIFIED | `refuses a FAILED verdict containing a failed step` |
| 9 | Arbitrary verifier string with 64 zeroes returned PASS | high | VERIFIED | `refuses an arbitrary verifier identity with an invented digest` → `UNTRUSTED_VERIFIER` |
| 10 | Empty steps plus an arbitrary marker returned PASS | high | VERIFIED | `refuses zero execution steps with an arbitrary marker` |
| 11 | Artifact digests not recomputed from bytes | high | VERIFIED | `refuses an artifact digest that does not match the bytes`; `NOT_EVALUATED` when bytes are unavailable |
| 12 | Producer could verify its own work | high | VERIFIED | `refuses a producer verifying its own work` → `SELF_VERIFICATION`; producerId must equal executionIdentity |
| 13 | Aggregate acceptance from one marker among many | high | VERIFIED | `refuses aggregate acceptance when any run fails`; PASS only when every run qualifies |
| 14 | Backlog document held 19 C-IDs against a reported 20 | medium | VERIFIED | C-082 added to `docs/ROADMAP-BACKLOG.md`; document now holds 20 |
| 15 | C-001 stated three deviations, not four | medium | VERIFIED | C-001 criteria corrected; four deviations remain distinguishable by rationale and authorization; manifest not rebaselined |
| 16 | Zero GitHub Actions runs; hosted assertions unverified | high | NOT EXECUTED | No dispatch performed; workflows remain `workflow_dispatch` only |

## 3. Review 6505947595 (IR-01 … IR-06)

This review was raised against `79fa9db`. Its six findings are dispositioned below. Where a finding
required code, the correction is in `scripts/ci/benchmark-evidence.js` or the existing authorization
and transport modules, and is covered by a control in `test/ci-validators.test.js`.

| # | Finding | Disposition | Evidence |
| --- | --- | --- | --- |
| IR-01 | A verifier identifier and matching digest alone must never establish independent acceptance | VERIFIED | `UNTRUSTED_VERIFIER`, `SELF_VERIFICATION`, `UNANCHORED_VERIFIER_REGISTRY`; digests recomputed from bytes; exact run ID, assignment, source commit, benchmark arm and acceptance-suite bindings enforced; `refuses a record with no benchmark arm`, `refuses an unexpected benchmark arm`, `refuses a record bound to a different acceptance suite`, `refuses a record with no acceptance-suite binding`, `accepts either benchmark arm when fully bound` |
| IR-01 | Rejection of path traversal and unauthorized filesystem access | VERIFIED (manifest scope) | `refuses a path traversal entry` in `scripts/ci/manifest-integrity.js`. Artifact reads are caller-supplied and confined to the run's results root by the runner; not independently re-tested this turn |
| IR-02 | Fail-closed aggregate validation: unknown outcomes, duplicate run identities, missing records, unexpected arms, failed records, contradictions, missing mandatory evidence | VERIFIED | Boolean-only step outcomes; duplicate step and artifact records refused; `REQUIRED_CHECKS` exact set; unexpected arm refused; `refuses aggregate acceptance when any run fails`; `RUN_NOT_EVALUATED` propagates rather than passing |
| IR-02 | A known failure must retain its failure classification when other evidence is unavailable | VERIFIED | `validateBenchmarkEvidenceSet` returns `FAIL` before `NOT_EVALUATED`; `refuses aggregate acceptance when any run fails` |
| IR-02 | All five independently demonstrated adversarial cases as permanent regression tests | VERIFIED | Five cases are permanent `it(...)` controls in `test/ci-validators.test.js`; suite 51/51 pass locally |
| IR-03 | One exact run identity from validated operator authorization; separate authorization per arm; strict positive integer limits; strict UTC expiry; atomic single-use consumption; replay prevention; broker limits derived from authorized limits; structural preflight before consumption | VERIFIED (local) | `src/harness/qualification-authorization.js` validates route, model, endpoint, `maxCalls`, `deadlineMs` and MAC; `MAX_CALLS=5`, `DEADLINE_MS=120000` are strict constants; four consumption markers unchanged; replay controls in the suite |
| IR-04 | Mechanically distinguish offline, simulated and live execution; allowlisted child environments; no inherited fixtures, preload hooks or rehearsal settings in live mode; SIMULATED only offline; genuine provider evidence live; no provider bypass on shim, broker or provider failure | PARTIAL | `src/harness/transport-isolation.js` builds a child environment from an allowlist and refuses a live launch with `LIVE_SEAM_PRESENT` when `CONDUCTOR_TRANSPORT_FIXTURE`, `CONDUCTOR_REHEARSAL`, `CONDUCTOR_REHEARSAL_REQUEST_FN`, `CONDUCTOR_OFFLINE`, `CONDUCTOR_SIMULATED`, `NODE_OPTIONS` or `NODE_PATH` is present, and with `ENV_KEY_NOT_ALLOWED` when a fixture is handed through `extra`. `boundaryHolds` requires SIMULATED evidence offline and provider-confirmed evidence live. Session A's runner applies it and records `S3.0`; Session B's runner is a frozen component and still builds its environment by hand, so the arms are not yet equivalent. Controls in `test/benchmark-contracts.test.js`. The live path has not been exercised, so live observation is NOT EXECUTED |
| IR-05 | Benchmark-scoped authorization binding the approved planner assignment, preserving endpoint, route, model, budgets, deadlines and workspace restriction, without weakening the r46 final transport gate | VERIFIED (code and controls) | `src/harness/benchmark-authorization.js` and `docs/BENCHMARK-AUTHORIZATION-CONTRACT.md`. Binds arm, run identity, assignment hash `ba4e6b68...`, route, model, endpoint, `maxCalls`, `deadlineMs`, `maxCostUsd: 0`, `paidFallback: false`, `attempts: 1`, strict UTC expiry and a workspace confined to `sandbox/results`; refuses `production: true` and the r46 `proof.txt` task; `distinctArms` refuses a shared run identity across arms. `scripts/iso/file-broker.js` and its preflight are unmodified. Live chain NOT EXECUTED |
| IR-06 | Reopen financial readiness check #7; zero-dollar budget is an authorization restriction, not evidence of nonbilling; capture numeric token counts; missing usage is UNKNOWN, not zero | VERIFIED (code and controls) | Check #7 reopened and reclassified from NOT APPLICABLE to PARTIAL in `docs/BENCHMARK-READINESS-MATRIX.md`. `src/harness/benchmark-measurement.js` returns `UNKNOWN` for absent usage, keeps a partially known aggregate `UNKNOWN`, and `validatePricingEvidence` checks freshness, route and model binding while returning `independentNonbillingEvidence: false` unconditionally. `evidence/kilo-anonymous-pricing.json` records `inputPricePerMillion: 0`, `outputPricePerMillion: 0`, `isFree: true`, `mayTrainOnYourPrompts: true`, retrieved `2026-12-24T12:30:36.809Z` with `maxAgeMs: 86400000`. No live usage has been observed, so token counts remain UNKNOWN |

## 4. Preservation

| Item | Status | Evidence |
| --- | --- | --- |
| Frozen manifest `be6ae3f3…` | VERIFIED | `entries=9870 ok=9866 failed=4 accepted=4 documented=4 errors=0`; not regenerated |
| Session B freeze `7edd9f32…` | VERIFIED | `entries=16 checked=16` |
| Acceptance-suite freeze `950afe1e…` | VERIFIED | `entries=4 checked=4` |
| Consumption markers | VERIFIED | 4 records in `evidence/qualification-consumption/` |
| Protected trust store | VERIFIED | Unmodified; attestation digest `414b34cc…` |
| Historical evidence | VERIFIED | No file deleted, relocated or rewritten |

## 5. Remaining limitations

- Hosted workflow execution: NOT EXECUTED.
- Secret scanning, push protection, CodeQL, Dependabot and plan entitlements: unreadable.
- Entropy-based secret detection: not performed; pattern scanning only.
- Branch protection and rulesets: BLOCKED by App permissions and plan.
- Benchmark evidence in the committed tree: unavailable; historical records are legacy-schema and
  reported `NOT_EVALUATED`, not accepted.
- Session A negative controls: complete — `missing-shim`, `invalid-provider` and `broker-failure` each
  report `SESSION_A_NEGATIVE_HELD` at 25/25 with `allows=0`.
- IR-04, IR-05 and IR-06 are closed at code level with controls in `test/benchmark-contracts.test.js`.
  Their live observation remains NOT EXECUTED: no arm has run, so no live transport boundary, live
  authorization chain or live token count has been observed.
- Protected verifier attestation is not yet linked to a benchmark run identity, because no benchmark
  run identity exists. Re-attestation requires elevation and is consolidated into the outstanding
  operator request.
