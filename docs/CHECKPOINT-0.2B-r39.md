# CHECKPOINT 0.2B — r39

**Date:** 2026-12-24
**Scope:** Kilo startup canary in the real sandbox logon context, one controlled offline qualification session
**Outcome:** **FAILED at the canary.** The canary never executed: no `canary-result.txt`, no `canary-done.txt`. The rehearsal was therefore not run, per the operator's instruction to stop on canary failure. No live inference, no provider contact, no production authorization consumed, zero residue.
**Final operational acceptance:** reserved for the operator.

---

## 1. Outcome summary

| Item | Result |
|---|---|
| Zero residue before launch | **PASS** — `residue_count=0` |
| Canary `.wsb` generated, networking Disable | **PASS** |
| Sandbox launch | **PASS** — exit 0 |
| Session identities recorded | **PASS** — 2 processes |
| Canary completion marker | **FAIL** — absent |
| Variant A (stdin redirected) | **NOT OBSERVED** |
| Variant B (inherited stdin) | **NOT OBSERVED** |
| stdin hypothesis | **INCONCLUSIVE** — no evidence either way |
| Offline rehearsal | **NOT RUN** — stopped on canary failure |
| Provider contact | **ZERO** |
| Production authorization consumed | **ZERO** — 3 markers unchanged |
| Residue after cleanup | **ZERO** |

The rehearsal is **not** qualified. No live authorization may be prepared on the strength of this checkpoint.

---

## 2. Step 1 — zero residue before launch

`residue_count=0` for `WindowsSandbox` / `vmwp` / `vmmemWindowsSandbox`. Preserved: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

---

## 3. Step 2 — startup canary

`scripts/iso/qualification-canary-r39.js` (new) and `sandbox/fixtures/canary-kilo-startup.ps1` (new).

The canary is non-inference: Kilo is asked only for `--version`. It runs through the same `.wsb` mapping and `LogonCommand` mechanism as the rehearsal, and exercises the launch mechanism twice so the stdin hypothesis is judged from observed behaviour rather than from the fact that the launcher changed:

| Variant | Launch |
|---|---|
| A | `Start-Process` with `-RedirectStandardInput NUL` (the r38 fix) |
| B | `Start-Process` without stdin redirection (the r38 behaviour) |

For each variant it records process creation, whether stdin was redirected, stdout and stderr bytes, exit code, and whether the bounded 20 s wait terminated the process. The hypothesis is reported `SUPPORTED` only if A completes and B blocks, `NOT_SUPPORTED` if both complete, `INCONCLUSIVE` otherwise.

`scripts/iso/qualification-wsb.js` gained an optional `entryScript` parameter defaulting to `live-entry-anonymous.ps1`, so the canary reuses the same mapping without changing rehearsal behaviour. `test/qualification-config.test.js` remains 19/19.

### Canary result

| Step | Result |
|---|---|
| `C1.1` canary `.wsb` written | PASS |
| `C1.2` logon targets canary, networking Disable | PASS |
| `C2.1` sandbox launch | PASS — exit 0 |
| `C2.2` session processes recorded | PASS — 2 |
| `C3.1` completion marker | FAIL — absent |
| `C3.2`–`C3.5` variant A | FAIL — not observed |
| `C3.6`–`C3.7` variant B | FAIL — not observed |
| `C3.8` stdin hypothesis | FAIL — `INCONCLUSIVE` |
| `C4.1` residue after cleanup | PASS — 0 |

`total=13 pass=5 fail=8`, `VERDICT=CANARY_FAIL`.

**The canary script never ran.** The results directory contains only `cleanup.json`: no `canary-result.txt` (written on the script's first line) and no `canary-done.txt`. The logon command had not executed by the time the canary window closed.

### Timing evidence

| Measurement | Value |
|---|---|
| Canary session created (`WindowsSandboxRemoteSession` 27164) | 05:55:01 |
| Canary `WindowsSandboxServer` 10232 created | 05:55:05 |
| Canary wait window | 180 s, ending ~05:58:01 |
| Targeted cleanup ran | 05:58:41 |
| Observed boot time, run `8c754ce1` (launch 05:31:32 → `sandbox-ready.txt` 05:34:37) | **185 s** |

**Hypothesis, not confirmed:** the canary's 180 s window is shorter than the ~185 s sandbox boot time measured in run `8c754ce1`, so the window closed roughly 5 s before the logon command could execute. This is consistent with the absence of every canary artifact, but it is not proof: without a further attempt the alternative — that the logon command failed outright — cannot be excluded. The stdin hypothesis itself remains **unverified**; no variant produced any observation.

---

## 4. Step 4 — rehearsal

**Not run.** The operator's instruction was to stop with precise failure evidence if the canary failed, and not to initiate another attempt or speculative correction. No rehearsal was launched, so there is no request progression, no tool invocation, no continuation correlation, no `proof.txt` and no SHA-256 to report.

---

## 5. Changed files (SHA-256)

| File | SHA-256 |
|---|---|
| `scripts/iso/qualification-canary-r39.js` | `9047c866c326d3da0c3fb812faff50ee7c4527e2ce9538b876f5b04e33f0b281` |
| `sandbox/fixtures/canary-kilo-startup.ps1` | `66beb6da3568044110bcaf799730c6d6afa6cbb492919aa96d35c2b2533405eb` |
| `scripts/iso/qualification-wsb.js` | `48a5f7d49fc8f7c9255e302e43dc1538055f5dad69f49c6717ab434b3c63400b` |

No product code, gate, registry, eligibility, pricing or trust-anchor file was modified in this round.

---

## 6. Cleanup and residue

Targeted cleanup ran in a `finally` block on failure. Session identities were recorded (27164 `WindowsSandboxRemoteSession`, 10232 `WindowsSandboxServer`); by cleanup time both had exited, so no force-stop was required.

Independent verification after execution: **`residue_count=0`**. Preserved throughout: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

---

## 7. Preservation verification

| Artifact | Observed |
|---|---|
| `evidence/qualification-consumption/` | 3 markers, unchanged |
| `evidence/qualification-authorization.key` | 32 bytes |
| `evidence/conductor-route-registry.json` | `57a90d34…` unchanged |
| `src/harness/route-eligibility.js` | `0bcbc9ad…` unchanged |
| `evidence/kilo-anonymous-pricing.json` | `7243211c…` unchanged |
| `evidence/kilo-anonymous-catalog-…123036809Z.json` | `923a36f4…` unchanged |
| `docs/CHECKPOINT-0.2B-r36.md` | `19d8bfda…` unchanged |
| `docs/CHECKPOINT-0.2B-r37.md` | `e69ead25…` unchanged |
| `docs/CHECKPOINT-0.2B-r38.md` | `cc210654…` unchanged |
| Frozen manifest | 9867 OK / 3 pre-existing FAILED, not regenerated |

---

## 8. Blocker

The canary window is shorter than the measured sandbox boot time, so the canary cannot observe the logon context. Until the canary actually executes, the stdin hypothesis and the rehearsal both remain unverified.

**Required to continue:** operator authorization for one further canary attempt with a window that exceeds the measured boot time — 300 s, matching the supervisor's readiness timeout, instead of 180 s. If the canary then executes and still shows no Kilo process, the next diagnostic step is to capture Kilo's own log directory from inside the sandbox rather than inferring from the entry script's trace.

---

## 9. Standing constraints honoured

- No live inference, no paid inference, no provider contact.
- No production authorization consumed; the three historical markers are untouched.
- No configuration change, no second attempt, no speculative correction.
- Exact-payload validation, financial containment, the five-call cap, the 120-second deadline, primary-only dispatch and the no-paid-fallback rule are all unchanged.
- No production registry, eligibility, pricing or trust-anchor modification.
- Frozen manifest not regenerated.
- OpenCode and Ollama not restored; `harden-anchor-acl.ps1` not executed.
- No Windows feature enabled, no software installed, no VM created, no host networking change.
- Final operational acceptance reserved for the operator.

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
