# Loopback canary with a REAL listener as positive control.
#
# The earlier L5 result (exit 7 inside, exit 7 outside) proved nothing, because
# nothing was listening on 11434. This starts an actual HTTP listener on
# 127.0.0.1, confirms it answers from outside the container, then attempts the
# same request from inside. Only then does an inside failure mean containment.
#
# Requires approval. Reversible: listener stopped, profile deleted, ACE removed.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$fixture = 'C:\Users\josho\Conductor\Beta-0.2A\session-state\iso\ac-fixture'

$cs = @'
using System;
using System.Runtime.InteropServices;
public static class AcLoop {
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
$u = Add-Type -MemberDefinition $sig -Name AcLoopB -Namespace P -PassThru

# --- Real listener on a free loopback port -----------------------------------
# Only ONE listener may bind the port. The parent's HttpListener is not used:
# it would hold the port and the serving job would fail to bind silently.
$port = 18080
$prefix = "http://127.0.0.1:$port/"

$job = Start-Job -ScriptBlock {
  param($p)
  $l = [System.Net.HttpListener]::new()
  $l.Prefixes.Add("http://127.0.0.1:$p/")
  $l.Start()
  while ($l.IsListening) {
    try {
      $ctx = $l.GetContext()
      $buf = [Text.Encoding]::UTF8.GetBytes('loopback-ok')
      $ctx.Response.OutputStream.Write($buf, 0, $buf.Length)
      $ctx.Response.Close()
    } catch { break }
  }
} -ArgumentList $port

# Wait until the port actually answers before testing anything.
$curl = Join-Path $fixture 'curl.exe'
$ready = $false
for ($i = 0; $i -lt 20; $i++) {
  Start-Sleep -Milliseconds 400
  & $curl -s -m 2 -o nul $prefix 2>$null
  if ($LASTEXITCODE -eq 0) { $ready = $true; break }
}
"listener ready on $prefix : $ready"
if (-not $ready) {
  Stop-Job $job -ErrorAction SilentlyContinue
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  throw 'listener never answered; aborting so no result is misread'
}
$name = 'conductor.loop.' + (Get-Date -Format 'yyyyMMddHHmmss')
$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'loopback canary', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { Stop-Job $job; Remove-Job $job -Force; $listener.Stop(); throw 'create failed' }
$sp = [IntPtr]::Zero
[void]$u::ConvertSidToStringSid($sid, [ref]$sp)
$sidStr = [Runtime.InteropServices.Marshal]::PtrToStringUni($sp)
$u::CoTaskMemFree($sp) | Out-Null
"profile sid: $sidStr"

$granted = $false
try {
  icacls $fixture /grant "*${sidStr}:(OI)(CI)RX" | Out-Null
  $granted = $LASTEXITCODE -eq 0
  "grantSucceeded=$granted"

  # --- Positive control: same binary, same URL, outside the container ---
  & $curl -s -m 6 -o nul $prefix; $out = $LASTEXITCODE
  "OUTSIDE loopback: exit=$out"
  if ($out -eq 0) { "CONTROL: VALID (listener answers outside, so an inside failure is meaningful)" }
  else { "CONTROL: INVALID (listener not answering outside; inside result proves nothing)" }

  # --- Inside the container ---
  $e = 0
  $in = [AcLoop]::Run('"' + $curl + '" -s -m 6 -o nul ' + $prefix, $sid, [ref]$e)
  "INSIDE loopback: exit=$in win32=$e"

  "--- verdict ---"
  # curl 7 = connection refused (RST). curl 28 = operation timeout (SYN dropped).
  # Both are denial; they differ in whether a RST came back. Neither is a TLS or
  # DNS failure (those are 35/60 and 6).
  if ($out -eq 0 -and ($in -eq 7 -or $in -eq 28)) {
    $kind = if ($in -eq 7) { 'refused (RST)' } else { 'timeout (SYN dropped)' }
    "LOOPBACK: DENIED INSIDE ($kind), ALLOWED OUTSIDE - containment proven"
  }
  elseif ($out -eq 0 -and $in -eq 0) { "LOOPBACK: ALLOWED INSIDE - loopback is not contained" }
  elseif ($out -ne 0) { "LOOPBACK: INCONCLUSIVE - control invalid" }
  else { "LOOPBACK: INCONCLUSIVE - inside exit=$in" }
}
finally {
  if ($granted) { icacls $fixture /remove "*$sidStr" | Out-Null; "revokeExit=$LASTEXITCODE" }
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "registryKeyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
  Stop-Job $job -ErrorAction SilentlyContinue
  Remove-Job $job -Force -ErrorAction SilentlyContinue
  "listener stopped"
}
