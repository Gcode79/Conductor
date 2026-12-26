# Kilo audit remediation — 2026-12-25

Status: **offline remediation complete for F-01 through F-05; benchmark acceptance FAIL; operational authorization NOT GRANTED.** Nothing was committed, pushed, merged, elevated, dispatched or activated. No independent acceptance verdict is claimed here; that remains Kilo's.

## 1. Executive disposition

| Finding | Scope | Result |
| --- | --- | --- |
| F-03 | Attestation hardening | Remediated in a separately versioned successor; historical script bytes preserved |
| F-04 | Dependency closure | All 88 observations disposed; 0 missing required |
| F-05 | Raw-artifact containment | Inventoried read-only; remediation proposed, not executed |
| F-01 | Deterministic regression | 5 aging-dependent failures isolated to synthetic fixtures; gate unchanged |
| F-02 | Freeze registry governance | Every transition documented; no historical bytes or digests changed |

Full suite: **956 tests, 955 passed, 0 failed, 1 skipped.** Native CLI: `BENCHMARK_ROOTS=2 runs=58 duplicates=0`, `BENCHMARK_ACCEPTANCE=FAIL`, `BENCHMARK_AUTHORIZATION=NOT_GRANTED`, exit 1.

## 2. Files changed

New: `src/harness/attestation-orchestration.js`, `src/harness/dependency-disposition.js`, `scripts/iso/ops-probe-run-v2.ps1`, `evidence/session-b-successor9-freeze.proposed.json`, and three test files.

Modified: `src/harness/anonymous-qualification.js` (one line: forward an injected clock), `test/qualification-route-registry.test.js`, `test/anonymous-qualification.test.js`, `baseline/freeze/freeze-pins.json` (registry metadata only).

| File | SHA-256 prefix |
| --- | --- |
| `src/harness/attestation-orchestration.js` | `99b193d65d27ba9d` |
| `src/harness/dependency-disposition.js` | `bbd7ff03773653eb` |
| `src/harness/anonymous-qualification.js` | `304d98f4c42e4d78` |
| `scripts/iso/ops-probe-run-v2.ps1` | `300f43fc9be49fb7` |
| `test/attestation-orchestration.test.js` | `55e1cbc29adfb4f9` |
| `test/attestation-successor.test.js` | `3b3d7e68981e61c2` |
| `test/dependency-disposition.test.js` | `9c1c0420c117b3ee` |
| `test/qualification-route-registry.test.js` | `aff28654b4e3c15a` |
| `test/anonymous-qualification.test.js` | `8d14c7b4cecd7231` |

Attestation identities: historical `ops-probe-run.ps1` unchanged at `28cf14a7640cd731be9fa96afd530d1e98dea23896d5e2fe4c1f31b7ed093bea`; successor `ops-probe-run-v2.ps1` at `300f43fc9be49fb774fa2bab72eb1b396ced78fd93eb350dd8cc5eba115409d7`; payload unchanged at `836ffb562b74c2b911561312b1e63748549f0df2cb9014350f02decba437750f`.

## 3. Root causes and remediation

**F-03.1 evidence storage.** The historical script wrote evidence to `$env:TEMP`, created it with `-Force` and applied no ACL or owner check. The successor refuses a relative root, a root inside `%TEMP%`, a run id carrying traversal, and a destination that escapes the root after join; it then asserts owner and blocked inheritance and refuses with `EVIDENCE_NOT_PROTECTED` if either fails.

**F-03.2 cleanup.** The historical `finally` unregistered the task but never stopped it, never killed the process tree, and never distinguished retained evidence from residue. The successor orders stop, unregister, process-tree kill, workspace removal, then evidence retention, and reports residue separately.

**F-03.3 binding.** The historical run id was a second-granularity timestamp and nothing bound the request to the evidence. The successor derives the run id from the request's issue instant plus the challenge prefix, refuses a mismatch, and writes `binding.json` carrying run, challenge, source commit, successor digest, payload, source and evidence digests.

**F-03.4 timeout.** The historical script had no Windows-enforced limit. The successor registers `-ExecutionTimeLimit` and refuses any pair where either value exceeds the 300 s ceiling or the Windows limit outlives the orchestrator.

**Additional risks.** `-Force` is refused outright rather than relied on; the task name carries a nonce so a collision is refused; `-RunLevel Limited` is retained; the probe workspace is ACL-restricted before use.

**F-04.** The tracer reported 88 unresolved observations. Disposition: 64 environment runtime inputs, 13 directory roots, 4 runtime-generated artifacts under declared contracts, 4 sensitive names refused before value access, 3 dynamic joins. Two references previously counted missing — `sandbox/fixtures/planner.cjs` (emitted by the fixture as simulated guest output) and `sandbox/results/benchmark-broker` (the broker's default audit directory) — are genuinely runtime-generated and now carry explicit contracts rather than being relabelled.

**F-05.** The ignore rule cannot protect already-tracked files. Inventory and a proposed index remediation are in section 5; nothing was removed.

**F-01.** Five tests bound to the shipped pricing artifact, whose `retrievedAt` is wall-clock. They now use a synthetic fixture fresh against an injected clock. `preflight` gained a one-line pass-through of `options.nowMs` to the existing freshness check; the ceiling, the staleness comparison and every refusal are unchanged.

**F-02.** Registry transitions are recorded in section 9.

## 4. Dependency closure, before and after

| Arm | Files | Unresolved | Missing | Observations | Distinct | Duplicates | Missing required |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Session B | 28 | 42 | 0 | 42 | 33 | 9 | 0 |
| Session A | 24 | 34 | 0 | 34 | 30 | 4 | 0 |
| Benchmark CLI | 8 | 12 | 0 | 12 | 10 | 2 | 0 |
| **Total** | 60 | 88 | 0 | **88** | **73** | **15** | **0** |

Union against successor-9: `omitted=2 unexplained=0`. The two omissions are `evidence/qualification-authorization.key` and `evidence/kilo-anonymous-qualification-authorization.json`, excluded by design. The CLI still reports `closed=false` because its own comparison treats excluded credentials as omissions; closure completeness here rests on the declared contracts in section 3, which Kilo should challenge if it disagrees.

## 5. Raw-artifact containment

| Measure | Count |
| --- | ---: |
| Tracked under `evidence/benchmark-runs/` | 29,170 |
| Modified | 0 |
| Staged | 0 |
| Untracked, not ignored | 0 |
| Untracked, ignored | 7,344 |
| Files on disk | 36,514 |
| Directories on disk | 20,438 |
| Distinct ignored parent directories | 4,080 |
| Sensitive-content hits | 0 |
| Tracked in `HEAD` | 29,170 |

Reconciliation: 29,170 tracked + 7,344 ignored = 36,514, exactly the on-disk file count. The earlier 4,265 untracked-directory figure and the current zero-untracked-file figure describe the same population before and after the ignore rule: `git status` collapsed those files into directory entries while they were untracked, and `--exclude-standard` now returns zero because they are ignored, with 4,080 distinct parent directories still matching. Remote exposure: `HEAD` `81ab51ee97b1` is on `origin`, so all 29,170 are already published to the private remote.

Proposed remediation, **not executed**: `git rm --cached -r --quiet evidence/benchmark-runs` to drop the index entries while leaving every local file in place, then commit the resulting deletion. This rewrites no history and rotates no credential. Removal from the index, history rewriting and credential rotation each require a separate operator decision.

## 6. Adversarial test results

61 new tests: orchestration 35, successor static analysis 14, disposition 12. All pass. Coverage includes evidence-root refusal (absent, relative, inside temp, traversal, post-join escape), cleanup ordering on success, failure and timeout, residue versus retained evidence, binding rejection of run, payload, source and evidence mismatch plus replay and expiry, timeout ceiling and independence, task-name collision, `-Force` refusal, and determinism. The successor script is parsed by the PowerShell language parser and asserted never to register with `-Force`, never to mint a key and never to write to the trust store.

## 7. Full regression results

`npm test` → 956 tests, 955 passed, 0 failed, 1 skipped. Accounting: 894 before, +35 orchestration, +14 successor, +12 disposition, +1 generated pin test for successor-9 = 956. No assertion was weakened; the five previously failing tests now pass because their inputs are deterministic, not because a check was relaxed.

Operational freshness is reported separately and remains **stale**: the shipped pricing artifact is 138,805 s old against an 86,400 s ceiling. That is a real operational finding, not a test failure.

## 8. Independent review

No independent reviewer was dispatched in this turn, and no acceptance verdict is claimed. The prior turn's reviewer findings were remediated and re-verified by test, but that is my own verification, not independent acceptance. Kilo retains that responsibility.

## 9. Freeze preservation evidence

Immutable manifest: 9,870 entries, 9,866 ok, 4 documented, 0 errors. `session-b` `7edd9f32…` (16) and `session-b-successor` `79c05863…` (22) byte-identical, not compared to the working tree. `acceptance-suite` `950afe1e…` 4/4. `session-b-successor2` `e333cb1b…`, `session-b-successor7` `5798783636f4…` and `session-b-successor8` `220fb909ea0b…` all `superseded` with bytes preserved. `session-b-successor9` `80fc719aa5e8…` (36) `proposed`, `PROPOSED_NOT_ACCEPTED`.

Transitions: successor-8 `proposed → superseded` because successor-9 supersedes it after the F-01 change to a pinned file; successor-9 `→ proposed`. No historical digest changed, no acceptance was granted retroactively, and working-tree coverage was not removed — successor-9 covers the same 36 paths.

## 10. Remaining blockers

1. Pricing evidence stale; refresh needs a provider catalog fetch, out of scope.
2. 29,170 raw artifacts tracked; index removal needs authorization.
3. Successor-9 not accepted.
4. Elevated attestation not executed; needs elevation and a scheduled task.
5. Live transport and both arms never run live.
6. No independent acceptance verdict yet.

## 11. Skills and tools used

Skills: `review`, `security-review`, `verify`, `simplify`. Tools: `file_read`, `batch_file_read`, `file_write`, `file_str_replace`, `bash`, `todo_write`.

## 12. Confidence

| Claim | Confidence |
| --- | ---: |
| F-03 remediated and tested | 0.94 |
| F-04 all 88 disposed | 0.90 |
| F-05 inventory exact | 0.97 |
| F-01 deterministic, gate intact | 0.93 |
| F-02 preservation | 0.97 |
| Dependency closure complete | 0.72 — flagged, rests on declared contracts |
| Benchmark acceptance | 0.99 that it is FAIL |
| Operational readiness | 0.10 — not claimed |

## 13. Operator approval package

Two separate decisions. Neither implies live inference, live transport, paid usage, credential creation, production activation or merge.

**A. Freeze acceptance.** Successor-9, `80fc719aa5e88e2a7c5ec71040b6276d51e29adf5ea833e1353225b669cf71f0`, 36 entries, currently `PROPOSED_NOT_ACCEPTED`.

**B. Elevated attestation.** Script `scripts/iso/ops-probe-run-v2.ps1`, SHA-256 `300f43fc9be49fb774fa2bab72eb1b396ced78fd93eb350dd8cc5eba115409d7`, with payload `836ffb562b74c2b911561312b1e63748549f0df2cb9014350f02decba437750f`.

Proposed invocation:

```
powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts\iso\ops-probe-run-v2.ps1 `
  -AnchorDir C:\ProgramData\Conductor\anchor `
  -EvidenceRoot C:\ProgramData\Conductor\attestation-evidence `
  -RequestPath <request.json> -TimeoutSeconds 240 -TaskExecutionLimitSeconds 180 -CeilingSeconds 300
```

Privilege and identity: elevated operator shell to register; the task itself runs as `NT AUTHORITY\LOCAL SERVICE` (`S-1-5-19`) at `RunLevel Limited`. Expected effects: one temporary task, one probe workspace under `%ProgramData%`, one evidence directory under the authorized root, both removed or retained as described; no trust-store write. Timeout: 240 s orchestrator, 180 s Windows-enforced, 300 s ceiling. Cleanup: stop, unregister, process-tree kill, workspace removal, evidence retained. Stop conditions: any unexpected write, delete, ownership or DACL outcome, or any residue after cleanup. Evidence destination: the authorized root only. Financial containment unchanged: $0.00, 5 calls per arm, 120 s per arm, 10 calls aggregate.

Intelligence is supplied by the model. Reliability is engineered into Conductor.
