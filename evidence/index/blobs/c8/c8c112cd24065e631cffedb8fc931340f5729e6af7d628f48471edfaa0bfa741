# Review Findings Accounting (Conductor Beta 0.2A)

Reconciles the finding counts across two independent review rounds so the final record is unambiguous.

## Round 1 — security review (independent subagent)

Verdict: CONDITIONAL PASS. Identifiers raised: **15** (H1, H2, M1–M6, L1–L7).

| Disposition | Count | IDs |
|---|---|---|
| Fixed + regression-tested | 12 | H1, H2, M1, M2, M3, M6, L1, L2, L3, L4, L5, L7 |
| Mitigated (best available under containment) | 1 | M4 (fsync unavailable under `--permission`; rename atomicity retained; single-writer documented) |
| Documented limitation | 2 | M5 (unkeyed hash chain detects edits/truncation, not a deliberate adversary with write access), L6 (keyword-only destructive filter is a pre-filter, not a safety boundary) |

This reconciles the earlier "12 material findings" phrasing: 12 of the 15 identifiers were fixed; 3 were mitigated/documented, none ignored.

## Round 2 — code review (independent subagent)

Verdict: CONDITIONAL PASS (no CRITICAL). Identifiers raised: **12** (H1, H2, M1–M12) plus LOW notes.

| Disposition | IDs |
|---|---|
| Fixed + tested | H1 (hashPolicy collision), H2 (fresh final trace with source hashes), M1 (replay evidence rehydration), M2 (crash-window recovery), M3 (truncation head checkpoint), M4 (whole-word risk matching), M5 (frozen registry + cloned returns), M6 (scenario registry + genuine negative control), M7 (team composition influences plan), M8 (capability ops enforced), M10 (append-based ledger), M11 (deterministic test run ids), M12 (test entry points) |
| Fixed (tests) | M9 (vacuous assertions tightened to exact outcomes) |
| Documented | LOW notes: remaining dead exports, O(n) in-memory replay, metrics include attempted calls |

## Additional defect found during round-2 corrections

`step_authorized` events were caught by the generic `step_*` branch in the ledger state machine and overwrote terminal step statuses, defeating the transition guard on replay. Fixed in `ledger.js` (`STEP_STATES` allowlist) with a dedicated regression test.

## Final status

All HIGH findings from both rounds are fixed with regression tests. Remaining documented limitations: M4 durability, M5 tamper model, L6 keyword filter. Final candidate fingerprint: see `evidence/traces/candidate-fingerprint.txt`.
