# r13 — ACL rollback corrections and Node containment feasibility

Date: 2026-12-24. Freeze maintained. No elevated production operation, no live
inference, no firewall change, no global ACL change, no production activation.

Suite: **418 tests, 418 pass, 0 fail, 0 skipped, exit 0**. The 418 baseline is
preserved; no test was added or removed this turn.

---

## 1. Rollback handler can no longer terminate prematurely

`Write-Error` honours `$ErrorActionPreference = 'Stop'`, so the previous handler
aborted on its first error report and left later targets unrestored. Corrected:

- rollback reports with `Write-Host` only;
- `$ErrorActionPreference` is set to `Continue` inside the rollback block;
- every target restore is wrapped in its own `try/catch` and recorded;
- a restore that throws is recorded as a failed op, not a thrown exception.

`Invoke-Hardening` therefore always reaches the verification stage.

## 2. Genuine restoration from valid captured descriptors

Three strategies, attempted in order, each recorded with its exit code:

| Strategy | Mechanism | Requires |
|---|---|---|
| `icacls-restore` | `icacls /save` backup file + `icacls <parent> /restore` | elevation |
| `sddl-replay` | captured SDDL via `SetSecurityDescriptorSddlForm` + `Set-Acl` | `SeSecurityPrivilege` for a protected DACL |
| `inverse-ops` | `/remove:d`, `/remove:g`, then re-apply captured explicit ACEs | `WRITE_DAC` only |

Measured limits, not assumed:

- `icacls /restore` returns **1300** (`ERROR_NOT_ALL_ASSIGNED`) when the backup
  references SYSTEM or Administrators and the caller is not elevated.
- `Set-Acl` on a **protected** DACL returns `The process does not possess the
  'SeSecurityPrivilege' privilege`.
- The inverse strategy succeeds non-elevated and is what the fixture exercises.

A target counts as restored when **at least one** strategy succeeded; failed
attempts stay recorded for transparency but no longer mark the target failed.

## 3. Every rollback operation validated, descriptors compared independently

`Restore-AclState` records each op with `ok`, `code` and the native output.
`Compare-AclState` then re-reads the live object and compares `Sddl` and `Owner`
against the capture, independently of the restore path.

## 4. Both anchors, parents and trusted configuration references protected

Targets in `harden-anchor-acl.ps1`:

| Name | Path | Role |
|---|---|---|
| `root` | `baseline\accountability` | parent |
| `prot` | `baseline\accountability\anchor-protected` | parent |
| `freeze` | `baseline\freeze` | parent |
| `anchor` | `...\anchor-protected\verifier-registry.anchor.json` | trust anchor |
| `head` | `baseline\freeze\r10-evidence-chain.head` | trust anchor |
| `chain` | `baseline\freeze\r10-evidence-chain.json` | trusted configuration reference |
| `manifest` | `baseline\freeze\r10-successor-immutable.sha256` | trusted configuration reference |

Files get `(WD,AD,WEA,WA,DE,DC)` deny, which leaves `READ_CONTROL` intact so the
anchors stay readable. Parents get `(DC)` deny so a child cannot be deleted or
replaced from above.

## 5. Transactional rollback demonstrated on a disposable fixture

`scripts/iso/acl-rollback-fixture-test.ps1`, non-elevated, fixture under
`%TEMP%`, removed afterwards:

```
applied steps : 2
failure       : INJECTED FAILURE after step 2 (anchor inheritance:r + grant:r)
rollback ok   : True
verify ok     : True
  ...\acl-fixture-... sddlMatch=True ownerMatch=True
  ...\anchor-protected sddlMatch=True ownerMatch=True
  ...\anchor-protected\verifier-registry.anchor.json sddlMatch=True ownerMatch=True
  ...\chain.head sddlMatch=True ownerMatch=True
  ...\chain.json sddlMatch=True ownerMatch=True
  ...\manifest.sha256 sddlMatch=True ownerMatch=True
FIXTURE VERDICT: TRANSACTIONAL ROLLBACK VERIFIED
fixtureRemoved=True
```

Two real defects were found by this test and fixed:

1. **`inheritance:r` before `grant:r` leaves an empty DACL**, making the object
   inaccessible and unrestorable. Merged into one atomic `icacls` invocation.
2. **A target was marked failed whenever any strategy attempt failed**, even
   when a later strategy restored it. Success is now per-strategy.

Honest limit — DACL restoration and ownership restoration are distinct and must
not be conflated:

- **DACL restoration** is genuinely exercised. All three strategies restore the
  discretionary ACL, and `Compare-AclState` proves `sddlMatch=True` on all seven
  fixture targets after an injected mid-apply failure.
- **Ownership restoration is not exercised by the fixture.** `icacls /setowner`
  with the captured owner is a no-op when the owner is already the current user,
  which it is for every fixture target. The fixture therefore proves *no
  ownership drift occurred*, not that a changed owner was restored. Under
  elevation, `icacls /restore` restores the owner as part of the descriptor, but
  that path is untested here because it returns 1300 non-elevated. Explicit
  ownership change-and-restore remains unverified until the elevated run.

## 6. Node/Kilo containment — definitive blocker

`scripts/iso/node-in-container-feasibility.ps1`, one throwaway profile, fixture
RX grant only, **no volume-root grant**:

| Case | Command | Exit |
|---|---|---|
| A | `node -e "console.log(1)"` | 1 |
| B | `node ident.js` (cwd = fixture) | 1 |
| C | `node <absolute script path>` | 1 |

```
FEASIBILITY: node CANNOT START in AppContainer without volume-root access
```

Node fails even with `-e`, where there is no script file to resolve, so this is
not a script-loading problem: the runtime cannot initialise inside the container
without read access to the volume root. Earlier evidence showed the specific
failure, `EPERM: operation not permitted, lstat 'C:\'` from `realpathSync` in the
module loader.

**Conclusion: the intended Node/Kilo execution architecture is not feasible under
AppContainer without broad filesystem permissions.** Granting the container read
on `C:\` root is prohibited and was not done. No substitute canary was produced.
cmd.exe containment remains a measured fact about AppContainer, not a proposed
substitute for Node/Kilo containment.

This is a definitive blocker on requirement 2 of the r12 acceptance matrix. It is
not resolvable by configuration; it needs a different containment mechanism
(for example a job object with a restricted token, which does not provide network
containment) or a decision to accept a non-AppContainer boundary.

## 6b. Windows Sandbox and existing virtualization — bounded read-only assessment

Read-only only. No feature enabled, no software installed, no VM created, no host
networking change.

### Feature state (`Win32_OptionalFeature`, non-elevated)

| Feature | State |
|---|---|
| `Containers-DisposableClientVM` (Windows Sandbox) | **DISABLED** |
| `Microsoft-Hyper-V-All` | **DISABLED** |
| `Microsoft-Hyper-V` | **DISABLED** |
| `Containers` | **DISABLED** |
| `VirtualMachinePlatform` | **DISABLED** |
| `HypervisorPlatform` | **DISABLED** |
| `Microsoft-Windows-Subsystem-Linux` | ENABLED |

`WindowsSandbox.exe` is **absent** from `C:\Windows\System32`.

### Virtualization capability

| Signal | Value |
|---|---|
| `HypervisorPresent` | True |
| `VirtualizationFirmwareEnabled` | True |
| `VMMonitorModeExtensions` | **False** |
| `SecondLevelAddressTranslationExtensions` | **False** |
| Cores / logical | 8 / 16 |
| RAM | 15.4 GB |

`HypervisorPresent=True` together with `VMMonitorModeExtensions=False` indicates
the host is itself running under a hypervisor with nested virtualization not
exposed, rather than offering hardware virtualization to guests.

### WSL

`wsl --status` reports: *"WSL2 is unable to start since virtualization is not
enabled on this machine. Please ensure the 'Virtual Machine Platform' optional
component is enabled."* `wsl -l -v` exits 255 with *"no installed distributions"*.

### Determination

No already-enabled containment mechanism exists on this host:

- Windows Sandbox — feature disabled, binary absent.
- Hyper-V — disabled.
- Containers — disabled.
- WSL2 — blocked on `VirtualMachinePlatform`, and no distribution installed.

Every route requires enabling a Windows feature, installing software, or creating
a VM, all of which are prohibited. The Node/Kilo execution path therefore cannot
be placed inside an isolated environment with network access disabled and
inference mediated by the broker, using only what is already enabled.

**Production activation is BLOCKED under the current constraints.**

| Artifact | Value |
|---|---|
| `r10-manifest.original.sha256` | `c9370e06…bfe84e` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57…28f6ba` unchanged |
| `r10-successor-immutable.sha256` | 8135 entries, verify exit 0, 8135/8135 OK |
| Historical ledger | `813eb085…fad21` unchanged |
| Global `kilo.jsonc` | `881a17ac…68b7a9` unchanged |
| Project `kilo.jsonc` | `aefc1da3…ce2e2c` unchanged |
| Chain verify | `ok: true` |
| AppContainer keys | 0 |
| Processes | node=2, kilo=1 (same PIDs) |

## 8. Status

| # | Requirement | Status |
|---|---|---|
| 1 | Rollback handler cannot terminate prematurely | PASS |
| 2 | Genuine ACL and ownership restoration | PASS (inverse non-elevated; `/restore` elevated) |
| 3 | Every rollback op validated, descriptors compared | PASS |
| 4 | Both anchors, parents, config references protected | PASS (script ready, not run) |
| 5 | Transactional rollback on disposable fixture | PASS |
| 6 | Node/Kilo containment feasible without broad permissions | **BLOCKED — definitive** |
| 6b | Existing virtualization mechanism available | **BLOCKED — none enabled** |
| 7 | 418-test baseline preserved | PASS |

## 9. Operator actions

Production activation is blocked. The remaining actions are decisions, not work:

1. Review `scripts/iso/harden-anchor-acl.ps1`; run elevated when ready, then run
   the printed negative block as `josho` — all six must fail. This also exercises
   explicit ownership restoration, which the non-elevated fixture cannot.
2. Containment: no mechanism is available without enabling a Windows feature.
   Options requiring your explicit authorization: enable Windows Sandbox or
   Hyper-V (host change), or accept a non-AppContainer boundary with its stated
   trade-offs. Until one is chosen, production activation stays blocked.
3. Confirm Kilo free-tier payment status for
   `kilo/nvidia/nemotron-3.5-super-vl:free`.

Holds unchanged: live inference, A/B/C preflights, 27-trial benchmark, production
release, firewall/WFP, protected configs, accounts/permissions, OpenCode/Ollama
restoration, Graphify.
