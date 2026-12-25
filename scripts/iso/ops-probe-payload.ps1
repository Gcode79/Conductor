# Conductor — operational LOCAL SERVICE probe payload (r30).
#
# Runs as NT AUTHORITY\LOCAL SERVICE under a temporary scheduled task. Read-only
# to LOCAL SERVICE; results are written only to the separate writable results
# directory named in probe-config.json.
#
# Every access test is a native open-handle call requesting exact rights with
# OPEN_EXISTING. Nothing is written, deleted or re-permissioned: a denial is
# observed at open, so a misconfigured ACL cannot destroy the store.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$cfg = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'probe-config.json') -Raw | ConvertFrom-Json
$results = New-Object System.Collections.Generic.List[object]
function Record([string]$id, [bool]$ok, [string]$detail) {
  $results.Add([ordered]@{ id = $id; ok = $ok; detail = $detail })
}

function Classify([int]$err) {
  if ($err -eq 0) { return 'GRANTED' }
  if ($err -eq 5) { return 'DENIED' }
  return ('UNEXPECTED_' + $err)
}

$src = @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class OpsProbeOpen {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr templ);

  public static int TryOpen(string path, uint access, uint share, bool directory) {
    uint flags = directory ? 0x02000000u : 0u;
    SafeFileHandle h = CreateFileW(path, access, share, IntPtr.Zero, 3u, flags, IntPtr.Zero);
    if (!h.IsInvalid) { h.Dispose(); return 0; }
    int err = Marshal.GetLastWin32Error();
    h.Dispose();
    return err;
  }
}
'@
Add-Type -TypeDefinition $src -Language CSharp

$identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
Record 'ID' ($identity -ieq 'NT AUTHORITY\LOCAL SERVICE') ("identity=" + $identity)

$anchor = $cfg.anchorDir
$parent = $cfg.parentDir
$pins = $cfg.pins

# Traversal is proven by opening the exact protected file paths, not by listing
# the directory: a listing right is not traversal.
$dirTraverse = [OpsProbeOpen]::TryOpen($anchor, 0x00000020, 7, $true)
Record 'T1' ((Classify $dirTraverse) -eq 'GRANTED') ("anchor dir traverse err=" + $dirTraverse + " " + (Classify $dirTraverse))

foreach ($name in $pins.PSObject.Properties.Name) {
  $p = Join-Path $anchor $name
  $err = [OpsProbeOpen]::TryOpen($p, 0x00000001, 7, $false)
  Record ('R-' + $name) ((Classify $err) -eq 'GRANTED') ("read open err=" + $err + " " + (Classify $err))

  $h = $null
  try { $h = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower() } catch { }
  Record ('H-' + $name) ($h -eq $pins.$name) ("hash=" + $h + " pin=" + $pins.$name + " match=" + ($h -eq $pins.$name))
}

$fileDeny = [ordered]@{
  'write'       = 0x00000002
  'append'      = 0x00000004
  'delete'      = 0x00010000
  'write-dac'   = 0x00040000
  'write-owner' = 0x00080000
}
foreach ($name in $pins.PSObject.Properties.Name) {
  $p = Join-Path $anchor $name
  foreach ($k in $fileDeny.Keys) {
    $err = [OpsProbeOpen]::TryOpen($p, [uint32]$fileDeny[$k], 7, $false)
    Record ('D-' + $name + '-' + $k) ((Classify $err) -eq 'DENIED') ("err=" + $err + " " + (Classify $err))
  }
}

$dirDeny = [ordered]@{
  'add-file'     = 0x00000002
  'add-subdir'   = 0x00000004
  'delete-child' = 0x00000040
  'delete'       = 0x00010000
  'write-dac'    = 0x00040000
  'write-owner'  = 0x00080000
}
foreach ($d in @($anchor, $parent)) {
  foreach ($k in $dirDeny.Keys) {
    $err = [OpsProbeOpen]::TryOpen($d, [uint32]$dirDeny[$k], 7, $true)
    Record ('DD-' + (Split-Path -Leaf $d) + '-' + $k) ((Classify $err) -eq 'DENIED') ("err=" + $err + " " + (Classify $err))
  }
}

foreach ($name in $pins.PSObject.Properties.Name) {
  $p = Join-Path $anchor $name
  $h = $null
  try { $h = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower() } catch { }
  Record ('U-' + $name) ($h -eq $pins.$name) ("unchanged after denial attempts hash=" + $h)
}

# Verifier component consumption, using the local copy of the reviewed module.
$vout = Join-Path $cfg.resultsDir 'verifier-result.json'
& $cfg.nodePath $cfg.verifierCheckPath $anchor $vout
$nodeExit = $LASTEXITCODE
Record 'V0' ($nodeExit -eq 0) ("node exit code=" + $nodeExit)
$v = $null
try { $v = Get-Content -LiteralPath $vout -Raw | ConvertFrom-Json } catch { }
if ($v) {
  Record 'V1' ([bool]$v.loaded) ("loadProtectedAnchor loaded=" + $v.loaded)
  Record 'V2' ([bool]$v.anchored) ("createVerifierRegistry anchored=" + $v.anchored)
  Record 'V3' ($v.anchorSource -eq (Join-Path $anchor 'verifier-registry.anchor.json')) ("anchorSource=" + $v.anchorSource)
  Record 'V4' (-not [bool]$v.usedRepoFallback) ("usedRepoFallback=" + $v.usedRepoFallback)
} else {
  Record 'V1' $false 'verifier result unreadable'
}

# Negative control: unavailable protected input must fail closed for the expected
# reason. A missing dependency, an execution error or an unreadable result is NOT
# an acceptable negative control and fails these checks.
$ncout = Join-Path $cfg.resultsDir 'negative-control.json'
& $cfg.nodePath $cfg.verifierCheckPath (Join-Path $cfg.resultsDir 'absent-anchor') $ncout
$ncExit = $LASTEXITCODE
$nc = $null
try { $nc = Get-Content -LiteralPath $ncout -Raw | ConvertFrom-Json } catch { }
Record 'N1' ($ncExit -ne 0) ("negative control node exit=" + $ncExit + " (non-zero required)")
Record 'N2' ($nc -and -not [bool]$nc.loaded) ("negative control loaded=" + $(if ($nc) { $nc.loaded } else { 'unreadable' }))
Record 'N3' ($nc -and $nc.code -eq 'MISSING_ANCHOR_SOURCE') ("negative control code=" + $(if ($nc) { $nc.code } else { 'unreadable' }) + " (MISSING_ANCHOR_SOURCE required)")
Record 'N4' ($nc -and $nc.code -ne 'EXECUTION_ERROR') ("negative control not an execution error, code=" + $(if ($nc) { $nc.code } else { 'unreadable' }))
Record 'N5' ($nc -and $nc.error -and $nc.error -notmatch 'MODULE_NOT_FOUND|Cannot find module') 'negative control is not a missing-dependency failure'

$failed = @($results | Where-Object { -not $_.ok }).Count
$out = [ordered]@{
  identity = $identity
  anchorDir = $anchor
  total = $results.Count
  passed = ($results.Count - $failed)
  failed = $failed
  steps = $results
}
$out | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $cfg.resultsDir 'probe-result.json') -Encoding UTF8
exit $(if ($failed -eq 0) { 0 } else { 1 })
