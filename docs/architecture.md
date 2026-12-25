# Conductor Core — Architecture and Interfaces (Beta 0.2A)

## Design rules

- Platform-independent core; adapters are the only execution boundary.
- Small cohesive modules (each < 400 lines), pure functions where possible.
- Deny-by-default policy; immutable role and policy contracts.
- Deterministic: no clock, randomness or network in core logic.
- The adapter reports facts; it never returns verdicts (`accepted`/`approved` are decided by the runtime + reviewer).

## Module interfaces

| Module | Key exports | Contract |
|---|---|---|
| `intent.js` | `classifyIntent({text})` | → `{category, complexity, riskLevel, riskSignals, requiredRoles, verificationDepth, rejectReason?}` |
| `canonical.js` | `canonical(v)`, `sha256(s)` | Recursive key-sorted serialization; the single hashing source for policy and ledger |
| `capability.js` | `listCapabilities()`, `matchCapabilities({text})` | → `{selected[], omitted[{id,reason}], rejectReason?}`; deterministic tag-prefix scoring |
| `roles.js` | `ROLES`, `canPerform(role, op)` | Frozen 7 role contracts: responsibilities, authority, inputs, outputs, permitted/prohibited ops, acceptance criteria, handoff, resource limits, failure/escalation |
| `policy.js` | `evaluatePolicy({action, role, task, resource, policy})`, `attemptBoundaryChange`, `hashPolicy` | → `{allowed, reason, rule}`; deny-by-default; prohibited ops always win |
| `scheduler.js` | `buildDag(steps)`, `idempotencyKey({runId, stepId, inputHash, attempt})` | → `{ok, waves[], cyclePath?, reason}`; deterministic Kahn waves |
| `evidence.js` | `validateEvidence({candidateHash, contract, claims, artifacts, trustedIdentities?})`, `reviewDisposition(...)`, `sha256` | → `{accepted, reasons[]}`; exit code never satisfies a claim; producer cannot self-accept |
| `ledger.js` | `createLedger({dir, runId})` → `{append, load, recover, hasCompleted, markCompleted}` | Hash-chained JSONL, atomic write, transition guards, tamper detection |
| `runtime.js` | `runWorkflow({runId, text, policy, ledgerDir, adapterFactory, candidateHash, budgets})` | → `{outcome, steps[], waves[], metrics, reasons[]}` |
| `mock-adapter.js` | `createMockAdapter({scenarioMap, candidateHash})` → `{execute, invocations}` | Deterministic structured results; 12 required scenarios + extras |

## Runtime sequence

1. `run_created` ledger event.
2. Intent classification → destructive/unauthorized intents rejected before any execution.
3. Capability discovery → routing; no capability (and not a direct task) → blocked.
4. Team composition = union(intent roles, capability roles), deduplicated; roles never assigned are counted as `unnecessaryDelegations`.
5. Plan (Builder → Verifier → Reviewer for verified work; single direct step otherwise) + DAG scheduling (cycle → blocked, no dispatch).
6. Per step: policy grant (`step_authorized`), idempotency check (duplicate prevention), bounded retry loop (`step_started`), deadline check, terminal classification.
7. Reviewer gate: rejection is authoritative → bounded correction with fresh step identities.
8. Evidence gate: aggregate claim-to-evidence validation, candidate-bound, identity-bound.
9. Final outcome recorded; metrics accumulated.

## Metrics

`roleAssignments, simulatedExecutionCalls, workflowSteps, recoveryAttempts, correctionAttempts, duplicateExecutionsPrevented, unnecessaryDelegations, durationMs (simulated), simulatedResourceConsumption {calls, tokens, bytes}, acceptanceOutcomes {accepted, rejected, blocked, failed}`.

## Adapter interface (for future OpenCode / KiloCode adapters)

```js
{
  id: 'opencode',
  capabilities(): string[],
  execute(request): {
    invocationId, identityHash, status: 'completed|failed|denied|interrupted|budget_exceeded',
    artifacts: [{id, claimType, claimKey, kind, content, contentHash, producedByIdentityHash, candidateHash}],
    claims: [{id, claimType, claimKey, evidenceIds}],
    consumption: {calls, tokens, durationMs, bytes},
    error?, recoverable?, httpStatus?
  },
  invocations(): [...]
}
```

An adapter must never return acceptance verdicts and must never widen its own permissions.
