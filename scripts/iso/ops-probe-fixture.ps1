# Conductor — operational probe mechanics validation, disposable fixture (r30).
#
# Validates the access-testing mechanics BEFORE the single elevated LOCAL SERVICE
# probe runs against the protected store. Non-elevated, disposable, no production
# object touched.
#
# The mechanics under test:
#   - a valid native open-handle call requesting exact access rights
#   - only ERROR_ACCESS_DENIED (5) counts as a denial
#   - sharing violations (32), missing paths (2) and invalid arguments (87) are
#     NOT denials and must fail the test
#
# Exit 0 only when every case passes.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$src = @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class ProbeOpen {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr templ);

  // Returns 0 when the handle was granted, otherwise the Win32 error code.
  // OPEN_EXISTING only: nothing is created, truncated or written.
  public static int TryOpen(string path, uint access, uint share, bool directory) {
    uint flags = directory ? 0x02000000u : 0u;
    SafeFileHandle h = CreateFileW(path, access, share, IntPtr.Zero, 3u, flags, IntPtr.Zero);
    if (!h.IsInvalid) { h.Dispose(); return 0; }
    int err = Marshal.GetLastWin32Error();
    h.Dispose();
    return err;
  }

  // The hold is rooted in a static field so it cannot be finalized between
  // statements; a local would let the runtime close it and the sharing test
  // would silently pass.
  public static SafeFileHandle Held;

  public static int HoldExclusive(string path) {
    Held = CreateFileW(path, 0x00000001, 0, IntPtr.Zero, 3u, 0u, IntPtr.Zero);
    return Held.IsInvalid ? Marshal.GetLastWin32Error() : 0;
  }

  public static void ReleaseHold() {
    if (Held != null) { Held.Dispose(); Held = null; }
  }
}
'@
Add-Type -TypeDefinition $src -Language CSharp

$results = New-Object System.Collections.Generic.List[object]
function Record([string]$id, [bool]$ok, [string]$detail) {
  $results.Add([ordered]@{ id = $id; ok = $ok; detail = $detail })
  Write-Host ("{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail)
}

# Only 5 is a denial. Everything else is an unexpected condition and fails.
function Classify([int]$err) {
  if ($err -eq 0) { return 'GRANTED' }
  if ($err -eq 5) { return 'DENIED' }
  return ('UNEXPECTED_' + $err)
}

Record 'C1' ((Classify 5) -eq 'DENIED') 'error 5 classified DENIED'
Record 'C2' ((Classify 32) -eq 'UNEXPECTED_32') 'sharing violation 32 is not a denial'
Record 'C3' ((Classify 2) -eq 'UNEXPECTED_2') 'missing path 2 is not a denial'
Record 'C4' ((Classify 87) -eq 'UNEXPECTED_87') 'invalid argument 87 is not a denial'
Record 'C5' ((Classify 0) -eq 'GRANTED') 'success 0 classified GRANTED'

$root = Join-Path $env:TEMP ('ops-probe-fixture-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $root -Force | Out-Null
$file = Join-Path $root 'protected.bin'
[System.IO.File]::WriteAllText($file, 'fixture')

$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
function Set-FixtureAcl([string]$path, [object[]]$rules) {
  $fsd = New-Object System.Security.AccessControl.FileSecurity
  $fsd.SetOwner($me)
  $fsd.SetAccessRuleProtection($true, $false)
  foreach ($r in $rules) {
    $fsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me, [System.Security.AccessControl.FileSystemRights]$r.rights, 'None', 'None', $r.type)))
  }
  [System.IO.File]::SetAccessControl($path, $fsd)
}

try {
  # Deny delete-child on the parent so DELETE on the file cannot be granted
  # through it; Windows grants DELETE via the parent's FILE_DELETE_CHILD.
  $dsd = New-Object System.Security.AccessControl.DirectorySecurity
  $dsd.SetOwner($me)
  $dsd.SetAccessRuleProtection($true, $false)
  $dsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $dsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me, [System.Security.AccessControl.FileSystemRights]0x00000040, 'None', 'None', 'Deny')))
  [System.IO.Directory]::SetAccessControl($root, $dsd)

  Set-FixtureAcl $file @(
    @{ rights = 0x00120089; type = 'Allow' },
    @{ rights = 0x00000002; type = 'Deny' },
    @{ rights = 0x00000004; type = 'Deny' },
    @{ rights = 0x00010000; type = 'Deny' }
  )

  $read = [ProbeOpen]::TryOpen($file, 0x00000001, 7, $false)
  Record 'F1' ((Classify $read) -eq 'GRANTED') ("read open err=" + $read + " " + (Classify $read))

  $write = [ProbeOpen]::TryOpen($file, 0x00000002, 7, $false)
  Record 'F2' ((Classify $write) -eq 'DENIED') ("write open err=" + $write + " " + (Classify $write))

  $append = [ProbeOpen]::TryOpen($file, 0x00000004, 7, $false)
  Record 'F3' ((Classify $append) -eq 'DENIED') ("append open err=" + $append + " " + (Classify $append))

  $del = [ProbeOpen]::TryOpen($file, 0x00010000, 7, $false)
  Record 'F4' ((Classify $del) -eq 'DENIED') ("delete open err=" + $del + " " + (Classify $del))

  # Sharing is tested on a separate file with the default inherited ACL, so the
  # deny ACEs above cannot confound it. The mechanic under test is that a
  # sharing violation is reported as 32 and never counted as a denial.
  $shareFile = Join-Path $root 'share.bin'
  [System.IO.File]::WriteAllText($shareFile, 'share')
  $holdErr = [ProbeOpen]::HoldExclusive($shareFile)
  Record 'F5a' ($holdErr -eq 0) ("exclusive hold opened err=" + $holdErr)
  $share = [ProbeOpen]::TryOpen($shareFile, 0x00000001, 7, $false)
  [ProbeOpen]::ReleaseHold()
  Record 'F5' ((Classify $share) -eq 'UNEXPECTED_32') ("sharing violation err=" + $share + " " + (Classify $share))

  $missing = [ProbeOpen]::TryOpen((Join-Path $root 'absent.bin'), 0x00000001, 7, $false)
  Record 'F6' ((Classify $missing) -eq 'UNEXPECTED_2') ("missing path err=" + $missing + " " + (Classify $missing))

  $dir = Join-Path $root 'sub'
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
  $dsd = New-Object System.Security.AccessControl.DirectorySecurity
  $dsd.SetOwner($me)
  $dsd.SetAccessRuleProtection($true, $false)
  $dsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me, 'ReadAndExecute', 'None', 'None', 'Allow')))
  $dsd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me, [System.Security.AccessControl.FileSystemRights]0x00000040, 'None', 'None', 'Deny')))
  [System.IO.Directory]::SetAccessControl($dir, $dsd)

  $traverse = [ProbeOpen]::TryOpen($dir, 0x00000020, 7, $true)
  Record 'F7' ((Classify $traverse) -eq 'GRANTED') ("dir traverse err=" + $traverse + " " + (Classify $traverse))

  $delChild = [ProbeOpen]::TryOpen($dir, 0x00000040, 7, $true)
  Record 'F8' ((Classify $delChild) -eq 'DENIED') ("dir delete-child err=" + $delChild + " " + (Classify $delChild))
} finally {
  # Reset the parent first: while delete-child is denied there, the file cannot
  # be removed even with full control on the file itself.
  try {
    $dsd2 = New-Object System.Security.AccessControl.DirectorySecurity
    $dsd2.SetOwner($me)
    $dsd2.SetAccessRuleProtection($true, $false)
    $dsd2.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
    [System.IO.Directory]::SetAccessControl($root, $dsd2)
  } catch { }
  try { Set-FixtureAcl $file @(@{ rights = 0x001F01FF; type = 'Allow' }) } catch { }
  Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
}

$failed = @($results | Where-Object { -not $_.ok }).Count
Write-Host ''
Write-Host ("total={0} pass={1} fail={2}" -f $results.Count, ($results.Count - $failed), $failed)
if ($failed -gt 0) { exit 1 }
exit 0
