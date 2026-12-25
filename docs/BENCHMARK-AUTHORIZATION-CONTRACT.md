# Benchmark-Scoped Authorization Contract

- Date: 2026-12-24
- Scope: offline contract definition and offline rehearsal only. Nothing here mints, consumes or
  dispatches a live authorization.
- Implementation: `src/harness/benchmark-authorization.js`
- Controls: `test/benchmark-contracts.test.js`

## 1. Why a separate contract exists

The r46 qualification contract (`src/harness/qualification-authorization.js`, enforced by
`scripts/iso/file-broker.js`) authorizes one bounded anonymous run of the `proof.txt` task. The
comparative benchmark runs a different assignment: the dependency-aware planner whose task bytes hash
to `ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8`. That assignment can never pass
the r46 gate, and the r46 gate is not relaxed to admit it.

The benchmark therefore has its own contract, layered above the unchanged r46 transport gate. The
benchmark contract narrows authority; it does not widen it.

## 2. Bound fields

| Field | Requirement | Refusal code |
| --- | --- | --- |
| `contract` | exactly `benchmark-scoped-authorization` | `BENCHMARK_AUTH_CONTRACT` |
| `status` | exactly `APPROVED` | `BENCHMARK_AUTH_STATUS` |
| `singleUse` | exactly `true` | `BENCHMARK_AUTH_SINGLE_USE` |
| `arm` | `A` or `B`, and equal to the arm being launched | `BENCHMARK_AUTH_ARM`, `BENCHMARK_AUTH_ARM_MISMATCH` |
| `runId` | UUID v4, equal to the run identity being launched | `BENCHMARK_AUTH_RUN_ID`, `BENCHMARK_AUTH_RUN_MISMATCH` |
| `assignmentSha256` | exactly the approved assignment hash | `BENCHMARK_AUTH_ASSIGNMENT`, `BENCHMARK_AUTH_ASSIGNMENT_MISMATCH` |
| `routeId` | `kilo/nvidia/nemotron-3.5-super-vl:free` | `BENCHMARK_AUTH_ROUTE` |
| `providerModelId` | `nvidia/nemotron-3.5-super-vl:free` | `BENCHMARK_AUTH_MODEL` |
| `endpoint` | `https://ai-gateway.kilo.ai/api/v1` | `BENCHMARK_AUTH_ENDPOINT` |
| `maxCalls` | positive safe integer, at most 5 | `BENCHMARK_AUTH_CALLS` |
| `deadlineMs` | positive safe integer, at most 120000 | `BENCHMARK_AUTH_DEADLINE` |
| `maxCostUsd` | exactly `0` | `BENCHMARK_AUTH_COST` |
| `paidFallback` | exactly `false` | `BENCHMARK_AUTH_FALLBACK` |
| `attempts` | exactly `1` | `BENCHMARK_AUTH_ATTEMPTS` |
| `expiresAt` | strict UTC `...Z` timestamp in the future | `BENCHMARK_AUTH_EXPIRY`, `BENCHMARK_AUTH_EXPIRED` |
| `workspace` | resolves inside `sandbox/results` | `BENCHMARK_AUTH_WORKSPACE_SCOPE` |
| `production` | absent or `false` | `BENCHMARK_AUTH_PRODUCTION` |

`distinctArms` refuses a shared run identity across the two arms (`BENCHMARK_RUN_REPLAY`) and a
duplicated arm (`BENCHMARK_ARM_DUPLICATE`), so one authorization cannot be replayed from Session A
into Session B.

`authorizeAssignment` recomputes the task hash from the assignment bytes and refuses anything that is
not the approved assignment (`BENCHMARK_ASSIGNMENT_MISMATCH`), including the r46 `proof.txt` task.

## 3. What the contract cannot do

- It cannot authorize production inference: the workspace must resolve inside the benchmark results
  root, and an artifact marked `production: true` is refused.
- It cannot widen the r46 transport gate. `scripts/iso/file-broker.js` and its preflight are
  unchanged; the benchmark broker is a separate egress point that the guest can reach only because
  the sandbox has no network at all.
- It cannot be reused. Consumption stays atomic and single-use through the existing `O_EXCL` marker
  path; markers are never deleted to permit a retry.
- It cannot authorize a paid call. `maxCostUsd` must be exactly `0` and `paidFallback` must be
  `false`.

## 4. Offline rehearsal of the complete chain

The offline rehearsal exercises every link except the final provider network operation, which is
intercepted by the transport fixture:

1. Disposable authorization is minted inside the run's own results directory (`S0.1`).
2. The benchmark contract validates arm, run identity, assignment hash, route, model, endpoint,
   budgets, deadline, cost, fallback, attempts, expiry and workspace.
3. The broker receives an allowlisted environment and refuses to start in live mode if any rehearsal
   seam is present (`S3.0`, `E3.0`).
4. The broker applies the benchmark shim contract, then calls the unchanged transport with the
   fixture `requestFn`, so the boundary is `SIMULATED` and no socket is opened.
5. The audit records `transportBoundary=SIMULATED` for every `ALLOW`, and the runner asserts it.

Interception happens only at step 4. Steps 1 to 3 and 5 are the production code paths.

## 5. Status

| Item | Status | Evidence |
| --- | --- | --- |
| Contract implemented | VERIFIED | `src/harness/benchmark-authorization.js` |
| Refusal controls | VERIFIED | 6 controls in `test/benchmark-contracts.test.js` |
| r46 gate unchanged | VERIFIED | `scripts/iso/file-broker.js` unmodified; frozen manifest deviation list unchanged |
| Live authorization minted | NOT EXECUTED | Prohibited until the operator approves `docs/AUTHORIZATION-REQUEST-DRAFT-0.2C.md` |
| Live chain exercised | NOT EXECUTED | No live run has occurred |
