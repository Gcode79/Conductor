# Option B — Operator Procedure: `C:\ProgramData\Conductor\anchor\`

Date: 2026-12-23. Prepared only. Nothing created, no ACL applied, no elevation,
no account created. r17 and its 435-test baseline preserved.

r20 reconciliation: the stale manifest digest in section 1 was corrected to the
verified r17-era digest `be6ae3f3...`; section 6 was rewritten to require
Windows effective-access checks (inherited ACEs, token group SIDs, traverse
rights) and records the r20 read-only measurements, including the contradiction
of the r19 "LOCAL SERVICE has no access" claim for `C:\ProgramData`.

Supersedes the rejected recursive ACL procedure. None of those scripts are reused.

---

## 1. Trust store contents

Four files, copied — the originals stay exactly where they are.

| File | Bytes | SHA-256 |
|---|---|---|
| `verifier-registry.anchor.json` | 492 | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `r10-evidence-chain.head` | 758 | `2fba73b6a25c28d6295c…` |
| `r10-evidence-chain.json` | 42,905 | `eb39353869720ff51314…` |
| `r10-successor-immutable.sha256` | 1,518,832 | `be6ae3f3ca2b452391be...` |

Total ≈ 1.57 MB. No subdirectories, no recursion, no descendant inventory.

The manifest digest was corrected in r20 from the stale `4c3dc463...` to
`be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` (verified
2026-12-23 HST; 9870 entries; 9867 OK, 3 expected FAILED).

Because these are **copies**, every existing Conductor artifact and every test
that pins the original path (`test/phase3-governance.test.js:482`,
`test/mechanical-limits.test.js:134,164`) continues to pass unchanged.

---

## 2. Execution identity

### Candidate identities, verified resolvable on this host

| Identity | SID | Account creation | Non-administrative |
|---|---|---|---|
| `NT AUTHORITY\LOCAL SERVICE` | `S-1-5-19` | **none required** | yes, cannot be added to Administrators |
| `NT AUTHORITY\NETWORK SERVICE` | `S-1-5-20` | none required | yes |
| Dedicated local standard user | new SID | required | yes |

### Recommendation: `NT AUTHORITY\LOCAL SERVICE` (S-1-5-19)

It is the simplest genuinely non-administrative identity because it needs **no
account creation**, has a fixed well-known SID that cannot drift, cannot be
granted administrative rights, and cannot elevate. Conductor's child processes
would run under it via a service or scheduled task principal rather than an
interactive logon.

`NETWORK SERVICE` is equivalent in privilege but presents the machine account on
the network, which is unnecessary here.

A dedicated standard user is only preferable if Conductor needs an interactive
profile or per-user tooling; it adds account lifecycle and password management
for no security gain over `LOCAL SERVICE`.

### The distinction that must not be blurred

| Threat | Protected by Option B | Why |
|---|---|---|
| Conductor process running as `LOCAL SERVICE` | **Yes** | deny ACE on the write family, verified against the real token |
| Any non-elevated process as `josho` | **Yes** | `josho` granted RX only; write family denied |
| Accidental or tooling-driven modification | **Yes** | no write path from either identity |
| **Elevated machine administrator** | **No** | `josho` is in `BUILTIN\Administrators` and can take ownership and rewrite the descriptor |

Option B removes the "owner of the whole tree" weakness — `C:\ProgramData` is
owned by `NT AUTHORITY\SYSTEM`, so the anchor no longer sits under a parent
`josho` owns. It does **not** defeat a deliberate elevated actor, and must never
be described as doing so.

---

## 3. Exact setup commands — elevated, for approval, NOT executed

Run in an elevated PowerShell as a member of `BUILTIN\Administrators`.

### 3.1 Capture the pre-state first

```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$cap   = "C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\anchor-b-capture-$stamp"
New-Item -ItemType Directory -Path $cap -Force | Out-Null

# ProgramData itself is only read, never modified.
$pd = Get-Acl 'C:\ProgramData'
$pd.Sddl  | Set-Content "$cap\programdata.sddl"  -Encoding ASCII
$pd.Owner | Set-Content "$cap\programdata.owner" -Encoding ASCII

# Record that the target does not yet exist.
"absent" | Set-Content "$cap\target-pre.txt" -Encoding ASCII
```

### 3.2 Create the directory and copy the four files

```powershell
$dst = 'C:\ProgramData\Conductor\anchor'
New-Item -ItemType Directory -Path $dst -Force | Out-Null

$src = 'C:\Users\josho\Conductor\Beta-0.2A'
Copy-Item "$src\baseline\accountability\verifier-registry.anchor.json" $dst -Force
Copy-Item "$src\baseline\freeze\r10-evidence-chain.head"               $dst -Force
Copy-Item "$src\baseline\freeze\r10-evidence-chain.json"               $dst -Force
Copy-Item "$src\baseline\freeze\r10-successor-immutable.sha256"        $dst -Force

# Verify the copies before touching any descriptor.
Get-FileHash "$dst\verifier-registry.anchor.json" -Algorithm SHA256
# must equal 4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a
```

### 3.3 Take ownership and block inheritance

```powershell
takeown /F $dst /A
icacls $dst /inheritance:r
icacls $dst /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)F" "ASUSTUFLAPTOP\josho:(OI)(CI)RX"
```

`/inheritance:r` is mandatory: `C:\ProgramData` grants `BUILTIN\Users` `Write`
(non-inherited, confirmed), so without it the anchor would inherit a write path.

### 3.4 Deny the write family to both non-administrative identities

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

### 3.5 Capture the post-state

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

---

## 4. Account requirements

| Requirement | Value |
|---|---|
| Account creation | **none** for `LOCAL SERVICE` |
| Elevation for setup | required, one time |
| Elevation for Conductor runtime | **none** — runs as `LOCAL SERVICE` |
| Password or secret | none |
| Group membership change | none |

If a dedicated standard user is chosen instead, add: `New-LocalUser` with a
random password, no group additions, and a service principal logon right. That is
strictly more work for no additional protection over `LOCAL SERVICE`.

---

## 5. Trusted reference resolution

`src/core/verifier.js:67` `loadProtectedAnchor(anchorPath)` already takes an
explicit path and fails closed:

| Condition | Result |
|---|---|
| path empty or not a string | `MISSING_ANCHOR_SOURCE` |
| file unreadable | `MISSING_ANCHOR_SOURCE` |
| not JSON | `INVALID_ANCHOR_SOURCE` |
| missing `trusted[]` or `digest` | `INVALID_ANCHOR_SOURCE` |
| digest ≠ its own trusted list | `ANCHOR_SELF_INCONSISTENT` |
| otherwise | `ok: true`, `anchored: true` |

There is **no hardcoded default path in `src/`** — the anchor path is a caller
argument. Resolution therefore needs no code change: the operator supplies

```
C:\ProgramData\Conductor\anchor\verifier-registry.anchor.json
```

and an absent or unreadable anchor already fails closed rather than falling back
to the in-tree copy. No fallback chain is introduced.

---

## 6. Non-destructive access verification (effective access, not explicit ACE inspection)

The r19 claim that `NT AUTHORITY\LOCAL SERVICE` "has no access" rested on
explicit ACE inspection alone. That is not a Windows access check: it ignores
inherited ACEs, group membership in the token, owner-implicit rights and
traverse rights. r20 re-tested the host read-only and non-elevated with
`GetEffectiveRightsFromAclW` over the full token SID set.

### 6.1 How execution-identity access must be established

For each path, evaluate the DACL (explicit and inherited ACEs) against every SID
that can appear in the execution identity's token, then union the results:

| Identity | Token SIDs that must be evaluated |
|---|---|
| `NT AUTHORITY\LOCAL SERVICE` | `S-1-5-19` (self), `S-1-1-0` Everyone, `S-1-5-32-545` Users, `S-1-5-6` SERVICE, `S-1-5-11` Authenticated Users, `S-1-2-0` LOCAL |
| `ASUSTUFLAPTOP\josho` (non-elevated) | the current filtered token's user SID plus every group SID from `WindowsIdentity.Groups` (the elevated Administrators SID is absent from the filtered token) |

Rules:

1. Use `GetEffectiveRightsFromAclW` (advapi32) against the DACL for each SID
   and OR the masks. Do not infer access from explicit ACEs alone.
2. Include inherited ACEs: `Get-Acl` returns them with `IsInherited = True`; also
   record `AreAccessRulesProtected` and each ACE's `InheritanceFlags` so a
   container-only ACE (`CI`) is not mistaken for a file ACE.
3. Check traverse on every ancestor (`C:\`, `C:\ProgramData`): `FILE_TRAVERSE`
   (`0x20`) or `SeChangeNotifyPrivilege`. `GetEffectiveRightsFromAclW` does not
   evaluate token privileges, so privilege-dependent traverse is `NOT_CHECKED`
   without elevation.
4. Account for owner-implicit rights: an owner receives implicit `WRITE_DAC` and
   `WRITE_OWNER` regardless of the DACL. `GetEffectiveRightsFromAclW` does not
   include them; record the owner separately.
5. Record anything that cannot be determined without elevation as `NOT_CHECKED`,
   never as a pass.

### 6.2 r20 measurements (read-only, non-elevated, 2026-12-23 HST)

Current process: `ASUSTUFLAPTOP\josho`, SID
`S-1-5-21-1217730253-1453791920-2689643377-1001`, elevated = False, Administrators
SID absent from the filtered token. `C:\ProgramData\Conductor` is absent.

| Path | Identity | Effective rights (DACL union) | Finding |
|---|---|---|---|
| `C:\` | LOCAL SERVICE | `0x001200AD` | Users ReadAndExecute (`0x001200A9`) + Authenticated Users (`0x001200AD`); includes `FILE_TRAVERSE` (`0x20`) |
| `C:\ProgramData` | LOCAL SERVICE | `0x001201BF` | **Access exists** via `BUILTIN\Users`: ReadAndExecute (`0x001200A9`) + Write (`0x00120116`) on the container. The r19 claim "LOCAL SERVICE has no access" is contradicted for `C:\ProgramData`. |
| `C:\ProgramData\Conductor` | LOCAL SERVICE | NOT_CHECKED | Path absent; no descriptor exists to evaluate. A child directory created with inheritance enabled would inherit `Users` ReadAndExecute `(OI)(CI)` and `Users` Write `(CI)`, so LOCAL SERVICE would have write/create on that child directory. `/inheritance:r` is therefore mandatory. |
| `C:\Users\josho\Conductor` | LOCAL SERVICE | `0x00000000` | No access (only SYSTEM, Administrators, josho ACEs) |
| `...\baseline\accountability\verifier-registry.anchor.json` | LOCAL SERVICE | `0x00000000` | No access |
| `C:\ProgramData` | josho (non-elevated) | `0x001F01FF` | FullControl |
| `...\verifier-registry.anchor.json` | josho (non-elevated) | `0x001F01FF` | FullControl; josho is also owner (implicit WRITE_DAC/WRITE_OWNER) |
| `C:\ProgramData` | elevated administrator | NOT_CHECKED | Cannot be evaluated without elevation; `BUILTIN\Administrators` has FullControl and can take ownership |
| LOCAL SERVICE token privileges (`SeChangeNotifyPrivilege`) | LOCAL SERVICE | NOT_CHECKED | Cannot inspect another identity's token non-elevated; documented Windows default grants bypass-traverse-checking |
| `C:\ProgramData\Conductor\anchor` after setup | LOCAL SERVICE / josho | NOT_CHECKED | Not applied; verify after the elevated procedure with the same effective-access method |

Measured `C:\ProgramData` ACEs: `CREATOR OWNER` (OI)(CI) inherit-only, `SYSTEM`
FullControl (OI)(CI), `Administrators` FullControl (OI)(CI), `Users`
ReadAndExecute+Synchronize (OI)(CI), `Users` Write (CI only). Owner is
`NT AUTHORITY\SYSTEM`; inheritance is already blocked (`protected=True`).

### 6.3 Verification procedure to run after setup

Read-only; evaluates descriptors, modifies nothing. Run non-elevated for the
josho row and with the same script for the LOCAL SERVICE SID set.

```powershell
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class ConductorEff {
  [StructLayout(LayoutKind.Sequential)]
  public struct TRUSTEE {
    public IntPtr pMultipleTrustee; public int MultipleTrusteeOperation;
    public int TrusteeForm; public int TrusteeType; public IntPtr ptstrName;
  }
  [DllImport("advapi32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
  public static extern uint GetEffectiveRightsFromAclW(IntPtr pAcl, ref TRUSTEE pTrustee, out uint pAccessRights);
  public static uint Get(byte[] aclBytes, byte[] sidBytes) {
    GCHandle hAcl = GCHandle.Alloc(aclBytes, GCHandleType.Pinned);
    GCHandle hSid = GCHandle.Alloc(sidBytes, GCHandleType.Pinned);
    try {
      TRUSTEE t = new TRUSTEE(); t.TrusteeForm = 0; t.TrusteeType = 0;
      t.ptstrName = hSid.AddrOfPinnedObject();
      uint rights; uint rc = GetEffectiveRightsFromAclW(hAcl.AddrOfPinnedObject(), ref t, out rights);
      if (rc != 0) throw new System.ComponentModel.Win32Exception((int)rc);
      return rights;
    } finally { hAcl.Free(); hSid.Free(); }
  }
}
"@

function Get-DaclBytes([string]$path) {
  $sd = (Get-Acl -LiteralPath $path).GetSecurityDescriptorBinaryForm()
  $rsd = New-Object System.Security.AccessControl.RawSecurityDescriptor($sd, 0)
  $acl = $rsd.DiscretionaryAcl
  $bytes = New-Object byte[] $acl.BinaryLength
  $acl.GetBinaryForm($bytes, 0)
  return $bytes
}
function Get-SidBytes([string]$sidStr) {
  $sid = New-Object System.Security.Principal.SecurityIdentifier($sidStr)
  $b = New-Object byte[] $sid.BinaryLength
  $sid.GetBinaryForm($b, 0)
  return $b
}

$lsSids = @("S-1-5-19","S-1-1-0","S-1-5-32-545","S-1-5-6","S-1-5-11","S-1-2-0")
$cur = [Security.Principal.WindowsIdentity]::GetCurrent()
$curSids = @($cur.User.Value) + @($cur.Groups | ForEach-Object { $_.Value })

foreach ($path in @("C:\", "C:\ProgramData", "C:\ProgramData\Conductor\anchor",
                    "C:\ProgramData\Conductor\anchor\verifier-registry.anchor.json")) {
  if (-not (Test-Path -LiteralPath $path)) { Write-Output "MISSING|$path"; continue }
  $dacl = Get-DaclBytes $path
  $ls = 0; foreach ($s in $lsSids) { $ls = $ls -bor [ConductorEff]::Get($dacl, (Get-SidBytes $s)) }
  $me = 0; foreach ($s in $curSids) { $me = $me -bor [ConductorEff]::Get($dacl, (Get-SidBytes $s)) }
  $a = Get-Acl -LiteralPath $path
  Write-Output ("{0}|owner={1}|protected={2}|LS=0x{3:X8}|CURRENT=0x{4:X8}" -f $path, $a.Owner, $a.AreAccessRulesProtected, $ls, $me)
  $a.Access | ForEach-Object { Write-Output ("  ACE|{0}|{1}|{2}|inherited={3}|flags={4}" -f $_.IdentityReference.Value, $_.AccessControlType, $_.FileSystemRights, $_.IsInherited, $_.InheritanceFlags) }
}
```

Expected after setup (to be confirmed, not assumed):

| Path | Identity | Expected |
|---|---|---|
| `anchor\` | `LOCAL SERVICE` | `0x00000000` (no allow ACE; write family denied) |
| `anchor\` | `josho` (non-elevated) | `ReadAndExecute` only (`0x001200A9`), no write family |
| each of 4 files | `LOCAL SERVICE` | `0x00000000` |
| each of 4 files | `josho` | `Read` only |
| `C:\ProgramData` | unchanged | `Sddl` and `Owner` identical to capture |

Ancestor check: `C:\ProgramData` SDDL/owner unchanged; traverse still allowed
(`0x001200AD` on `C:\`, `0x001201BF` on `C:\ProgramData`). Any row that cannot
be evaluated without elevation is recorded `NOT_CHECKED`.

### 6.4 Smallest independently reviewable operator procedure

One elevated session, one new directory, four copied files, no recursion, no
account creation:

1. Capture pre-state: `C:\ProgramData` SDDL/owner, target absent.
2. Create `C:\ProgramData\Conductor\anchor`, copy the four files, verify the
   four SHA-256 digests (manifest digest `be6ae3f3...`).
3. `takeown /F ... /A`; `icacls ... /inheritance:r`; grant SYSTEM and
   Administrators FullControl, josho ReadAndExecute; deny the write family
   (`WD,AD,WEA,WA,DE,DC`) to josho and LOCAL SERVICE on the directory and each
   file.
4. Capture post-state descriptors.
5. Run the effective-access check in 6.1/6.3 and record `NOT_CHECKED` items.
6. Rollback restores the four captured descriptors and removes the directory.

No script from the rejected recursive procedure is reused. The procedure is
reviewable as five commands plus one verification block; the only privileged
action is step 3.

---

## 7. Rollback

```powershell
$dst = 'C:\ProgramData\Conductor\anchor'
$cap = '<the capture directory printed in 3.1>'

# 1. Restore each captured descriptor and owner, using an explicit path map.
#    The capture writes a map file so no lossy tag-to-path inverse transform is
#    needed: a path containing an underscore would otherwise be mis-split.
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

# 2. Remove the trust store.
Remove-Item $dst -Recurse -Force
Remove-Item 'C:\ProgramData\Conductor' -Force -ErrorAction SilentlyContinue

# 3. Verify ProgramData is untouched.
(Get-Acl 'C:\ProgramData').Sddl -eq (Get-Content "$cap\programdata.sddl" -Raw).Trim()
```

Step 3.5 writes the `pathmap.txt` that step 1 consumes, so the two stay in sync
without any lossy tag-to-path transform.

Rollback is four descriptors plus one directory removal. No recursion into
`baseline\`, no descendant walk.

---

## 8. What this procedure does not do

- Does not modify `C:\ProgramData` itself.
- Does not modify `baseline\` or any existing Conductor artifact.
- Does not recurse.
- Does not create an account.
- Does not reuse any rejected ACL script.
- Does not defeat an elevated administrator.

---

## 9. Preservation (reconciled in r20)

| Item | Value |
|---|---|
| Test suite | 493 tests, 493 pass, 0 fail, exit 0 (r20) |
| Anchor digest | `4e587d78daadfa62...` unchanged |
| `C:\ProgramData\Conductor` | absent — not created |
| `C:\ProgramData` | unmodified, owner `NT AUTHORITY\SYSTEM`, inheritance blocked |
| Successor manifest | `be6ae3f3ca2b452391be...` unchanged; 9867 OK, 3 expected FAILED (`scripts/iso/file-broker.js`, `test/benchmarks.test.js`, `test/mechanical-limits.test.js`) |
| This procedure file | not in the frozen manifest (docs added after the freeze) |

No directory created, no ACL applied, no account created, no elevation, no live
inference, no production activation, no Graphify, no OpenCode/Ollama restoration.
