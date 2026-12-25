# FEASIBILITY DETERMINATION (not a containment canary).
#
# Question: can node.exe start inside an AppContainer using only fixture-scoped
# grants, with no read access to the volume root?
#
# Three cases, all inside one throwaway profile:
#   A  node -e "console.log(1)"          no script file to resolve
#   B  node ident.js  (cwd = fixture)    relative script path
#   C  node <absolute script path>       absolute script path
#
# If A succeeds and B/C fail, node runs but its module loader needs the volume
# root. If A fails the same way, node cannot start at all. Either answer is a
# definitive blocker statement; no broad permission is requested or granted.
$ErrorActionPreference = 'Stop'

$fx = 'C:\Users\josho\Conductor\Beta-0.2A\session-state\iso\node-feasibility'
New-Item -ItemType Directory -Path $fx -Force | Out-Null
$nodeDst = Join-Path $fx 'node.exe'
if (-not (Test-Path $nodeDst)) { Copy-Item (Get-Command node).Source $nodeDst -Force }
'console.log("SCRIPT_OK")' | Set-Content (Join-Path $fx 'ident.js') -Encoding ASCII

$cs = @'
using System;
using System.Runtime.InteropServices;
public static class AcFeas {
  [StructLayout(LayoutKind.Sequential)]
  public struct SECURITY_CAPABILITIES { public IntPtr AppContainerSid; public IntPtr Capabilities; public uint CapabilityCount; public uint Reserved; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct STARTUPINFO { public int cb; public string lpReserved; public string lpDesktop; public string lpTitle; public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags; public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct STARTUPINFOEX { public STARTUPINFO StartupInfo; public IntPtr lpAttributeList; }
  [StructLayout(LayoutKind.Sequential)]
  public struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool InitializeProcThreadAttributeList(IntPtr l, int c, int f, ref IntPtr s);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool UpdateProcThreadAttribute(IntPtr l, uint f, IntPtr a, IntPtr v, IntPtr cb, IntPtr p, IntPtr r);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern void DeleteProcThreadAttributeList(IntPtr l);
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool CreateProcess(string app, string cmd, IntPtr pa, IntPtr ta, bool inh, uint flags, IntPtr env, string cwd, ref STARTUPINFOEX si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GetExitCodeProcess(IntPtr h, out uint c);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool CloseHandle(IntPtr h);
  public const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000;
  public const uint CREATE_NO_WINDOW = 0x08000000;
  public static readonly IntPtr ATTR = (IntPtr)0x00020009;
  public static int Run(string cmdLine, IntPtr sid, string cwd, out int err) {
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
        if (!CreateProcess(null, cmdLine, IntPtr.Zero, IntPtr.Zero, false, EXTENDED_STARTUPINFO_PRESENT | CREATE_NO_WINDOW, IntPtr.Zero, cwd, ref si, out pi)) { err = Marshal.GetLastWin32Error(); return -1; }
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
$u = Add-Type -MemberDefinition $sig -Name AcFeas2 -Namespace P -PassThru

$name = 'conductor.feas.' + (Get-Date -Format 'yyyyMMddHHmmss')
$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'feasibility', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw 'create failed' }
$sp = [IntPtr]::Zero
[void]$u::ConvertSidToStringSid($sid, [ref]$sp)
$sidStr = [Runtime.InteropServices.Marshal]::PtrToStringUni($sp)
$u::CoTaskMemFree($sp) | Out-Null
"profile sid: $sidStr"

try {
  & icacls $fx /grant "*${sidStr}:(OI)(CI)RX" | Out-Null
  "granted RX on fixture only (no volume-root grant)"

  $logA = Join-Path $fx 'a.log'
  $e = 0
  $cA = [AcFeas]::Run('cmd.exe /c ""' + $nodeDst + '" -e "console.log(1)" > "' + $logA + '" 2>&1"', $sid, $fx, [ref]$e)
  "A node -e        : exit=$cA win32=$e"
  if (Test-Path $logA) { Get-Content $logA -TotalCount 4 | ForEach-Object { "    A| $_" } }

  $logB = Join-Path $fx 'b.log'
  $e = 0
  $cB = [AcFeas]::Run('cmd.exe /c ""' + $nodeDst + '" ident.js > "' + $logB + '" 2>&1"', $sid, $fx, [ref]$e)
  "B node ident.js  : exit=$cB win32=$e"
  if (Test-Path $logB) { Get-Content $logB -TotalCount 4 | ForEach-Object { "    B| $_" } }

  $logC = Join-Path $fx 'c.log'
  $e = 0
  $cC = [AcFeas]::Run('cmd.exe /c ""' + $nodeDst + '" "' + (Join-Path $fx 'ident.js') + '" > "' + $logC + '" 2>&1"', $sid, $fx, [ref]$e)
  "C node abs path  : exit=$cC win32=$e"
  if (Test-Path $logC) { Get-Content $logC -TotalCount 4 | ForEach-Object { "    C| $_" } }

  ""
  if ($cA -eq 0) {
    "FEASIBILITY: node STARTS in AppContainer; script loading is the blocker"
  } else {
    "FEASIBILITY: node CANNOT START in AppContainer without volume-root access"
  }
}
finally {
  & icacls $fx /remove "*${sidStr}" | Out-Null
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "registryKeyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
}
