# CHECKPOINT 0.2B — r17 (ACL procedure corrections)

Date: 2026-12-23. Successor to r16. Offline/fixture validation only.
The production ACL procedure has NOT been executed.

## Baseline

| Item | Value |
|---|---|
| Test suite | 435 tests, 435 pass, 0 fail, 0 skipped, exit 0 |
| Successor immutable manifest | exit 0, 9870/9870 OK, digest `be6ae3f3ca2b4523…` |
| Prior successor manifest | backed up to `rollbacks/r10-successor-immutable.pre-r17.sha256` |
| `r10-manifest.original.sha256` | `c9370e069e73261f…` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57c8404118…` unchanged |
| Historical ledger | `813eb085c19b8af6…` unchanged |
| Qualification ledger | `8e22c78bf58cc43d…` unchanged |
| Anchor | `4e587d78daadfa62…` unchanged |
| `~/.config/kilo/kilo.jsonc` | `881a17aca2516d96…` unchanged |
| `~/.kilo/kilo.jsonc` | `aefc1da341c179b6…` unchanged |

## Corrected scripts

| Script | SHA-256 |
|---|---|
| `harden-anchor-acl.ps1` | `1ea2d65ecc2887229f7a7142d56212d10ef223e673c8dd121072c84ae4d26a6a` |
| `acl-common.ps1` | `543362397de7b5368adf1dd0ea449dc4f9c44e14a356f7c4805de758bc7fbff7` |
| `acl-harden-core.ps1` | `19fff2f367ce121edcd561cab4fcb9962b35465de94e53990c75883a567cd634` |

The wrapper hash-verifies both helpers before anything else runs, so an elevated
run cannot execute a modified helper.

## The nine defects and their corrections

| # | Defect | Correction |
|---|---|---|
| 1 | Obsolete `prot` references; no contract validation | `prot` removed entirely. `Test-TargetContract` validates existence, reparse status, canonical-path uniqueness, boundary containment and declared kind before any mutation |
| 2 | Outcomes conflated | Four distinct fields: `hardening`, `rollback`, `verification`, `ok` |
| 3 | Effective access outside the transaction | Final `Compare-EffectiveAccess` runs inside the boundary; any failure triggers validated rollback |
| 4 | Ancestor risk not blocking | `Get-AncestorRisk` blocks on non-target ancestors inside the risk boundary; the boundary itself is accepted residual risk; `baseline` added as a target |
| 5 | Full Control fallback | Removed. `Restore-AclState` replays the captured descriptor or reports failure |
| 6 | Bit comparison and token identity | Per-right comparison; native check uses the token SID via `TRUSTEE_IS_SID`; owner implicit WRITE_DAC/WRITE_OWNER mirrored |
| 7 | Descendant ACLs | `Get-DescendantAcls` inventories every descendant; rollback restores each |
| 8 | Multiple results | Exactly one structured result; `Invoke-Native` captures exit codes explicitly |
| 9 | Capture protection, reparse, trusted paths | Capture hashes verified before restore; reparse points rejected; `icacls`/`takeown` resolved from `%SystemRoot%\System32` only |

## Fixture validation — 8/8 pass

Same target contract and same wrapper execution path as production, pointed at a
fixture tree via `-BasePath`.

| Case | Result |
|---|---|
| F1 contract rejects missing target | code=1, hardening=not-attempted, applied=0 |
| F2 contract rejects duplicate canonical path | duplicate detected |
| F3 reparse point detected | junction detected |
| F4 blocking ancestor risk stops transaction | blocking=7, hardening=not-attempted |
| F5 injected failure rolls back to original | hardening=failure, rollback=success, verification=original-verified, ok=True |
| F6 acceptance refuses success without elevation | hardening=failure, rollback=failure reported honestly, reason names ChangePermissions |
| F7 tampered capture detected | clean=True, dirty=False, `a.sddl altered` |
| F8 exactly one structured result | all 14 keys present, valid transactionId |

## Defects found during validation

1. `OrderedDictionary` cannot gain keys after construction — extra fields moved
   into the result literal.
2. `& $s.run` leaked each `Invoke-Native` result into the pipeline, so the
   wrapper received an array. Fixed with `$null = & $s.run`.
3. `icacls` rejects `WDAC`/`WDWO` in a combined rights string. Denies now go
   through `Set-Acl` in a single call.
4. Raw SDDL string equality was too brittle for rollback comparison. Replaced
   with a canonical ACE signature.
5. Empty descendant array broke `Set-Content`. Guarded.
6. The native API does include the owner's implicit WRITE_DAC and WRITE_OWNER;
   the ACE walk now mirrors both.

## Honest limits

- `hardened-verified` is unreachable non-elevated. The account owns every
  target, and Windows grants the owner implicit WRITE_DAC regardless of the
  DACL, so `ChangePermissions` cannot be denied without elevation. F6 proves the
  gate refuses to claim success in that state.
- Rollback of `baseline`, `accountability` and `anchor` fails non-elevated once
  `inheritance:r` removes the account's own WRITE_DAC. The script reports this as
  `rollback=failure` with the unrestored targets named, rather than claiming a
  rollback it did not achieve.
- Explicit ownership change-and-restore remains unexercised: `takeown` requires
  elevation.

## Remaining blockers

1. `harden-anchor-acl.ps1` unexecuted; requires elevation.
2. Kilo free-tier payment status unconfirmed.
3. Genuine Kilo-generated auxiliary requests unproven and deliberately denied for
   the initial live trial.
4. Live qualification run not executed.

## Holds

No live inference, no paid fallback, no production activation, no Graphify, no
software installation, no OpenCode/Ollama restoration, no elevated ACL
operation, no firewall or credential change, no global permission change.
