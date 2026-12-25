# Launch-failure reconciliation.
# Determines whether external executables can start inside the AppContainer at
# all. If they cannot, then earlier "ICMP DENIED" / "TCP DENIED" verdicts were
# executable-launch failures, not network denials, and must be reclassified.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$cs = @'
using System;
using System.Runtime.InteropServices;
public static class AcL {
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
$u = Add-Type -MemberDefinition $sig -Name AcL2 -Namespace P -PassThru

$name = 'conductor.launch.' + (Get-Date -Format 'yyyyMMddHHmmss')
$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'launch reconciliation', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw 'create failed' }

try {
  $cases = [ordered]@{
    'builtin-exit7'   = 'cmd.exe /c exit /b 7'
    'builtin-echo'    = 'cmd.exe /c echo hi'
    'launch-whoami'   = 'cmd.exe /c whoami'
    'launch-ping'     = 'cmd.exe /c ping -n 1 127.0.0.1'
    'launch-curl'     = 'cmd.exe /c curl --version'
    'launch-cmd-nest' = 'cmd.exe /c cmd.exe /c exit /b 5'
  }
  foreach ($k in $cases.Keys) {
    $e = 0
    $code = [AcL]::Run($cases[$k], $sid, [ref]$e)
    "IN  {0,-16} exit={1} win32={2}" -f $k, $code, $e
  }
  "--- outside control ---"
  & cmd.exe /c 'whoami >nul 2>&1'; "OUT whoami exit=$LASTEXITCODE"
  & cmd.exe /c 'ping -n 1 127.0.0.1 >nul 2>&1'; "OUT ping exit=$LASTEXITCODE"
  & cmd.exe /c 'curl --version >nul 2>&1'; "OUT curl exit=$LASTEXITCODE"
  "--- interpretation ---"
  "9009 = command not found; 9084 = cmd could not start the program; 0/7/5 = launched"
}
finally {
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "registryKeyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
}
