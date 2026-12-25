# Conductor anchor ACL — disposable-fixture demonstration (r23).
#
# Proves the procedure's mechanics WITHOUT touching production ACLs, without
# elevation and without creating C:\ProgramData\Conductor.
#
# PowerShell 5.1 / .NET Framework compatibility is the point of this file:
#   - System.IO.FileSystemAclExtensions does NOT exist here (verified), so files
#     are created with the FileStream(FileMode, FileSystemRights, FileShare,
#     Int32, FileOptions, FileSecurity) constructor instead.
#   - Directory.CreateDirectory(String, DirectorySecurity) DOES exist and applies
#     the descriptor at creation, so there is no writable interval.
#   - Setting owner to BUILTIN\Administrators requires elevation (verified), so
#     the fixture sets owner to the current user and records that difference.
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File anchor-acl-fixture-r23.ps1
# Exit 0 only when every case passes.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$results = New-Object System.Collections.Generic.List[string]
function Record([string]$id, [bool]$ok, [string]$detail) {
  $line = "{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail
  $results.Add($line)
  Write-Host $line
}

$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$sys = [System.Security.Principal.SecurityIdentifier]'S-1-5-18'
$ls = [System.Security.Principal.SecurityIdentifier]'S-1-5-19'
$admin = [System.Security.Principal.SecurityIdentifier]'S-1-5-32-544'

$LS_DIR_RIGHTS = [System.Security.AccessControl.FileSystemRights]0x001000A0
$WRITE_FAMILY = [System.Security.AccessControl.FileSystemRights]0x00100116

function New-FixtureRoot {
  $p = Join-Path $env:TEMP ('anchor-fx-' + [guid]::NewGuid().ToString('N').Substring(0, 10))
  New-Item -ItemType Directory -Path $p -Force | Out-Null
  return $p
}

function New-ProtectedDir([string]$path, $owner) {
  $sd = New-Object System.Security.AccessControl.DirectorySecurity
  $sd.SetOwner($owner)
  $sd.SetAccessRuleProtection($true, $false)
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($owner, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ls, $LS_DIR_RIGHTS, 'None', 'None', 'Allow')))
  [System.IO.Directory]::CreateDirectory($path, $sd) | Out-Null
}

function New-ProtectedFile([string]$path, [byte[]]$bytes, $owner) {
  $fsd = New-Object System.Security.AccessControl.FileSecurity
  $fsd.SetOwner($owner)
  $fsd.SetAccessRuleProtection($true, $false)
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'None', 'None', 'Allow')))
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($owner, 'FullControl', 'None', 'None', 'Allow')))
  $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ls, 'Read', 'None', 'None', 'Allow')))
  $s = New-Object System.IO.FileStream($path, [System.IO.FileMode]::CreateNew, [System.Security.AccessControl.FileSystemRights]::FullControl, [System.IO.FileShare]::None, 4096, [System.IO.FileOptions]::WriteThrough, $fsd)
  try { $s.Write($bytes, 0, $bytes.Length); $s.Flush($true) } finally { $s.Dispose() }
}

function Get-DaclSignature([string]$path) {
  $a = Get-Acl -LiteralPath $path
  $aces = @($a.Access | ForEach-Object {
    '{0}|{1}|{2}|{3}' -f $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value,
      [int]$_.FileSystemRights, $_.AccessControlType, [int]$_.InheritanceFlags
  }) | Sort-Object
  return @{ Owner = $a.Owner; Protected = $a.AreAccessRulesProtected; Aces = ($aces -join ';') }
}

# ---------------------------------------------------------------- F1 creation
$root = New-FixtureRoot
try {
  $parent = Join-Path $root 'Conductor'
  $dst = Join-Path $parent 'anchor'
  New-ProtectedDir $parent $me
  New-ProtectedDir $dst $me

  $files = @(
    @{ name = 'verifier-registry.anchor.json'; bytes = [Text.Encoding]::UTF8.GetBytes('{"anchor":"fixture"}') },
    @{ name = 'r10-evidence-chain.head'; bytes = [Text.Encoding]::UTF8.GetBytes('head') },
    @{ name = 'r10-evidence-chain.json'; bytes = [Text.Encoding]::UTF8.GetBytes('{}') },
    @{ name = 'r10-successor-immutable.sha256'; bytes = [Text.Encoding]::UTF8.GetBytes('deadbeef') }
  )
  foreach ($f in $files) { New-ProtectedFile (Join-Path $dst $f.name) $f.bytes $me }

  $pa = Get-Acl $parent
  Record 'F1.1' ($pa.AreAccessRulesProtected -eq $true) 'parent inheritance removed'
  Record 'F1.2' ($pa.Owner -eq $me.Translate([System.Security.Principal.NTAccount]).Value) 'parent owner is current user'
  $da = Get-Acl $dst
  Record 'F1.3' ($da.AreAccessRulesProtected -eq $true) 'anchor inheritance removed'
  $lsAce = @($da.Access | Where-Object { $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq $ls.Value })
  Record 'F1.4' ($lsAce.Count -eq 1 -and [int]$lsAce[0].FileSystemRights -eq 0x001000A0) 'LOCAL SERVICE traverse+read-attr only'
  Record 'F1.5' (@(Get-ChildItem $dst -Force).Count -eq 4) 'exactly four files'
  Record 'F1.6' (@(Get-ChildItem $parent -Force).Count -eq 1) 'parent holds only anchor'

  # ------------------------------------------------------- F2 collision safety
  $collided = $false
  try { New-ProtectedFile (Join-Path $dst 'verifier-registry.anchor.json') ([byte[]](1)) $me } catch { $collided = $true }
  Record 'F2.1' $collided 'CreateNew refuses an existing file'

  # ------------------------------------------------------- F3 journal durability
  $journal = Join-Path $root 'journal.json'
  $entries = New-Object System.Collections.Generic.List[object]
  $seq = 0
  foreach ($p in @($parent, $dst) + @($files | ForEach-Object { Join-Path $dst $_.name })) {
    $seq++
    $isFile = Test-Path -LiteralPath $p -PathType Leaf
    $entries.Add([ordered]@{
      seq = $seq; path = $p; type = $(if ($isFile) { 'file' } else { 'dir' })
      sha = $(if ($isFile) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower() } else { $null })
      creationTicks = (Get-Item -LiteralPath $p).CreationTimeUtc.Ticks
    })
    $payload = [ordered]@{ targetExistedBefore = $false; created = $entries }
    $tmp = "$journal.tmp"
    [System.IO.File]::WriteAllText($tmp, ($payload | ConvertTo-Json -Depth 6))
    if (Test-Path -LiteralPath $journal) {
      [System.IO.File]::Replace($tmp, $journal, "$journal.bak")
    } else {
      [System.IO.File]::Move($tmp, $journal)
    }
  }
  $j = Get-Content $journal -Raw | ConvertFrom-Json
  Record 'F3.1' ($j.created.Count -eq 6) 'journal records six objects'
  Record 'F3.2' ($j.targetExistedBefore -eq $false) 'journal records target pre-existence'
  $identityOk = $true
  foreach ($e in $j.created) {
    $now = (Get-Item -LiteralPath $e.path).CreationTimeUtc.Ticks
    if ($now -ne $e.creationTicks) { $identityOk = $false }
  }
  Record 'F3.3' $identityOk 'file identity (creation ticks) stable for every object'

  # ------------------------------------------------------- F4 nonrecursive rollback
  $removed = 0
  foreach ($e in ($j.created | Sort-Object seq -Descending)) {
    if (-not (Test-Path -LiteralPath $e.path)) { continue }
    if ((Get-Item -LiteralPath $e.path).LinkType) { throw "reparse point at $($e.path)" }
    if ($e.type -eq 'file') {
      if ((Get-FileHash -LiteralPath $e.path -Algorithm SHA256).Hash.ToLower() -ne $e.sha) { throw "changed: $($e.path)" }
      Remove-Item -LiteralPath $e.path -Force
      $removed++
    }
  }
  foreach ($d in @($dst, $parent)) {
    if (-not (Test-Path -LiteralPath $d)) { continue }
    if (@(Get-ChildItem -LiteralPath $d -Force).Count -ne 0) { throw "not empty: $d" }
    [System.IO.Directory]::Delete($d, $false)
  }
  Record 'F4.1' ($removed -eq 4) 'four files removed by journal'
  Record 'F4.2' (-not (Test-Path $parent)) 'directories removed non-recursively'

  # ------------------------------------------------------- F5 idempotent rollback
  $noop = $true
  try {
    foreach ($e in ($j.created | Sort-Object seq -Descending)) {
      if (-not (Test-Path -LiteralPath $e.path)) { continue }
      $noop = $false
    }
  } catch { $noop = $false }
  Record 'F5.1' $noop 'second rollback is a no-op'

  # ------------------------------------------------------- F6 tamper detection
  $root2 = New-FixtureRoot
  try {
    $p2 = Join-Path $root2 'Conductor'
    $d2 = Join-Path $p2 'anchor'
    New-ProtectedDir $p2 $me
    New-ProtectedDir $d2 $me
    $f2 = Join-Path $d2 'verifier-registry.anchor.json'
    New-ProtectedFile $f2 ([Text.Encoding]::UTF8.GetBytes('original')) $me
    $before = (Get-FileHash -LiteralPath $f2 -Algorithm SHA256).Hash.ToLower()
    [System.IO.File]::WriteAllText($f2, 'tampered')
    $after = (Get-FileHash -LiteralPath $f2 -Algorithm SHA256).Hash.ToLower()
    Record 'F6.1' ($before -ne $after) 'content change is detected by hash'
    $fa = Get-Acl -LiteralPath $f2
    $lsFile = @($fa.Access | Where-Object { $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq $ls.Value })
    $lsRights = if ($lsFile.Count -eq 1) { [int]$lsFile[0].FileSystemRights } else { -1 }
    $forbidden = 0x00010000 -bor 0x00040000 -bor 0x00080000 -bor 0x00000002 -bor 0x00000004 -bor 0x00000010 -bor 0x00000100 -bor 0x00000040
    $readData = 0x00000001
    Record 'F6.2' ((($lsRights -band $forbidden) -eq 0) -and (($lsRights -band $readData) -eq $readData)) ("LOCAL SERVICE file rights 0x{0:X8} exclude delete/write-dac/write-owner/write-data/append/write-ea/write-attr/delete-child and include read-data" -f $lsRights)
  } finally { Remove-Item $root2 -Recurse -Force -ErrorAction SilentlyContinue }

  # ------------------------------------------------------- F7 owner requires elevation
  $ownerBlocked = $false
  try {
    $sd2 = New-Object System.Security.AccessControl.DirectorySecurity
    $sd2.SetOwner($admin)
    $probe = Join-Path $root 'owner-probe'
    [System.IO.Directory]::CreateDirectory($probe, $sd2) | Out-Null
  } catch { $ownerBlocked = $true }
  Record 'F7.1' $ownerBlocked 'owner=Administrators refused without elevation'

} finally {
  Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
}

$failed = @($results | Where-Object { $_ -like 'FAIL *' }).Count
Write-Host ''
Write-Host ("total={0} pass={1} fail={2}" -f $results.Count, ($results.Count - $failed), $failed)
if ($failed -gt 0) { exit 1 }
exit 0
