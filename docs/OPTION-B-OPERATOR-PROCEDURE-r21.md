# Option B — Final Operator Procedure (r21): `C:\ProgramData\Conductor\anchor\`

- **Status:** PREPARED ONLY. Nothing created, no ACL applied, no elevation, no
  account created, no `C:\ProgramData\Conductor` created.
- **Round:** Conductor Beta 0.2B r21 preflight, 2026-12-24 (HST).
- **Relationship to the r20 file:** this is a clearly versioned successor to
  `docs/OPTION-B-OPERATOR-PROCEDURE.md`, which is **preserved unchanged**
  (SHA-256 `46d7e566c1ccad8afe8ba03ae65eb247367c847cf71b497998c53a665c197932`).
  Where the two differ, this file governs.
- **Commercial positioning (preserved exactly):** *Intelligence is supplied by
  the model. Reliability is engineered into Conductor.*

Supersedes the rejected recursive ACL procedure. No script from that procedure is
reused. `scripts/iso/harden-anchor-acl.ps1` was not run and must not be run.

---

## 1. Execution identity and effective token rights

### 1.1 Measured current process (r21, read-only, non-elevated, 2026-12-24 HST)

| Property | Value |
|---|---|
| Identity | `ASUSTUFLAPTOP\josho` |
| User SID | `S-1-5-21-1217730253-1453791920-2689643377-1001` |
| Elevated | **False** |
| `BUILTIN\Administrators` (`S-1-5-32-544`) in filtered token | **False** |
| Token SID count | 14 |
| Token SIDs | `S-1-5-21-…-1001` (user), `S-1-1-0` Everyone, `S-1-5-21-…-1002`, `S-1-5-32-559`, `S-1-5-32-555`, `S-1-5-32-545` Users, `S-1-5-4` INTERACTIVE, `S-1-2-1` CONSOLE LOGON, `S-1-5-11` Authenticated Users, `S-1-5-15` THIS ORGANIZATION, `S-1-11-96-…` (device claim), `S-1-5-113` Local account, `S-1-2-0` LOCAL, `S-1-5-64-36` |

The absence of `S-1-5-32-544` is the whole point of the filtered token: a
non-elevated `josho` process is **not** an administrator for access-check
purposes, even though the account is a member of `BUILTIN\Administrators`.

### 1.2 Proposed runtime identity: `NT AUTHORITY\LOCAL SERVICE` (`S-1-5-19`)

| Property | Value |
|---|---|
| Account creation required | **none** |
| SID | `S-1-5-19`, well-known, cannot drift |
| Can be added to `BUILTIN\Administrators` | no |
| Can elevate | no |
| Password / secret | none |
| Group membership change | none |

Token SIDs that must be evaluated for this identity in every access check:

`S-1-5-19` (self), `S-1-1-0` Everyone, `S-1-5-32-545` Users, `S-1-5-6` SERVICE,
`S-1-5-11` Authenticated Users, `S-1-2-0` LOCAL.

`NT AUTHORITY\NETWORK SERVICE` (`S-1-5-20`) is equivalent in privilege but
presents the machine account on the network, which is unnecessary here. A
dedicated standard user adds account lifecycle and password management for no
security gain over `LOCAL SERVICE`.

### 1.3 Effective rights measured in r21 (DACL union over the full SID set)

Method: `GetEffectiveRightsFromAclW` (advapi32) over the DACL for each SID in the
token set, OR-ed. Not explicit-ACE inspection.

| Path | Identity | Effective rights | Finding |
|---|---|---|---|
| `C:\` | LOCAL SERVICE | `0x001200AD` | Users ReadAndExecute `0x001200A9` + Authenticated Users; includes `FILE_TRAVERSE` `0x20` |
| `C:\ProgramData` | LOCAL SERVICE | `0x001201BF` | **Access exists** via `BUILTIN\Users`: ReadAndExecute `0x001200A9` + Write `0x00120116` on the container |
| `C:\ProgramData\Conductor` | LOCAL SERVICE | `MISSING` | Path absent; no descriptor exists to evaluate |
| `C:\Users\josho\Conductor` | LOCAL SERVICE | `0x00000000` | No access |
| `…\baseline\accountability\verifier-registry.anchor.json` | LOCAL SERVICE | `0x00000000` | No access |
| `…\baseline\freeze\r10-successor-immutable.sha256` | LOCAL SERVICE | `0x00000000` | No access |
| `C:\ProgramData` | josho (non-elevated) | `0x001F01FF` | FullControl |
| `C:\Users\josho\Conductor` | josho (non-elevated) | `0x001F01FF` | FullControl |
| `…\verifier-registry.anchor.json` | josho (non-elevated) | `0x001F01FF` | FullControl; josho is also owner (implicit WRITE_DAC/WRITE_OWNER) |
| `C:\ProgramData` | elevated administrator | `NOT_CHECKED` | Cannot be evaluated without elevation |
| LOCAL SERVICE `SeChangeNotifyPrivilege` | LOCAL SERVICE | `NOT_CHECKED` | Another identity's token cannot be inspected non-elevated |
| `C:\ProgramData\Conductor\anchor` after setup | LOCAL SERVICE / josho | `NOT_CHECKED` | Not applied; verify after the elevated procedure |

These r21 numbers reproduce the r20 measurements exactly. The r19 claim that
`LOCAL SERVICE` "has no access" to `C:\ProgramData` remains **contradicted**.

## 2. Existing ownership and inheritance conditions

| Path | Owner | `AreAccessRulesProtected` | Inheritance state |
|---|---|---|---|
| `C:\` | `NT SERVICE\TrustedInstaller` | `False` | ACEs inherited from above |
| `C:\ProgramData` | `NT AUTHORITY\SYSTEM` | **`True`** | Inheritance already blocked; ACEs are explicit |
| `C:\ProgramData\Conductor` | — | — | **absent** |
| `C:\Users\josho\Conductor` | `ASUSTUFLAPTOP\josho` | `False` | All three ACEs inherited |
| `…\verifier-registry.anchor.json` | `ASUSTUFLAPTOP\josho` | `False` | All three ACEs inherited |
| `…\r10-successor-immutable.sha256` | `ASUSTUFLAPTOP\josho` | `False` | All three ACEs inherited |

Measured `C:\ProgramData` ACEs (explicit, `protected=True`):

| Trustee | Type | Rights | Flags |
|---|---|---|---|
| `CREATOR OWNER` | Allow | `268435456` (inherit-only full) | ContainerInherit, ObjectInherit |
| `NT AUTHORITY\SYSTEM` | Allow | FullControl | ContainerInherit, ObjectInherit |
| `BUILTIN\Administrators` | Allow | FullControl | ContainerInherit, ObjectInherit |
| `BUILTIN\Users` | Allow | ReadAndExecute, Synchronize | ContainerInherit, ObjectInherit |
| `BUILTIN\Users` | Allow | **Write** | ContainerInherit (**`CI` only, not `OI`**) |

Consequences that drive the procedure:

1. A child directory created under `C:\ProgramData` **with inheritance enabled**
   inherits `Users` ReadAndExecute `(OI)(CI)` and `Users` Write `(CI)`, giving
   `LOCAL SERVICE` write/create on that child directory. `/inheritance:r` is
   therefore **mandatory**, not optional.
2. `C:\ProgramData` is already `protected=True`, so no change propagates upward
   and none is needed.
3. `C:\Users\josho\Conductor` and the anchor source files are owned by `josho`
   with fully inherited ACEs. Copying them to a SYSTEM-owned parent removes the
   "owner of the whole tree" weakness without touching the originals.

## 3. Exact proposed ACL changes (elevated, for approval, NOT executed)

One elevated session. One new directory. Four copied files. No recursion, no
account creation, no change to `C:\ProgramData` itself.

### 3.1 Capture pre-state

```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$cap   = "C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\anchor-b-capture-$stamp"
New-Item -ItemType Directory -Path $cap -Force | Out-Null
$pd = Get-Acl 'C:\ProgramData'
$pd.Sddl  | Set-Content "$cap\programdata.sddl"  -Encoding ASCII
$pd.Owner | Set-Content "$cap\programdata.owner" -Encoding ASCII
"absent" | Set-Content "$cap\target-pre.txt" -Encoding ASCII
```

### 3.2 Create and copy

```powershell
$dst = 'C:\ProgramData\Conductor\anchor'
New-Item -ItemType Directory -Path $dst -Force | Out-Null
$src = 'C:\Users\josho\Conductor\Beta-0.2A'
Copy-Item "$src\baseline\accountability\verifier-registry.anchor.json" $dst -Force
Copy-Item "$src\baseline\freeze\r10-evidence-chain.head"               $dst -Force
Copy-Item "$src\baseline\freeze\r10-evidence-chain.json"               $dst -Force
Copy-Item "$src\baseline\freeze\r10-successor-immutable.sha256"        $dst -Force
Get-FileHash "$dst\verifier-registry.anchor.json" -Algorithm SHA256
# must equal 4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a
```

### 3.3 Ownership and inheritance

```powershell
takeown /F $dst /A
icacls $dst /inheritance:r
icacls $dst /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)F" "ASUSTUFLAPTOP\josho:(OI)(CI)RX"
```

### 3.4 Deny the write family

```powershell
$files = @(
  "$dst\verifier-registry.anchor.json",
  "$dst\r10-evidence-chain.head",
  "$dst\r10-evidence-chain.json",
  "$dst\r10-successor-immutable.sha256"
)
foreach ($p in @($dst) + $files) {
  icacls $p /deny "ASUSTUFLAPTOP\josho:(WD,AD,WEA,WA,DE,DC)"
  icacls $p /deny "NT AUTHORITY\LOCAL SERVICE:(WD,AD,WEA,WA,DE,DC)"
}
```

`WD` write-data/append, `AD` add-subdirectory, `WEA` write-extended-attributes,
`WA` write-attributes, `DE` delete, `DC` delete-child. `DC` on the directory is
what prevents replacing a file by deleting and recreating it.

### 3.5 Capture post-state

```powershell
$i = 0
foreach ($p in @($dst) + $files) {
  $tag = "t$i"
  "$tag|$p" | Add-Content "$cap\pathmap.txt" -Encoding ASCII
  $a = Get-Acl -LiteralPath $p
  $a.Sddl  | Set-Content "$cap\$tag.sddl"  -Encoding ASCII
  $a.Owner | Set-Content "$cap\$tag.owner" -Encoding ASCII
  $i++
}
```

### 3.6 Exact change summary

| Object | Before | After |
|---|---|---|
| `C:\ProgramData` | unchanged | **unchanged** (read only) |
| `C:\ProgramData\Conductor` | absent | created, inherits from `anchor` setup |
| `C:\ProgramData\Conductor\anchor` | absent | owner `BUILTIN\Administrators` (`/A`), inheritance removed, allow SYSTEM/Administrators FullControl, allow josho RX, deny write family to josho and LOCAL SERVICE |
| 4 files | absent | same descriptor set as the directory, deny write family to josho and LOCAL SERVICE |
| `baseline\` originals | unchanged | **unchanged** |

## 4. Recovery and rollback requirements

Rollback must be possible without recursion into `baseline\` and without a
descendant walk. Requirements:

1. **Capture before change.** `programdata.sddl`, `programdata.owner`,
   `target-pre.txt` and, after setup, `pathmap.txt` plus one `.sddl`/`.owner` pair
   per object. No rollback is authorized without a complete capture.
2. **Explicit path map.** `pathmap.txt` is `tag|path` split on the first `|` only,
   so a path containing `_` or `|` is not mis-split.
3. **Restore descriptors, then remove the tree.**
4. **Verify `C:\ProgramData` is byte-identical** to the capture.
5. **Idempotence.** Re-running rollback on an already-rolled-back host must be a
   no-op, not an error.

```powershell
$dst = 'C:\ProgramData\Conductor\anchor'
$cap = '<the capture directory printed in 3.1>'

foreach ($line in Get-Content "$cap\pathmap.txt") {
  $tag, $path = $line -split '\|', 2
  if (-not (Test-Path -LiteralPath $path)) { continue }
  $sddl = (Get-Content "$cap\$tag.sddl" -Raw).Trim()
  $sd = if (Test-Path -LiteralPath $path -PathType Container) {
          New-Object Security.AccessControl.DirectorySecurity
        } else { New-Object Security.AccessControl.FileSecurity }
  $sd.SetSecurityDescriptorSddlForm($sddl)
  Set-Acl -LiteralPath $path -AclObject $sd
  $owner = (Get-Content "$cap\$tag.owner" -Raw).Trim()
  icacls $path /setowner $owner
}

Remove-Item $dst -Recurse -Force
Remove-Item 'C:\ProgramData\Conductor' -Force -ErrorAction SilentlyContinue

(Get-Acl 'C:\ProgramData').Sddl -eq (Get-Content "$cap\programdata.sddl" -Raw).Trim()
```

Rollback is four descriptors plus one directory removal.

## 5. Post-application access tests

Run after setup. Read-only; evaluates descriptors, modifies nothing. Run
non-elevated for the `josho` row and with the same script for the LOCAL SERVICE
SID set. The full script is in §6.3 of
`docs/OPTION-B-OPERATOR-PROCEDURE.md` and is unchanged by r21; the r21
measurement harness is the same `GetEffectiveRightsFromAclW` block.

### 5.1 Positive tests (must succeed)

| # | Identity | Action | Expected |
|---|---|---|---|
| P1 | `LOCAL SERVICE` | open `anchor\verifier-registry.anchor.json` for `FILE_READ_DATA` | success |
| P2 | `LOCAL SERVICE` | enumerate `anchor\` (`FILE_LIST_DIRECTORY`) | success |
| P3 | `josho` (non-elevated) | read all four files | success |
| P4 | `josho` (non-elevated) | `Get-FileHash` all four files | success, digests match §3.2 |
| P5 | `SYSTEM` | read/write `anchor\` | success |
| P6 | any identity | traverse `C:\` → `C:\ProgramData` → `anchor\` | success (`0x20` present) |

### 5.2 Negative tests (must fail)

| # | Identity | Action | Expected |
|---|---|---|---|
| N1 | `LOCAL SERVICE` | create a file in `anchor\` | **denied** |
| N2 | `LOCAL SERVICE` | write data to `verifier-registry.anchor.json` | **denied** |
| N3 | `LOCAL SERVICE` | delete `verifier-registry.anchor.json` | **denied** |
| N4 | `LOCAL SERVICE` | delete-and-recreate a file in `anchor\` | **denied** (`DC` on the directory) |
| N5 | `LOCAL SERVICE` | rename a file in `anchor\` | **denied** |
| N6 | `josho` (non-elevated) | write data to any of the four files | **denied** |
| N7 | `josho` (non-elevated) | create a file in `anchor\` | **denied** |
| N8 | `josho` (non-elevated) | change the DACL of `anchor\` | **denied** (owner is Administrators, not josho) |
| N9 | `josho` (non-elevated) | take ownership of `anchor\` | **denied** |
| N10 | any identity | `C:\ProgramData` SDDL/owner differ from capture | **must not differ** |

### 5.3 Expected effective-rights table after setup (to be confirmed, not assumed)

| Path | Identity | Expected |
|---|---|---|
| `anchor\` | `LOCAL SERVICE` | `0x00000000` (no allow ACE; write family denied) |
| `anchor\` | `josho` (non-elevated) | `ReadAndExecute` only (`0x001200A9`), no write family |
| each of 4 files | `LOCAL SERVICE` | `0x00000000` |
| each of 4 files | `josho` | `Read` only |
| `C:\ProgramData` | unchanged | `Sddl` and `Owner` identical to capture |

Any row that cannot be evaluated without elevation is recorded `NOT_CHECKED`,
never as a pass.

## 6. Explicit residual trust in elevated administrators

Option B does **not** protect the anchor from an elevated administrator, and must
never be described as doing so.

| Threat | Protected | Why |
|---|---|---|
| Conductor process running as `LOCAL SERVICE` | **Yes** | deny ACE on the write family, verified against the real token SID set |
| Any non-elevated process as `josho` | **Yes** | `josho` granted RX only; write family denied |
| Accidental or tooling-driven modification | **Yes** | no write path from either identity |
| **Elevated machine administrator** | **No** | `josho` is in `BUILTIN\Administrators`; an elevated token holds `SeTakeOwnershipPrivilege` and `SeRestorePrivilege`, can take ownership, rewrite the descriptor and replace the files |

Residual trust that must be accepted in writing by the reviewer:

| # | Residual | Consequence |
|---|---|---|
| T1 | `BUILTIN\Administrators` holds FullControl on `anchor\` by design | an elevated administrator can rewrite the anchor at will |
| T2 | `SeTakeOwnershipPrivilege` / `SeRestorePrivilege` bypass DACL deny ACEs | deny ACEs are not a boundary against elevation |
| T3 | `takeown /A` makes `BUILTIN\Administrators` the owner | owner-implicit `WRITE_DAC`/`WRITE_OWNER` is granted to the administrator group |
| T4 | `NT SERVICE\TrustedInstaller` owns `C:\` | servicing operations can change ancestor descriptors outside this procedure |
| T5 | LOCAL SERVICE `SeChangeNotifyPrivilege` is `NOT_CHECKED` | traverse is assumed from the documented Windows default, not measured |
| T6 | Elevated-administrator effective rights are `NOT_CHECKED` | cannot be measured non-elevated |

The anchor is therefore a **tamper-evident** control (digest comparison detects a
change) and a **non-elevated tamper-resistant** control, not an
elevated-tamper-proof one.

## 7. What this procedure does not do

- Does not modify `C:\ProgramData` itself.
- Does not modify `baseline\` or any existing Conductor artifact.
- Does not recurse.
- Does not create an account.
- Does not reuse any rejected ACL script.
- Does not run `scripts/iso/harden-anchor-acl.ps1`.
- Does not defeat an elevated administrator.

## 8. Preservation (r21)

| Item | Value |
|---|---|
| Test suite | see `docs/CHECKPOINT-0.2B-r21.md` (r21 counts) |
| Anchor digest | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` unchanged |
| `C:\ProgramData\Conductor` | absent — not created |
| `C:\ProgramData` | unmodified, owner `NT AUTHORITY\SYSTEM`, `protected=True` |
| Successor manifest | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` unchanged |
| `docs/OPTION-B-OPERATOR-PROCEDURE.md` | preserved unchanged, `46d7e566c1ccad8afe8ba03ae65eb247367c847cf71b497998c53a665c197932` |
| This file | new in r21; not in the frozen manifest |

No directory created, no ACL applied, no account created, no elevation, no live
inference, no production activation.
