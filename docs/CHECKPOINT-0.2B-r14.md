# CHECKPOINT 0.2B — r14 (end-to-end mock qualification)

Date: 2026-12-23. Supersedes r13. Sandbox qualification only; production
activation remains blocked and unauthorized.

## Baseline

| Item | Value |
|---|---|
| Test suite | 418 tests, 418 pass, 0 fail, 0 skipped, exit 0 |
| Successor immutable manifest | exit 0, 8135/8135 OK |
| `r10-manifest.original.sha256` | `c9370e069e73261f…` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57c8404118…` unchanged |
| Historical ledger | `813eb085c19b8af6…` unchanged |
| Qualification ledger | `8e22c78bf58cc43d…` unchanged |
| `~/.config/kilo/kilo.jsonc` | `881a17aca2516d96…` unchanged |
| `~/.kilo/kilo.jsonc` | `aefc1da341c179b6…` unchanged |
| Host processes | node=2, kilo=1 |
| Sandbox residue | sandbox=0, vmwp=0, vmmem=0, remote=0 |

## Run 5 — end-to-end mock qualification PASS

Results: `sandbox/results/run5-20261223-184804/`.

| Check | Result |
|---|---|
| K1 provider resolved | `conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` |
| K2 Kilo completed normally | stdout `DONE` — not budget exhaustion |
| K2 tool executed | `→ Write proof.txt \| Wrote file successfully.` |
| K3 proof.txt content | `OK` |
| K3 SHA-256 | `565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3` |
| K3 host copy match | `match=True` |
| K4 broker queue drained | in=0, out=8 |
| K5 shim stopped | `shim alive after stop = False` |

### Auxiliary mediation

| Capability | Result |
|---|---|
| title | 200 AUTHORIZED |
| summary | 200 AUTHORIZED |
| subagent | 200 AUTHORIZED |
| compaction | **403 PURPOSE_NOT_AUTHORIZED** — disabled in qualification config |

Compaction is disabled (`compaction.auto=false`, `prune=false`) and the broker now
refuses it explicitly via `BLOCKED_PURPOSES` rather than serving a capability the
config turned off.

### Budget-enforcement negative test retained

Run 4 (`sandbox/results/run4-20261223-182711/`) preserves the repeated-tool-call
scenario: seven successful writes followed by
`DENY SCOPE_EXCEEDED … call budget exhausted for run default: 8`. That is the
call-budget enforcement evidence, kept separate from the completion test.

## Defects found and fixed this run

1. Mock returned the same tool call forever, so Kilo never finished — now returns
   one tool call then a normal completion (`DONE`).
2. Kilo auto-rejected a write to `C:\Conductor\results\*` as an external
   directory — the tool now writes `proof.txt` in the working directory, and the
   entry script copies it into the mapped results folder and hashes both.
3. Broker allowed `compaction` although the config disables it — now blocked.
4. Two concurrent VMs left one session without a VM worker — resolved by closing
   the identified session before relaunch.

## Remaining blockers

1. **Anchor ACL** — `scripts/iso/harden-anchor-acl.ps1` still unexecuted.
2. **Zero-cost entitlement** — Kilo free-tier payment status unconfirmed.
3. **Production activation** — blocked; requires the anchor and entitlement above
   plus operator acceptance.

## Holds

No live inference, no remote provider contact, no firewall change, no production
ACL change, no credential or provider configuration change, no OpenCode/Ollama
restoration, no Graphify invocation, no production activation.
