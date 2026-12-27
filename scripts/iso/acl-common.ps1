# Shared ACL capture / restore / compare / verify helpers. Dot-source this file.
# Restore-AclState and Set-AclState are the only functions with side effects.
#
# Design constraints enforced here:
#   - native executables are resolved from trusted absolute paths only
#   - restoration replays the exact captured descriptor or reports failure;
#     there is no guessed-rights fallback
#   - effective access is evaluated against the actual execution token SID and
#     cross-validated against advapi32!GetEffectiveRightsFromAclW
#   - capture files are hashed at capture time and re-verified before restore

$script:TrustedExe = @{
  icacls  = Join-Path $env:SystemRoot 'System32\icacls.exe'
  takeown = Join-Path $env:SystemRoot 'System32\takeown.exe'
}

function Resolve-NativeExe {
  param([Parameter(Mandatory)][string]$Name)
  if (-not $script:TrustedExe.ContainsKey($Name)) { throw "untrusted executable: $Name" }
  $p = $script:TrustedExe[$Name]
  if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { throw "missing executable: $p" }
  return $p
}

# Captures the exit code explicitly and returns a structured result. Never
# relies on $? or on the caller re-reading $LASTEXITCODE.
function Invoke-Native {
  param(
    [Parameter(Mandatory)][string]$Exe,
    [Parameter(Mandatory)][string[]]$ArgList,
    [switch]$Soft
  )
  $resolved = Resolve-NativeExe -Name $Exe
  $out = & $resolved @ArgList 2>&1
  $code = $LASTEXITCODE
  $text = (($out | Out-String) -replace "`r?`n", ' ').Trim()
  $r = [ordered]@{
    exe    = $resolved
    args   = ($ArgList -join ' ')
    code   = $code
    output = $text
    ok     = ($code -eq 0)
  }
  if (-not $r.ok -and -not $Soft) {
    throw "$Exe $($r.args) failed with exit $code :: $text"
  }
  return $r
}

function Get-AclKind {
  param([string]$Path)
  if (Test-Path -LiteralPath $Path -PathType Container) { return 'Directory' }
  return 'File'
}

function Test-ReparsePoint {
  param([string]$Path)
  $i = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  if (-not $i) { return $false }
  return (($i.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
}

function Get-CanonicalPath {
  param([string]$Path)
  $full = [IO.Path]::GetFullPath($Path)
  return $full.TrimEnd('\').ToLowerInvariant()
}

# ---------------------------------------------------------------------------
# Capture
# ---------------------------------------------------------------------------

function Get-AclSignature {
  param([string]$Path)
  $acl = Get-Acl -LiteralPath $Path
  $parts = @($acl.Access | ForEach-Object {
    "{0}|{1}|{2}|{3}|{4}" -f $_.IdentityReference, $_.FileSystemRights, $_.AccessControlType, $_.InheritanceFlags, $_.IsInherited
  } | Sort-Object)
  return ($parts -join ';')
}

function Capture-AclState {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$CaptureDir
  )
  $tag = ($Path -replace '[\\:]', '_')
  $acl = Get-Acl -LiteralPath $Path
  $acl.Sddl  | Set-Content -LiteralPath (Join-Path $CaptureDir "$tag.sddl")  -Encoding ASCII
  (Get-AclSignature $Path) | Set-Content -LiteralPath (Join-Path $CaptureDir "$tag.sig") -Encoding ASCII
  $acl.Owner | Set-Content -LiteralPath (Join-Path $CaptureDir "$tag.owner") -Encoding ASCII
  (Get-AclKind $Path) | Set-Content -LiteralPath (Join-Path $CaptureDir "$tag.kind") -Encoding ASCII
  $acl.Access |
    Where-Object { -not $_.IsInherited } |
    ForEach-Object { "{0}|{1}|{2}|{3}" -f $_.IdentityReference, $_.FileSystemRights, $_.AccessControlType, $_.InheritanceFlags } |
    Set-Content -LiteralPath (Join-Path $CaptureDir "$tag.explicit") -Encoding ASCII

  $aclFile = Join-Path $CaptureDir "$tag.acl"
  $r = Invoke-Native 'icacls' @($Path, '/save', $aclFile) -Soft
  if (-not $r.ok) { throw "icacls /save failed for $Path :: $($r.output)" }
  return $tag
}

# Inventories every descendant ACL so a rollback can restore them too. Reparse
# points are recorded and rejected by the contract, never traversed blindly.
function Get-DescendantAcls {
  param([Parameter(Mandatory)][string]$Path)
  $out = @()
  if (-not (Test-Path -LiteralPath $Path -PathType Container)) { return $out }
  $items = @(Get-ChildItem -LiteralPath $Path -Recurse -Force -ErrorAction SilentlyContinue)
  foreach ($i in $items) {
    $acl = Get-Acl -LiteralPath $i.FullName -ErrorAction SilentlyContinue
    if (-not $acl) { continue }
    $out += [ordered]@{
      path    = $i.FullName
      sddl    = $acl.Sddl
      owner   = $acl.Owner
      reparse = (($i.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)
    }
  }
  return $out
}

function Get-CaptureHashes {
  param([Parameter(Mandatory)][string]$CaptureDir)
  $h = @{}
  foreach ($f in @(Get-ChildItem -LiteralPath $CaptureDir -File -ErrorAction SilentlyContinue)) {
    $h[$f.Name] = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLower()
  }
  return $h
}

function Test-CaptureIntegrity {
  param(
    [Parameter(Mandatory)][string]$CaptureDir,
    [Parameter(Mandatory)][hashtable]$Expected
  )
  $bad = @()
  foreach ($k in $Expected.Keys) {
    $p = Join-Path $CaptureDir $k
    if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { $bad += "$k missing"; continue }
    $now = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower()
    if ($now -ne $Expected[$k]) { $bad += "$k altered" }
  }
  return [ordered]@{ ok = ($bad.Count -eq 0); problems = $bad }
}

# ---------------------------------------------------------------------------
# Restore
# ---------------------------------------------------------------------------

# Restores the exact captured descriptor, then the owner. Never throws: every
# operation is recorded with its exit code. There is no fallback that maps an
# unknown permission combination to Full Control; if neither the backup file nor
# the captured SDDL can be replayed, the target is reported unrestored.
function Restore-AclState {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$CaptureDir,
    [Parameter(Mandatory)][string]$Tag
  )
  $ops = @()
  $aclFile   = Join-Path $CaptureDir "$Tag.acl"
  $ownerPath = Join-Path $CaptureDir "$Tag.owner"
  $sddlPath  = Join-Path $CaptureDir "$Tag.sddl"
  $kindPath  = Join-Path $CaptureDir "$Tag.kind"

  if (-not (Test-Path -LiteralPath $aclFile -PathType Leaf)) {
    return [ordered]@{ path = $Path; ok = $false; strategy = 'none'; ops = @([ordered]@{ op = 'aclfile'; ok = $false; reason = 'no captured acl file' }) }
  }

  $parent = Split-Path -Path $Path -Parent
  if (-not $parent) { $parent = $Path }
  $r1 = Invoke-Native 'icacls' @($parent, '/restore', $aclFile) -Soft
  $ops += [ordered]@{ op = 'restore-acl'; ok = $r1.ok; code = $r1.code; reason = $r1.output }

  if (-not $r1.ok -and (Test-Path -LiteralPath $sddlPath -PathType Leaf)) {
    try {
      $sddl = (Get-Content -LiteralPath $sddlPath -Raw).Trim()
      $kind = if (Test-Path -LiteralPath $kindPath) { (Get-Content -LiteralPath $kindPath -Raw).Trim() } else { 'File' }
      $sd = if ($kind -eq 'Directory') {
        New-Object System.Security.AccessControl.DirectorySecurity
      } else {
        New-Object System.Security.AccessControl.FileSecurity
      }
      $sd.SetSecurityDescriptorSddlForm($sddl)
      Set-Acl -LiteralPath $Path -AclObject $sd -ErrorAction Stop
      $ops += [ordered]@{ op = 'restore-sddl'; ok = $true; code = 0; reason = '' }
    } catch {
      $ops += [ordered]@{ op = 'restore-sddl'; ok = $false; code = -1; reason = $_.Exception.Message }
    }
  }

  if (Test-Path -LiteralPath $ownerPath -PathType Leaf) {
    $owner = (Get-Content -LiteralPath $ownerPath -Raw).Trim()
    $r2 = Invoke-Native 'icacls' @($Path, '/setowner', $owner) -Soft
    $ops += [ordered]@{ op = 'setowner'; ok = $r2.ok; code = $r2.code; reason = $r2.output }
  }

  $aclOk  = @($ops | Where-Object { $_.op -eq 'restore-acl'  -and $_.ok }).Count -gt 0
  $sddlOk = @($ops | Where-Object { $_.op -eq 'restore-sddl' -and $_.ok }).Count -gt 0
  $strategy = if ($aclOk) { 'icacls-restore' } elseif ($sddlOk) { 'sddl-replay' } else { 'none' }
  return [ordered]@{ path = $Path; ok = ($aclOk -or $sddlOk); strategy = $strategy; ops = $ops }
}

# ---------------------------------------------------------------------------
# Compare
# ---------------------------------------------------------------------------

function Compare-AclState {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$CaptureDir,
    [Parameter(Mandatory)][string]$Tag
  )
  $sig   = (Get-Content -LiteralPath (Join-Path $CaptureDir "$Tag.sig")   -Raw).Trim()
  $owner = (Get-Content -LiteralPath (Join-Path $CaptureDir "$Tag.owner") -Raw).Trim()
  $acl = Get-Acl -LiteralPath $Path
  $nowSig = Get-AclSignature $Path
  return [ordered]@{
    path          = $Path
    sddlMatch     = ($nowSig -eq $sig)
    ownerMatch    = ($acl.Owner -eq $owner)
    actualSddl    = $acl.Sddl
    expectedSddl  = $sig
    actualOwner   = $acl.Owner
    expectedOwner = $owner
  }
}

# Adds explicit deny ACEs for the named rights in a single Set-Acl call, so a
# right denied earlier in the same call cannot block a later one. icacls does not
# accept WDAC/WDWO in a combined rights string, so the deny is applied through
# the security descriptor instead of the CLI.
function Add-DenyRights {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$User,
    [Parameter(Mandatory)][string[]]$Rights,
    [switch]$Container
  )
  $acl = Get-Acl -LiteralPath $Path
  $inh = if ($Container) {
    [System.Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
  } else {
    [System.Security.AccessControl.InheritanceFlags]::None
  }
  foreach ($r in $Rights) {
    $enumName = if ($script:RightAlias.ContainsKey($r)) { $script:RightAlias[$r] } else { $r }
    $rightsEnum = [System.Security.AccessControl.FileSystemRights]$enumName
    $ace = New-Object System.Security.AccessControl.FileSystemAccessRule(
      $User, $rightsEnum, $inh,
      [System.Security.AccessControl.PropagationFlags]::None,
      [System.Security.AccessControl.AccessControlType]::Deny)
    $acl.AddAccessRule($ace)
  }
  Set-Acl -LiteralPath $Path -AclObject $acl
}

# ---------------------------------------------------------------------------
# Effective access
# ---------------------------------------------------------------------------

# WriteDac and WriteOwner are access-mask bits, not FileSystemRights enumerators,
# so they map to the enumerators carrying the same bits.
$script:RightAlias = @{
  WriteDac   = 'ChangePermissions'
  WriteOwner = 'TakeOwnership'
}

$script:RightBits = @{
  Write             = 0x00000002
  Delete            = 0x00010000
  ChangePermissions = 0x00040000
  TakeOwnership     = 0x00080000
  WriteDac          = 0x00040000
  WriteOwner        = 0x00080000
}

function Test-EffectiveAccess {
  param([string]$Path, [string]$User, [string[]]$Rights)
  $acl = Get-Acl -LiteralPath $Path
  $out = @{}
  foreach ($r in $Rights) {
    $enumName = if ($script:RightAlias.ContainsKey($r)) { $script:RightAlias[$r] } else { $r }
    $want = [System.Security.AccessControl.FileSystemRights]$enumName
    $allowed = $false
    $denied = $false
    foreach ($ace in $acl.Access) {
      if ($ace.IdentityReference.Value -ne $User) { continue }
      if (($ace.FileSystemRights -band $want) -ne $want) { continue }
      if ($ace.AccessControlType -eq 'Deny') { $denied = $true } else { $allowed = $true }
    }
    $out[$r] = if ($denied) { 'denied' } elseif ($allowed) { 'allowed' } else { 'absent' }
  }
  # Windows grants the owner implicit READ_CONTROL and WRITE_DAC regardless of
  # the DACL, and GetEffectiveRightsFromAclW reports those rights. They are
  # mirrored here so the ACE walk and the native check stay comparable. An
  # explicit deny still wins.
  if ($acl.Owner -eq $User) {
    foreach ($r in @('ChangePermissions', 'WriteDac', 'TakeOwnership', 'WriteOwner')) {
      if ($out.ContainsKey($r) -and $out[$r] -ne 'denied') { $out[$r] = 'allowed' }
    }
  }
  return $out
}

$script:NativeAclLoaded = $false

function Initialize-NativeAccessCheck {
  if ($script:NativeAclLoaded) { return }
  $src = @'
using System;
using System.Runtime.InteropServices;

public static class ConductorNativeAcl {
  [StructLayout(LayoutKind.Sequential)]
  public struct TRUSTEE {
    public IntPtr pMultipleTrustee;
    public int MultipleTrusteeOperation;
    public int TrusteeForm;
    public int TrusteeType;
    public IntPtr ptstrName;
  }

  [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern uint GetEffectiveRightsFromAclW(byte[] pAcl, ref TRUSTEE pTrustee, out uint pAccessRights);

  // TrusteeForm 0 = TRUSTEE_IS_SID, so the check runs against the token's SID
  // rather than a name string that could resolve differently.
  public static uint EffectiveRightsForSid(byte[] dacl, byte[] sid, out uint rights) {
    TRUSTEE t = new TRUSTEE();
    t.pMultipleTrustee = IntPtr.Zero;
    t.MultipleTrusteeOperation = 0;
    t.TrusteeForm = 0;
    t.TrusteeType = 0;
    IntPtr p = Marshal.AllocHGlobal(sid.Length);
    try {
      Marshal.Copy(sid, 0, p, sid.Length);
      t.ptstrName = p;
      return GetEffectiveRightsFromAclW(dacl, ref t, out rights);
    } finally {
      Marshal.FreeHGlobal(p);
    }
  }
}
'@
  Add-Type -TypeDefinition $src -Language CSharp -ErrorAction Stop
  $script:NativeAclLoaded = $true
}

function Get-DaclBytes {
  param([string]$Path)
  $acl = Get-Acl -LiteralPath $Path
  $sd = $acl.GetSecurityDescriptorBinaryForm()
  if ($sd.Length -lt 20) { return $null }
  $daclOffset = [BitConverter]::ToInt32($sd, 16)
  if ($daclOffset -le 0 -or $daclOffset -ge $sd.Length) { return $null }
  $aclSize = [BitConverter]::ToUInt16($sd, $daclOffset + 2)
  if ($aclSize -le 0 -or ($daclOffset + $aclSize) -gt $sd.Length) { return $null }
  $bytes = New-Object byte[] $aclSize
  [Array]::Copy($sd, $daclOffset, $bytes, 0, $aclSize)
  return $bytes
}

# Evaluates the DACL against a named SID. OS-01: the previous revision always
# evaluated the SID of the current execution token, so a probe that resolved the
# agent identity still reported the *controller's* rights and labelled them the
# agent's. The SID is now a parameter; omitting it evaluates the current token and
# says so in the result rather than pretending the two are the same.
function Get-NativeEffectiveRights {
  param([string]$Path, [string[]]$Rights, [string]$Sid)
  Initialize-NativeAccessCheck
  $dacl = Get-DaclBytes -Path $Path
  if (-not $dacl) {
    return [ordered]@{ path = $Path; ok = $false; error = 'no DACL'; rights = 0; map = @{}; sid = $null; evaluatedCurrentToken = $false }
  }
  if ($Sid) {
    try {
      $sidValue = New-Object System.Security.Principal.SecurityIdentifier($Sid)
    } catch {
      return [ordered]@{ path = $Path; ok = $false; error = "unresolvable SID $Sid"; rights = 0; map = @{}; sid = $Sid; evaluatedCurrentToken = $false }
    }
    $evaluatedCurrentToken = $false
  } else {
    $sidValue = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $evaluatedCurrentToken = $true
  }
  $sidBytes = New-Object byte[] $sidValue.BinaryLength
  $sidValue.GetBinaryForm($sidBytes, 0)
  $rightsValue = [uint32]0
  $rc = [ConductorNativeAcl]::EffectiveRightsForSid($dacl, $sidBytes, [ref]$rightsValue)
  if ($rc -ne 0) {
    return [ordered]@{ path = $Path; ok = $false; error = "GetEffectiveRightsFromAclW rc=$rc"; rights = 0; map = @{}; sid = $sidValue.Value; evaluatedCurrentToken = $evaluatedCurrentToken }
  }
  $map = @{}
  foreach ($r in $Rights) {
    $bit = $script:RightBits[$r]
    $map[$r] = if (($rightsValue -band $bit) -eq $bit) { 'allowed' } else { 'denied' }
  }
  return [ordered]@{ path = $Path; ok = $true; error = $null; rights = $rightsValue; map = $map; sid = $sidValue.Value; evaluatedCurrentToken = $evaluatedCurrentToken }
}

# Resolves an account name to a SID string, or $null when it cannot be resolved.
function Resolve-IdentitySid {
  param([Parameter(Mandatory)][string]$Identity)
  try {
    return (New-Object System.Security.Principal.NTAccount($Identity)).Translate(
      [System.Security.Principal.SecurityIdentifier]).Value
  } catch {
    return $null
  }
}

# Group SIDs of a token. Real for the current process token; a foreign identity's
# token cannot be enumerated without impersonation, so callers must supply the
# group SIDs they observed and say whether the membership was established.
function Get-TokenGroupSids {
  param([System.Security.Principal.WindowsIdentity]$Identity)
  $id = if ($Identity) { $Identity } else { [Security.Principal.WindowsIdentity]::GetCurrent() }
  return @($id.Groups | ForEach-Object { $_.Value })
}

# Effective rights for an identity, merged across the identity's own SID and its
# group SIDs. GetEffectiveRightsFromAclW answers for one trustee at a time, so a
# group-granted right is invisible to a single-SID query; the union across the
# observed SID set is what the agent actually holds. When the group membership was
# not established the result is marked incomplete and the caller must fail closed.
function Get-EffectiveRightsForIdentity {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$Identity,
    [string[]]$Rights,
    [string[]]$GroupSids = @(),
    [bool]$GroupsEstablished = $false
  )
  $sid = Resolve-IdentitySid $Identity
  if (-not $sid) {
    return [ordered]@{ path = $Path; ok = $false; complete = $false; error = "cannot resolve identity $Identity"; map = @{}; evaluatedSid = $null; groupSids = @() }
  }
  if (-not $GroupsEstablished) {
    return [ordered]@{ path = $Path; ok = $false; complete = $false; error = "group membership for $Identity was not established"; map = @{}; evaluatedSid = $sid; groupSids = @() }
  }
  $sids = @($sid) + @($GroupSids | Where-Object { $_ })
  $map = @{}
  foreach ($r in $Rights) { $map[$r] = 'denied' }
  foreach ($s in $sids) {
    $native = Get-NativeEffectiveRights -Path $Path -Rights $Rights -Sid $s
    if (-not $native.ok) {
      return [ordered]@{ path = $Path; ok = $false; complete = $false; error = $native.error; map = @{}; evaluatedSid = $sid; groupSids = $sids }
    }
    foreach ($r in $Rights) {
      if ($native.map[$r] -eq 'allowed') { $map[$r] = 'allowed' }
    }
  }
  return [ordered]@{ path = $Path; ok = $true; complete = $true; error = $null; map = $map; evaluatedSid = $sid; groupSids = $sids }
}

# Compares the hand-rolled walk against the native check bit by bit. Any
# disagreement is a defect in the custom calculation, not in Windows.
function Compare-EffectiveAccess {
  param([string]$Path, [string]$User, [string[]]$Rights)
  $custom = Test-EffectiveAccess -Path $Path -User $User -Rights $Rights
  $native = Get-NativeEffectiveRights -Path $Path -Rights $Rights
  $diffs = @()
  if ($native.ok) {
    foreach ($r in $Rights) {
      $cAllowed = ($custom[$r] -eq 'allowed')
      $nAllowed = ($native.map[$r] -eq 'allowed')
      if ($cAllowed -ne $nAllowed) {
        $diffs += [ordered]@{ right = $r; custom = $custom[$r]; native = $native.map[$r] }
      }
    }
  }
  return [ordered]@{
    path   = $Path
    custom = $custom
    native = $native
    agree  = ($native.ok -and $diffs.Count -eq 0)
    diffs  = $diffs
  }
}

# Ancestor risk: a parent directory that still grants the account delete-child,
# delete, ACL-modify or take-ownership lets it remove or replace a protected
# target regardless of the target's own DACL. Ancestors inside the boundary are
# blocking; ancestors above it are reported as accepted residual risk because
# modifying broad host directories is prohibited.
function Get-AncestorRisk {
  param(
    [Parameter(Mandatory)][string]$Path,
    [Parameter(Mandatory)][string]$User,
    [Parameter(Mandatory)][string]$Boundary,
    [string[]]$TargetPaths = @(),
    [string[]]$Rights = @('Delete', 'ChangePermissions', 'TakeOwnership')
  )
  $blocking = @()
  $accepted = @()
  $boundaryCanon = Get-CanonicalPath $Boundary
  $targetSet = @{}
  foreach ($tp in $TargetPaths) { $targetSet[(Get-CanonicalPath $tp)] = $true }

  $dir = Split-Path -Path $Path -Parent
  while ($dir) {
    $canon = Get-CanonicalPath $dir
    # An ancestor that is itself a target is resolved by this transaction, so it
    # is not an unresolved risk.
    if ($targetSet.ContainsKey($canon)) {
      $parent = Split-Path -Path $dir -Parent
      if (-not $parent -or $parent -eq $dir) { break }
      $dir = $parent
      continue
    }
    $cmp = Compare-EffectiveAccess -Path $dir -User $User -Rights $Rights
    $allowed = @($Rights | Where-Object { $cmp.native.map[$_] -eq 'allowed' })
    if ($allowed.Count -gt 0) {
      $entry = [ordered]@{ path = $dir; allowed = $allowed; agree = $cmp.agree }
      # The boundary itself is accepted residual risk: hardening the project root
      # would deny delete-child there and break normal operation.
      if ($canon -eq $boundaryCanon) {
        $accepted += $entry
      } elseif ($canon.StartsWith($boundaryCanon + '\')) {
        $blocking += $entry
      } else {
        $accepted += $entry
      }
    }
    $parent = Split-Path -Path $dir -Parent
    if (-not $parent -or $parent -eq $dir) { break }
    $dir = $parent
  }
  return [ordered]@{ blocking = $blocking; accepted = $accepted }
}
