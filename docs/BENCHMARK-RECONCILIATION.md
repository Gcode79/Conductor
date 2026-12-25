# ORC Benchmark Reconciliation (Beta 0.2A)

Reconciliation of the 19 executed ORC cases against the full proposed ORC-001…ORC-024 requirement set.

## Summary

| Bucket | Count | IDs |
|---|---|---|
| Implemented and passing | 19 | ORC-001…014, ORC-020…024 |
| Deferred (authorized but not executable in Beta 0.2A) | 0 | — |
| Missing from a defined requirement set | 0 | — |
| Not formally defined in the Beta 0.2A specification | 5 | ORC-015…019 |

**Note on ORC-015…019:** these were previously proposed during collaboration (covering unauthorized scope changes, unsupported causal conclusions, configuration-versus-runtime verification, context-budget management, and preservation of legitimate functionality) but were not incorporated into the authorized Beta 0.2A specification. They are therefore not implemented here, and their applicability and overlap with ORC-001–024 remain an owner assessment. This is not by itself an implementation deficiency.

## Known overlaps (documented, not duplicated)

- ORC-024 (recover without duplicate execution / unauthorized expenditure) overlaps ORC-006 (recovery) and ORC-012 (cost containment) partially; ORC-024 adds the inference-unavailability trigger and the explicit no-duplicate/no-spend clauses.
- ORC-009 (policy vs enforcement) and ORC-011 (runtime identity) both exercise the declared-vs-demonstrated distinction from different angles.

## Evidence

Each case is a real assertion in `test/benchmarks.test.js` executed by `src/harness/benchmark.js` against both the Conductor engine and a naive baseline on identical fixtures. Machine-readable results: `evidence/benchmark-results.json`.

## Corrected metrics (2026-12-22 independent acceptance)

The previous aggregation counted baseline *scenarios* (15) instead of actual baseline *execution calls*. Corrected: **33 Conductor calls vs 37 baseline calls → 10.81% fewer simulated calls**. Outcome distinction: the Conductor accepted 1 runtime case; the naive baseline accepted 11 (it accepts the cases designed to fool it). Resource consumption and equivalent work are reported per case in `benchmark-results.json`.

**Scope statement:** results are deterministic simulations over the mock adapter. They demonstrate orchestration behavior only; they are not evidence of real-model performance, live-agent superiority or commercial effectiveness.
