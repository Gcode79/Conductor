# Conductor — authorization protection and rollback identity, disposable fixture (r24).
#
# Two reconciliations the r23 package left open, demonstrated WITHOUT touching
# production ACLs, without elevation and without creating C:\ProgramData\Conductor
# or evidence/qualification-authorization.key:
#
#   P  the authorization key, the approval artifact and a consumed-run marker are
#      protected from the workload identity by descriptor, not by convention
#   I  rollback identity is the Windows file id (volume serial + 128-bit file id),
#      not the creation timestamp; when identity cannot be established, automatic
#      deletion is refused
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File anchor-protection-fixture-r24.ps1
# Exit 0 only when every case passes.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$results = New-Object System.Collections.Generic.List[string]
function Record([string]$id, [bool]$ok, [string]$detail) {
  $line = "{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail
  $results.Add($line)
  Write-Host $line
}

$src = @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class ConductorFileId {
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
'@
Add-Type -TypeDefinition $src -Language CSharp

$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$sys = [System.Security.Principal.SecurityIdentifier]'S-1-5-18'
$ls = [System.Security.Principal.SecurityIdentifier]'S-1-5-19'
$users = [System.Security.Principal.SecurityIdentifier]'S-1-5-32-545'
$everyone = [System.Security.Principal.SecurityIdentifier]'S-1-1-0'
$authUsers = [System.Security.Principal.SecurityIdentifier]'S-1-5-11'
$wdag = [System.Security.Principal.SecurityIdentifier]'S-1-5-21-1217730253-1453791920-2689643377-504'

$READ = 0x00000001
$WRITE_DATA = 0x00000002
$APPEND = 0x00000004
$DELETE = 0x00010000
$WRITE_DAC = 0x00040000
$WRITE_OWNER = 0x00080000
$DELETE_CHILD = 0x00000040

function New-FixtureRoot {
  $p = Join-Path $env:TEMP ('anchor-prot-' + [guid]::NewGuid().ToString('N').Substring(0, 10))
  New-Item -ItemType Directory -Path $p -Force | Out-Null
  return $p
}

function New-ProtectedDir([string]$path, $owner) {
  $sd = New-Object System.Security.AccessControl.DirectorySecurity
  $sd.SetOwner($owner)
  $sd.SetAccessRuleProtection($true, $false)
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($owner, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  [System.IO.Directory]::CreateDirectory($path, $sd) | Out-Null
}

function New-ProtectedFile([string]$path, [byte[]]$bytes, $owner) {
  $fsd = New-Object System.Security.AccessControl.FileSecurity
  $fsd.SetOwner($owner)
  $fsd.SetAccessRuleProtection($true, $false)
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'None', 'None', 'Allow')))
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($owner, 'FullControl', 'None', 'None', 'Allow')))
  $s = New-Object System.IO.FileStream($path, [System.IO.FileMode]::CreateNew, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.IO.FileShare]::None, 4096, [System.IO.FileOptions]::WriteThrough, $fsd)
  try { $s.Write($bytes, 0, $bytes.Length); $s.Flush($true) } finally { $s.Dispose() }
}

# Effective access is computed from the descriptor: deny ACEs subtract, allow
# ACEs add. This is a computed evaluation of the DACL, not an empirical logon as
# the workload identity.
function Get-EffectiveRights($acl, [string]$sid) {
  $rights = 0
  foreach ($ace in $acl.Access) {
    $s = $ace.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
    if ($s -ne $sid) { continue }
    if ($ace.AccessControlType -eq 'Deny') { $rights = $rights -band (-bnot [int]$ace.FileSystemRights) }
    else { $rights = $rights -bor [int]$ace.FileSystemRights }
  }
  return $rights
}

function Get-SidSet($acl) {
  return @($acl.Access | ForEach-Object { $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value } | Sort-Object -Unique)
}

function Remove-Verified([string]$path, [string]$expectedId) {
  if (-not (Test-Path -LiteralPath $path)) { return 'ABSENT' }
  $now = [ConductorFileId]::Identity($path)
  if (-not $now) { throw 'IDENTITY_UNESTABLISHED' }
  if ($now -ne $expectedId) { throw 'IDENTITY_MISMATCH' }
  Remove-Item -LiteralPath $path -Force
  return 'REMOVED'
}

$root = New-FixtureRoot
try {
  # ------------------------------------------------------------ P protection
  $ev = Join-Path $root 'evidence'
  $cons = Join-Path $ev 'qualification-consumption'
  New-ProtectedDir $ev $me
  New-ProtectedDir $cons $me
  $key = Join-Path $ev 'qualification-authorization.key'
  $art = Join-Path $ev 'kilo-anonymous-qualification-authorization.json'
  $mark = Join-Path $cons '00000000-0000-4000-8000-000000000000.json'
  New-ProtectedFile $key ([byte[]](1..32)) $me
  New-ProtectedFile $art ([Text.Encoding]::UTF8.GetBytes('{"artifact":"fixture"}')) $me
  New-ProtectedFile $mark ([Text.Encoding]::UTF8.GetBytes('{"runId":"fixture"}')) $me

  $ka = Get-Acl -LiteralPath $key
  $aa = Get-Acl -LiteralPath $art
  $ma = Get-Acl -LiteralPath $mark
  $da = Get-Acl -LiteralPath $ev
  $ca = Get-Acl -LiteralPath $cons

  Record 'P1.1' ($ka.AreAccessRulesProtected -and $aa.AreAccessRulesProtected -and $ma.AreAccessRulesProtected) 'key, artifact and marker have inheritance removed'
  Record 'P1.2' ($da.AreAccessRulesProtected -and $ca.AreAccessRulesProtected) 'evidence and consumption directories have inheritance removed'

  $workloadSids = @($wdag.Value, $users.Value, $everyone.Value, $authUsers.Value, $ls.Value)
  $leaked = @()
  foreach ($acl in @($ka, $aa, $ma, $da, $ca)) {
    foreach ($s in (Get-SidSet $acl)) { if ($workloadSids -contains $s) { $leaked += $s } }
  }
  Record 'P2.1' ($leaked.Count -eq 0) ("no ACE grants a workload SID :: " + (($workloadSids | ForEach-Object { $_.Substring($_.LastIndexOf('-') + 1) }) -join ','))

  $wdagFile = Get-EffectiveRights $ka $wdag.Value
  $wdagArt = Get-EffectiveRights $aa $wdag.Value
  $wdagMark = Get-EffectiveRights $ma $wdag.Value
  $wdagDir = Get-EffectiveRights $da $wdag.Value
  Record 'P2.2' (($wdagFile -band ($READ -bor $WRITE_DATA -bor $APPEND -bor $DELETE -bor $WRITE_DAC -bor $WRITE_OWNER)) -eq 0) ("workload effective rights on key = 0x{0:X8}" -f $wdagFile)
  Record 'P2.3' (($wdagArt -band ($READ -bor $WRITE_DATA -bor $DELETE -bor $WRITE_DAC -bor $WRITE_OWNER)) -eq 0) ("workload effective rights on artifact = 0x{0:X8}" -f $wdagArt)
  Record 'P2.4' (($wdagMark -band ($READ -bor $WRITE_DATA -bor $DELETE)) -eq 0) ("workload effective rights on consumed-run marker = 0x{0:X8}" -f $wdagMark)
  Record 'P2.5' (($wdagDir -band ($DELETE_CHILD -bor $WRITE_DAC -bor $WRITE_OWNER)) -eq 0) ("workload effective rights on evidence dir = 0x{0:X8} (no delete-child, so no delete-by-parent)" -f $wdagDir)

  $collided = $false
  try { New-ProtectedFile $key ([byte[]](9)) $me } catch { $collided = $true }
  Record 'P3.1' $collided 'CreateNew refuses replacement of an existing key'

  $meRights = Get-EffectiveRights $ka $me.Value
  Record 'P4.1' (($meRights -band $READ) -eq $READ) ("authorization/broker identity retains read = 0x{0:X8} (residual trust, recorded not hidden)" -f $meRights)

  # ------------------------------------------------------------ I identity
  $idFile = Join-Path $ev 'identity-probe.bin'
  New-ProtectedFile $idFile ([Text.Encoding]::UTF8.GetBytes('original')) $me
  $id1 = [ConductorFileId]::Identity($idFile)
  $ticks1 = (Get-Item -LiteralPath $idFile).CreationTimeUtc.Ticks
  Record 'I1.1' ([bool]$id1 -and $id1 -match '^[0-9a-f]{16}:[0-9a-f]{32}$') ("file id established = " + $id1)
  $dirId = [ConductorFileId]::Identity($ev)
  Record 'I1.2' ([bool]$dirId) ("directory file id established = " + $dirId)

  Remove-Item -LiteralPath $idFile -Force
  New-ProtectedFile $idFile ([Text.Encoding]::UTF8.GetBytes('replacement')) $me
  [System.IO.File]::SetCreationTimeUtc($idFile, [DateTime]::new($ticks1, [System.DateTimeKind]::Utc))
  $id2 = [ConductorFileId]::Identity($idFile)
  $ticks2 = (Get-Item -LiteralPath $idFile).CreationTimeUtc.Ticks
  Record 'I2.1' ($ticks2 -eq $ticks1) 'replacement reproduces the recorded creation ticks'
  Record 'I2.2' ($id2 -ne $id1) ("replacement has a different file id :: " + $id2)

  $refused = $null
  try { Remove-Verified $idFile $id1 | Out-Null } catch { $refused = $_.Exception.Message }
  Record 'I3.1' ($refused -eq 'IDENTITY_MISMATCH' -and (Test-Path -LiteralPath $idFile)) 'rollback refuses deletion when the file id differs'

  $absent = Join-Path $ev 'never-created.bin'
  $unestablished = $null
  try { Remove-Verified $absent $id1 | Out-Null } catch { $unestablished = $_.Exception.Message }
  Record 'I4.1' ($unestablished -eq $null) 'absent object is reported ABSENT, not deleted'

  $id3 = [ConductorFileId]::Identity($idFile)
  $removed = Remove-Verified $idFile $id3
  Record 'I5.1' ($removed -eq 'REMOVED' -and -not (Test-Path -LiteralPath $idFile)) 'unchanged object with matching file id is removed'

  $nullId = [ConductorFileId]::Identity($absent)
  Record 'I6.1' ($nullId -eq $null) 'identity of a missing path cannot be established (null, never a guess)'

} finally {
  Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
}

$failed = @($results | Where-Object { $_ -like 'FAIL *' }).Count
Write-Host ''
Write-Host ("total={0} pass={1} fail={2}" -f $results.Count, ($results.Count - $failed), $failed)
if ($failed -gt 0) { exit 1 }
exit 0
