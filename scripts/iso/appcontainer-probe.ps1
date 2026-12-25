# AppContainer feasibility probe — creates and deletes one profile
# Requires approval. Non-elevated. Reversible.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$sig = @'
[DllImport("userenv.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern int CreateAppContainerProfile(string name, string displayName, string description, IntPtr capabilities, uint capabilityCount, out IntPtr sid);
[DllImport("userenv.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
[DllImport("userenv.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern int DeleteAppContainerProfile(string name);
[DllImport("userenv.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern int GetAppContainerFolderPath(string sidString, out IntPtr path);
[DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
public static extern bool ConvertSidToStringSid(IntPtr sid, out IntPtr str);
[DllImport("ole32.dll")]
public static extern void CoTaskMemFree(IntPtr p);
'@
$t = Add-Type -MemberDefinition $sig -Name AcProbe2 -Namespace P -PassThru

function SidToString([IntPtr]$sid) {
  $s = [IntPtr]::Zero
  if ($t::ConvertSidToStringSid($sid, [ref]$s)) {
    $v = [Runtime.InteropServices.Marshal]::PtrToStringUni($s)
    $t::CoTaskMemFree($s) | Out-Null
    return $v
  }
  return $null
}

$name = 'conductor.probe.' + (Get-Date -Format 'yyyyMMddHHmmss')
"probe name: $name"
"isAdmin: " + (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

# 1. Create
$sid = [IntPtr]::Zero
$hr = $t::CreateAppContainerProfile($name, $name, 'Conductor feasibility probe', [IntPtr]::Zero, 0, [ref]$sid)
"1. CreateAppContainerProfile hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw ("create failed hr=0x{0:X8}" -f $hr) }
$sidStr = SidToString $sid
"   sid: $sidStr"

# 2. Derive (must match)
$d = [IntPtr]::Zero
$hr2 = $t::DeriveAppContainerSidFromAppContainerName($name, [ref]$d)
$dStr = SidToString $d
"2. Derive hr=0x{0:X8} match={1}" -f $hr2, ($dStr -eq $sidStr)

# 3. Folder path
$p = [IntPtr]::Zero
$hr3 = $t::GetAppContainerFolderPath($sidStr, [ref]$p)
$folder = if ($hr3 -eq 0 -and $p -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::PtrToStringUni($p) } else { $null }
if ($p -ne [IntPtr]::Zero) { $t::CoTaskMemFree($p) | Out-Null }
"3. GetAppContainerFolderPath hr=0x{0:X8} path={1}" -f $hr3, $folder

# 4. Delete
$hr4 = $t::DeleteAppContainerProfile($name)
"4. DeleteAppContainerProfile hr=0x{0:X8}" -f $hr4

# 5. Confirm gone
$e = [IntPtr]::Zero
$hr5 = $t::DeriveAppContainerSidFromAppContainerName($name, [ref]$e)
$key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name"
"5. post-delete derive hr=0x{0:X8} registryKeyExists={1}" -f $hr5, (Test-Path $key)

if ($hr4 -eq 0 -and -not (Test-Path $key)) { "RESULT: PROBE CLEAN - profile created, used and removed" }
else { "RESULT: RESIDUE - manual cleanup may be required for $name" }
