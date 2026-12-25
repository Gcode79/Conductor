# AppContainer IDENTITY canary: launches a real node.exe inside the container and
# proves the process token is an AppContainer token carrying the profile SID.
#
# Requires approval. Non-elevated. Reversible.
# ACL grants are applied ONLY to a disposable fixture copy of node.exe, never to
# the production anchor or any shared system binary.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$fixture = 'C:\Users\josho\Conductor\Beta-0.2A\session-state\iso\ac-identity'
New-Item -ItemType Directory -Path $fixture -Force | Out-Null
$nodeSrc = (Get-Command node).Source
$nodeDst = Join-Path $fixture 'node.exe'
if (-not (Test-Path $nodeDst)) { Copy-Item $nodeSrc $nodeDst -Force }
"fixture node: $nodeDst"
"fixture node sha256: " + (Get-FileHash $nodeDst -Algorithm SHA256).Hash.ToLower()

$cs = @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class AcId {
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
  [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(uint a, bool i, int p);
  [DllImport("advapi32.dll", SetLastError=true)] public static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t);
  [DllImport("advapi32.dll", SetLastError=true)] public static extern bool GetTokenInformation(IntPtr t, int c, IntPtr i, int l, out int r);
  [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern bool ConvertSidToStringSid(IntPtr s, out IntPtr str);
  [DllImport("ole32.dll")] public static extern void CoTaskMemFree(IntPtr p);

  public const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000;
  public const uint CREATE_NO_WINDOW = 0x08000000;
  public static readonly IntPtr ATTR = (IntPtr)0x00020009;

  public static int Launch(string cmdLine, IntPtr sid, string cwd, out int err, out int pid) {
    err = 0; pid = 0;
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
        pid = pi.dwProcessId;
        CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
        return 0;
      } finally { Marshal.FreeHGlobal(cp); }
    } finally { DeleteProcThreadAttributeList(list); Marshal.FreeHGlobal(list); }
  }

  public static string QueryToken(int pid, out bool isAppContainer, out string appContainerSid, out int err) {
    isAppContainer = false; appContainerSid = null; err = 0;
    IntPtr h = OpenProcess(0x1000, false, pid);
    if (h == IntPtr.Zero) { err = Marshal.GetLastWin32Error(); return null; }
    try {
      IntPtr tok;
      if (!OpenProcessToken(h, 0x0008, out tok)) { err = Marshal.GetLastWin32Error(); return null; }
      try {
        int len = 0;
        IntPtr b = Marshal.AllocHGlobal(4);
        try { if (GetTokenInformation(tok, 29, b, 4, out len)) { isAppContainer = Marshal.ReadInt32(b) != 0; } }
        finally { Marshal.FreeHGlobal(b); }

        // TokenAppContainerSid = class 31
        int l2 = 0;
        GetTokenInformation(tok, 31, IntPtr.Zero, 0, out l2);
        if (l2 > 0) {
          IntPtr s = Marshal.AllocHGlobal(l2);
          try {
            if (GetTokenInformation(tok, 31, s, l2, out l2)) {
              IntPtr sid = Marshal.ReadIntPtr(s);
              IntPtr str;
              if (sid != IntPtr.Zero && ConvertSidToStringSid(sid, out str)) {
                appContainerSid = Marshal.PtrToStringUni(str);
                CoTaskMemFree(str);
              }
            }
          } finally { Marshal.FreeHGlobal(s); }
        }

        GetTokenInformation(tok, 2, IntPtr.Zero, 0, out len);
        if (len <= 0) { err = Marshal.GetLastWin32Error(); return null; }
        IntPtr g = Marshal.AllocHGlobal(len);
        try {
          if (!GetTokenInformation(tok, 2, g, len, out len)) { err = Marshal.GetLastWin32Error(); return null; }
          int count = Marshal.ReadInt32(g);
          int stride = IntPtr.Size == 8 ? 16 : 8;
          int baseOff = IntPtr.Size == 8 ? 8 : 4;
          StringBuilder sb = new StringBuilder();
          for (int i = 0; i < count; i++) {
            IntPtr entry = new IntPtr(g.ToInt64() + baseOff + i * stride);
            IntPtr sid = Marshal.ReadIntPtr(entry);
            IntPtr str;
            if (ConvertSidToStringSid(sid, out str)) { sb.Append(Marshal.PtrToStringUni(str)).Append(';'); CoTaskMemFree(str); }
          }
          return sb.ToString();
        } finally { Marshal.FreeHGlobal(g); }
      } finally { CloseHandle(tok); }
    } finally { CloseHandle(h); }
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
$u = Add-Type -MemberDefinition $sig -Name AcId2 -Namespace P -PassThru

$name = 'conductor.ident.' + (Get-Date -Format 'yyyyMMddHHmmss')
$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'identity canary', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw 'create failed' }
$sp = [IntPtr]::Zero
[void]$u::ConvertSidToStringSid($sid, [ref]$sp)
$sidStr = [Runtime.InteropServices.Marshal]::PtrToStringUni($sp)
$u::CoTaskMemFree($sp) | Out-Null
"profile sid: $sidStr"

try {
  # Grant the container SID read+execute on the DISPOSABLE FIXTURE only.
  & icacls $fixture /grant "*${sidStr}:(OI)(CI)RX" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "icacls grant failed: $LASTEXITCODE" }
  $outDir = Join-Path $fixture 'out'
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
  & icacls $outDir /grant "*${sidStr}:(OI)(CI)M" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "icacls out grant failed: $LASTEXITCODE" }
  "granted RX on fixture and M on out to container sid"

  $script = Join-Path $fixture 'ident.js'
  $report = Join-Path $outDir 'child.json'
  @'
const fs = require('node:fs');
const http = require('node:http');
const out = process.argv[2];
const rec = { pid: process.pid, marker: 'IDENTITY-CHILD', net: null, err: null };
function flush() { try { fs.writeFileSync(out, JSON.stringify(rec)); } catch (e) { rec.err = 'WRITE_FAIL:' + (e.code || e.message); } }
try {
  const s = http.createServer(() => {});
  s.listen(0, '127.0.0.1', () => { rec.net = 'LISTEN_OK'; s.close(); flush(); setTimeout(() => process.exit(0), 300); });
  s.on('error', (e) => { rec.net = 'LISTEN_DENIED'; rec.err = e.code || e.message; flush(); setTimeout(() => process.exit(0), 300); });
} catch (e) {
  rec.net = 'LISTEN_DENIED'; rec.err = e.code || e.message; flush(); setTimeout(() => process.exit(0), 300);
}
setTimeout(() => { flush(); process.exit(0); }, 2500);
'@ | Set-Content $script -Encoding ASCII

  $e = 0; $childPid = 0
  # Launch through cmd so node's stderr can be redirected into out/ (writable).
  $log = Join-Path $outDir 'node.log'
  $cmd = 'cmd.exe /c ""' + $nodeDst + '" "' + $script + '" "' + $report + '" > "' + $log + '" 2>&1"'
  $r = [AcId]::Launch($cmd, $sid, $fixture, [ref]$e, [ref]$childPid)
  "launch rc=$r win32=$e pid=$childPid"
  if ($r -ne 0) { throw "launch failed win32=$e" }

  Start-Sleep -Milliseconds 500
  "aliveAfter500ms=" + [bool](Get-Process -Id $childPid -ErrorAction SilentlyContinue)
  $isAc = $false; $acSid = $null; $te = 0
  $groups = [AcId]::QueryToken($childPid, [ref]$isAc, [ref]$acSid, [ref]$te)
  "token: isAppContainer=$isAc appContainerSid=$acSid queryErr=$te"
  $sidMatch = ($acSid -eq $sidStr)
  $inGroups = ($groups -ne $null) -and $groups.Contains($sidStr)
  "token: sidMatchesProfile=$sidMatch sidInGroups=$inGroups"

  if ($isAc -and $sidMatch) { "IDENTITY VERDICT: APPCONTAINER CONFIRMED (IsAppContainer=1, TokenAppContainerSid == profile SID)" }
  elseif ($groups -eq $null) { "IDENTITY VERDICT: INCONCLUSIVE (token query failed err=$te)" }
  else { "IDENTITY VERDICT: NOT CONTAINED (isAppContainer=$isAc sidMatch=$sidMatch)" }

  Start-Sleep -Milliseconds 2600
  if (Test-Path $report) {
    $child = Get-Content $report -Raw
    "childReport: $child"
  } else {
    "childReport: ABSENT (child could not write to out/)"
  }
  $log = Join-Path $outDir 'node.log'
  if (Test-Path $log) {
    "nodeLog head:"
    Get-Content $log -TotalCount 8 | ForEach-Object { "  $_" }
  } else {
    "nodeLog: ABSENT"
  }
  if (Get-Process -Id $childPid -ErrorAction SilentlyContinue) { Stop-Process -Id $childPid -Force -ErrorAction SilentlyContinue }
}
finally {
  & icacls $fixture /remove "*${sidStr}" | Out-Null
  if (Test-Path (Join-Path $fixture 'out')) { & icacls (Join-Path $fixture 'out') /remove "*${sidStr}" | Out-Null }
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "registryKeyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
  "packageFolderExists=" + (Test-Path (Join-Path $env:LOCALAPPDATA ("Packages\" + $name)))
  "fixtureStillExists=" + (Test-Path $fixture)
}
