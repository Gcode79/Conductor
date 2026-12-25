# CHECKPOINT 0.2B — r16 (r15 qualification controls)

Date: 2026-12-23. Successor to r15. Offline/sandbox qualification only.
Production activation remains blocked and unauthorized.

## Baseline

| Item | Value |
|---|---|
| Test suite | 435 tests, 435 pass, 0 fail, 0 skipped, exit 0 |
| Prior 429 baseline | preserved, all assertions intact |
| New focused tests | 6 added (17 total in `test/mechanical-limits.test.js`) |
| Successor immutable manifest | exit 0, 9509/9509 OK, digest `08bea3ffa6e90774…` |
| Prior successor manifest | backed up to `rollbacks/r10-successor-immutable.pre-r16.sha256` |
| `r10-manifest.original.sha256` | `c9370e069e73261f…` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57c8404118…` unchanged |
| Historical ledger | `813eb085c19b8af6…` unchanged |
| Qualification ledger | `8e22c78bf58cc43d…` unchanged |
| Anchor | `4e587d78daadfa62…` unchanged |
| `~/.config/kilo/kilo.jsonc` | `881a17aca2516d96…` unchanged |
| `~/.kilo/kilo.jsonc` | `aefc1da341c179b6…` unchanged |
| Processes | node=2, kilo=1, sandbox=0, vmwp=0 |

## 1. Effective access — native cross-validation

`Test-EffectiveAccess` walked ACEs by hand, which reimplements OS semantics and
can drift from them. It is now cross-validated against
`advapi32!GetEffectiveRightsFromAclW`, the OS evaluating its own DACL.

| Helper | Role |
|---|---|
| `Get-DaclBytes` | extracts the raw DACL from the security descriptor binary form |
| `Get-NativeEffectiveRights` | calls the native API, maps the access mask to right names |
| `Compare-EffectiveAccess` | runs both, reports agreement and per-right differences |

The native result is authoritative. `harden-anchor-acl.ps1` exits 1 if any probed
right is still allowed **or** if the custom walk disagrees with the native check.

Live non-elevated run as `ASUSTUFLAPTOP\josho`, six targets:

| Target | nativeOk | agree | Write | Delete | ChangePermissions | TakeOwnership |
|---|---|---|---|---|---|---|
| `accountability` | True | True | allowed | allowed | allowed | allowed |
| `freeze` | True | True | allowed | allowed | allowed | allowed |
| `verifier-registry.anchor.json` | True | True | allowed | allowed | allowed | allowed |
| `r10-evidence-chain.head` | True | True | allowed | allowed | allowed | allowed |
| `r10-evidence-chain.json` | True | True | allowed | allowed | allowed | allowed |
| `r10-successor-immutable.sha256` | True | True | allowed | allowed | allowed | allowed |

All rights allowed is the expected pre-hardening state: the elevated script has
not been run. The value of this run is that both evaluations agree on every
target, so the custom calculation is not silently wrong.

`WriteDac` and `WriteOwner` are access-mask bits, not `FileSystemRights`
enumerators; they are mapped to `ChangePermissions` and `TakeOwnership`, which
carry the same bits.

## 2. Broker execution limits

| Control | Implementation | Test |
|---|---|---|
| Cancellation | `CONDUCTOR_MOCK_DELAY_MS` delays the mock upstream; deadline interrupts the sleep | `CANCELLED`, `callConsumed: true`, audit `CANCEL` with `callsUsed: 1` |
| No dispatch after deadline | `drain()` returns 0 when expired | zero `ALLOW` entries after deadline |
| No refund | `release()` removed entirely; dispatch failure audits `callConsumed: true` | source assertions |
| Auxiliary restriction | `CONDUCTOR_ALLOWED_PURPOSES` override | `primary` allowed, `title`/`summary` → `PURPOSE_NOT_AUTHORIZED` |

The reservation is permanent once taken. A failed or ambiguous upstream cannot
free a slot for a sixth dispatch.

## 3. Live qualification package

`sandbox/fixtures/live-entry.ps1` prepared:

- single Kilo attempt, no retry
- asserts `proof.txt` content and SHA-256 against the host copy
- asserts all four auxiliary capabilities are denied (`UNEXPECTED-ALLOW` flag)
- asserts a sixth dispatch is refused
- fails closed if node, kilo or the shim is missing
- stops the shim and records its liveness

`sandbox/conductor-live-qualification.wsb` unchanged and XML-valid.

## ACL script hashes

| Script | SHA-256 |
|---|---|
| `harden-anchor-acl.ps1` | `849e535da63b1bcdbf8ec93a4b6b6e29ad97cd9fa88b9d2f37b310c8388913cc` |
| `acl-common.ps1` | `f7e3a9149e96ddfa09ad7d616ed462227581bf2040afd2a20c3f70394b0b908b` |
| `acl-harden-core.ps1` | `7d6d4ae78aef2c5d9e4ee2ee91468d8a7b2bcc841aed4303033f95c042d8cee5` |

## Remaining blockers

1. `harden-anchor-acl.ps1` unexecuted; requires elevation.
2. Kilo free-tier payment status unconfirmed.
3. Genuine Kilo-generated auxiliary requests unproven — and for the initial live
   trial they are deliberately denied, so this stays open by design.
4. Live qualification run not executed.

## Holds

No live inference, no paid fallback, no production activation, no Graphify, no
software installation, no OpenCode/Ollama restoration, no elevated ACL
operation, no firewall change, no credential or provider change.
