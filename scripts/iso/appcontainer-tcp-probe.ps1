# TCP denial reconciliation probe.
# The earlier canary mapped curl to exit 50/51, which cannot distinguish a real
# TCP denial from DNS failure, TLS failure or launch failure. This probe
# propagates curl's OWN exit code so the failure class is identifiable:
#   6  = could not resolve host        (DNS)
#   7  = failed to connect             (TCP)
#   28 = operation timeout
#   35 = SSL connect error             (TLS handshake)
#   60 = peer certificate cannot be authenticated (TLS trust)
#   0  = success
# Raw-IP HTTP targets are used so DNS and TLS are removed from the path: a
# non-zero there can only be TCP.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$cs = @'
using System;
using System.Runtime.InteropServices;
public static class AcTcp {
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
'@
$u = Add-Type -MemberDefinition $sig -Name AcTcp2 -Namespace P -PassThru

function CurlCode([string]$target, [string]$extra) {
  # cmd /c <prog> returns the program's own exit code, so no wrapper is needed.
  # Nested quotes and %ERRORLEVEL% both broke earlier attempts: %ERRORLEVEL%
  # expands at parse time, and nested quotes made cmd exit 1 unconditionally.
  return "cmd.exe /c curl -s -m 6 $extra -o nul $target"
}

$name = 'conductor.tcp.' + (Get-Date -Format 'yyyyMMddHHmmss')
$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'tcp reconciliation', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw 'create failed' }

try {
  # --- Inside container ---
  # A: raw IP, plain HTTP -> no DNS, no TLS. Non-zero can only be TCP.
  $e = 0
  $a = [AcTcp]::Run((CurlCode 'http://1.1.1.1' ''), $sid, [ref]$e)
  "IN-A raw-ip-http 1.1.1.1:80   curlExit=$a win32=$e"
  # B: raw IP, HTTPS -> TLS handshake over TCP; distinguishes TCP vs TLS
  $e = 0
  $b = [AcTcp]::Run((CurlCode 'https://1.1.1.1' ''), $sid, [ref]$e)
  "IN-B raw-ip-https 1.1.1.1:443 curlExit=$b win32=$e"
  # C: hostname -> DNS path
  $e = 0
  $c = [AcTcp]::Run((CurlCode 'https://example.com' ''), $sid, [ref]$e)
  "IN-C hostname-https example.com curlExit=$c win32=$e"
  # D: loopback -> is loopback also denied?
  $e = 0
  $d = [AcTcp]::Run((CurlCode 'http://127.0.0.1:11434' ''), $sid, [ref]$e)
  "IN-D loopback-http 127.0.0.1:11434 curlExit=$d win32=$e"

  # --- Outside control, identical commands ---
  & cmd.exe /c 'curl -s -m 6 -o nul http://1.1.1.1'; $oa = $LASTEXITCODE
  & cmd.exe /c 'curl -s -m 6 -o nul https://1.1.1.1'; $ob = $LASTEXITCODE
  & cmd.exe /c 'curl -s -m 6 -o nul https://example.com'; $oc = $LASTEXITCODE
  & cmd.exe /c 'curl -s -m 6 -o nul http://127.0.0.1:11434'; $od = $LASTEXITCODE
  "OUT-A raw-ip-http  curlExit=$oa"
  "OUT-B raw-ip-https curlExit=$ob"
  "OUT-C hostname     curlExit=$oc"
  "OUT-D loopback     curlExit=$od"

  # --- Reconciliation ---
  "--- reconciliation ---"
  if ($oa -eq 0 -and $a -eq 7) { "A: GENUINE TCP DENIAL (outside 0, inside 7=failed-to-connect, no DNS/TLS in path)" }
  elseif ($a -eq 6) { "A: DNS FAILURE, not TCP denial" }
  elseif ($a -eq 35 -or $a -eq 60) { "A: TLS FAILURE, not TCP denial" }
  elseif ($a -eq -1) { "A: LAUNCH FAILURE win32=$e" }
  else { "A: INCONCLUSIVE inside=$a outside=$oa" }

  if ($ob -eq 0 -and $b -eq 7) { "B: TCP DENIED before TLS (curl 7, not 35/60)" }
  elseif ($b -eq 35 -or $b -eq 60) { "B: TLS FAILURE, TCP was reachable" }
  else { "B: inside=$b outside=$ob" }

  if ($oc -eq 0 -and $c -ne 0) { "C: hostname path blocked (curl $c)" } else { "C: inside=$c outside=$oc" }

  if ($od -eq 0 -and $d -eq 0) { "D: loopback ALLOWED inside container" }
  elseif ($d -eq 7) { "D: loopback DENIED inside container (no local broker reachable)" }
  else { "D: inside=$d outside=$od" }
}
finally {
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "registryKeyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
}
