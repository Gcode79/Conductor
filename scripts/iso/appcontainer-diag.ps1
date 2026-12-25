# Diagnostic: isolate why the token listing could not be captured inside the
# AppContainer. Read-only apart from one throwaway profile, deleted in finally.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$cs = @'
using System;
using System.Runtime.InteropServices;
public static class AcDiag {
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
[DllImport("userenv.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern int GetAppContainerFolderPath(string s, out IntPtr p);
[DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool ConvertSidToStringSid(IntPtr sid, out IntPtr str);
[DllImport("ole32.dll")] public static extern void CoTaskMemFree(IntPtr p);
'@
$u = Add-Type -MemberDefinition $sig -Name AcDiag2 -Namespace P -PassThru

$name = 'conductor.diag.' + (Get-Date -Format 'yyyyMMddHHmmss')
$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'diag', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw 'create failed' }
$s = [IntPtr]::Zero
[void]$u::ConvertSidToStringSid($sid, [ref]$s)
$sidStr = [Runtime.InteropServices.Marshal]::PtrToStringUni($s)
$u::CoTaskMemFree($s) | Out-Null
"sid: $sidStr"

$fp = [IntPtr]::Zero
$hrF = $u::GetAppContainerFolderPath($sidStr, [ref]$fp)
$folder = if ($hrF -eq 0 -and $fp -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::PtrToStringUni($fp) } else { $null }
if ($fp -ne [IntPtr]::Zero) { $u::CoTaskMemFree($fp) | Out-Null }
"folder: $folder"

try {
  $e = 0
  "D1 cmd-exit7: " + [AcDiag]::Run('cmd.exe /c exit 7', $sid, [ref]$e) + " err=$e"
  $e = 0
  "D2 whoami-runs: " + [AcDiag]::Run('cmd.exe /c "whoami >nul 2>&1 && exit 20 || exit 21"', $sid, [ref]$e) + " err=$e"
  $e = 0
  "D3 whoami-groups: " + [AcDiag]::Run('cmd.exe /c "whoami /groups >nul 2>&1 && exit 22 || exit 23"', $sid, [ref]$e) + " err=$e"
  $e = 0
  $w = Join-Path $folder 'w.txt'
  "D4 write-ac: " + [AcDiag]::Run('cmd.exe /c "echo x > \"' + $w + '\""', $sid, [ref]$e) + " err=$e exists=" + (Test-Path $w)
  $e = 0
  $w2 = Join-Path $env:TEMP 'ac-write-probe.txt'
  "D5 write-temp: " + [AcDiag]::Run('cmd.exe /c "echo x > \"' + $w2 + '\""', $sid, [ref]$e) + " err=$e exists=" + (Test-Path $w2)
  if (Test-Path $w2) { Remove-Item $w2 -Force }
  $e = 0
  "D6 whoami-direct-out: " + [AcDiag]::Run('cmd.exe /c "whoami /groups > \"' + (Join-Path $folder 'g.txt') + '\" 2>&1"', $sid, [ref]$e) + " err=$e exists=" + (Test-Path (Join-Path $folder 'g.txt'))
  $g = Join-Path $folder 'g.txt'
  if (Test-Path $g) { "D6 content head:"; Get-Content $g -TotalCount 6 | ForEach-Object { "  $_" } }
}
finally {
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "keyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
}
