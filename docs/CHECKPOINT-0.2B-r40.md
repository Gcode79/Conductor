# CHECKPOINT 0.2B — r40

**Date:** 2026-12-24
**Scope:** startup canary with a 300-second readiness window, then one controlled offline qualification session
**Outcome:** **FAILED at the canary.** The canary script never executed because the sandbox's writable results mapping pointed at a directory that does not exist. The rehearsal was therefore not run, per the operator's instruction to stop on canary failure. No live inference, no provider contact, no production authorization consumed, zero residue.
**Final operational acceptance:** reserved for the operator.

---

## 1. Outcome summary

| Item | Result |
|---|---|
| Zero residue before launch | **PASS** — `residue_count=0` |
| Mapped host folders verified before launch | **PASS** — 4 of 4 present with required files |
| Canary `.wsb` generated, networking Disable | **PASS** |
| Sandbox launch | **PASS** — exit 0 |
| Session identities recorded | **PASS** — 2 processes |
| Stage 1 — sandbox startup and logon execution | **FAIL** — not executed within 301,039 ms |
| Stage 2 — Kilo startup and canary completion | **NOT OBSERVED** |
| Stage 3 — controlled qualification execution | **NOT RUN** |
| stdin hypothesis | **INCONCLUSIVE** — no evidence either way |
| Provider contact | **ZERO** |
| Production authorization consumed | **ZERO** — 3 markers unchanged |
| Residue after cleanup | **ZERO** |

The rehearsal is **not** qualified. No live authorization may be prepared on the strength of this checkpoint.

---

## 2. Pre-launch verification

`residue_count=0` for `WindowsSandbox` / `vmwp` / `vmmemWindowsSandbox`. Preserved: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

Mapped host folders, asserted as step `C1.3` before launch:

| Sandbox path | Host folder | Required file | Present |
|---|---|---|---|
| `C:\Conductor\fixtures` | `sandbox\fixtures` | `canary-kilo-startup.ps1` | yes — 3,793 bytes |
| `C:\Conductor\results` | `sandbox\results\run-<runId>` | — | **no — see §4** |
| `C:\Conductor\node` | `C:\Program Files\nodejs` | `node.exe` | yes |
| `C:\Conductor\kilo` | `kilocode.kilo-code-7.11.3-win32-x64` | `bin\kilo.exe` | yes |

`C1.3` passed because it checked the host folders the canary *intended* to map, not the folder the generated `.wsb` actually names. That gap is the defect in §4.

---

## 3. Stage separation

The 300-second window applied only to sandbox readiness. The qualification deadline and inference budget were untouched at 120 seconds.

| Stage | Measure | Result |
|---|---|---|
| 1 — sandbox startup and logon execution | elapsed until `canary-done.txt` | **not executed after 301,039 ms of 300,000 ms** |
| 2 — Kilo startup and canary completion | variants A and B | not observed |
| 3 — controlled qualification execution | rehearsal | not run |

---

## 4. Root cause

**The generated `.wsb` maps a results directory that does not exist.**

`scripts/iso/qualification-wsb.js` derives the writable results mapping from `resultsDirFor(runId)`, which is always `sandbox\results\run-<runId>`. The canary runner created its results directory as `sandbox\results\canary-<runId>` instead. The generated configuration therefore names:

```
HostFolder  ...\sandbox\results\run-8e5eb59f-6916-460f-92d3-8f4a57d3082d
```

while the canary wrote to:

```
...\sandbox\results\canary-8e5eb59f-6916-460f-92d3-8f4a57d3082d
```

Verified directly: the mapped `run-…` directory does not exist (`No such file or directory`), while the `canary-…` directory does. With the writable mapping unresolvable, the logon command never produced any output: `resultsListing` is empty, `canaryDone` is false and `canaryLogBytes` is 0.

This also explains the r39 canary failure. The 180 s window was a plausible but wrong explanation; the mapping defect was present in both rounds and is sufficient on its own. The extended 300 s window changed nothing, which is consistent with a mapping fault rather than a timing fault.

**Not a product defect.** No gate, broker, transport, shim, registry, eligibility, pricing or trust-anchor file is implicated.

### Secondary harness defect

Step `C1.4` failed on its own assertion, not on the configuration. The check searched for the escaped literal `C:\\Conductor\\fixtures` in the `.wsb` text, but the file contains a single backslash (`C:\Conductor\fixtures`). The configuration is correct — `<ReadOnly>true</ReadOnly>` on fixtures and `<ReadOnly>false</ReadOnly>` on results are both present in the captured `wsbText`. The assertion string is wrong and must be corrected before it can be trusted.

---

## 5. Canary result

| Step | Result |
|---|---|
| `C1.1` canary `.wsb` written | PASS |
| `C1.2` logon targets canary, networking Disable | PASS |
| `C1.3` mapped folders verified | PASS — 4 |
| `C1.4` fixtures read-only, results writable | FAIL — assertion defect, configuration correct |
| `C2.1` sandbox launch | PASS — exit 0 |
| `C2.2` session processes recorded | PASS — 2 |
| `C3.1` stage 1 logon executed | FAIL — 301,039 ms of 300,000 ms |
| `C3.2`–`C3.5` variant A | FAIL — not observed |
| `C3.6`–`C3.7` variant B | FAIL — not observed |
| `C3.8` stdin hypothesis | FAIL — `INCONCLUSIVE` |
| `C4.1` residue after cleanup | PASS — 0 |

`total=15 pass=6 fail=9`, `VERDICT=CANARY_FAIL`.

Session identities: 25888 `WindowsSandboxRemoteSession` (created 06:09:00, cmdline names run `8e5eb59f`), plus `WindowsSandboxServer`. Both had exited by cleanup time.

---

## 6. Step 3 — rehearsal

**Not run.** The operator's instruction was to stop with precise failure evidence if the canary failed, and not to initiate another attempt or speculative correction. No rehearsal was launched, so there is no request progression, no tool invocation, no continuation correlation, no `proof.txt` and no SHA-256 to report.

---

## 7. Changed files (SHA-256)

| File | SHA-256 |
|---|---|
| `scripts/iso/qualification-canary-r39.js` | `ec25bf472752962365d29b530a93b3017269dfe02b26b1a2d6d09f736268fb24` |
| `sandbox/fixtures/canary-kilo-startup.ps1` | `66beb6da3568044110bcaf799730c6d6afa6cbb492919aa96d35c2b2533405eb` |
| `scripts/iso/qualification-wsb.js` | `48a5f7d49fc8f7c9255e302e43dc1538055f5dad69f49c6717ab434b3c63400b` |
| `docs/CHECKPOINT-0.2B-r39.md` | `24d8f24920aa187535afec356c6d6ac91d12bef01aa53dd21a92b9e5508d9f3b` |

No product code, gate, registry, eligibility, pricing or trust-anchor file was modified in this round.

---

## 8. Cleanup and residue

Startup and logon diagnostics were captured before cleanup, as required: `startup-diagnostics.json` records the results listing, the full `.wsb` text, the live session processes, marker presence and log size.

Targeted cleanup then ran in a `finally` block. Independent verification after execution: **`residue_count=0`**. Preserved throughout: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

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
| `docs/CHECKPOINT-0.2B-r37.md` | `e69ead25…` unchanged |
| `docs/CHECKPOINT-0.2B-r38.md` | `cc210654…` unchanged |
| Frozen manifest | 9867 OK / 3 pre-existing FAILED, not regenerated |

---

## 10. Blocker

The canary cannot execute while its writable results mapping names a directory that does not exist. Until that is corrected, neither the canary nor the rehearsal can observe anything, and the stdin hypothesis remains unverified.

**Required to continue:** operator authorization for one further canary attempt after two corrections, both confined to the canary harness:

1. The canary must use `wsbGen.resultsDirFor(runId)` — `sandbox\results\run-<runId>` — as its results directory, so the generated `.wsb` maps a directory that exists.
2. The `C1.4` assertion must match the single-backslash form actually written to the `.wsb`.

No product code, gate or safeguard change is proposed.

---

## 11. Standing constraints honoured

- No live inference, no paid inference, no provider contact.
- No production authorization consumed; the three historical markers are untouched.
- No configuration change, no second attempt, no speculative correction.
- Exact-payload validation, financial containment, the five-call cap, the 120-second deadline, primary-only dispatch and the no-paid-fallback rule are all unchanged.
- The 300-second window applied to sandbox readiness only.
- No production registry, eligibility, pricing or trust-anchor modification.
- Frozen manifest not regenerated.
- OpenCode and Ollama not restored; `harden-anchor-acl.ps1` not executed.
- No Windows feature enabled, no software installed, no VM created, no host networking change.
- Final operational acceptance reserved for the operator.

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
