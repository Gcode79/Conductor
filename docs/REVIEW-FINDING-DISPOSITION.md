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

## 6. Review 6506218481 (retest at ef25c30)

| Finding | Correction | Control | Status |
| --- | --- | --- | --- |
| IR-01/IR-02 false acceptance: failed acceptance report with matching digest | `parseAcceptanceResult` requires `verdict === BENCHMARK_ACCEPTANCE_PASS`, a positive `total`, `passed === total` and a non-empty artifact hash inventory | `refuses a failed acceptance report whose digest matches`, `refuses an acceptance report that did not pass every check`, `refuses an acceptance report that is not parseable` | VERIFIED (local) |
| IR-01/IR-02 replay under another run, assignment and source commit | `validateExpectedBinding` requires the record to match an expected run inventory supplied outside the record; without one the outcome is `STRUCTURE_ONLY`, never `PASS` | `refuses a record replayed under another run, assignment and source commit`, `reports STRUCTURE_ONLY when no expected run inventory is supplied` | VERIFIED (local) |
| IR-01/IR-02 failed verdict plus unavailable bytes reported `NOT_EVALUATED` | Known failure is evaluated before any byte is read, so a failed verdict or failed step is `FAIL` regardless of availability | `refuses a failed verdict even when the artifact bytes are unavailable` | VERIFIED (local) |
| IR-01/IR-02 unknown aggregate outcome and duplicate run IDs accepted | `validateBenchmarkEvidenceSet` whitelists known outcomes, refuses duplicate run identities and refuses a run set that does not match the expected inventory | `refuses an unknown aggregate outcome`, `refuses duplicate run identities`, `refuses a run set that does not match the expected inventory` | VERIFIED (local) |
| IR-01/IR-02 unsafe evidence paths | `isSafeRelativePath` refuses absolute paths, drive letters, backslashes, traversal and empty segments before any read | `refuses an artifact path that escapes the run directory`, `refuses an acceptance path that escapes the run directory` | VERIFIED (local) |
| IR-01/IR-02 CLI used a repository-copy registry and `manifest: null` | `cli.js benchmark` prefers the protected anchor, reports `BENCHMARK_ANCHOR`, binds a protected evidence manifest when supplied, reconciles run directories without an execution record, and caps acceptance at `STRUCTURE_ONLY` when no manifest is bound | `node scripts/ci/cli.js benchmark` reports `BENCHMARK_ANCHOR=REPOSITORY_COPY`, `BENCHMARK_MANIFEST=ABSENT`, `BENCHMARK_ACCEPTANCE=NOT_EVALUATED` | VERIFIED (local) |
| IR-03 runners generated a random UUID then compared it to the minted authorization | `benchAuth.resolveRunIdentity` takes the live run identity from the authenticated artifact; both runners use it | `a live run identity comes from the artifact, never a fresh id` | VERIFIED (local) |
| IR-03 consumption was check-then-write | `benchAuth.consumeRun` uses the shared atomic `O_EXCL` marker in `evidence/qualification-consumption/`, taken only after every mandatory preflight gate | `consumption is atomic and shared across both arms` | VERIFIED (local) |
| IR-03 helper did not verify the MAC or consume | `loadBenchmarkAuthorization` verifies the HMAC against the fixed key path; `authorizeRunOnce` validates then consumes | `the artifact MAC is verified against the fixed key` | VERIFIED (local) |
| IR-04 `boundaryHolds(LIVE, [{transportBoundary:'BOGUS'}])` returned `LIVE_BOUNDARY_HOLDS` | `boundaryHolds` requires the exact `LIVE` boundary and confirmed provider contact for a live allow, the exact `SIMULATED` boundary offline, and refuses an unrecognised mode | `an unrecognised boundary value never satisfies either mode` | VERIFIED (local) |
| IR-04 Session A demanded `SIMULATED` at S5.3 and Session B at E5.3/E8.2 in live mode | Both runners derive the mode mechanically and check it with `boundaryHolds` | `offline runs require simulated evidence and live runs require provider evidence` | VERIFIED (local) |
| IR-05 helper not imported by the broker or transport | The broker loads the benchmark-scoped artifact and passes it to `dispatchAnonymous`; the transport honours it only for a non-qualification dispatch and falls through to the r46 gate when it is invalid | `test/benchmark-contracts.test.js` authorization suite; r46 gate unchanged | VERIFIED (local) |
| IR-06 broker treated `USAGE_UNAVAILABLE` as `ALLOW` and recorded only `usageAvailable` | The broker classifies a usage-less dispatch as `UNMEASURED` and records numeric usage and cost | `refusals, unmeasured dispatches and deadline cancellations are counted` | VERIFIED (local) |
| IR-06 measurement counted only allows | `summarizeRun` counts every dispatch, permanent reservations and deadline cancellations; `reconcileArms` keeps a field `UNKNOWN` when either arm is unmeasured | `both arms reconcile to UNKNOWN when either arm is unmeasured` | VERIFIED (local) |
| Re-freeze procedure | Historical manifest preserved byte-identical and pinned `mode=historical`; versioned successor freeze `evidence/session-b-successor-freeze.json` pinned `mode=working-tree`; no historical evidence rewritten | `the successor freeze supersedes the historical freeze without replacing it`; `freeze session-b` and `freeze session-b-successor` CLI checks | VERIFIED (local) |

Still outstanding and not claimed: run-bound protected LOCAL SERVICE attestation (requires elevation),
fresh hash-bound financial evidence with data-use consent, and live observation of either arm. These
are consolidated into the single operator request.

## 7. Review 6506393752 — disposition at head `1b2e35d` → corrected tree

Review 6506393752 independently verified the 22-entry successor inventory and 107 targeted tests, and
confirmed that all five previously reported adversarial acceptance failures are correctly refused. It
then withheld operational acceptance on four defects and asked for a prepared attestation procedure.
Each item is dispositioned below. "Corrected" means the mechanism is changed and covered by an offline
control; it does not mean an independent reviewer has retested it.

### 7.1 The benchmark authorization issuer did not emit the schema the gate validates

**Finding.** `scripts/iso/benchmark-authorize.js` emitted a legacy artifact carrying none of
`contract`, `arm`, `assignmentSha256`, `workspace`, `paidFallback` or `attempts`, so a minted artifact
could not satisfy `validateBenchmarkAuthorization`.

**Disposition: CORRECTED.** The issuer now emits the benchmark-scoped schema and self-checks the
artifact against the same validator before writing it, refusing with `SCHEMA_SELF_CHECK` rather than
writing an artifact the gate would reject. It requires `--arm A|B`, refuses an existing output path
(`AUTHORIZATION_EXISTS`), refuses a run identity already authorized for the other arm (`RUN_REPLAY`),
and binds the fixed workspace per arm, `maxCalls=5`, `deadlineMs=120000`, `maxCostUsd=0`,
`paidFallback=false`, `attempts=1`, the assignment digest, the acceptance-suite digest, the source
commit, and the pricing, freeze, attestation and readiness digests. Without `--authorize` it refuses
and writes nothing.

**Evidence.** `src/harness/benchmark-authorization.js` requires every bound digest
(`BENCHMARK_AUTH_SUITE`, `_SOURCE`, `_FREEZE`, `_ATTESTATION`, `_READINESS`, `_PRICING`);
`test/benchmark-contracts.test.js` asserts each omission is refused.

### 7.2 Both runners consumed before the remaining mandatory gates

**Finding.** Both runners consumed the authorization before the workspace-builder mapping checks, the
financial check, the attestation check and the transport seam check, and recorded some failed
preflight checks without aborting.

**Disposition: CORRECTED.** In both runners the transport seam check (`E3.0` / `S3.0`), the financial
evidence check (`E0.8` / `S0.8`) and the attestation binding check (`E0.9` / `S0.9`) now run before
launch, and consumption (`E0.7` / `S0.7`) is the last gate before launch. Any failed mandatory step
aborts with `BENCHMARK_PREFLIGHT_REFUSED` / `SESSION_A_PREFLIGHT_REFUSED` and writes a versioned
record, so a refused run neither spends its authorization nor starts a sandbox.

**Evidence.** `scripts/iso/benchmark-sandbox-run.js`, `scripts/iso/session-a-run.js`.

### 7.3 The final transport boundary honoured a shape-valid but unauthenticated scope

**Finding.** `src/harness/kilo-provider-transport.js` validated the benchmark scope by shape only; a
valid-shaped scope skipped the `anonymous-qualification.preflight` gate and an unsigned synthetic
scope reached a stubbed HTTPS socket sentinel.

**Disposition: CORRECTED.** The transport now calls `authorizeDispatch`, which requires the artifact to
authenticate against the fixed operator key (`BENCHMARK_AUTH_MAC`), to be already consumed through the
shared atomic marker (`BENCHMARK_AUTH_NOT_CONSUMED`), to still reconcile with the pricing, source,
freeze, attestation and readiness bytes on disk (`BENCHMARK_AUTH_PRICING_DRIFT` and siblings), and to
bind the request actually being sent (`BENCHMARK_REQUEST_ASSIGNMENT`). The gate is now applied
whenever a benchmark scope is supplied, including the fixture path, and any failure falls through to
the unchanged r46 gate rather than around it.

**Evidence.** `test/benchmark-contracts.test.js`: an unsigned scope is refused with
`BENCHMARK_AUTH_MAC` and the socket sentinel is never touched; an unconsumed scope, stale pricing, a
mismatched assignment and a fully bound scope each assert their own code.

### 7.4 Evidence authenticity and artifact inventory

**Finding.** A one-file non-code artifact plus a fabricated 1/1 passing report matching its hash
returned PASS at the low-level validator; an expected inventory containing only `runId` was accepted;
the CLI used a repository fallback with optional caller-selected manifest and expected paths; both
runners produced legacy unversioned records; and the nested Session A results root was not enumerated.

**Disposition: CORRECTED.** The validator now requires the artifact set to equal exactly
`planner.cjs` and `planner.test.cjs` (`ARTIFACT_INVENTORY_MISMATCH`), requires the acceptance total to
equal the frozen suite of four (`ACCEPTANCE_SUITE_INCOMPLETE`), requires all five identity fields in
the expected inventory (`EXPECTED_BINDING_MISSING`), caps acceptance at `STRUCTURE_ONLY` when the
manifest is not protected (`MANIFEST_NOT_PROTECTED`), and confines every artifact read by resolved real
path (`PATH_ESCAPES_ROOT`). The CLI enumerates both `sandbox/results` and `sandbox/results/session-a`,
treats a manifest or expected document inside the checkout as a repository copy, and caps acceptance
at `STRUCTURE_ONLY` when the anchor is the repository copy. Both runners emit the versioned
`conductor.benchmark-evidence/v1` record through `src/harness/benchmark-execution-record.js`.

**Evidence.** `test/ci-validators.test.js` fixtures updated to the two-artifact, four-check shape, with
new controls for the inventory mismatch and for unavailable bytes.

### 7.5 The 22-entry inventory is not a complete execution closure

**Finding.** `benchmark-authorize.js`, `cli.js`, `qualification-wsb.js`, `ops-probe-payload.ps1` and
`ops-probe-verifier-check.js` were outside the successor list, and Session A needed a separately pinned
comparable closure.

**Disposition: PREPARED, NOT ACCEPTED.** A proposed successor-2 scope of 32 entries covers the full
closure for both arms, including the ten additional files. It was pinned `mode=proposed`, verified
32/32 bytes, and reported as `PROPOSED_NOT_ACCEPTED` at the time of that review. It has since been
superseded by successor-7 and is now pinned `mode=superseded`, so its bytes are preserved and checked
for byte identity only. Successor-1 was converted to
`mode=historical` without altering its bytes, so `79c05863...` remains a preserved record. No manifest
was regenerated to make a test pass, and acceptance requires explicit operator approval.

**Evidence.** `evidence/session-b-successor2-freeze.proposed.json` digest `e333cb1b...`;
`node scripts/ci/cli.js freeze session-b-successor2` reports `superseded proposal byte-identical`.

### 7.6 Run-bound LOCAL SERVICE attestation procedure

**Disposition: PREPARED, NOT EXECUTED.** `docs/ATTESTATION-RUN-BINDING-PROCEDURE.md` records the
procedure, and `scripts/iso/ops-probe-runbound-payload.js` builds and validates the run-bound request
binding both arm identities, the source commit, the successor digest, the assignment, the acceptance
suite, the anchor digest, a fresh challenge, a fixed read-only scope and a bounded deadline. Eight
offline controls in `test/ops-probe-runbound.test.js` cover it. No elevation was requested, no task was
registered, no probe directory was created and no protected file was read or written. The historical
probe script and attestation are unmodified.

### 7.7 Preserved

Historical freeze `7edd9f32...` (16 entries), successor-1 `79c05863...` (22 entries), the acceptance
suite `950afe1e...` (4 entries), the frozen manifest `be6ae3f3...` (9870 entries, 9866 ok, 4 documented
deviations), the protected trust store, the historical attestation and every existing security
safeguard are unchanged. PR #1 remains draft and unmerged. No live inference, no authorization
minting, no elevation, no merge and no paid service occurred.
