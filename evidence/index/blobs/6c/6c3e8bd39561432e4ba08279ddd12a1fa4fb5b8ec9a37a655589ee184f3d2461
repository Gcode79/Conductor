# Final Independent Review Disposition (Conductor Beta 0.2A)

**Reviewer:** independent code-reviewer subagent, read-only, inspected the actual final sources and tests.
**Verdict received:** CONDITIONAL PASS — findings A–D genuinely corrected with regression tests; no
CRITICAL/HIGH defect in the offline core; Finding E partially corrected (packaging).

## Disposition of every finding

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| A | Critical | Stale candidate acceptance | **CORRECTED** (verified by reviewer). Identity (runId, intent, candidate, policy, budgets) bound at `run_created` and enforced before dispatch; tests A1–A5. |
| B | High | Terminal-state reversal | **CORRECTED** (verified). Full event registry + transition matrix; B1–B7. |
| C | Defect | Benchmark aggregation counted scenarios | **CORRECTED** (verified). 33 vs 37 actual calls (10.81%); anti-substitution regression test. |
| D | Incomplete | Adaptive orchestration omitted roles / evidence | **CORRECTED** (verified). Five-workflow matrix: accepted + invalid-evidence rejected + unauthorized blocked; design has Scout+Architect, security has Security. |
| E | Packaging | Mandatory artifacts verifiable | **CORRECTED after review** (was PARTIALLY). |
| NEW-1 | HIGH | `package-evidence.ps1` non-executable (`-Filter` array); stale archive | **FIXED** — filter split; mandatory list reconciled; archive regenerated from the final candidate and verified by reopening. |
| NEW-2 | MEDIUM | Replay could dispatch after a recorded terminal outcome | **FIXED** — recorded outcome returns before any dispatch; regression test asserts 0 adapter invocations. |
| NEW-3 | MEDIUM | Run completion did not lock the state machine | **FIXED** — step/marker events refused after `run_finished`; `run_finished` requires an outcome string. |
| NEW-4 | MEDIUM | Identity skipped for ledgers without `run_created`; runId not bound | **FIXED** — orphan ledgers refused; `runId` recorded and compared; copied-ledger test. |
| NEW-5 | MEDIUM | Evidence validator trusted the claim's declared type | **FIXED** — artifact `claimType` must match the claim; negative test. |
| NEW-6 | MEDIUM | Crash recovery not wired into the runtime | **FIXED** — `recover()` runs on resume (dependency-checked); crash-resume test. |
| NEW-7 | MEDIUM | Role resource limits never enforced | **FIXED** — budgets clamped against the Conductor contract limits. |
| NEW-8 | LOW | Documentation drift (counts, phantom state) | **FIXED** — counts regenerated from the final run; state list corrected. |
| NEW-9 | LOW | Mock generic artifacts ignored the request candidate | **FIXED** — artifacts bind to `req.inputs.candidateHash`; stale evidence now via an explicit `stale_candidate` scenario; legitimate non-A run tested. |
| NEW-10 | LOW | Evidence identity check opt-in | **FIXED** — mandatory; omitted list rejects all artifacts. |
| NEW-11 | LOW | Manifest written before BINDING.json; packaging tool excluded from fingerprint | **FIXED** — manifest rewritten after BINDING; `*.ps1` included in the source manifest. |
| NEW-12 | LOW | Test-claim mismatches | **FIXED** — workflow denial asserts the ledger record; reversal matrix includes `step_budget_exceeded`. |

## Residual documented limitations (unchanged, accurate)

- No live OpenCode/KiloCode adapter integration (out of Beta 0.2A scope).
- Power-loss durability not demonstrated (fsync unavailable under the Node permission model; rename atomicity + crash-window promotion + head checkpoint are what is demonstrated).
- Unkeyed hash chain: detects edits/truncation, not a deliberate adversary with write access.
- Single-writer ledger (no cross-process locking).
- Reviewer independence during replay is identity-based in-process, not a cryptographic trust boundary; producer identity is not rehydrated from markers (replays do not re-dispatch after a recorded outcome).
- All benchmark results are synthetic simulations: no real-agent, token-saving or commercial claim.

## Acceptance statement

Independent acceptance of this corrected candidate remains with the owner (ChatGPT/Joshua)
after inspection of the regenerated archive. This document records reviewer findings and their
disposition; it does not declare acceptance.

## Round 4 review (contract closure) - reviewed fingerprint fdc6e6182e62075427a7702674c9aab64b507366efc5485c3b76163ae64476a2

**Verdict from the independent reviewer: PASS** (fingerprint independently recomputed and matched; F/G/H/I corrected in actual source and tests; no CRITICAL/HIGH).

| NEW finding | Severity | Disposition |
|---|---|---|
| NEW-1 only the first matched capability's contract is enforced | MEDIUM (HIGH with a live adapter) | **TRACKED LIMITATION** - documented in `docs/CONTRACT-RECONCILIATION.md`; must be resolved before live adapters. No source change made, so the reviewed fingerprint remains valid. |
| NEW-2 classification-required roles not planned | LOW | TRACKED (documented) |
| NEW-3 declared role limits partially informational | LOW | TRACKED (documented as INFORMATIONAL) |
| NEW-4 run_created payload not validated | LOW | TRACKED - runtime fails closed on adoption (runId mismatch) |
| NEW-5 dependsOn references unvalidated | LOW | TRACKED |
| NEW-6 archive verification does not reject extra files | LOW | TRACKED |
| NEW-7 trace fail-count regex optional | LOW | TRACKED - test-summary.json independently requires fail == 0 |
| NEW-8 G test fallback weakens binding assertion | Test nit | TRACKED (fallback never fires for the 6 descriptors) |

No source corrections resulted from this review; the candidate fingerprint is unchanged and the PASS verdict applies to it. Independent acceptance remains the owner's.

## Round 5 review (cumulative budgets) - reviewed fingerprints 6cc29635... then 9ed57088db89e826464e09a90c32d2afadba96f5abfcb7b0079d0e6c519e2867

- **6cc29635...**: CONDITIONAL PASS - owner-reproduced budget defect genuinely corrected (R1-R10), no CRITICAL/HIGH. Conditions: regenerate the archive from this candidate; fix or document NEW-2 (deadline under-count on a crashed dispatch).
- **Corrections after that review**: NEW-2 (dangling start fails closed; R8), NEW-3 (`step_rejected` records consumption), NEW-4 (invalid consumption fails closed; R9), NEW-5 (per-step latest duration, no double count; R10).
- **9ed57088...**: [ECC DELTA REVIEW] **PASS** for the delta - all four corrected with sensitive tests; calls/steps accounting untouched. Executed suite at this fingerprint: 182 tests, 0 failures.
- **Tracked limitation (LOW, documented)**: with latest-wins per-step duration, a step interrupted in one session and completed in another loses the earlier segment when resumed again (deadline over-credited by that segment in a three-session interleaving). Not corrected in Beta 0.2A to avoid an additional change cycle; must be closed before live adapters. NEW-3's ledger field is covered indirectly (H1 reads the rejection path) but has no dedicated assertion.
- Independent acceptance remains the owner's; nothing here declares it.

## Round 6 review (async transport contract) - reviewed fingerprint 6b9ac519f40a76693ad680766524d22cdcb9ed8d327664713efe3dc6dfe20534

**Verdict: CONDITIONAL PASS** - the async contract is genuinely corrected in source and tests (runtime awaits adapter; adapter awaits transport; fact-derived evidence; fail-closed accounting; cumulative budgets with pre-fix RED evidence; fingerprint independently recomputed). No CRITICAL findings.

| New finding | Severity | Disposition |
|---|---|---|
| NEW-A A/B dispatch ignored the trial workspace | HIGH (live path) | **FIXED** - transport.run now receives the trial workspace in all branches |
| NEW-B task text interpolated into a shell command | HIGH (live path) | **FIXED** - task written to PROMPT.md; a fixed short message is passed instead |
| NEW-C zero-cost provenance wiring | MEDIUM | **FIXED** - provenance normalized to the required shape |
| NEW-D trial deadline not wired | MEDIUM | **FIXED** - deadlineAt computed once per trial and passed through; transport uses it for watchdog and mid-stream checks |
| NEW-E missing async error plumbing | MEDIUM | **FIXED** - child on('error') resolves a failed result instead of crashing |
| NEW-F cross-session duration undercount | MEDIUM | **FIXED conservatively** - multiple terminal events for one step fail closed (R10 updated) |
| NEW-G calls dimension differs per layer | LOW | TRACKED (documented: dispatch vs model request vs tool call) |
| NEW-H direct runs can accept with zero artifacts | LOW | TRACKED |
| NEW-I test_executed classified by command regex | LOW | TRACKED |
| NEW-J live scripts untested by the suite | LOW | TRACKED (gated code; requires live preflight) |
| NEW-K budget boundary inconsistency | LOW | TRACKED |

Post-review corrections were verified by the executed suite (exit 0) but have NOT been independently re-reviewed; the CONDITIONAL PASS verdict applies to fingerprint 6b9ac519..., not to the subsequent corrections.

## Round 7 review (final candidate) - reviewed fingerprint 8fdacb44255297005a9a6c1e9f9808e0501bf3f5831c48c52160aad4b9cabd26

**Verdict: CONDITIONAL PASS** - no CRITICAL, no material regression; suite independently reproduced (214/214) by the reviewer in a scratch copy. Financial-protection conclusion assessed as honest and correct. Readiness recommendation: READY WITH CONDITIONS for three bounded live preflights.

| New finding | Severity | Disposition |
|---|---|---|
| NEW-1 trial-wide deadline claimed but not implemented in the transport | HIGH | **FIXED after review** - transport now computes one trial-wide effectiveDeadline used by the watchdog and mid-stream check; runTrial accepts an explicit deadlineAt. Corrected post-review, verified by a new discriminating test (deadlineAt 80ms vs a 60s per-dispatch limit) and the executed suite - NOT independently re-reviewed. |
| NEW-2 non-discriminating deadline test | MEDIUM | **FIXED** - discriminating test added (above) |
| NEW-3 missing timestamps record zero duration | MEDIUM | TRACKED (fail-open on the deadline dimension in that edge) |
| NEW-4 model string interpolated into shell | LOW | **FIXED** - model id validated before spawn |
| NEW-5 unguarded PROMPT.md write | LOW | **FIXED** - classified as a failed trial, not an unhandled rejection |
| NEW-6 stale documentation counts | LOW | TRACKED (docs updated where read; counts still drift between rounds) |
| NEW-7 suite-generated trial dirs in benchmark evidence | LOW | TRACKED |
| NEW-8 no runtime-level cumulative token test | LOW | TRACKED (adapter-level token tests exist) |
| NEW-9 transport stream details (O(n^2) fold, unterminated line) | LOW | TRACKED |

Post-review corrections were verified by the executed suite (215/215) but have not been independently re-reviewed; the CONDITIONAL PASS verdict applies to fingerprint 8fdacb44..., and the current candidate is 56f9b3f0e2ff38efe90193a6c2070e24218b57afe17d12d686faed85e8c690cf.

## Round 8 review (targeted delta) - reviewed fingerprint e586d6a8bd6f1bd09f63d7aa839084d3ed508579e0a38f5a3b6323306d0130ee

**Verdict: CONDITIONAL PASS** - A/B exit-status correction verified discriminating and fail-closed; trial-wide deadline change regression-free; fingerprint independently reproduced; no CRITICAL/HIGH.

| New finding | Severity | Disposition |
|---|---|---|
| NEW-1 C ignored transport process exit status (asymmetry with A/B) | MEDIUM | **FIXED after review** - adapter now fails on non-zero or missing exit status even with a complete stream, with a regression test. Not independently re-reviewed. |
| NEW-2 process-verification evidence unpackaged / summary-only | LOW | **FIXED (packaging)** - both files added to the mandatory enumeration and include set. Raw-output enrichment tracked. |

Post-review corrections are suite-verified but not independently re-reviewed; the verdict applies to e586d6a8..., the current candidate is f0b61b9c0c9842761ba0939860ba83c6ed5f428e05ab7ef9c4861fdccb0da0bf.

## Round 9 review (final acceptance) - reviewed fingerprint aff09ade5745cbeb42d1ece313ee38ca5bf7ecdab53cb7edfc2cfb10c1c32ecb

**Verdict: CONDITIONAL PASS** - round-8 corrections effective and discriminating (independent defect injection confirmed both tests fail when neutralized); suite independently reproduced (217/217) at the fingerprint; no CRITICAL/HIGH. Preflight readiness: READY WITH CONDITIONS; key condition = prove the real kill path end-to-end with an unrelated sentinel.

| Finding | Severity | Disposition |
|---|---|---|
| Taskkill child errors unhandled; no fallback | MEDIUM | **FIXED after review** - taskkill 'error' listener falls back to child.kill() |
| Process-exit classification masked a recoverable stream error | LOW | **FIXED** - typed stream error now takes precedence |
| Doc contradicted the delta (tree termination) | LOW | **FIXED** |
| OS-level evidence summary-only (no sentinel/argv) | LOW | TRACKED - required before the first preflight |
| Isolation evidence not mandatory in packaging | LOW | TRACKED |
| v8 archive stale | LOW | **FIXED** - v9 regenerated from this candidate |
| Fake taskkill bypasses the closed guard (nit) | NIT | TRACKED |

Post-review corrections are suite-verified but not independently re-reviewed; the verdict applies to aff09ade..., the current candidate is 33336927cfb88908844258b4eda5749ce8800aaeab303c789b331726f4d05450.
