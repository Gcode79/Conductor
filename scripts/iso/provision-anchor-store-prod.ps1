# Conductor protected trust store — minimal production provisioning entry point (r28).
#
# EXECUTABLE, NOT EXECUTED. This entry point does exactly two things: a dry run
# that mutates nothing, and an explicitly authorized creation of the production
# store. Rollback, trial-object protection and scheduled-task management are NOT
# here; they live in provision-anchor-store.ps1 and are invoked separately.
#
#   powershell -File provision-anchor-store-prod.ps1
#       -> dry run; prints the plan, mutates nothing, needs no authorization and
#          no elevation
#
#   ... -Apply -AuthorizeProduction          (elevated, operator only)
#       -> creates C:\ProgramData\Conductor\anchor
#
#   ... -Apply -FixtureRoot <temp>           (fixture evidence, no elevation)
#       -> same code path against a disposable root; refused if it is, contains
#          or is contained by the production paths
#
# Requirements implemented:
#   R1 production paths and Administrators ownership are hard-bound constants;
#      all four sources are verified against their approved SHA-256 pins BEFORE
#      any production object is created, and destinations are verified against
#      the same pins afterwards
#   R2 execution is refused if the production parent, target or journal already
#      exists; nothing is adopted, re-described, replaced or modified
#   R3 only dry-run and authorized creation exist here; every authorization and
#      existence check precedes the first mutating statement
#   R4 SID-based Authz results are reported as descriptor-access simulation; the
#      operational LOCAL SERVICE gate is explicitly NOT verified here
#
# PowerShell 5.1: System.IO.FileSystemAclExtensions is absent and is not used.
# Directories use Directory.CreateDirectory(String, DirectorySecurity); files use
# the FileStream(FileMode, FileSystemRights, FileShare, Int32, FileOptions,
# FileSecurity) overload, so the descriptor applies at creation with no writable
# interval. File.Replace always receives a real backup path.
#
# Exit codes: 0 ok, 1 verification failure, 2 refused.

param(
  [switch]$Apply,
  [switch]$AuthorizeProduction,
  [string]$FixtureRoot = '',
  [switch]$EmitJson
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

# R1: hard-bound production constants. No parameter can move them.
$PROD_PARENT = 'C:\ProgramData\Conductor'
$PROD_TARGET = 'C:\ProgramData\Conductor\anchor'
$PROD_JOURNAL = 'C:\ProgramData\provision-journal.json'
$PROD_OWNER = 'BUILTIN\Administrators'

# Approved digest pins. A source that does not match its pin is a refusal, not a
# warning, and the check runs before any object is created.
$PINS = [ordered]@{
  'verifier-registry.anchor.json'      = '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a'
  'r10-evidence-chain.head'            = '2fba73b6a25c28d6295c76ec39f141724bf1e6ef92cc91625eea0940eaba9525'
  'r10-evidence-chain.json'            = 'eb39353869720ff5131407a271c0c7407a8d3831cdb05b56a4f77dae88b62593'
  'r10-successor-immutable.sha256'     = 'be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301'
}
$SOURCES = [ordered]@{
  'verifier-registry.anchor.json'      = 'baseline\accountability\verifier-registry.anchor.json'
  'r10-evidence-chain.head'            = 'baseline\freeze\r10-evidence-chain.head'
  'r10-evidence-chain.json'            = 'baseline\freeze\r10-evidence-chain.json'
  'r10-successor-immutable.sha256'     = 'baseline\freeze\r10-successor-immutable.sha256'
}

$results = New-Object System.Collections.Generic.List[object]
function Step([string]$id, [bool]$ok, [string]$detail) {
  $results.Add([ordered]@{ id = $id; ok = $ok; detail = $detail })
  Write-Host ("{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail)
}
function Refuse([string]$code, [string]$detail) {
  $out = [ordered]@{ ok = $false; code = $code; detail = $detail; mutated = $false; steps = $results }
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

public static class ConductorAccessSimulation {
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

  // DESCRIPTOR-ACCESS SIMULATION ONLY. This evaluates a security descriptor for a
  // SID; it does not log on as that identity, does not open the object and does
  // not exercise any real service. It is not operational verification.
  public static long Simulate(string sddl, string sidString, uint desired) {
    IntPtr rm = IntPtr.Zero, ctx = IntPtr.Zero, sid = IntPtr.Zero, sd = IntPtr.Zero;
    IntPtr granted = IntPtr.Zero, err = IntPtr.Zero;
    try {
      // AUTHZ_RM_FLAG_NO_AUDIT (0x1). Without it the resource manager demands
      // SeSecurityPrivilege and fails with ERROR_PRIVILEGE_NOT_HELD (1314).
      if (!AuthzInitializeResourceManager(1, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, "ConductorStoreSim", out rm)) return -1;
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

# ---------------------------------------------------------------- mode
# R3: the dry run is decided before any authorization or existence test, and it
# mutates nothing, so it needs neither.
if (-not $Apply) {
  Step 'D1' $true ("production parent " + $PROD_PARENT)
  Step 'D2' $true ("production target " + $PROD_TARGET)
  Step 'D3' $true ("production journal " + $PROD_JOURNAL)
  Step 'D4' $true ("owner " + $PROD_OWNER + " (hard-bound)")
  Step 'D5' $true ("four pinned sources, pins verified before any object is created")
  Step 'D6' $true ("elevated=" + $isAdmin + " apply=false (dry run, nothing mutated)")
  $out = [ordered]@{ ok = $true; code = 'DRY_RUN'; mutated = $false; steps = $results }
  if ($EmitJson) { $out | ConvertTo-Json -Depth 6 }
  exit 0
}

$isFixture = ($FixtureRoot -ne '')
if ($isFixture) {
  $fixtureFull = [System.IO.Path]::GetFullPath($FixtureRoot).TrimEnd('\')
  $prodParentFull = [System.IO.Path]::GetFullPath($PROD_PARENT).TrimEnd('\')
  $prodTargetFull = [System.IO.Path]::GetFullPath($PROD_TARGET).TrimEnd('\')
  $overlaps = ($fixtureFull -ieq $prodParentFull) -or ($fixtureFull -ieq $prodTargetFull) -or
              $fixtureFull.StartsWith($prodParentFull + '\', [System.StringComparison]::OrdinalIgnoreCase) -or
              $prodParentFull.StartsWith($fixtureFull + '\', [System.StringComparison]::OrdinalIgnoreCase)
  if ($overlaps) { Refuse 'FIXTURE_OVERLAPS_PRODUCTION' $fixtureFull }
  $targetFull = Join-Path $fixtureFull 'anchor'
  $parentFull = $fixtureFull
  # The journal sits outside the tree it describes, exactly as the production
  # journal sits outside C:\ProgramData\Conductor. Inside it, the journal could
  # not be written before the parent exists.
  $journalFull = "$fixtureFull-journal.json"
  $ownerName = "$env:COMPUTERNAME\$env:USERNAME"
} else {
  # R3: authorization precedes every mutating statement.
  if (-not $AuthorizeProduction) { Refuse 'PRODUCTION_NOT_AUTHORIZED' 'production target requires -AuthorizeProduction' }
  if (-not $isAdmin) { Refuse 'PRODUCTION_REQUIRES_ELEVATION' 'production target requires an elevated shell' }
  $targetFull = $PROD_TARGET
  $parentFull = $PROD_PARENT
  $journalFull = $PROD_JOURNAL
  $ownerName = $PROD_OWNER
}

# R2: refuse if any intended production object already exists. Nothing is
# adopted, re-described, replaced or modified.
if (-not $isFixture) {
  foreach ($p in @($parentFull, $targetFull, $journalFull)) {
    if (Test-Path -LiteralPath $p) { Refuse 'PRODUCTION_OBJECT_EXISTS' $p }
  }
  Step 'E1' $true 'production parent, target and journal are all absent'
} else {
  if (Test-Path -LiteralPath $targetFull) { Refuse 'FIXTURE_TARGET_EXISTS' $targetFull }
  if (Test-Path -LiteralPath $journalFull) { Refuse 'FIXTURE_JOURNAL_EXISTS' $journalFull }
  Step 'E1' $true 'fixture target and journal are absent'
}

$ownerSid = (New-Object System.Security.Principal.NTAccount($ownerName)).Translate([System.Security.Principal.SecurityIdentifier])

# ---------------------------------------------------------------- R1 pins
# Verified before the first object is created.
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$pinOk = $true
foreach ($name in $PINS.Keys) {
  $srcPath = Join-Path $repoRoot $SOURCES[$name]
  if (-not (Test-Path -LiteralPath $srcPath)) { Step ('P-' + $name) $false ('SOURCE_ABSENT ' + $srcPath); $pinOk = $false; continue }
  $h = (Get-FileHash -LiteralPath $srcPath -Algorithm SHA256).Hash.ToLower()
  $match = ($h -eq $PINS[$name])
  if (-not $match) { $pinOk = $false }
  Step ('P-' + $name) $match ("pin=" + $PINS[$name] + " actual=" + $h + " match=" + $match)
}
if (-not $pinOk) { Refuse 'SOURCE_PIN_MISMATCH' 'a pinned source does not match its approved digest; nothing was created' }

# ---------------------------------------------------------------- descriptors
$LS_DIR_RIGHTS = 0x001000A0
$LS_FILE_RIGHTS = 0x00120089
$FULL = 0x001F01FF
$DIR_INHERIT = 3

function New-Expected([string]$ownerSidValue, [object[]]$aces) {
  $list = @($aces | ForEach-Object { '{0}|{1}|{2}|{3}' -f $_.sid, $_.rights, 'Allow', $_.inherit }) | Sort-Object
  return [ordered]@{ owner = $ownerSidValue; protected = $true; denyCount = 0; aces = ($list -join ';') }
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
  $ownerValue = $acl.Owner
  try { $ownerValue = (New-Object System.Security.Principal.NTAccount($acl.Owner)).Translate([System.Security.Principal.SecurityIdentifier]).Value } catch { }
  return [ordered]@{ owner = $ownerValue; protected = $acl.AreAccessRulesProtected; denyCount = $deny.Count; aces = ($aces -join ';') }
}

function Compare-Descriptor($expected, $actual) {
  if ($expected.owner -ne $actual.owner) { return "OWNER_MISMATCH expected=$($expected.owner) actual=$($actual.owner)" }
  if ($actual.protected -ne $true) { return 'INHERITANCE_NOT_REMOVED' }
  if ($actual.denyCount -ne 0) { return 'DENY_ACE_PRESENT' }
  if ($expected.aces -ne $actual.aces) { return 'ACE_MISMATCH' }
  return $null
}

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
  $s = New-Object System.IO.FileStream($tmp, [System.IO.FileMode]::CreateNew, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.IO.FileShare]::None, 4096, [System.IO.FileOptions]::WriteThrough, (New-JournalSecurity))
  try { $s.Write($bytes, 0, $bytes.Length); $s.Flush($true) } finally { $s.Dispose() }
  if (Test-Path -LiteralPath $path) { [System.IO.File]::Replace($tmp, $path, "$path.bak") }
  else { [System.IO.File]::Move($tmp, $path) }
}

# ---------------------------------------------------------------- create
$journal = [ordered]@{ target = $targetFull; mode = $(if ($isFixture) { 'FIXTURE' } else { 'PRODUCTION' }); created = @() }
Write-Journal $journalFull $journal
Step 'A0' $true 'journal created before the first object, with its own protected descriptor'

$seq = 0
$expected = [ordered]@{}
foreach ($pair in @(
  @{ path = $parentFull; sd = (New-StoreDirSecurity); exp = $expectedParent },
  @{ path = $targetFull; sd = (New-AnchorDirSecurity); exp = $expectedAnchor }
)) {
  [System.IO.Directory]::CreateDirectory($pair.path, $pair.sd) | Out-Null
  $expected[$pair.path] = $pair.exp
  $seq++
  $journal.created += [ordered]@{ seq = $seq; path = $pair.path; type = 'dir'; sha = $null; fileId = [ConductorStoreId]::Identity($pair.path) }
  Write-Journal $journalFull $journal
  Step ("A" + $seq) ([bool]$journal.created[-1].fileId) ("dir " + $pair.path + " fileId=" + $journal.created[-1].fileId)
}

foreach ($name in $PINS.Keys) {
  $srcPath = Join-Path $repoRoot $SOURCES[$name]
  $dstPath = Join-Path $targetFull $name
  $bytes = [System.IO.File]::ReadAllBytes($srcPath)
  $fs = New-Object System.IO.FileStream($dstPath, [System.IO.FileMode]::CreateNew, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.IO.FileShare]::None, 4096, [System.IO.FileOptions]::WriteThrough, (New-FileSecurity))
  try { $fs.Write($bytes, 0, $bytes.Length); $fs.Flush($true) } finally { $fs.Dispose() }
  $dstHash = (Get-FileHash -LiteralPath $dstPath -Algorithm SHA256).Hash.ToLower()
  $expected[$dstPath] = $expectedFile
  $seq++
  $journal.created += [ordered]@{ seq = $seq; path = $dstPath; type = 'file'; sha = $dstHash; fileId = [ConductorStoreId]::Identity($dstPath) }
  Write-Journal $journalFull $journal
  Step ('F-' + $name) ($dstHash -eq $PINS[$name]) ("dest=" + $dstHash + " pin=" + $PINS[$name] + " match=" + ($dstHash -eq $PINS[$name]))
}

foreach ($p in $expected.Keys) {
  $diff = Compare-Descriptor $expected[$p] (Get-Actual (Get-Acl -LiteralPath $p))
  Step ('S-' + (Split-Path -Leaf $p)) ($null -eq $diff) $(if ($diff) { $diff + ' ' + $p } else { 'descriptor reconciled ' + $p })
}

# R4: descriptor-access simulation only. This is NOT the operational gate.
$anchorSddl = (Get-Acl -LiteralPath $targetFull).Sddl
$trustFile = Join-Path $targetFull 'verifier-registry.anchor.json'
$fileSddl = (Get-Acl -LiteralPath $trustFile).Sddl
$simTraverse = [ConductorAccessSimulation]::Simulate($anchorSddl, $ls.Value, 0x00000020)
$simRead = [ConductorAccessSimulation]::Simulate($fileSddl, $ls.Value, 0x00000001)
$simDelete = [ConductorAccessSimulation]::Simulate($fileSddl, $ls.Value, 0x00010000)
$simWriteDac = [ConductorAccessSimulation]::Simulate($fileSddl, $ls.Value, 0x00040000)
Step 'SIM1' ($simTraverse -eq 0x00000020) ("descriptor-access simulation: LOCAL SERVICE traverse granted=0x{0:X8} (not operational verification)" -f $simTraverse)
Step 'SIM2' ($simRead -eq 0x00000001) ("descriptor-access simulation: LOCAL SERVICE read granted=0x{0:X8} (not operational verification)" -f $simRead)
Step 'SIM3' ($simDelete -eq 0) ("descriptor-access simulation: LOCAL SERVICE delete granted=0x{0:X8} (not operational verification)" -f $simDelete)
Step 'SIM4' ($simWriteDac -eq 0) ("descriptor-access simulation: LOCAL SERVICE write-DAC granted=0x{0:X8} (not operational verification)" -f $simWriteDac)
Step 'OPS' $true 'operational LOCAL SERVICE gate NOT verified here; reserved for the separately authorized post-provisioning step'

$failed = @($results | Where-Object { -not $_.ok })
$ok = ($failed.Count -eq 0)
$out = [ordered]@{
  ok = $ok
  code = $(if ($ok) { 'PROVISIONED' } else { 'VERIFICATION_FAILED' })
  mode = $(if ($isFixture) { 'FIXTURE' } else { 'PRODUCTION' })
  target = $targetFull
  journal = $journalFull
  owner = $ownerName
  elevated = $isAdmin
  operationalGateVerified = $false
  failedSteps = @($failed | ForEach-Object { $_.id })
  steps = $results
}
if ($EmitJson) { $out | ConvertTo-Json -Depth 8 } else { Write-Host ("provisioned ok={0} failed={1}" -f $ok, $failed.Count) }
if (-not $ok) { exit 1 }
exit 0
