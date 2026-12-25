# CHECKPOINT 0.2B — r38

**Date:** 2026-12-24
**Scope:** authorized sandbox cleanup, targeted-cleanup harness, one offline Windows Sandbox rehearsal
**Outcome:** **FAILED** — the rehearsal did not complete. Kilo blocked for 90 s with zero output and zero shim requests, so no broker entry, no continuation and no `proof.txt` were produced. No live inference, no provider contact, no production authorization consumed, zero residue.
**Final operational acceptance:** reserved for the operator.

---

## 1. Outcome summary

| Item | Result |
|---|---|
| Authorized cleanup of r37 residue | **PASS** — zero residue confirmed |
| Session identity recording | **PASS** — after fixing a PowerShell 5.1 defect |
| Targeted cleanup on success and failure | **PASS** — `finally` block, zero residue |
| Offline sandbox rehearsal | **FAILED** — `CORRELATION_NO_AUDIT` |
| Actual Kilo request forwarded | **NOT OBSERVED** — zero shim decisions |
| Authorized continuation forwarded | **NOT OBSERVED** |
| `proof.txt` content and SHA-256 | **ABSENT** |
| Provider contact | **ZERO** |
| Production authorization consumed | **ZERO** — 3 markers unchanged |
| Sandbox residue after cleanup | **ZERO** |

The rehearsal is **not** qualified. No live authorization may be prepared on the strength of this checkpoint.

---

## 2. Authorized cleanup of r37 residue

Operator authorized elevated termination of PIDs 15520, 3508, 21892, 14808, 6500 (log `r38-cleanup1.log`).

| PID | Name | Created | Identity | Action |
|---|---|---|---|---|
| 15520 | `WindowsSandboxRemoteSession.exe` | 05:09:40 | cmdline names run `9a0fc73a` | confirmed, force-stopped |
| 3508 | `WindowsSandboxServer.exe` | 05:09:45 | not establishable from own identity | **not terminated** |
| 21892 | `vmwp.exe` | 05:09:53 | parent `vmcompute.exe` | confirmed, force-stopped |
| 14808 | `vmmemWindowsSandbox` | 05:09:54 | parent `vmmemCmZygote` | confirmed, exited once `vmwp` died |
| 6500 | `WindowsSandboxRemoteSession.exe` | — | already absent | none |

Graceful closure attempted first (`CloseMainWindow` to 15520). Residue after: `remaining none`. Preserved throughout: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

---

## 3. Harness changes

`scripts/iso/qualification-e2e-r38.js` (new) adds the two requirements the operator set:

1. **Session identity recording.** The new session's processes are captured to `session-processes.json` outside the results directory, polled for up to 90 s.
2. **Targeted cleanup on both outcomes.** A `finally` block closes the session hosts gracefully, force-stops only confirmed survivors, re-queries residue, writes `cleanup.json`, and asserts zero residue as step `E7.1`.

It also asserts the actual Kilo request and the authorized continuation were both forwarded (`E5.3`, `E5.4`) by reading `shim-decisions.jsonl`.

Two harness defects were found and fixed during this round:

- **`ConvertTo-Json -AsArray` is not a Windows PowerShell 5.1 parameter.** Session capture returned `[]` on every attempt, so cleanup had no targets and reported zero residue while four processes were still alive. Replaced with `ConvertTo-Json -InputObject $r -Compress -Depth 3` over an `@()` array. Verified working: it now returns the process array.
- **The session record was written into the results directory before the supervisor ran.** The supervisor correctly refused with `RESULTS_DIR_NOT_EMPTY`. The record now lives outside the results directory; the supervisor's refusal is unchanged.

`session-processes.json` and `cleanup.json` are written outside the results directory when the results directory is unavailable.

---

## 4. Changed files (SHA-256)

| File | SHA-256 |
|---|---|
| `scripts/iso/qualification-e2e-r38.js` | `f1ad816fcd6807ca7d6d7d5371f5424af22f4decbbd8d0dc1a3252cae883cae7` |
| `sandbox/fixtures/live-entry-anonymous.ps1` | `eda71bd9db68d63f9281ee05d0720be3e1b1632dcbc432de4a58b945cfa6af08` |
| `sandbox/fixtures/shim-runid.js` | `e3a0efb375546cc65b747a76d87f79d1c0795767191af42c486efeee47ba78e3` |
| `sandbox/fixtures/http-shim-r25.js` | `cbc438fc23e6447965c41dcc861950e2777bac61a488c7d968872b4ee873868f` |
| `scripts/iso/file-broker.js` | `58b0ee13952ef2a56bb0c07d11db95cb91b0d34925062da942b3adaab6016fd5` |
| `test/qualification-envelope.test.js` | `dcd19c0dcb5c032d54410ee07877d95c9752b1494260e56a6e6bcb7d3bff151f` |
| `test/mechanical-limits.test.js` | `dc8c4b92897e6dedd6a42a8d8767b6644c53ce41bf0c67a0b41dc75e0aba171c` |
| `test/qualification-route-registry.test.js` | `0b2aa52685702966e84bdb64c118fd4d9d379c422f59ff48509d9734ce8d3c9d` |
| `docs/CHECKPOINT-0.2B-r37.md` | `e69ead2591b72c15a5d5a20d36554327aba40459361086ebf1af7d68c6e0d3a8` |

`live-entry-anonymous.ps1` now redirects Kilo's stdin from `NUL` and bounds its wait at 90 s, so a blocked Kilo is reported as `TIMEOUT` inside the supervisor's 120 s window instead of being cut off by it.

---

## 5. Test results

Suite s60, unchanged by this round: **585 tests / 584 pass / 0 fail / 1 skipped, exit 0** (`npm test`).

The r37 corrections were accepted by the operator and are not re-litigated here. No additional feature development was performed.

---

## 6. Rehearsal execution trace

Two attempts were made. Neither completed. No further attempt was made, per the operator's instruction.

### Attempt 1 — run `7b78c13c-e46a-4971-abc9-e3009cbc5eae`

| Step | Result |
|---|---|
| `E0.1` disposable authorization | PASS |
| `E1.1`/`E1.2` `.wsb` generated | PASS |
| `E2.1` sandbox launch | PASS |
| `E2.2` session processes recorded | FAIL — 0 recorded |
| `E3.1` supervisor | FAIL — `RESULTS_DIR_NOT_EMPTY` |
| `E5.2` no provider contact | PASS |
| `E6.1` production markers | PASS — 3 → 3 |
| `E7.1` residue after cleanup | PASS — 0 |

Cause: the harness wrote `session-processes.json` into the results directory before the supervisor ran. The supervisor's refusal is correct. Because it failed instantly, cleanup ran before the VM finished booting and recorded zero residue while four processes appeared moments later.

Residue from this run (14384, 11744, 22416, 14084, all tied to run `7b78c13c`) was cleaned under the operator's authorization (log `r38-cleanup2.log`): identities reconfirmed, graceful closure attempted, three force-stopped, `vmmemWindowsSandbox` exited once `vmwp` died. Residue: `remaining none`.

### Attempt 2 — run `8c754ce1-2e5a-4fd2-8474-7caec68d0b68`

| Step | Result |
|---|---|
| `E0.1` disposable authorization | PASS |
| `E1.1`/`E1.2` `.wsb` generated | PASS |
| `E2.1` sandbox launch | PASS |
| `E2.2` session processes recorded | FAIL — 0 recorded (`-AsArray` unsupported) |
| `E3.1` supervisor | FAIL — `CORRELATION_NO_AUDIT` |
| `E4.1` `proof.txt` exists | FAIL — absent |
| `E5.1` broker allows | FAIL — 0 of 0 entries |
| `E5.2` no provider contact | PASS |
| `E5.3` shim forwards | FAIL — 0 of 0 decisions |
| `E5.4` initial + continuation forwarded | FAIL |
| `E6.1` production markers | PASS — 3 → 3 |
| `E6.2` disposable consumption markers | PASS — 1 |
| `E7.1` residue after cleanup | PASS — 0 |

**Observed timeline (file mtimes, run `8c754ce1`):**

| Time | Event |
|---|---|
| 05:34:36 | shim listening on `127.0.0.1:18081` |
| 05:34:37 | `sandbox-ready.txt` written |
| 05:34:38 | `broker-ready.txt` written |
| 05:35:51.740 | entry log last written — `--- kilo run (single attempt, no retry) ---` |
| 05:35:51.804 / .820 | Kilo redirect files created, both 0 bytes |
| 05:37:12 | targeted cleanup ran |

The entry script reached the Kilo launch, `Start-Process` created both redirect files, and then the script blocked in `WaitForExit` for the full 110 s. Kilo produced no stdout, no stderr, and **no HTTP request**: `shim-decisions.jsonl` has zero entries and `broker/in` is empty. The supervisor's 120 s window expired at ~05:36:38, before Kilo's 110 s wait could return, so no completion marker was written and correlation found no audit.

**Hypothesis, not confirmed:** Kilo blocked waiting on inherited stdin in the sandbox logon context, which would explain zero output and zero requests. The harness now redirects stdin from `NUL` and bounds the wait at 90 s so the failure is reported as `TIMEOUT` inside the supervisor's window. This fix is **unverified** — it has not been exercised by a rehearsal.

Across both attempts: **zero provider contact**, **zero production authorization consumption**, **zero production marker changes**.

---

## 7. Cleanup results

| Session | PIDs | Outcome |
|---|---|---|
| r37 residue (`9a0fc73a`) | 15520, 21892, 14808 | stopped; 3508 not terminated (identity not establishable); 6500 absent |
| r38 attempt 1 (`7b78c13c`) | 14384, 11744, 22416, 14084 | stopped / exited |
| r38 attempt 2 (`8c754ce1`) | 3720, 3952, 26804, 5096 | stopped / exited |

Final residue query: **count=0**. Preserved throughout: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

---

## 8. Preservation verification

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

## 9. Blocker

Kilo does not issue a request inside the sandbox. Until that is diagnosed, no rehearsal can reach the broker, the transport gate or `proof.txt`.

**Required to continue:** operator authorization for one further rehearsal attempt to exercise the stdin/`NUL` and 90 s timeout fix. If Kilo still produces no request, the next diagnostic step is to capture Kilo's own log directory from inside the sandbox rather than inferring from the entry script's trace.

---

## 10. Standing constraints honoured

- No live inference, no paid inference, no provider contact.
- No production authorization consumed; the three historical markers are untouched.
- No configuration change, no repeated attempt beyond the two recorded here, no safeguard relaxation.
- Exact-payload validation, financial containment, the five-call cap, the 120-second deadline, primary-only dispatch and the no-paid-fallback rule are all unchanged.
- No production registry, eligibility, pricing or trust-anchor modification.
- Frozen manifest not regenerated.
- OpenCode and Ollama not restored; `harden-anchor-acl.ps1` not executed.
- No Windows feature enabled, no software installed, no VM created, no host networking change.
- Final operational acceptance reserved for the operator.

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
