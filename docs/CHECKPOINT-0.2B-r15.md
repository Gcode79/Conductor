# CHECKPOINT 0.2B — r15 (r14 amendment)

Date: 2026-12-23. Successor to r14. Offline/sandbox qualification only.
Production activation remains blocked and unauthorized.

## Baseline

| Item | Value |
|---|---|
| Test suite | 429 tests, 429 pass, 0 fail, 0 skipped, exit 0 |
| Original 418 baseline | preserved, all assertions intact |
| New focused tests | 11 (`test/mechanical-limits.test.js`) |
| Successor immutable manifest | exit 0, 9206/9206 OK, digest `b8089dfcfbbcb4ed…` |
| Prior successor manifest | backed up to `rollbacks/r10-successor-immutable.pre-r15.sha256` (`4c3dc4631a323c71…`) |
| `r10-manifest.original.sha256` | `c9370e069e73261f…` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57c8404118…` unchanged |
| Historical ledger | `813eb085c19b8af6…` unchanged |
| Qualification ledger | `8e22c78bf58cc43d…` unchanged |
| Anchor | `4e587d78daadfa62…` unchanged |
| `~/.config/kilo/kilo.jsonc` | `881a17aca2516d96…` unchanged |
| `~/.kilo/kilo.jsonc` | `aefc1da341c179b6…` unchanged |
| Processes | node=2, kilo=1, sandbox=0, vmwp=0 |

## Authorized changes

### 1. Anchor protection

| Change | File |
|---|---|
| Anchor path corrected to `baseline\accountability\verifier-registry.anchor.json` | `scripts/iso/harden-anchor-acl.ps1` |
| Canonical target dedupe via `Resolve-Path` + lowercase key | `scripts/iso/harden-anchor-acl.ps1` |
| Destructive negative block removed entirely | `scripts/iso/harden-anchor-acl.ps1` |
| Non-destructive effective-access verification added | `scripts/iso/harden-anchor-acl.ps1` |
| Ancestor risk inspection added | `scripts/iso/harden-anchor-acl.ps1` |
| `Get-AncestorRisk` and `Test-EffectiveAccess` helpers | `scripts/iso/acl-common.ps1` |
| P8 assertion corrected to the real anchor path | `sandbox/fixtures/sandbox-probe.ps1` |

Targets after dedupe: 6 of 6 candidates — `root`, `freeze`, `anchor`, `head`,
`chain`, `manifest`. `root` and the anchor's parent were the same directory, so
the duplicate is collapsed rather than applied twice.

Ancestor risk reports, per ancestor directory, whether the Conductor account
holds `Delete`, `DeleteSubdirectoriesAndFiles`, `ChangePermissions`,
`TakeOwnership`, `WriteDac` or `WriteOwner`. Read-only: `Get-Acl` only.

Effective access computes the same six rights from the live ACL with deny ACEs
winning, and the script exits 1 if any probed right is still allowed. No file is
mutated to prove a denial.

### 2. Mechanical execution limits

`scripts/iso/file-broker.js`:

| Control | Implementation |
|---|---|
| 5-call budget across all purposes | `MAX_CALLS_PER_RUN` default 5, `CONDUCTOR_MAX_CALLS_PER_RUN` override |
| 120 s hard deadline | `DEADLINE_MS` default 120000, measured with `process.hrtime.bigint()` |
| Atomic reservation before dispatch | `seen.set()` in `authorize()` before any response; `release()` on dispatch throw |
| No dispatch after deadline | `drain()` returns 0 when `deadlineExpired()` |
| Cancellation and worker cleanup | timer cleared, `STOP` audited, `process.exit(0)` |
| No caller override | `budget`, `callBudget`, `remainingCalls` refused as `SCOPE_EXCEEDED` |
| No retry or fallback | `fallback`/`allowFallback` → `FALLBACK_FORBIDDEN` |
| Fail closed | unparseable limit → `process.exit(2)`, nothing served |

The deadline uses a monotonic clock because `Date.now()` can move backwards.

### 3. Auxiliary mediation — status corrected

| Capability | Broker state | Evidence quality |
|---|---|---|
| primary | allowed | **genuine** Kilo-generated (run 5) |
| title | allowed | **synthetic** PowerShell probe only |
| summary | allowed | **synthetic** PowerShell probe only |
| subagent | allowed | **synthetic** PowerShell probe only |
| compaction | blocked | n/a — disabled in qualification config |

Genuine Kilo auxiliary mediation is **not demonstrated**. Run 5's Kilo stdout
showed only `Write proof.txt` and `DONE`; the auxiliary traffic was synthetic.
This is recorded as a limitation, not as qualification evidence.

## Remaining blockers

1. Genuine Kilo-generated auxiliary requests unproven.
2. `harden-anchor-acl.ps1` unexecuted; requires elevation.
3. Kilo free-tier payment status unconfirmed.
4. `sandbox/fixtures/live-entry.ps1` not written — its assertions depend on the
   operator's budget/deadline decision, now resolved to 5/120 s by default.

## Holds

No live inference, no paid fallback, no production activation, no Graphify, no
software installation, no OpenCode/Ollama restoration, no elevated ACL
operation, no firewall change, no credential or provider change.
