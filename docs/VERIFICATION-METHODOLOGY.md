# Verification Methodology — After the Independent-Acceptance Defects

Independent acceptance exposed five defects that 101 tests and three specialist review rounds missed. This document records why, and the practices now required.

## Why the defects were missed

| Finding | Root cause in the previous methodology |
|---|---|
| A (stale candidate acceptance) | Replay was tested per-component (ledger skips, runtime outcome) but never as a cross-component invariant: "same runId, different candidate". Unit tests shared identical parameters by construction. |
| B (terminal-state reversal) | The transition guard was verified with the one event that had just failed before (step_authorized); no matrix of every terminal state × every reversal event, and the requeue path was untested against terminals. |
| C (benchmark aggregation) | Aggregation code was not itself tested; metrics were asserted by inspection. The regression asserted determinism, not that scenario counts equal execution counts. |
| D (adaptive orchestration) | The design regression asserted "not blocked" instead of "accepted" - proving the absence of one error, not the presence of the intended capability. Evidence contracts for non-implementation capabilities were never exercised end-to-end. |
| E (packaging completeness) | Packaging enumerated directories by glob (silently missing files) and verified the source directory, not the reopened archive. Mandatory artifacts were implicit. |

## Required practices (now implemented)

1. **Cross-component invariants, not only isolated functions.** E.g. `ident-run` is exercised through classify → plan → ledger → replay with mismatching parameters (candidate, intent, policy, budgets), asserting rejection *before* dispatch.
2. **Exhaustive state-transition matrix.** Every terminal state is attacked with every reversal event, plus legitimate recovery paths, unknown events, duplicate events and marker guards (`acceptance-corrections.test.js` B1–B7).
3. **Genuine defect-injection controls.** The mock's `incorrect_implementation` now produces evidence that is well-formed but does not correspond to the claim it supports, and the suite asserts rejection.
4. **Legitimate AND prohibited execution for every workflow.** A table-driven matrix runs all five workflow families through accepted, invalid-evidence and unauthorized-operation paths (`workflows.test.js`).
5. **Benchmark calculations verified independently.** Aggregation is asserted equal to the sum of per-case execution calls and explicitly *not* equal to the scenario count (`benchmarks.test.js`).
6. **Regression assertions prove the intended capability.** "Design workflow is accepted" instead of "design workflow is not blocked".
7. **Archives verified by reopening.** `scripts/package-evidence.ps1` enumerates mandatory artifacts, recomputes the candidate fingerprint from the source manifest, refuses a non-green trace, then reopens the produced archive and compares every hash.
8. **Evidence bound to the exact candidate.** `BINDING.json` inside the archive ties the trace hash and file manifest to the candidate fingerprint.

## Unresolved limitations (unchanged)

- No live OpenCode/KiloCode adapter integration (out of Beta 0.2A scope).
- Power-loss durability not demonstrated (fsync unavailable under the permission model).
- Unkeyed hash chain: detects edits/truncation, not a deliberate adversary with write access.
- All benchmark results are synthetic simulations; no real-agent or commercial claim.

## Round 3 (Findings F-I): why declared contracts escaped verification

| Finding | Root cause in the methodology |
|---|---|
| F (resource contracts) | Role `resourceLimits` were declared but never asserted *cumulatively across the whole run*; retries and corrections were only bounded per step, and no test summed calls per role. |
| G (registry completeness) | Workflow coverage was a hand-written list of five families, not derived from the registry (six descriptors); a descriptor without a hand-written case was simply never exercised. |
| H (run lifecycle) | Outcome enumeration and creation ordering were enforced per event *type* but not as a lifecycle invariant; replay validated hashes only, not the transition sequence. |
| I (packaging provenance) | Packaging validated artifact *presence*, not execution *success*; a stale-but-present trace could pass. |

### Practices added

9. **Registry-derived coverage.** Tests iterate the live capability registry and role registry; a new descriptor without coverage fails the loop automatically.
10. **Cumulative resource accounting.** Budgets are summed per role across retries, corrections and resumed execution, with exact-boundary, over-boundary and zero-budget tests.
11. **Lifecycle invariants, append and replay.** The same transition matrix validates writes and replayed histories; outcome enumerations are closed sets.
12. **Machine-readable execution results.** Packaging requires `test-summary.json` (exit code, totals, fingerprint, trace hash) and refuses mismatched or stale evidence.

### Demonstrated regression sensitivity

Each corrected defect has a test that fails on the pre-fix behavior: identity reuse blocked, terminal reversal refused, aggregation anti-substitution, five-workflow acceptance, archive reopen, role-budget cap, registry-derived loop, outcome enumeration, packaging refusal.
