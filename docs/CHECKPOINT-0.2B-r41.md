# CHECKPOINT 0.2B — r41

**Date:** 2026-12-24
**Scope:** harness-only corrections to the sandbox mapping, structured preflight validation, one startup canary, then one offline qualification rehearsal
**Outcome:** **FAILED at the canary.** Preflight passed and the sandbox executed the logon script for the first time, but variant A could not launch and the stdin hypothesis was **not supported**. The rehearsal was therefore not run. No live inference, no provider contact, no production authorization consumed, zero residue.
**Final operational acceptance:** reserved for the operator.

---

## 1. Outcome summary

| Item | Result |
|---|---|
| Correction 1 — `resultsDirFor(runId)` as authoritative canary results dir | **DONE** |
| Correction 2 — structured XML validation replacing the `C1.4` string assertion | **DONE** |
| Correction 3 — `validateArtifactPaths` permits an absent expected artifact | **DONE** |
| Preflight refuses a missing mapping without launching | **PASS** — negative test plus a live refusal in the first attempt |
| Targeted regression tests | **PASS** — 30/30 |
| Full suite | **PASS** — 594 tests, 593 pass, 0 fail, 1 skipped, exit 0 |
| Zero residue before execution | **PASS** — `residue_count=0` |
| Canary preflight | **PASS** — sandbox launch authorized |
| Stage 1 — sandbox startup and logon execution | **PASS** — executed after 29,688 ms of 300,000 ms |
| Stage 2 — Kilo startup and canary completion | **FAIL** — variant A could not launch; variant B ran |
| stdin hypothesis | **NOT SUPPORTED** — Kilo completes with inherited stdin |
| Stage 3 — controlled qualification execution | **NOT RUN** |
| Provider contact | **ZERO** |
| Production authorization consumed | **ZERO** — 3 markers unchanged |
| Residue after execution | **ZERO** |

The rehearsal is **not** qualified. No live authorization may be prepared on the strength of this checkpoint.

---

## 2. Corrections applied

### 2.1 Authoritative canary results directory

The r40 defect was that the canary created `sandbox\results\canary-<runId>` while the generated `.wsb` mapped `sandbox\results\run-<runId>`. The canary now derives its directory from the same function the generator uses:

```js
const resultsDir = wsbGen.resultsDirFor(runId);
```

A regression test asserts the canary directory equals `resultsDirFor(runId)` and is **not** the `canary-<runId>` form.

### 2.2 Structured XML validation

`scripts/iso/qualification-wsb.js` now exposes `parseWsb`, `validateMappings` and `validateArtifactPaths`, reading the configuration actually handed to Windows Sandbox rather than matching strings against it. Problem codes are specific: `NO_MAPPED_FOLDERS`, `NETWORKING_NOT_DISABLED`, `HOST_FOLDER_MISSING`, `SANDBOX_FOLDER_INVALID`, `READONLY_NOT_EXPLICIT`, `HOST_FOLDER_ABSENT`, `LOGON_COMMAND_MISSING`, `LOGON_SCRIPT_NOT_RESOLVABLE`, `LOGON_SCRIPT_UNMAPPED`, `LOGON_SCRIPT_ABSENT`, `LOGON_SCRIPT_MAPPING_WRITABLE`, `NO_WRITABLE_MAPPING`, `RESULTS_MAPPING_MISMATCH`, `RESULTS_DIR_ABSENT`, `ARTIFACT_OUTSIDE_RESULTS`.

The canary refuses to launch when any fail, recording `C1.5 preflight refused: no sandbox launched` and exiting `VERDICT=CANARY_PREFLIGHT_FAIL` before `Start-Process` is called.

### 2.3 Absent expected artifacts

`validateArtifactPaths` no longer requires a completion artifact to exist before the run. It now requires the mapped results directory to exist and each artifact path to stay inside it. This is the correction the operator authorized.

---

## 3. Targeted regression tests

`test/qualification-wsb-mapping.test.js` (12 cases) and `test/mechanical-limits.test.js` (18 cases): **30/30**.

New cases this round:

| Case | Result |
|---|---|
| an expected artifact may be absent before execution | PASS |
| an artifact path escaping the results directory is refused | PASS |
| an absent results directory is refused | PASS |
| both deadline refusal paths produce zero transport dispatches | PASS |

The deadline case drives both refusal paths — deadline already expired when the drain begins (`STOP`/`DEADLINE_EXCEEDED`), and deadline expiring during the drain (per-request `DEADLINE_EXCEEDED` response) — and asserts for each that zero `ALLOW` entries exist and that no output file reports `ok: true`. **Zero transport dispatches in both paths.**

---

## 4. Full suite

| Run | Command | Tests | Pass | Fail | Skip | Exit |
|---|---|---|---|---|---|---|
| s60 (previous green) | `npm test` | 585 | 584 | 0 | 1 | 0 |
| s64 | `npm test` | 594 | 585 | 8 | 1 | 1 |
| **s66** | **`npm test`** | **594** | **593** | **0** | **1** | **0** |

594 = 585 previous + 9 mapping tests. No rebaselining.

Two defects in this round's own code were found by s64 and fixed: `fs.existsSync` throws under `--permission` for out-of-scope paths (now `hostFolderExists` treats an unprobeable path as absent), and the deadline assertions accepted only one of the two legitimate refusal forms.

---

## 5. Canary execution

`total=16 pass=10 fail=6`, `VERDICT=CANARY_FAIL`.

| Step | Result |
|---|---|
| `C1.1` canary `.wsb` written | PASS — `conductor-live-qualification-55d093c7-0cc5-47ca-89e1-15cdb5a1a0be.wsb` |
| `C1.2` mappings valid | PASS — 4 folders, networking `Disable` |
| `C1.3` results mapping resolves | PASS — `sandbox\results\run-55d093c7-…` |
| `C1.4` fixtures read-only, results writable | PASS — per structured parse |
| `C1.5` preflight | PASS — sandbox launch authorized |
| `C2.1` sandbox launch | PASS — exit 0 |
| `C2.2` session processes recorded | PASS — 4 |
| `C3.1` stage 1 logon executed | **PASS** — 29,688 ms of 300,000 ms |
| `C3.2`–`C3.5` variant A | **FAIL** — could not launch |
| `C3.6` variant B process created | PASS — pid 6596 |
| `C3.7` variant B exit code | **FAIL** — empty |
| `C3.8` stdin hypothesis | **FAIL** — `INCONCLUSIVE` |
| `C4.1` residue after cleanup | PASS — 0 |

### Observed canary log

```
canary start 2026-12-24T06:42:29.4160029-10:00
user = 51A3828B-5F25-4\WDAGUtilityAccount
kilo present = True
kilo sha256 = 4D30322FCF2146376233578208DCCFB4ECFECCDF986D4AAA5526CAFA9C07E906
V-a-nul-stdin launch_failed = This command cannot be run because either the parameter
  "RedirectStandardInput 'C:\Windows\system32\NUL'" has a value that is not valid or
  cannot be used with this command.
V-b-inherited-stdin created = True pid = 6596 stdin_redirected = False
V-b-inherited-stdin bounded_termination = False elapsed_ms = 4360
V-b-inherited-stdin exit_code =
V-b-inherited-stdin stdout_bytes = 7 stderr_bytes = 0
V-b-inherited-stdin stdout = 7.11.3
CANARY_COMPLETE
```

### Findings

**1. The stdin hypothesis is NOT SUPPORTED.** Variant B — `Start-Process` with inherited stdin, the r38 behaviour — created Kilo, completed in 4,360 ms and printed `7.11.3`. Kilo does not block on inherited stdin in the sandbox logon context. The r38 stall therefore had some other cause, which remains unidentified.

**2. The `-RedirectStandardInput NUL` launcher is invalid.** Variant A failed to launch with an explicit PowerShell error: `NUL` is not an acceptable redirect target. This is the change introduced in r39 and carried into `sandbox/fixtures/live-entry-anonymous.ps1`. It has never been exercised by a rehearsal, and it would fail at launch if it were. **This is a defect in the harness, not a product defect**, and it must be reverted before any rehearsal.

**3. Variant B's exit code was not captured.** `Start-Process -PassThru` does not reliably populate `ExitCode` without a subsequent `WaitForExit()` refresh, so `C3.7` recorded an empty value. This is a measurement defect in the canary, not a Kilo failure: `bounded_termination = False` with `elapsed_ms = 4360` shows the process exited on its own well inside the 20 s bound.

---

## 6. Step 3 — rehearsal

**Not run.** The operator's instruction was to stop on failure and record the evidence. No rehearsal was launched, so there is no request progression, no tool invocation, no continuation correlation, no `proof.txt` and no SHA-256 to report.

---

## 7. Changed files (SHA-256)

| File | SHA-256 |
|---|---|
| `scripts/iso/qualification-wsb.js` | `ddbf5465d130049fb4c29657dd7afc35c8d5287210f90674ede755591c25e121` |
| `test/qualification-wsb-mapping.test.js` | `905bcc1cc2e65e0048487f688cb0e830e482f0c7b830e47185ccb2a399140797` |
| `test/mechanical-limits.test.js` | `fef720eb12d2c35cb1d1aa6ac2ca349ba2352946d96f6a5708e78528e349ed2a` |
| `scripts/iso/qualification-canary-r39.js` | `18c49520b730ba67eeebffbd6d25df20c3722e342591e9f23860dce28c08c3bc` |
| `sandbox/fixtures/live-entry-anonymous.ps1` | `eda71bd9db68d63f9281ee05d0720be3e1b1632dcbc432de4a58b945cfa6af08` — **carries the invalid `NUL` redirect, unchanged this round** |

No product code, gate, broker, transport, shim, registry, eligibility, pricing or trust-anchor file was modified in this round.

---

## 8. Cleanup and residue

Startup and logon diagnostics were captured before cleanup (`startup-diagnostics.json`). Targeted cleanup ran in a `finally` block; session identities were recorded (4 processes) and cleanup completed without force-stopping survivors.

Independent verification after execution: **`residue_count=0`**. Preserved throughout: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

---

## 9. Preservation verification

| Artifact | Observed |
|---|---|
| `evidence/qualification-consumption/` | 3 markers, unchanged |
| `evidence/qualification-authorization.key` | 32 bytes |
| `evidence/conductor-route-registry.json` | `57a90d34…` unchanged |
| `src/harness/route-eligibility.js` | `0bcbc9ad…` unchanged |
| `evidence/kilo-anonymous-pricing.json` | `7243211c…` unchanged |
| `evidence/kilo-anonymous-catalog-…123036809Z.json` | `923a36f4…` unchanged |
| `docs/CHECKPOINT-0.2B-r36.md` | `19d8bfda…` unchanged |
| Frozen manifest | 9867 OK / 3 pre-existing FAILED, not regenerated |

---

## 10. Blocker

The rehearsal cannot proceed while `sandbox/fixtures/live-entry-anonymous.ps1` carries the invalid `-RedirectStandardInput 'NUL'` launcher, which fails at launch. The stdin hypothesis is disproved, so that launcher has no remaining justification.

**Required to continue:** operator authorization for two harness-only corrections, plus one canary re-run and, on success, one rehearsal:

1. Revert the Kilo launch in `live-entry-anonymous.ps1` to `Start-Process` without stdin redirection — the form variant B proved works.
2. Capture variant exit codes reliably, by refreshing `ExitCode` after `WaitForExit()` in the canary.

No product code, gate or safeguard change is proposed.

---

## 11. Standing constraints honoured

- No live inference, no paid inference, no provider contact.
- No production authorization consumed; the three historical markers are untouched.
- No speculative fix applied after the canary failure; the run stopped and recorded evidence.
- Exact-payload validation, financial containment, the five-call cap, the 120-second deadline, primary-only dispatch and the no-paid-fallback rule are all unchanged.
- The 300-second window applied to sandbox readiness only.
- No production registry, eligibility, pricing or trust-anchor modification.
- Frozen manifest not regenerated.
- OpenCode and Ollama not restored; `harden-anchor-acl.ps1` not executed.
- No Windows feature enabled, no software installed, no VM created, no host networking change.
- Final operational acceptance reserved for the operator.

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
