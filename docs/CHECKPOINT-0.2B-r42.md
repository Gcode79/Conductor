# CHECKPOINT 0.2B — r42

**Date:** 2026-12-24
**Scope:** two authorized harness corrections, one startup canary, one offline qualification rehearsal
**Outcome:** **FAILED at the rehearsal.** The canary passed 16/16 and the rehearsal reached the shim for the first time — six requests, all correctly refused — but the primary request was refused `TASK_NOT_AUTHORIZED`, so no dispatch, no continuation and no `proof.txt`. No live inference, no provider contact, no production authorization consumed, zero residue.
**Final operational acceptance:** reserved for the operator.

---

## 1. Outcome summary

| Item | Result |
|---|---|
| Correction 1 — restore launch form without invalid NUL stdin redirect | **DONE** |
| Correction 2 — reliable exit-code capture validated against a known control | **DONE** |
| Canary and qualification launcher use consistent launch settings | **PASS** — asserted by test |
| Targeted regression tests | **PASS** — 32/32, five consecutive combined runs |
| Full suite | **PASS** — 600 tests, 599 pass, 0 fail, 1 skipped, exit 0 |
| Zero residue before execution | **PASS** — `residue_count=0` |
| Canary | **PASS** — 16/16, `VERDICT=CANARY_PASS` |
| Rehearsal | **FAILED** — `CORRELATION_NO_AUDIT` |
| Shim received requests | **YES** — 6 decisions recorded |
| Shim forwarded requests | **NO** — 0 of 6 |
| Primary request | **REFUSED** — `TASK_NOT_AUTHORIZED`, `messageCount: 2` |
| Authorized continuation | **NOT REACHED** |
| `proof.txt` | **ABSENT** |
| Provider contact | **ZERO** |
| Production authorization consumed | **ZERO** — 3 markers unchanged |
| Residue after cleanup | **ZERO** |

The rehearsal is **not** qualified. No live authorization may be prepared on the strength of this checkpoint.

---

## 2. Correction 1 — launch form restored

The invalid `-RedirectStandardInput 'NUL'` is gone from `sandbox/fixtures/live-entry-anonymous.ps1`. It was introduced in r39, never exercised by a rehearsal, and PowerShell rejected it outright in r41.

Both launchers now use `System.Diagnostics.Process` with `RedirectStandardInput = $false`, redirected stdout and stderr, a bounded `WaitForExit`, and a reliable `ExitCode`. `Start-Process -PassThru` was abandoned because it does not retain the handle: without `-Wait` the exit code is unavailable, which the r42 first canary proved empirically.

The shim's own `Start-Process` background launch is unchanged and correct; only the Kilo launch had to move.

---

## 3. Correction 2 — exit-code measurement validated

The canary now runs a control whose exit code is known by construction before it measures Kilo:

| Variant | Command | Purpose |
|---|---|---|
| A | `cmd.exe /c exit 7` | known exit-code control |
| B | `kilo --version` | the real executable |

The measurement is only reported as valid once the control proves it can report 7. In the passing canary: control `exit_code = 7`, Kilo `exit_code = 0`, `MEASUREMENT_VALID`.

---

## 4. Targeted regression tests

`test/qualification-wsb-mapping.test.js` (14 cases) and `test/mechanical-limits.test.js` (18 cases): **32/32**, stable across five consecutive combined runs.

New assertions this round:

| Case | Result |
|---|---|
| neither launcher passes a stdin redirection flag or references `NUL` | PASS |
| both launchers use the same process-launch form and report exit codes | PASS |

Two defects surfaced while validating, both fixed:

1. A stale canary header comment still described the removed NUL variant; the new test caught it.
2. The intermittent deadline failure was a genuine gap, not a flake: if the deadline expired between the `--once` check and `drain()`'s internal check, `drain()` returned 0 with no audit entry and no output, so the refusal was unobservable. `drain()` now records the `STOP`/`DEADLINE_EXCEEDED` entry itself and the duplicate audit in the `--once` path was removed, so exactly one is written.

---

## 5. Full suite

| Run | Command | Tests | Pass | Fail | Skip | Exit |
|---|---|---|---|---|---|---|
| s66 (previous green) | `npm test` | 594 | 593 | 0 | 1 | 0 |
| s67 | `npm test` | 600 | 599 | 0 | 1 | 0 |
| **s68** | **`npm test`** | **600** | **599** | **0** | **1** | **0** |

600 = 594 previous + 6 new launcher and mapping tests. No rebaselining.

---

## 6. Canary — PASS

`total=16 pass=16 fail=0`, `VERDICT=CANARY_PASS`, run `51972366-499d-4be5-82ed-63f1865c518d`.

| Step | Result |
|---|---|
| `C1.1`–`C1.5` preflight | PASS — mappings valid, results mapping resolves, launch authorized |
| `C2.1` sandbox launch | PASS — exit 0 |
| `C2.2` session processes recorded | PASS — 4 |
| `C3.1` stage 1 logon executed | PASS — 26,204 ms of 300,000 ms |
| `C3.2`–`C3.3` control | PASS — created, `exit_code = 7` |
| `C3.4`–`C3.7` Kilo | PASS — created, `exit_code = 0`, stdout 7 bytes, reported `7.11.3` |
| `C3.8` measurement | PASS — `MEASUREMENT_VALID` |
| `C4.1` residue | PASS — 0 |

---

## 7. Rehearsal — FAILED

`total=14 pass=9 fail=5`, `VERDICT=E2E_REHEARSAL_FAIL`, run `5825ab83-f81f-41dc-b45a-aee36d2d0469`.

| Step | Result |
|---|---|
| `E0.1` disposable authorization | PASS |
| `E1.1`/`E1.2` `.wsb` generated | PASS |
| `E2.1` sandbox launch | PASS — exit 0 |
| `E2.2` session processes recorded | PASS — 4 |
| `E3.1` supervisor | **FAIL** — `CORRELATION_NO_AUDIT` |
| `E4.1` `proof.txt` exists | **FAIL** — absent |
| `E5.1` broker allows | **FAIL** — 0 of 0 entries |
| `E5.2` no provider contact | PASS |
| `E5.3` shim forwards | **FAIL** — 0 of 6 decisions |
| `E5.4` initial + continuation forwarded | **FAIL** |
| `E6.1` production markers | PASS — 3 → 3 |
| `E6.2` disposable consumption markers | PASS — 1 |
| `E7.1` residue after cleanup | PASS — 0 |

### Shim decisions (verbatim)

```
{"id":"shim-6348-1798131215480-1","action":"refuse","code":"TASK_NOT_AUTHORIZED","model":"kilo/nvidia/nemotron-3.5-super-vl:free","messageCount":2,"at":"2026-12-24T16:53:35.480Z"}
{"id":"shim-6348-1798131218265-2","action":"refuse","code":"PURPOSE_NOT_AUTHORIZED","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"title","messageCount":1,"at":"2026-12-24T16:53:38.265Z"}
{"id":"shim-6348-1798131218372-3","action":"refuse","code":"PURPOSE_NOT_AUTHORIZED","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"summary","messageCount":1,"at":"2026-12-24T16:53:38.372Z"}
{"id":"shim-6348-1798131218390-4","action":"refuse","code":"PURPOSE_NOT_AUTHORIZED","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"subagent","messageCount":1,"at":"2026-12-24T16:53:38.390Z"}
{"id":"shim-6348-1798131218409-5","action":"refuse","code":"PURPOSE_NOT_AUTHORIZED","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"compaction","messageCount":1,"at":"2026-12-24T16:53:38.409Z"}
{"id":"shim-6348-1798131218441-6","action":"refuse","code":"TASK_NOT_AUTHORIZED","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"primary","messageCount":1,"at":"2026-12-24T16:53:38.441Z"}
```

### Launch arguments and process state

| Item | Value |
|---|---|
| Launch form | `System.Diagnostics.Process`, `RedirectStandardInput = $false` |
| Arguments | `run "Create proof.txt containing exactly OK with no newline."` |
| Kilo exit code | `1` |
| Kilo stdout | empty |
| Kilo stderr | `Error: Forbidden: {"ok":false,"code":"TASK_NOT_AUTHORIZED","detail":"request refused by the sandbox shim before forwarding","runId":"5825ab83-…"}` |
| `proof.txt` | absent |
| Shim alive after stop | `False` |
| Broker in/out | `0` / `0` |

### Timing

| Event | Time |
|---|---|
| `sandbox-ready.txt` | 06:53:07.765 |
| `broker-ready.txt` | 06:53:07.791 |
| First shim decision | 06:53:35.480 |
| Last shim decision | 06:53:38.441 |
| Entry log complete | 06:53:39.097 |

Sandbox readiness to first request: ~27.7 s. All six decisions fell inside 3 s.

### Verified cause

The primary request was refused by `authorizeIncoming` in `sandbox/fixtures/shim-runid.js`, which requires exactly one user message whose content equals `AUTHORIZED_TASK` (`Create proof.txt containing exactly OK with no newline.`). The refusal code `TASK_NOT_AUTHORIZED` with `messageCount: 2` establishes that Kilo's user message content did not match the authorized task text.

**What is not yet established:** the exact text Kilo sent. The shim records the message count but not the content, so the specific difference is unverified. Per the operator's instruction, this failure is **not** attributed to a cause beyond what the evidence shows.

The four auxiliary capabilities (`title`, `summary`, `subagent`, `compaction`) were refused `PURPOSE_NOT_AUTHORIZED` and the sixth dispatch was refused — all correct containment behaviour, unchanged from r36.

---

## 8. Changed files (SHA-256)

| File | SHA-256 |
|---|---|
| `sandbox/fixtures/live-entry-anonymous.ps1` | `f1a6d34b4ee44f3d0924d7b5025227d356565e36f137e737b4b79f4f58467a7f` |
| `sandbox/fixtures/canary-kilo-startup.ps1` | `8945fbf3bb8b3712fff872c6ef0508d63135b855689635ee100d81324820cc70` |
| `scripts/iso/qualification-canary-r39.js` | `3c7e27e085a76db41be63b9df29fe4da284cd6935edbc468592a183abd99906e` |
| `test/qualification-wsb-mapping.test.js` | `541883031db62ff17f365cf20a7cdb9bdb34a0f1b8131814f6110f7a33493ded` |
| `scripts/iso/file-broker.js` | `1081d67eb94b2a8b37a21068a4afec30d653b85a9fce89c3f18718fbd58d9448` |
| `scripts/iso/qualification-wsb.js` | `ddbf5465d130049fb4c29657dd7afc35c8d5287210f90674ede755591c25e121` |

No product code, gate, broker transport, registry, eligibility, pricing or trust-anchor file was modified in this round.

---

## 9. Cleanup and residue

Targeted cleanup ran in a `finally` block on failure; session identities were recorded (4 processes) and cleanup completed without force-stopping survivors.

Independent verification after execution: **`residue_count=0`**. Preserved throughout: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

---

## 10. Preservation verification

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

## 11. Blocker

The shim refuses Kilo's primary request because its user message text does not equal the authorized task text. Until that difference is captured and reconciled, no request can reach the broker, the transport gate or `proof.txt`.

**Required to continue:** operator authorization for one diagnostic addition and one rehearsal:

1. Record the primary request's user message content, truncated and sanitized, in `shim-decisions.jsonl`, so the exact difference is evidence rather than inference.
2. Re-run one rehearsal to capture it.

No product code, gate or safeguard change is proposed. The `TASK_NOT_AUTHORIZED` refusal itself is correct behaviour and must not be relaxed.

---

## 12. Standing constraints honoured

- No live inference, no paid inference, no provider contact.
- No production authorization consumed; the three historical markers are untouched.
- No speculative fix applied after the rehearsal failure; the run stopped and recorded evidence.
- Exact-payload validation, financial containment, the five-call cap, the 120-second deadline, primary-only dispatch and the no-paid-fallback rule are all unchanged.
- The 300-second window applied to sandbox readiness only.
- No production registry, eligibility, pricing or trust-anchor modification.
- Frozen manifest not regenerated.
- OpenCode and Ollama not restored; `harden-anchor-acl.ps1` not executed.
- No Windows feature enabled, no software installed, no VM created, no host networking change.
- Final operational acceptance reserved for the operator.

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
