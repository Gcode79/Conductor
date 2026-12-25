# Conductor Beta 0.2A — Execution Ledger

Concise record of TDD cycles, defects found and fixed, and ECC capability utilization.

## TDD cycles (RED → GREEN, verified by the persisted traces in `evidence/traces/`)

| # | Module | Tests | RED evidence | GREEN |
|---|---|---|---|---|
| 1 | policy engine | 7 | module-not-found on first run | 7/7 pass |
| 2 | role contracts | 7 | suite executed before implementation existed | 14/14 cumulative |
| 3 | capability registry | 7 | 3 failures (unsorted listing; 1-letter token matching `a`→`visual`) → fixed by ≥3-char prefix matching + sorted listing | cumulative green |
| 4 | dependency scheduler | 7 | RED before implementation | cumulative green |
| 5 | intent classification | 8 | 1 failure (security work had `low` risk) → fixed: security category floors risk at medium | cumulative green |
| 6 | evidence validation | 8 | RED before implementation | cumulative green |
| 7 | mock adapter | 11 | RED before implementation | cumulative green |
| 8 | persistent ledger | 8 | 1 failure (constructor threw on tampered ledger) → design corrected to report invalid state via `load()`/`append()` instead of throwing | cumulative green |
| 9 | orchestration runtime | 14 | 9 failures (waves contain IDs, runtime treated them as step objects) → fixed with `stepById` lookup; later 1 failure (test helper `RUN` ignored `text` override) → helper fixed | cumulative green |
| 10 | ORC benchmarks | 4 | expectation mismatches (recovery-attempt counting; ORC-024 fixture had no completed work to dedupe) → corrected | 19/19 ORC cases |
| 11 | security-review regressions | 7 | H1/H2/M1/M2/M3/M6 regressions written after the independent review | cumulative green |

## Defects found and corrected

1. Waves returned step IDs, not objects (runtime crash on `planned.role`).
2. Test helper silently ignored the `text` override (masked the destructive-intent case).
3. Capability matcher counted 1-letter tokens (`a` matched `visual`).
4. Security-category work was classified low risk.
5. Ledger constructor threw on a tampered file instead of reporting.
6. Reviewer rejection was appended after `step_succeeded` (append refused silently) — found by independent security review (H1).
7. Replay accepted runs without consulting the recorded outcome (H2).
8. Reviewer verdict defaulted to accept (M1).

## ECC capability utilization (actual)

| Capability | Where | Effect |
|---|---|---|
| tdd-workflow skill | This session | RED→GREEN discipline for every module |
| hexagonal-architecture skill | This session | Ports/adapters separation (core vs adapter) |
| planner subagent | Beta 0.1 planning (prior) | Read-only advisory plans |
| architect subagent | This assignment | Independent architecture design for the core |
| security-reviewer subagent | This assignment | Found H1/H2/M1–M6/L1–L7; 12 findings corrected or documented |
| code-reviewer subagent | Prior Beta 0.1 review | Independent evidence inspection |

## Verification status

- Implemented: core modules, mock adapter, benchmarks, demo, docs.
- Locally verified: full suite exit 0; 19/19 ORC cases; demo 6/6.
- Independently reviewed: security review completed and findings corrected (see `evidence/review/security-review-findings.md`); code review pending at time of writing.
- Simulated benchmark results only: no real-agent or commercial effectiveness claim.

## Independent-acceptance corrections (2026-12-22, second cycle)Independent acceptance reproduced five defects (A-E) beyond the 101-test suite. All were corrected:

| Finding | Correction | Regression evidence |
|---|---|---|
| A stale candidate acceptance | Run identity (intent, candidate, policy, budgets) bound at `run_created` and enforced before dispatch/acceptance | `acceptance-corrections.test.js` A1-A5 |
| B terminal-state reversal | Comprehensive event registry + transition matrix (requeue only from running, markers require succeeded steps, single run completion, unknown events refused) | `acceptance-corrections.test.js` B1-B7 |
| C benchmark aggregation | Aggregation over actual execution calls; corrected metrics 33 vs 37 calls (10.81% fewer), accepted-outcome distinction added | `benchmarks.test.js` aggregation test |
| D adaptive orchestration | Executable plans per workflow family; capability assigned to the authorizing step; capability-appropriate mock evidence; five workflow families accepted + invalid-evidence + unauthorized paths | `workflows.test.js` |
| E packaging completeness | Mandatory artifact enumeration, fingerprint recomputation, green-trace check, archive reopened and verified, BINDING.json | `scripts/package-evidence.ps1` |

Methodology prevention recorded in `docs/VERIFICATION-METHODOLOGY.md`. The corrected candidate is pending a final independent review; acceptance remains the owner's decision.

## Cumulative-budget correction (2026-12-22, third cycle)

Independent acceptance reproduced a resource-accounting defect: workflow budgets (`calls`, `steps`, `deadlineMs`) were enforced against session-local counters, so resumed execution reset an exhausted budget (3 prior calls + 3 new against an authorized 3). Corrected in `src/core/runtime.js` by seeding cumulative consumption from the ledger (calls from `step_started`, steps from `step_succeeded`, duration from per-step recorded `consumptionMs` with latest-value semantics), enforced before every dispatch. Prior consumption is recorded on terminal step events. Regression tests R1-R10 in `test/contracts-resources.test.js`; pre-fix RED independently reproduced (`evidence/traces/RED-cumulative-budget.txt`), controlled defect injection and byte-identical restore recorded (`INJECTED-defect-red.txt`, `RESTORED-green.txt`). Review of the corrected scope: CONDITIONAL PASS at fingerprint `6cc29635...`; delta findings NEW-2..5 corrected with tests R8-R10.
