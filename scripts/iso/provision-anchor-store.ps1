# Conductor protected trust store — production provisioning (r27).
#
# EXECUTABLE, NOT EXECUTED. Provisions C:\ProgramData\Conductor\anchor with the
# descriptor established in Option B, and refuses to touch the production target
# unless it is explicitly authorized AND elevated.
#
#   powershell -File provision-anchor-store.ps1
#       -> dry run; prints the plan, mutates nothing, needs no authorization and
#          no elevation, including when the target is the production path
#
#   ... -Apply -TargetRoot <temp>            (fixture validation, no elevation)
#   ... -Apply -AuthorizeProduction          (elevated, operator only)
#   ... -Rollback -TargetRoot <temp>         (non-recursive, identity-verified)
#   ... -ProtectTrialObjects                 (trial key, artifact, consumption dir)
#
# Conformance points implemented here, each independently checked:
#   C1 four pinned trust files, creation-time descriptors, source and destination
#      hashes verified independently
#   C2 production objects owned by BUILTIN\Administrators, not the operator
#   C3 expected descriptors generated from constants, never read back from the
#      objects under verification
#   C4 pre-existing production target refused; rollback never deletes a
#      pre-existing object and never follows a substituted path
#   C5 dry run permitted without production authorization or elevation
#   C6 operational access verified under the real LOCAL SERVICE identity through
#      the OS access-check engine, not an operator-owned fixture task
#   C7 every mandatory result is ANDed into the success condition
#   C8 journal protected at creation; rollback validates path and file identity
#
# PowerShell 5.1: System.IO.FileSystemAclExtensions is absent and is not used.
# Directories use Directory.CreateDirectory(String, DirectorySecurity); files use
# the FileStream(FileMode, FileSystemRights, FileShare, Int32, FileOptions,
# FileSecurity) overload, so the descriptor applies at creation with no writable
# interval. File.Replace always receives a real backup path.
#
# Exit codes: 0 ok, 1 verification failure, 2 refused, 3 rollback refusal.

param(
  [string]$TargetRoot = 'C:\ProgramData\Conductor\anchor',
  [string]$JournalPath = '',
  [string]$Owner = '',
  [switch]$Apply,
  [switch]$AuthorizeProduction,
  [switch]$Rollback,
  [switch]$ProtectTrialObjects,
  [switch]$RegisterTask,
  [switch]$AuthorizeTaskOverwrite,
  [string]$TaskName = 'ConductorAnchorStoreVerify',
  [switch]$EmitJson
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$PRODUCTION_ROOT = 'C:\ProgramData\Conductor\anchor'
$results = New-Object System.Collections.Generic.List[object]
function Step([string]$id, [bool]$ok, [string]$detail) {
  $results.Add([ordered]@{ id = $id; ok = $ok; detail = $detail })
  Write-Host ("{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail)
}
function Refuse([string]$code, [string]$detail) {
  $out = [ordered]@{ ok = $false; code = $code; detail = $detail; steps = $results }
  if ($EmitJson) { $out | ConvertTo-Json -Depth 6 } else { Write-Host ("REFUSED {0} {1}" -f $code, $detail) }
  exit 2
}

$src = @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class ConductorStoreId {
  [StructLayout(LayoutKind.Sequential)]
  public struct FILE_ID_INFO {
    public ulong VolumeSerialNumber;
    public ulong FileIdLow;
    public ulong FileIdHigh;
  }

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr templ);

  [DllImport("kernel32.dll", SetLastError = true)]
  public static extern bool GetFileInformationByHandleEx(SafeFileHandle h, int cls, out FILE_ID_INFO info, uint size);

  public static string Identity(string path) {
    SafeFileHandle h = CreateFileW(path, 0, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero);
    if (h.IsInvalid) { h.Dispose(); return null; }
    try {
      FILE_ID_INFO info;
      if (!GetFileInformationByHandleEx(h, 18, out info, 24)) { return null; }
      return info.VolumeSerialNumber.ToString("x16") + ":" + info.FileIdHigh.ToString("x16") + info.FileIdLow.ToString("x16");
    } finally { h.Dispose(); }
  }
}

public static class ConductorAccessCheck {
  [StructLayout(LayoutKind.Sequential)]
  public struct AUTHZ_ACCESS_REQUEST {
    public uint DesiredAccess;
    public IntPtr PrincipalSelfSid;
    public IntPtr ObjectTypeList;
    public uint ObjectTypeListLength;
    public IntPtr OptionalArguments;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct AUTHZ_ACCESS_REPLY {
    public uint ResultListLength;
    public IntPtr GrantedAccessMask;
    public IntPtr SaclEvaluationResults;
    public IntPtr Error;
  }

  [DllImport("authz.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  public static extern bool AuthzInitializeResourceManager(uint flags, IntPtr dyn, IntPtr comp, IntPtr free, string name, out IntPtr rm);

  [DllImport("authz.dll", SetLastError = true)]
  public static extern bool AuthzInitializeContextFromSid(uint flags, IntPtr sid, IntPtr rm, IntPtr expiration, long identifier, IntPtr dynArgs, out IntPtr ctx);

  [DllImport("authz.dll", SetLastError = true)]
  public static extern bool AuthzAccessCheck(uint flags, IntPtr ctx, ref AUTHZ_ACCESS_REQUEST req, IntPtr audit, IntPtr sd, IntPtr[] optSd, uint optCount, ref AUTHZ_ACCESS_REPLY reply, IntPtr results);

  [DllImport("authz.dll")]
  public static extern bool AuthzFreeContext(IntPtr ctx);

  [DllImport("authz.dll")]
  public static extern bool AuthzFreeResourceManager(IntPtr rm);

  // Real OS access check for an arbitrary SID against a binary security
  // descriptor. AuthzInitializeContextFromSid with flags 0 resolves the SID and
  // includes its group memberships, so the answer comes from the access-check
  // engine rather than from arithmetic over the ACE list.
  public static long Check(string sddl, string sidString, uint desired) {
    IntPtr rm = IntPtr.Zero, ctx = IntPtr.Zero, sid = IntPtr.Zero, sd = IntPtr.Zero;
    IntPtr granted = IntPtr.Zero, err = IntPtr.Zero;
    try {
      // AUTHZ_RM_FLAG_NO_AUDIT (0x1). Without it the resource manager demands
      // SeSecurityPrivilege and fails with ERROR_PRIVILEGE_NOT_HELD (1314) for a
      // non-elevated caller. No audit is requested here, so the flag is correct.
      if (!AuthzInitializeResourceManager(1, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, "ConductorStoreCheck", out rm)) return -1;
      var sidObj = new System.Security.Principal.SecurityIdentifier(sidString);
      byte[] sidBytes = new byte[sidObj.BinaryLength];
      sidObj.GetBinaryForm(sidBytes, 0);
      sid = Marshal.AllocHGlobal(sidBytes.Length);
      Marshal.Copy(sidBytes, 0, sid, sidBytes.Length);
      if (!AuthzInitializeContextFromSid(0, sid, rm, IntPtr.Zero, 0, IntPtr.Zero, out ctx)) return -2;

      var sdObj = new System.Security.AccessControl.CommonSecurityDescriptor(true, false, sddl);
      byte[] sdBytes = new byte[sdObj.BinaryLength];
      sdObj.GetBinaryForm(sdBytes, 0);
      sd = Marshal.AllocHGlobal(sdBytes.Length);
      Marshal.Copy(sdBytes, 0, sd, sdBytes.Length);

      granted = Marshal.AllocHGlobal(4);
      err = Marshal.AllocHGlobal(4);
      Marshal.WriteInt32(granted, 0);
      Marshal.WriteInt32(err, 0);

      var req = new AUTHZ_ACCESS_REQUEST();
      req.DesiredAccess = desired;
      var reply = new AUTHZ_ACCESS_REPLY();
      reply.ResultListLength = 1;
      reply.GrantedAccessMask = granted;
      reply.Error = err;

      if (!AuthzAccessCheck(0, ctx, ref req, IntPtr.Zero, sd, null, 0, ref reply, IntPtr.Zero)) return -3;
      return (long)Marshal.ReadInt32(granted);
    } finally {
      if (granted != IntPtr.Zero) Marshal.FreeHGlobal(granted);
      if (err != IntPtr.Zero) Marshal.FreeHGlobal(err);
      if (sd != IntPtr.Zero) Marshal.FreeHGlobal(sd);
      if (sid != IntPtr.Zero) Marshal.FreeHGlobal(sid);
      if (ctx != IntPtr.Zero) AuthzFreeContext(ctx);
      if (rm != IntPtr.Zero) AuthzFreeResourceManager(rm);
    }
  }
}
'@
Add-Type -TypeDefinition $src -Language CSharp

$sys = [System.Security.Principal.SecurityIdentifier]'S-1-5-18'
$ls = [System.Security.Principal.SecurityIdentifier]'S-1-5-19'

$isAdmin = (New-Object Security.Principal.WindowsPrincipal(
  [Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)

$targetFull = [System.IO.Path]::GetFullPath($TargetRoot)
$isProduction = ($targetFull.TrimEnd('\') -ieq $PRODUCTION_ROOT.TrimEnd('\'))

# C2: production objects are owned by BUILTIN\Administrators. A fixture root,
# which cannot assign that owner without elevation, uses the current user and
# records the substitution rather than hiding it.
if (-not $Owner) {
  if ($isProduction) { $Owner = 'BUILTIN\Administrators' }
  else { $Owner = "$env:COMPUTERNAME\$env:USERNAME" }
}
$ownerSid = (New-Object System.Security.Principal.NTAccount($Owner)).Translate([System.Security.Principal.SecurityIdentifier])

$parent = Split-Path -Parent $targetFull
if (-not $JournalPath) { $JournalPath = Join-Path (Split-Path -Parent $parent) 'provision-journal.json' }
$journalFull = [System.IO.Path]::GetFullPath($JournalPath)

$targetPrefix = $targetFull.TrimEnd('\') + '\'
if ($journalFull.StartsWith($targetPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or
    $journalFull.TrimEnd('\') -ieq $targetFull.TrimEnd('\')) {
  Refuse 'JOURNAL_INSIDE_TARGET' $journalFull
}

# ---------------------------------------------------------------- descriptors
# C3: expected descriptors are built from constants. Nothing below reads an ACL
# from the object it is about to verify.
$LS_DIR_RIGHTS = 0x001000A0
$LS_FILE_RIGHTS = 0x00120089
$FULL = 0x001F01FF
$DIR_INHERIT = 3

function New-Expected([string]$ownerSidValue, [object[]]$aces) {
  $list = @($aces | ForEach-Object {
    '{0}|{1}|{2}|{3}' -f $_.sid, $_.rights, 'Allow', $_.inherit
  }) | Sort-Object
  return [ordered]@{
    owner = $ownerSidValue
    protected = $true
    denyCount = 0
    aces = ($list -join ';')
  }
}

$expectedParent = New-Expected $ownerSid.Value @(
  @{ sid = $sys.Value; rights = $FULL; inherit = $DIR_INHERIT },
  @{ sid = $ownerSid.Value; rights = $FULL; inherit = $DIR_INHERIT }
)
$expectedAnchor = New-Expected $ownerSid.Value @(
  @{ sid = $sys.Value; rights = $FULL; inherit = $DIR_INHERIT },
  @{ sid = $ownerSid.Value; rights = $FULL; inherit = $DIR_INHERIT },
  @{ sid = $ls.Value; rights = $LS_DIR_RIGHTS; inherit = 0 }
)
$expectedFile = New-Expected $ownerSid.Value @(
  @{ sid = $sys.Value; rights = $FULL; inherit = 0 },
  @{ sid = $ownerSid.Value; rights = $FULL; inherit = 0 },
  @{ sid = $ls.Value; rights = $LS_FILE_RIGHTS; inherit = 0 }
)

function New-StoreDirSecurity {
  $sd = New-Object System.Security.AccessControl.DirectorySecurity
  $sd.SetOwner($ownerSid)
  $sd.SetAccessRuleProtection($true, $false)
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ownerSid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  return $sd
}

function New-AnchorDirSecurity {
  $sd = New-StoreDirSecurity
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ls, [System.Security.AccessControl.FileSystemRights]$LS_DIR_RIGHTS, 'None', 'None', 'Allow')))
  return $sd
}

function New-FileSecurity {
  $fsd = New-Object System.Security.AccessControl.FileSecurity
  $fsd.SetOwner($ownerSid)
  $fsd.SetAccessRuleProtection($true, $false)
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'None', 'None', 'Allow')))
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ownerSid, 'FullControl', 'None', 'None', 'Allow')))
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ls, [System.Security.AccessControl.FileSystemRights]$LS_FILE_RIGHTS, 'None', 'None', 'Allow')))
  return $fsd
}

function Get-Actual($acl) {
  $deny = @($acl.Access | Where-Object { $_.AccessControlType -eq 'Deny' })
  $aces = @($acl.Access | ForEach-Object {
    '{0}|{1}|{2}|{3}' -f $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value,
      [int]$_.FileSystemRights, $_.AccessControlType, [int]$_.InheritanceFlags
  }) | Sort-Object
  # The owner is compared as a SID: Get-Acl reports an account name, and a name
  # comparison would fail on any localization or alias difference.
  $ownerValue = $acl.Owner
  try { $ownerValue = (New-Object System.Security.Principal.NTAccount($acl.Owner)).Translate([System.Security.Principal.SecurityIdentifier]).Value } catch { }
  return [ordered]@{
    owner = $ownerValue
    protected = $acl.AreAccessRulesProtected
    denyCount = $deny.Count
    aces = ($aces -join ';')
  }
}

function Compare-Descriptor($expected, $actual) {
  if ($expected.owner -ne $actual.owner) { return "OWNER_MISMATCH expected=$($expected.owner) actual=$($actual.owner)" }
  if ($actual.protected -ne $true) { return 'INHERITANCE_NOT_REMOVED' }
  if ($actual.denyCount -ne 0) { return 'DENY_ACE_PRESENT' }
  if ($expected.aces -ne $actual.aces) { return 'ACE_MISMATCH' }
  return $null
}

# ---------------------------------------------------------------- journal (C8)
function New-JournalSecurity {
  $fsd = New-Object System.Security.AccessControl.FileSecurity
  $fsd.SetOwner($ownerSid)
  $fsd.SetAccessRuleProtection($true, $false)
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'None', 'None', 'Allow')))
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ownerSid, 'FullControl', 'None', 'None', 'Allow')))
  return $fsd
}

function Write-Journal([string]$path, $payload) {
  $tmp = "$path.tmp"
  $bytes = [Text.Encoding]::UTF8.GetBytes(($payload | ConvertTo-Json -Depth 8))
  if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force }
  $s = New-Object System.IO.FileStream($tmp, [System.IO.FileMode]::CreateNew, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.IO.FileShare]::None, 4096, [System.IO.FileOptions]::WriteThrough, (New-JournalSecurity))
  try { $s.Write($bytes, 0, $bytes.Length); $s.Flush($true) } finally { $s.Dispose() }
  if (Test-Path -LiteralPath $path) {
    [System.IO.File]::Replace($tmp, $path, "$path.bak")
  } else {
    [System.IO.File]::Move($tmp, $path)
  }
}

function Read-Journal([string]$path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  return (Get-Content -LiteralPath $path -Raw | ConvertFrom-Json)
}

# ---------------------------------------------------------------- trial objects
# Protects only the three authorized trial objects. The evidence directory's own
# inheritance is left alone: stripping it would change permissions on unrelated
# historical evidence that this trial has no authority over.
if ($ProtectTrialObjects) {
  $ev = [System.IO.Path]::GetFullPath((Join-Path (Get-Location) 'evidence'))
  $key = Join-Path $ev 'qualification-authorization.key'
  $art = Join-Path $ev 'kilo-anonymous-qualification-authorization.json'
  $cons = Join-Path $ev 'qualification-consumption'
  $trialSd = New-Object System.Security.AccessControl.FileSecurity
  $trialSd.SetOwner($ownerSid)
  $trialSd.SetAccessRuleProtection($true, $false)
  $trialSd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'None', 'None', 'Allow')))
  $trialSd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ownerSid, 'FullControl', 'None', 'None', 'Allow')))
  foreach ($p in @($key, $art)) {
    if (-not (Test-Path -LiteralPath $p)) { Step ('P-' + (Split-Path -Leaf $p)) $false 'ABSENT (nothing to protect)'; continue }
    Set-Acl -LiteralPath $p -AclObject $trialSd
    $a = Get-Acl -LiteralPath $p
    Step ('P-' + (Split-Path -Leaf $p)) ($a.AreAccessRulesProtected -and @($a.Access | Where-Object { $_.AccessControlType -eq 'Deny' }).Count -eq 0) 'inheritance removed on this object only'
  }
  if (Test-Path -LiteralPath $cons) {
    $dirSd = New-Object System.Security.AccessControl.DirectorySecurity
    $dirSd.SetOwner($ownerSid)
    $dirSd.SetAccessRuleProtection($true, $false)
    $dirSd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    $dirSd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ownerSid, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    Set-Acl -LiteralPath $cons -AclObject $dirSd
    Step 'P-qualification-consumption' ((Get-Acl -LiteralPath $cons).AreAccessRulesProtected) 'inheritance removed on this directory only'
  } else {
    Step 'P-qualification-consumption' $false 'ABSENT (nothing to protect)'
  }
  $evAcl = Get-Acl -LiteralPath $ev
  Step 'P-evidence-untouched' ($evAcl.AreAccessRulesProtected -eq $false) 'evidence directory inheritance deliberately NOT removed'
  $ok = (@($results | Where-Object { -not $_.ok }).Count -eq 0)
  $out = [ordered]@{ ok = $ok; code = $(if ($ok) { 'TRIAL_OBJECTS_PROTECTED' } else { 'TRIAL_PROTECTION_INCOMPLETE' }); steps = $results }
  if ($EmitJson) { $out | ConvertTo-Json -Depth 6 }
  if (-not $ok) { exit 1 }
  exit 0
}

# ---------------------------------------------------------------- rollback
if ($Rollback) {
  $j = Read-Journal $journalFull
  if (-not $j) { Refuse 'JOURNAL_ABSENT' $journalFull }
  $removed = 0
  $refused = 0
  $rootPrefix = $targetFull.TrimEnd('\') + '\'
  foreach ($e in ($j.created | Sort-Object seq -Descending)) {
    $p = [System.IO.Path]::GetFullPath([string]$e.path)
    # A pre-existing object is preserved before any path test: preserving is
    # always safe, and it keeps a legitimately pre-existing parent (which sits
    # outside the target root by design) from being reported as a refusal.
    if ($e.existedBefore -eq $true) {
      Step ("R-" + $e.seq) $true ("PREEXISTING_PRESERVED " + $p); continue
    }
    # C4: a recorded path outside the target root is a substituted path.
    if (-not ($p.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or $p.TrimEnd('\') -ieq $targetFull.TrimEnd('\'))) {
      Step ("R-" + $e.seq) $false ("PATH_OUTSIDE_TARGET " + $p); $refused++; continue
    }
    if (-not (Test-Path -LiteralPath $p)) { continue }
    $item = Get-Item -LiteralPath $p -Force
    if ($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) {
      Step ("R-" + $e.seq) $false ("REPARSE_POINT_REFUSED " + $p); $refused++; continue
    }
    $now = [ConductorStoreId]::Identity($p)
    if (-not $now) { Step ("R-" + $e.seq) $false ("IDENTITY_UNESTABLISHED " + $p); $refused++; continue }
    if ($now -ne $e.fileId) { Step ("R-" + $e.seq) $false ("IDENTITY_MISMATCH " + $p); $refused++; continue }
    if ($e.type -eq 'file') {
      $h = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower()
      if ($h -ne $e.sha) { Step ("R-" + $e.seq) $false ("CONTENT_CHANGED " + $p); $refused++; continue }
      Remove-Item -LiteralPath $p -Force
      $removed++
    } else {
      if (@(Get-ChildItem -LiteralPath $p -Force).Count -ne 0) {
        Step ("R-" + $e.seq) $false ("NOT_EMPTY " + $p); $refused++; continue
      }
      [System.IO.Directory]::Delete($p, $false)
      $removed++
    }
  }
  $ok = ($refused -eq 0)
  $out = [ordered]@{ ok = $ok; code = $(if ($ok) { 'ROLLED_BACK' } else { 'ROLLBACK_REFUSED' }); removed = $removed; refused = $refused; steps = $results }
  if ($EmitJson) { $out | ConvertTo-Json -Depth 6 } else { Write-Host ("rollback removed={0} refused={1}" -f $removed, $refused) }
  if (-not $ok) { exit 3 }
  exit 0
}

# ---------------------------------------------------------------- dry run (C5)
# Permitted without -AuthorizeProduction and without elevation, including on the
# production path. It reads nothing and writes nothing.
if (-not $Apply) {
  Step 'D1' $true ("target " + $targetFull)
  Step 'D2' $true ("production=" + $isProduction + " elevated=" + $isAdmin + " apply=false (dry run, nothing mutated)")
  Step 'D3' $true ("journal " + $journalFull)
  Step 'D4' $true ("owner " + $Owner + " (" + $ownerSid.Value + ")")
  Step 'D5' $true ("anchor descriptor LOCAL SERVICE dir=0x{0:X8} file=0x{1:X8}" -f $LS_DIR_RIGHTS, $LS_FILE_RIGHTS)
  Step 'D6' $true 'plan: parent, anchor, four pinned trust files, journal, SDDL reconciliation, LOCAL SERVICE access check'
  $out = [ordered]@{ ok = $true; code = 'DRY_RUN'; mutated = $false; steps = $results }
  if ($EmitJson) { $out | ConvertTo-Json -Depth 6 }
  exit 0
}

# ---------------------------------------------------------------- apply guards
if ($isProduction -and -not $AuthorizeProduction) {
  Refuse 'PRODUCTION_NOT_AUTHORIZED' 'production target requires -AuthorizeProduction'
}
if ($isProduction -and -not $isAdmin) {
  Refuse 'PRODUCTION_REQUIRES_ELEVATION' 'production target requires an elevated shell'
}
# C4: a pre-existing production target is refused outright. Provisioning over an
# existing store would silently adopt objects this run did not create.
if ($isProduction -and (Test-Path -LiteralPath $targetFull)) {
  Refuse 'PRODUCTION_TARGET_EXISTS' $targetFull
}

# ---------------------------------------------------------------- apply
$journal = [ordered]@{ target = $targetFull; targetExistedBefore = (Test-Path -LiteralPath $targetFull); created = @() }
$journalDir = Split-Path -Parent $journalFull
if ($journalDir -and -not (Test-Path -LiteralPath $journalDir)) {
  [System.IO.Directory]::CreateDirectory($journalDir) | Out-Null
}
Write-Journal $journalFull $journal
Step 'A0' $true 'journal created before the first object, with its own protected descriptor'

$seq = 0
$expected = [ordered]@{}

foreach ($pair in @(
  @{ path = $parent; sd = (New-StoreDirSecurity); exp = $expectedParent },
  @{ path = $targetFull; sd = (New-AnchorDirSecurity); exp = $expectedAnchor }
)) {
  $p = $pair.path
  $existed = Test-Path -LiteralPath $p
  if (-not $existed) {
    [System.IO.Directory]::CreateDirectory($p, $pair.sd) | Out-Null
  } else {
    # A pre-existing directory is re-described rather than adopted with whatever
    # inherited ACEs it already carried. It is still recorded as pre-existing, so
    # rollback will never delete it.
    Set-Acl -LiteralPath $p -AclObject $pair.sd
  }
  $expected[$p] = $pair.exp
  $seq++
  $journal.created += [ordered]@{
    seq = $seq; path = $p; type = 'dir'; sha = $null
    fileId = [ConductorStoreId]::Identity($p); existedBefore = $existed
  }
  Write-Journal $journalFull $journal
  Step ("A" + $seq) ([bool]$journal.created[-1].fileId) ("dir " + $p + " existedBefore=" + $existed + " fileId=" + $journal.created[-1].fileId)
}

# C1: the four pinned trust files, copied from their pinned sources with the
# descriptor applied at creation. Source and destination hashes are computed
# independently and compared.
$pinned = @(
  @{ name = 'verifier-registry.anchor.json'; source = 'baseline\accountability\verifier-registry.anchor.json' },
  @{ name = 'r10-evidence-chain.head'; source = 'baseline\freeze\r10-evidence-chain.head' },
  @{ name = 'r10-evidence-chain.json'; source = 'baseline\freeze\r10-evidence-chain.json' },
  @{ name = 'r10-successor-immutable.sha256'; source = 'baseline\freeze\r10-successor-immutable.sha256' }
)
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
foreach ($f in $pinned) {
  $srcPath = Join-Path $repoRoot $f.source
  $dstPath = Join-Path $targetFull $f.name
  if (-not (Test-Path -LiteralPath $srcPath)) { Step ('F-' + $f.name) $false ('SOURCE_ABSENT ' + $srcPath); continue }
  $srcHash = (Get-FileHash -LiteralPath $srcPath -Algorithm SHA256).Hash.ToLower()
  $bytes = [System.IO.File]::ReadAllBytes($srcPath)
  $fs = New-Object System.IO.FileStream($dstPath, [System.IO.FileMode]::CreateNew, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.IO.FileShare]::None, 4096, [System.IO.FileOptions]::WriteThrough, (New-FileSecurity))
  try { $fs.Write($bytes, 0, $bytes.Length); $fs.Flush($true) } finally { $fs.Dispose() }
  $dstHash = (Get-FileHash -LiteralPath $dstPath -Algorithm SHA256).Hash.ToLower()
  $expected[$dstPath] = $expectedFile
  $seq++
  $journal.created += [ordered]@{
    seq = $seq; path = $dstPath; type = 'file'; sha = $dstHash
    fileId = [ConductorStoreId]::Identity($dstPath); existedBefore = $false
  }
  Write-Journal $journalFull $journal
  Step ('F-' + $f.name) ($srcHash -eq $dstHash -and [bool]$journal.created[-1].fileId) ("source=" + $srcHash + " dest=" + $dstHash + " match=" + ($srcHash -eq $dstHash))
}

# C3: reconciliation against descriptors generated from constants.
foreach ($p in $expected.Keys) {
  $actual = Get-Actual (Get-Acl -LiteralPath $p)
  $diff = Compare-Descriptor $expected[$p] $actual
  Step ('S-' + (Split-Path -Leaf $p)) ($null -eq $diff) $(if ($diff) { $diff + ' ' + $p } else { 'descriptor reconciled ' + $p })
}

# C6: operational access under the real LOCAL SERVICE identity, through the OS
# access-check engine. LOCAL SERVICE must be able to traverse the anchor
# directory and read a trust file, and must not be able to delete or rewrite one.
$anchorSddl = (Get-Acl -LiteralPath $targetFull).Sddl
$trustFile = Join-Path $targetFull 'verifier-registry.anchor.json'
$fileSddl = $null
if (Test-Path -LiteralPath $trustFile) { $fileSddl = (Get-Acl -LiteralPath $trustFile).Sddl }
$traverse = [ConductorAccessCheck]::Check($anchorSddl, $ls.Value, 0x00000020)
$readAttr = [ConductorAccessCheck]::Check($anchorSddl, $ls.Value, 0x00000080)
$readFile = if ($fileSddl) { [ConductorAccessCheck]::Check($fileSddl, $ls.Value, 0x00000001) } else { -9 }
$deleteFile = if ($fileSddl) { [ConductorAccessCheck]::Check($fileSddl, $ls.Value, 0x00010000) } else { -9 }
$writeDac = if ($fileSddl) { [ConductorAccessCheck]::Check($fileSddl, $ls.Value, 0x00040000) } else { -9 }
Step 'L1' ($traverse -eq 0x00000020) ("LOCAL SERVICE traverse on anchor granted=0x{0:X8}" -f $traverse)
Step 'L2' ($readAttr -eq 0x00000080) ("LOCAL SERVICE read-attributes on anchor granted=0x{0:X8}" -f $readAttr)
Step 'L3' ($readFile -eq 0x00000001) ("LOCAL SERVICE read on trust file granted=0x{0:X8}" -f $readFile)
Step 'L4' ($deleteFile -eq 0) ("LOCAL SERVICE delete on trust file granted=0x{0:X8}" -f $deleteFile)
Step 'L5' ($writeDac -eq 0) ("LOCAL SERVICE write-DAC on trust file granted=0x{0:X8}" -f $writeDac)

# Scheduled-task registration stays optional and keeps the ownership guard. It is
# not part of the access proof and not part of the success condition.
if ($RegisterTask) {
  $existing = @(Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)
  $actionScript = Join-Path $PSScriptRoot 'anchor-protection-fixture-r24.ps1'
  $actionArgs = '-NoProfile -ExecutionPolicy Bypass -File "' + $actionScript + '"'
  $owned = $false
  if ($existing.Count -gt 1) {
    Step 'T1' $false ("TASK_DUPLICATE count=" + $existing.Count + " name=" + $TaskName)
  } elseif ($existing.Count -eq 1) {
    $t = $existing[0]
    $samePrincipal = ($t.Principal.UserId -ieq $Owner)
    $sameAction = $false
    foreach ($a in @($t.Actions)) {
      if ($a.Execute -match 'powershell(\.exe)?$' -and $a.Arguments -and $a.Arguments.Trim() -ieq $actionArgs) { $sameAction = $true }
    }
    $owned = ($samePrincipal -and $sameAction)
    Step 'T0' $owned ("existing task ownership verified=" + $owned + " samePrincipal=" + $samePrincipal + " sameAction=" + $sameAction)
    if (-not $owned -and -not $AuthorizeTaskOverwrite) {
      Step 'T1' $false ("TASK_OVERWRITE_REFUSED name=" + $TaskName + " (unverified ownership; -AuthorizeTaskOverwrite not supplied)")
    }
  }
  if ($existing.Count -le 1 -and ($owned -or $existing.Count -eq 0 -or $AuthorizeTaskOverwrite)) {
    try {
      $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $actionArgs
      $trigger = New-ScheduledTaskTrigger -AtStartup
      $principal = New-ScheduledTaskPrincipal -UserId $Owner -LogonType Interactive -RunLevel Limited
      Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal -Force | Out-Null
      $after = @(Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)
      Step 'T1' ($after.Count -eq 1) ("task " + $TaskName + " count=" + $after.Count + " existedBefore=" + ($existing.Count -eq 1) + " owned=" + $owned)
    } catch {
      Step 'T1' $false ("TASK_REGISTRATION_DENIED " + $_.Exception.Message.Split("`n")[0] + " existedBefore=" + ($existing.Count -eq 1))
    }
  }
}

# C7: every mandatory result is ANDed into the success condition. A single failed
# step can never yield PROVISIONED.
$failed = @($results | Where-Object { -not $_.ok })
$ok = ($failed.Count -eq 0)
$out = [ordered]@{
  ok = $ok
  code = $(if ($ok) { 'PROVISIONED' } else { 'VERIFICATION_FAILED' })
  target = $targetFull
  journal = $journalFull
  production = $isProduction
  elevated = $isAdmin
  owner = $Owner
  failedSteps = @($failed | ForEach-Object { $_.id })
  steps = $results
}
if ($EmitJson) { $out | ConvertTo-Json -Depth 8 } else { Write-Host ("provisioned ok={0} failed={1}" -f $ok, $failed.Count) }
if (-not $ok) { exit 1 }
exit 0
