# Reconciliation: v5 multi-capability claim vs v6 limitations statement

## The ambiguity

The v6 report's remaining-limitations list said "Multi-capability pre-live item ... unchanged". That was a stale carry-over.

## Established facts

- **v5 round (Finding G / review NEW-1):** the defect "only the first matched capability's contract is enforced" was found. It was then corrected: `planSteps` collects required roles from **every** selected capability, and each capability is bound to the first step whose action it authorizes; the evidence gate iterates **all** selected capability contracts.
- **Executable proof:** `test/prerequisites.test.js` - an intent matching both `security-review` and `design-direction` yields carriers for both and is accepted; invalid evidence on any carrier rejects.
- **v6 statement was wrong.** Reconciliation: multi-capability contract enforcement is **RESOLVED** at the source level (CORRECTED, tested). It remains a prerequisite *check* before live adapters only in the sense that all live-adapter preconditions are re-verified at that gate.

## Tracked LOW findings - effect on benchmark validity

| Finding | Material effect on benchmark validity? | Disposition |
|---|---|---|
| NEW-G "calls" means dispatch vs model request vs tool call per layer | Low - Conductor and baseline both count adapter dispatches, so the 33-vs-37 comparison uses one unit; the transport's tool-call count is a separate guard | Documented; no change |
| NEW-H direct runs can accept with zero artifacts | Low - affects only capability-less direct runs; every benchmark runtime case selects a capability and is evidence-gated | Documented; deferred |
| NEW-I test-command regex classifies evidence | Only the live OpenCode adapter; offline mock benchmarks unaffected | Deferred to live validation (needs semantic evidence, out of scope) |
| NEW-J live scripts untested by the suite | **Material gap - corrected**: `test/bench-entry.test.js` now exercises the real entry point, launcher path and transport with a deterministic subprocess fixture (12 tests) | RESOLVED |
| NEW-K budget boundary inconsistency (`>` vs `>=`) | None - both forms bound the budget; pre-dispatch is intentionally stricter | Documented; deferred |

No material measurement or acceptance defect remains uncorrected; the deferred items are genuinely nonblocking for the offline benchmark.
