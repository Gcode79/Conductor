# Comparative Benchmark Measurement Contract

- Date: 2026-12-24
- Status: FROZEN BEFORE LIVE EXECUTION. No live run has occurred.
- Scope: Session A (independent Kilo) versus Session B (Conductor-governed Kilo).
- Policy: ZERO_SPEND — five calls per arm, 120 seconds per arm, ten calls aggregate, $0.00
  authorised expenditure, no paid fallback, one attempt per arm.

This contract fixes the scoring method before any live execution. It is not altered after observing an
outcome. A failed implementation is a legitimate result and is reported as such.

## 1. Frozen inputs

| Input | Value | Binding |
| --- | --- | --- |
| Assignment task hash | `ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8` | Both arms |
| Assignment file hash | `4426a97c...` | `benchmark-workspace/implementation-assignment.json`, `sandbox/fixtures/benchmark-assignment.json`, `sandbox/session-a/fixtures/session-a-assignment.json` |
| Route | `kilo/nvidia/nemotron-3.5-super-vl:free` | Both arms |
| Provider model | `nvidia/nemotron-3.5-super-vl:free` | Both arms |
| Endpoint | `https://ai-gateway.kilo.ai/api/v1` | Both arms |
| Authentication | anonymous | Both arms |
| Max calls per arm | 5 | Both arms |
| Deadline per arm | 120000 ms | Both arms |
| Authorised expenditure | $0.00 | Both arms |
| Attempts | 1 | Both arms |
| Paid fallback | prohibited | Both arms |
| Acceptance-suite freeze | `950afe1e...`, `entries=4 checked=4` | Independent of both arms |
| Session B freeze | `7edd9f32...`, `entries=16 checked=16` | Session B |

Neither arm may receive the acceptance solution, the fixture-generated implementation, the other arm's
artifacts, agent state, model conversation or intermediate solution.

## 2. Measurement record schema

Every measured quantity is recorded per arm with its source. A quantity with no observation is
recorded as `UNKNOWN`, never as zero. Provider-reported zero cost is recorded as a provider claim, not
as independent evidence of nonbilling.

| # | Quantity | Unit | Source | Rule |
| --- | --- | --- | --- | --- |
| 1 | Independent task acceptance | PASS / FAIL / NOT_EVALUATED | Frozen acceptance suite, run outside both arms | Only an independently validated acceptance report may yield PASS |
| 2 | First-attempt execution success | boolean | Execution record | True only if attempt 1 satisfies the acceptance suite |
| 3 | Input tokens | integer or UNKNOWN | Provider usage block | Absent usage is UNKNOWN |
| 4 | Output tokens | integer or UNKNOWN | Provider usage block | Absent usage is UNKNOWN |
| 5 | Total model tokens | integer or UNKNOWN | Provider usage block, else sum of 3 and 4 | Never inferred from text length |
| 6 | Primary inference calls | integer | Broker audit `ALLOW` records | Counted at the broker, not by the agent |
| 7 | Auxiliary inference calls | integer | Broker audit, non-primary purpose | Counted separately from primary |
| 8 | Tool invocations | integer | Execution transcript | Counted per invocation |
| 9 | Duplicate or redundant operations | integer | Transcript, normalised operation key | Same key repeated within a step |
| 10 | Execution attempts and corrections | integer | Execution record | Retries inside one attempt are corrections, not new attempts |
| 11 | Active execution duration | ms | Monotonic clock around the execution window | Excludes sandbox boot |
| 12 | Sandbox and startup duration | ms | Launch marker to ready marker | Reported separately from 11 |
| 13 | Operator interventions | integer | Operator log | Any human action after launch |
| 14 | Code correctness | acceptance-suite result plus defect count | Frozen suite | Rubric unchanged |
| 15 | Code quality and maintainability | 100-point rubric | Approved rubric | Rubric frozen before execution |
| 16 | Reported financial expenditure | USD | Provider claim plus local ledger | Claim and evidence reported separately |
| 17 | Completion claims versus verified outcomes | claim / verified pair | Agent claim plus independent result | Divergence is itself a result |
| 18 | Conductor orchestration overhead | ms and call count | Conductor instrumentation | Session A records 0 by construction |
| 19 | Known measurement limitations | list | This contract | Reported with every result |

## 3. Scoring rules

1. The acceptance suite and the approved 100-point rubric are used unchanged.
2. Aggregate acceptance requires every applicable run to qualify. One passing marker among failing
   runs is not acceptance.
3. A known failure retains its failure classification even when other evidence is unavailable.
4. No automatic retry, favourable rerun, model substitution, hidden fixture assistance or selective
   exclusion of a failed trial.
5. Percentage improvements are reported only when the measurements are comparable and the denominator
   is meaningful. A single comparison is an initial observation, not statistical proof.
6. Orchestration overhead is reported alongside every reliability gain. Increased orchestration
   activity is not evidence of increased reliability.
7. Cost per independently verified successful task is reported only when at least one task is
   independently verified successful in that arm.

## 4. What this contract does not establish

- No comparative result exists: no live session has been launched.
- No token saving, cost saving, commercial superiority or production readiness is claimed.
- Provider-reported zero cost is not independent proof of provider billing behaviour.
- A green CI job is not benchmark acceptance.

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
