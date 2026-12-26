# Final offline hardening and operator approval package — 2026-12-25

Status: **offline implementation complete; independent review complete; benchmark acceptance FAIL; no operational authorization granted.** Nothing was committed, pushed, merged, elevated, dispatched or activated.

## 1. Executive disposition

| Dimension | Result |
| --- | --- |
| Implementation completion | Complete for the authorized offline scope; 10 reviewer findings remediated |
| Independent verification | Complete on the final diff; 2 High, 3 Medium, 5 Low raised and all resolved |
| Benchmark acceptance | **FAIL** — no independently trusted positive acceptance evidence exists |
| Operational authorization | **NOT GRANTED** — no credential created, consumed or renewed |

Native CLI now discovers both roots without an override: `BENCHMARK_ROOTS=2 runs=58 duplicates=0`, `BENCHMARK_ACCEPTANCE=FAIL`, `BENCHMARK_AUTHORIZATION=NOT_GRANTED`, exit 1.

## 2. Files changed

Staged (10, index only, no commit): `scripts/ci/benchmark-roots.js`, `scripts/ci/dependency-closure.js`, `scripts/iso/ops-probe-runbound-payload.js`, `src/harness/benchmark-execution-record.js`, and six test files (`benchmark-roots`, `benchmark-classification`, `benchmark-trust-boundary`, `dependency-closure`, `dependency-resolution`, `ops-probe-runbound`).

Modified, unstaged: `scripts/ci/cli.js`, `scripts/ci/benchmark-evidence.js`, `.gitignore`, `baseline/freeze/freeze-pins.json`, `evidence/session-b-successor-current-freeze.json`, `docs/REVIEW-FINDING-DISPOSITION.md`, plus the pre-existing candidate work preserved untouched.

New proposal: `evidence/session-b-successor8-freeze.proposed.json`.

## 3. Root causes and remediation

1. **Wrong Session A root.** `cli.js:129` scanned `sandbox/session-a/results`; the runner writes `sandbox/results/session-a`. Replaced with `benchmark-roots.js`, which resolves both roots, marks nesting, refuses traversal, realpath-confines run directories and reports missing/ambiguous roots.
2. **Acceptance emitted before containment failure.** `cli.js:238` printed `BENCHMARK_ACCEPTANCE=PASS` while exiting 1. Acceptance is now reconciled with the aggregate outcome.
3. **Trust gate conditional on a manifest.** `benchmark-evidence.js:346` skipped the cap when `manifest` was null, so PASS was reachable with no trust object. The gate is now unconditional.
4. **Containment counted from a string alone.** `summarizeContainment` now requires `controlIdentity`, so a fabricated `containment` field cannot count.
5. **Silent drop of non-file references.** `dependency-closure.js:370` discarded the edge; it is now reported unresolved.
6. **Fail-open symlink check.** A `realpath` throw was treated as contained; it now fails closed.
7. **Traversal bypass.** `..` with a trailing space, UNC and drive-relative host folders are now rejected.
8. **Unreachable `.wsb` parser.** `parseWsb` is now wired into the closure audit.
9. **Duplicated containment predicate.** `benchmark-roots.js` now imports `isInside` from the evidence module.

## 4. Dependency closure, before and after

| Arm | Files | Unresolved | Missing |
| --- | ---: | ---: | ---: |
| Session B | 28 | 42 | 0 |
| Session A | 24 | 34 | 0 |
| Benchmark CLI | 8 | 12 | 0 |

Union against each inventory: successor-8 `omitted=2 unexplained=0`; successor-7 `omitted=2 unexplained=0`; successor-6 `omitted=2 unexplained=0`; historical `session-b` `omitted=29 unexplained=7`. The two omissions are `evidence/qualification-authorization.key` and `evidence/kilo-anonymous-qualification-authorization.json`, excluded by design. Closure is **not** claimed complete: 88 references remain unresolved as runtime-generated or external, and `closed=false` is reported for every comparison.

## 5. Git ignore verification

`.gitignore:49` adds exactly `/evidence/benchmark-runs/`; diff is 5 additions, 0 deletions, no existing rule altered. `git check-ignore -v --no-index` matches the directory and nested artifacts and does not match `docs/evidence/benchmark-runs/x.json`. **29,170 raw artifacts are already tracked** under that path; the rule cannot retroactively protect them. They were not deleted, relocated, staged or removed from the index. `RAW_STAGED=0`.

## 6. Adversarial test results

138 new tests across six files: roots 20, classification 33, trust boundary 23, dependency closure 17, dependency resolution 37, run-bound payload 8. All pass. Coverage includes env-var resolution and refusal, sensitive-name refusal before value access, `.wsb` mapping and guest translation, malformed XML, external-entity rejection, cycles, junction escape, credential exclusion, duplicate provenance, determinism, and four forgery vectors (`spread`, `Object.create`, `structuredClone`, JSON round-trip) all rejected.

## 7. Full regression results

`npm test` → 894 tests, 888 passed, 5 failed, 1 skipped. All five failures are one cause: `PRICING_EVIDENCE_STALE`, age 138,805 s against an 86,400 s ceiling. Refreshing requires a provider catalog fetch, which is out of scope. No assertion was weakened.

## 8. Independent reviewer findings and dispositions

| # | Severity | Finding | Disposition |
| --- | --- | --- | --- |
| 1 | High | Acceptance PASS emitted before containment exit | Fixed |
| 2 | High | Trust gate skipped when no manifest | Fixed |
| 3 | Medium | Non-file reference silently dropped | Fixed |
| 4 | Medium | Containment counted without `controlIdentity` | Fixed |
| 5 | Medium | Run directories not realpath-confined | Fixed |
| 6 | Low | Traversal bypass on Windows | Fixed |
| 7 | Low | Symlink check failed open | Fixed |
| 8 | Low | `.wsb` parser unreachable | Fixed |
| 9 | Low | Suffix-join branch unreachable | Fixed |
| 10 | Low | Three tautologies, six missing cases | Fixed |

A second review pass raised four further findings (stale pricing fixture, route-id binding, measurement clock, doc contradictions); all four are resolved.

## 9. Freeze preservation evidence

Immutable manifest `be6ae3f3…`: 9,870 entries, 9,866 ok, 4 documented, 0 errors. `session-b` `7edd9f32…` (16) and `session-b-successor` `79c05863…` (22) byte-identical, not compared to the working tree. `session-b-successor2` `e333cb1b…` now `superseded`, bytes preserved. `acceptance-suite` `950afe1e…` 4/4. `session-b-successor7` `5798783636f4…` (36) `superseded`, bytes preserved. `session-b-successor8` `220fb909ea0b…` (36) `proposed`, `PROPOSED_NOT_ACCEPTED`. `session-b-successor-current` `d246a92b3b54…` (22) re-pinned as working-tree registry metadata after one file changed. No historical manifest was regenerated.

## 10. Remaining blockers

1. Pricing evidence expired; refresh needs a provider catalog fetch.
2. 88 dependency references unresolved as runtime-generated or external.
3. 29,170 raw artifacts already tracked; removal needs authorization.
4. Run-bound attestation not executed; needs elevation.
5. Live transport and both arms never run live.
6. GitHub issues, projects, rulesets and branch protection unavailable on this plan.

## 11. Skills and tools used

Skills: `review`, `security-review`, `simplify`, `verify`, `code-review-and-quality`. Tools: `file_read`, `file_str_replace`, `file_write`, `bash`, `task`, `task_output`, `todo_write`, `write_project_memory`.

## 12. Confidence

| Claim | Confidence |
| --- | ---: |
| Root-selection fix verified natively | 0.97 |
| Both High findings closed | 0.95 |
| Freeze preservation | 0.98 |
| Dependency closure complete | 0.55 — flagged |
| Benchmark acceptance | 0.99 that it is FAIL |
| Operational readiness | 0.10 — not claimed |

## 13. Operator approval package

Two separate decisions, neither implying live inference, live transport, paid usage, credential creation, production activation or merge.

**A. Freeze acceptance.** Successor-8, `220fb909ea0bd3cec969aa121c43aa6894135c901b3906de5b4aafd47528f93d`, 36 entries, currently `PROPOSED_NOT_ACCEPTED`.

**B. Elevated attestation.** Script `scripts/iso/ops-probe-run.ps1`, SHA-256 `28cf14a7640cd731be9fa96afd530d1e98dea23896d5e2fe4c1f31b7ed093bea`, invoked through the run-bound payload `836ffb562b74c2b911561312b1e63748549f0df2cb9014350f02decba437750f`. Identity `LOCAL SERVICE` (`S-1-5-19`), one temporary `LIMITED` task, read-only scope, timeout ≤300 s, cleanup by task stop, unregister and disposable-directory removal, residue verified zero. Stop on any unexpected write, delete, ownership or DACL outcome. Evidence to a separate restricted location. Financial containment unchanged: $0.00, 5 calls per arm, 120 s per arm, 10 calls aggregate.

Intelligence is supplied by the model. Reliability is engineered into Conductor.
