# AppContainer TCP-denial canary with a disposable fixture ACL grant.
#
# Grants ONLY the container SID read+execute on one disposable fixture directory
# holding ping.exe and curl.exe, so the network test process can actually launch
# inside the container and fail at the connection boundary rather than at
# executable load.
#
# No elevation: the fixture is owned by the current user, so the owner can grant
# the container SID without administrator rights.
#
# Requires approval. Reversible: the ACE is removed and the profile deleted in
# finally. No firewall change. No credentials. No inference.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$fixture = 'C:\Users\josho\Conductor\Beta-0.2A\session-state\iso\ac-fixture'

$cs = @'
using System;
using System.Runtime.InteropServices;
public static class AcTcp3 {
  [StructLayout(LayoutKind.Sequential)]
  public struct SECURITY_CAPABILITIES { public IntPtr AppContainerSid; public IntPtr Capabilities; public uint CapabilityCount; public uint Reserved; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct STARTUPINFO { public int cb; public string lpReserved; public string lpDesktop; public string lpTitle; public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags; public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct STARTUPINFOEX { public STARTUPINFO StartupInfo; public IntPtr lpAttributeList; }
  [StructLayout(LayoutKind.Sequential)]
  public struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool InitializeProcThreadAttributeList(IntPtr l, int c, int f, ref IntPtr s);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool UpdateProcThreadAttribute(IntPtr l, uint f, IntPtr a, IntPtr v, IntPtr cb, IntPtr p, IntPtr r);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern void DeleteProcThreadAttributeList(IntPtr l);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern bool CreateProcess(string app, string cmd, IntPtr pa, IntPtr ta, bool inh, uint flags, IntPtr env, string cwd, ref STARTUPINFOEX si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool GetExitCodeProcess(IntPtr h, out uint c);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr h);
  public const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000;
  public const uint CREATE_NO_WINDOW = 0x08000000;
  public static readonly IntPtr ATTR = (IntPtr)0x00020009;
  public static int Run(string cmdLine, IntPtr sid, out int err) {
    err = 0;
    IntPtr size = IntPtr.Zero;
    InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref size);
    IntPtr list = Marshal.AllocHGlobal(size);
    try {
      if (!InitializeProcThreadAttributeList(list, 1, 0, ref size)) { err = Marshal.GetLastWin32Error(); return -1; }
      SECURITY_CAPABILITIES caps = new SECURITY_CAPABILITIES(); caps.AppContainerSid = sid;
      IntPtr cp = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(SECURITY_CAPABILITIES)));
      try {
        Marshal.StructureToPtr(caps, cp, false);
        if (!UpdateProcThreadAttribute(list, 0, ATTR, cp, (IntPtr)Marshal.SizeOf(typeof(SECURITY_CAPABILITIES)), IntPtr.Zero, IntPtr.Zero)) { err = Marshal.GetLastWin32Error(); return -1; }
        STARTUPINFOEX si = new STARTUPINFOEX(); si.StartupInfo.cb = Marshal.SizeOf(typeof(STARTUPINFOEX)); si.lpAttributeList = list;
        PROCESS_INFORMATION pi;
        if (!CreateProcess(null, cmdLine, IntPtr.Zero, IntPtr.Zero, false, EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW, IntPtr.Zero, null, ref si, out pi)) { err = Marshal.GetLastWin32Error(); return -1; }
        WaitForSingleObject(pi.hProcess, 60000);
        uint code; GetExitCodeProcess(pi.hProcess, out code);
        CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
        return (int)code;
      } finally { Marshal.FreeHGlobal(cp); }
    } finally { DeleteProcThreadAttributeList(list); Marshal.FreeHGlobal(list); }
  }
}
'@
Add-Type -TypeDefinition $cs -Language CSharp | Out-Null

$sig = @'
[DllImport("userenv.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern int CreateAppContainerProfile(string n, string d, string desc, IntPtr c, uint cc, out IntPtr sid);
[DllImport("userenv.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern int DeleteAppContainerProfile(string n);
[DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool ConvertSidToStringSid(IntPtr sid, out IntPtr str);
[DllImport("ole32.dll")] public static extern void CoTaskMemFree(IntPtr p);
'@
$u = Add-Type -MemberDefinition $sig -Name AcTcp3b -Namespace P -PassThru

$name = 'conductor.tcp.' + (Get-Date -Format 'yyyyMMddHHmmss')
$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'tcp denial canary', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw 'create failed' }
$sp = [IntPtr]::Zero
[void]$u::ConvertSidToStringSid($sid, [ref]$sp)
$sidStr = [Runtime.InteropServices.Marshal]::PtrToStringUni($sp)
$u::CoTaskMemFree($sp) | Out-Null
"profile sid: $sidStr"

$granted = $false
try {
  # Minimum grant: read+execute on the fixture only, inherited by files.
  $r = icacls $fixture /grant "*${sidStr}:(OI)(CI)RX" 2>&1
  "grant: $r"
  $granted = $LASTEXITCODE -eq 0
  "grantSucceeded=$granted"

  $ping = Join-Path $fixture 'ping.exe'
  $curl = Join-Path $fixture 'curl.exe'

  # --- L1: does the fixture binary launch inside the container now? ---
  $e = 0
  $l1 = [AcTcp3]::Run('"' + $ping + '" -n 1 127.0.0.1', $sid, [ref]$e)
  "L1 fixture-ping-loopback: exit=$l1 win32=$e"
  if ($l1 -eq 0) { "L1 VERDICT: LAUNCH CONFIRMED (fixture binary ran inside container)" }
  elseif ($l1 -eq -1) { "L1 VERDICT: LAUNCH DENIED win32=$e" }
  else { "L1 VERDICT: LAUNCHED but non-zero exit=$l1" }

  # --- L2: ICMP to external address inside container ---
  $e = 0
  $l2 = [AcTcp3]::Run('"' + $ping + '" -n 1 -w 2000 1.1.1.1', $sid, [ref]$e)
  "L2 icmp-external: exit=$l2 win32=$e"

  # --- L3: raw-IP HTTP, no DNS, no TLS -> non-zero can only be TCP ---
  $e = 0
  $l3 = [AcTcp3]::Run('"' + $curl + '" -s -m 6 -o nul http://1.1.1.1', $sid, [ref]$e)
  "L3 tcp-raw-ip-http: exit=$l3 win32=$e"

  # --- L4: raw-IP HTTPS -> distinguishes TCP from TLS ---
  $e = 0
  $l4 = [AcTcp3]::Run('"' + $curl + '" -s -m 6 -o nul https://1.1.1.1', $sid, [ref]$e)
  "L4 tcp-raw-ip-https: exit=$l4 win32=$e"

  # --- L5: loopback, to see whether loopback is also denied ---
  $e = 0
  $l5 = [AcTcp3]::Run('"' + $curl + '" -s -m 6 -o nul http://127.0.0.1:11434', $sid, [ref]$e)
  "L5 loopback: exit=$l5 win32=$e"

  # --- Outside controls, identical binaries and commands ---
  & $ping -n 1 -w 2000 1.1.1.1 > $null 2>&1; $o2 = $LASTEXITCODE
  & $curl -s -m 6 -o nul http://1.1.1.1; $o3 = $LASTEXITCODE
  & $curl -s -m 6 -o nul https://1.1.1.1; $o4 = $LASTEXITCODE
  & $curl -s -m 6 -o nul http://127.0.0.1:11434; $o5 = $LASTEXITCODE
  "OUT icmp=$o2 tcp-http=$o3 tcp-https=$o4 loopback=$o5"

  # --- Reconciliation ---
  "--- reconciliation ---"
  if ($o3 -eq 0 -and $l3 -eq 7) { "TCP: GENUINE CONNECTION DENIAL (curl 7 = failed to connect; outside 0)" }
  elseif ($l3 -eq 6) { "TCP: DNS failure, not connection denial" }
  elseif ($l3 -eq 35 -or $l3 -eq 60) { "TCP: TLS failure, TCP was reachable" }
  elseif ($l3 -eq 1) { "TCP: still a launch failure - grant did not take effect" }
  else { "TCP: inside=$l3 outside=$o3" }
  if ($o4 -eq 0 -and $l4 -eq 7) { "TCP/HTTPS: denied before TLS (7, not 35/60)" } else { "TCP/HTTPS: inside=$l4 outside=$o4" }
  if ($o2 -eq 0 -and $l2 -ne 0) { "ICMP: denied inside (ping exit $l2)" } else { "ICMP: inside=$l2 outside=$o2" }
  if ($l5 -eq 7) { "LOOPBACK: denied inside container" } elseif ($l5 -eq 0) { "LOOPBACK: allowed inside container" } else { "LOOPBACK: inside=$l5 outside=$o5" }
}
finally {
  if ($granted) {
    $rv = icacls $fixture /remove "*$sidStr" 2>&1
    "revoke: $rv"
    "revokeExit=$LASTEXITCODE"
  }
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "registryKeyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
  "fixtureAclAfterRevoke:"
  (icacls $fixture) | Select-Object -First 6 | ForEach-Object { "  $_" }
}
