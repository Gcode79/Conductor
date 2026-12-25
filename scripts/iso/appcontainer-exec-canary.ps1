# AppContainer EXECUTION canary v3.
# Token identity is verified EXTERNALLY: whoami cannot run inside the container
# (measured: exit 21) and the AC folder is not writable by the container
# (measured: exit 1), so the live child's token is queried from the parent via
# OpenProcess + OpenProcessToken + GetTokenInformation.
#
# Requires approval. Non-elevated. Reversible (profile deleted in finally).
# No credentials. No model inference. No firewall modification.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Stop'

$cs = @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class AcV3 {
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
  [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool OpenProcessToken(IntPtr proc, uint access, out IntPtr token);
  [DllImport("advapi32.dll", SetLastError = true)] public static extern bool GetTokenInformation(IntPtr token, int cls, IntPtr info, int len, out int ret);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool ConvertSidToStringSid(IntPtr sid, out IntPtr str);
  [DllImport("ole32.dll")] public static extern void CoTaskMemFree(IntPtr p);

  public const uint EXTENDED_STARTUPINFO_PRESENT = 0x00080000;
  public const uint CREATE_NO_WINDOW = 0x08000000;
  public const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
  public const uint TOKEN_QUERY = 0x0008;
  public static readonly IntPtr ATTR = (IntPtr)0x00020009;

  public static int Run(string cmdLine, IntPtr sid, out int err, out int childPid) {
    err = 0; childPid = 0;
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
        childPid = pi.dwProcessId;
        WaitForSingleObject(pi.hProcess, 60000);
        uint code; GetExitCodeProcess(pi.hProcess, out code);
        CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
        return (int)code;
      } finally { Marshal.FreeHGlobal(cp); }
    } finally { DeleteProcThreadAttributeList(list); Marshal.FreeHGlobal(list); }
  }

  // Launch without waiting, so the token can be inspected while it is alive.
  public static int Launch(string cmdLine, IntPtr sid, out int err, out int childPid) {
    err = 0; childPid = 0;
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
        childPid = pi.dwProcessId;
        CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
        return 0;
      } finally { Marshal.FreeHGlobal(cp); }
    } finally { DeleteProcThreadAttributeList(list); Marshal.FreeHGlobal(list); }
  }

  // TokenAppContainerSid (class 31): TOKEN_APPCONTAINER_INFORMATION { PSID }.
  // This is the authoritative field holding the profile SID.
  public static string QueryAppContainerSid(int pid, out int err) {
    err = 0;
    IntPtr h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    if (h == IntPtr.Zero) { err = Marshal.GetLastWin32Error(); return null; }
    try {
      IntPtr tok;
      if (!OpenProcessToken(h, TOKEN_QUERY, out tok)) { err = Marshal.GetLastWin32Error(); return null; }
      try {
        int need = 0;
        GetTokenInformation(tok, 31, IntPtr.Zero, 0, out need);
        if (need <= 0) { err = Marshal.GetLastWin32Error(); return null; }
        IntPtr b = Marshal.AllocHGlobal(need);
        try {
          int got = 0;
          if (!GetTokenInformation(tok, 31, b, need, out got)) { err = Marshal.GetLastWin32Error(); return null; }
          IntPtr sid = Marshal.ReadIntPtr(b);
          if (sid == IntPtr.Zero) { err = -1; return null; }
          IntPtr str;
          if (ConvertSidToStringSid(sid, out str)) {
            string s = Marshal.PtrToStringUni(str);
            CoTaskMemFree(str);
            return s;
          }
          err = Marshal.GetLastWin32Error();
          return null;
        } finally { Marshal.FreeHGlobal(b); }
      } finally { CloseHandle(tok); }
    } finally { CloseHandle(h); }
  }

  // Restricted SIDs (class 11). AppContainer places the profile SID here rather
  // than in TokenGroups, so this is where the identity match is found.
  public static string QueryRestrictedSids(int pid, out int err) {
    err = 0;
    IntPtr h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    if (h == IntPtr.Zero) { err = Marshal.GetLastWin32Error(); return null; }
    try {
      IntPtr tok;
      if (!OpenProcessToken(h, TOKEN_QUERY, out tok)) { err = Marshal.GetLastWin32Error(); return null; }
      try {
        int need = 0;
        GetTokenInformation(tok, 11, IntPtr.Zero, 0, out need);
        if (need <= 0) { err = Marshal.GetLastWin32Error(); return null; }
        IntPtr g = Marshal.AllocHGlobal(need);
        try {
          int got = 0;
          if (!GetTokenInformation(tok, 11, g, need, out got)) { err = Marshal.GetLastWin32Error(); return null; }
          int count = Marshal.ReadInt32(g);
          int stride = IntPtr.Size == 8 ? 16 : 8;
          int baseOff = IntPtr.Size == 8 ? 8 : 4;
          StringBuilder sb = new StringBuilder();
          for (int i = 0; i < count; i++) {
            IntPtr entry = new IntPtr(g.ToInt64() + baseOff + i * stride);
            IntPtr sid = Marshal.ReadIntPtr(entry);
            IntPtr str;
            if (ConvertSidToStringSid(sid, out str)) {
              sb.Append(Marshal.PtrToStringUni(str)).Append(';');
              CoTaskMemFree(str);
            }
          }
          return sb.ToString();
        } finally { Marshal.FreeHGlobal(g); }
      } finally { CloseHandle(tok); }
    } finally { CloseHandle(h); }
  }

  // Token user SID (class 1). For an AppContainer token the profile SID is the
  // token's User SID, not a group, so this is the authoritative identity check.
  public static string QueryUserSid(int pid, out int err) {
    err = 0;
    IntPtr h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    if (h == IntPtr.Zero) { err = Marshal.GetLastWin32Error(); return null; }
    try {
      IntPtr tok;
      if (!OpenProcessToken(h, TOKEN_QUERY, out tok)) { err = Marshal.GetLastWin32Error(); return null; }
      try {
        int need = 0;
        GetTokenInformation(tok, 1, IntPtr.Zero, 0, out need);
        if (need <= 0) { err = Marshal.GetLastWin32Error(); return null; }
        IntPtr b = Marshal.AllocHGlobal(need);
        try {
          int got = 0;
          if (!GetTokenInformation(tok, 1, b, need, out got)) { err = Marshal.GetLastWin32Error(); return null; }
          IntPtr sid = Marshal.ReadIntPtr(b);
          IntPtr str;
          if (ConvertSidToStringSid(sid, out str)) {
            string s = Marshal.PtrToStringUni(str);
            CoTaskMemFree(str);
            return s;
          }
          err = Marshal.GetLastWin32Error();
          return null;
        } finally { Marshal.FreeHGlobal(b); }
      } finally { CloseHandle(tok); }
    } finally { CloseHandle(h); }
  }

  // Returns ';'-joined group SIDs, or null with err set. trace records each step.
  public static string QueryToken(int pid, out bool isAppContainer, out int err, out string trace) {
    isAppContainer = false; err = 0;
    StringBuilder tr = new StringBuilder();
    IntPtr h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
    tr.Append("open=" + (h != IntPtr.Zero) + " e=" + Marshal.GetLastWin32Error() + "; ");
    if (h == IntPtr.Zero) { err = Marshal.GetLastWin32Error(); trace = tr.ToString(); return null; }
    try {
      IntPtr tok;
      if (!OpenProcessToken(h, TOKEN_QUERY, out tok)) { err = Marshal.GetLastWin32Error(); tr.Append("opentok=false e=" + err + "; "); trace = tr.ToString(); return null; }
      tr.Append("opentok=true; ");
      try {
        int len = 0;
        IntPtr b = Marshal.AllocHGlobal(4);
        try {
          bool q = GetTokenInformation(tok, 29, b, 4, out len);
          if (q) { isAppContainer = Marshal.ReadInt32(b) != 0; }
          tr.Append("isac=" + q + "/" + isAppContainer + " e=" + Marshal.GetLastWin32Error() + "; ");
        } finally { Marshal.FreeHGlobal(b); }

        int need = 0;
        bool sizeq = GetTokenInformation(tok, 2, IntPtr.Zero, 0, out need);
        tr.Append("sizeq=" + sizeq + " need=" + need + " e=" + Marshal.GetLastWin32Error() + "; ");
        if (need <= 0) { err = Marshal.GetLastWin32Error(); trace = tr.ToString(); return null; }
        IntPtr g = Marshal.AllocHGlobal(need);
        try {
          int got = 0;
          if (!GetTokenInformation(tok, 2, g, need, out got)) { err = Marshal.GetLastWin32Error(); tr.Append("fetch=false e=" + err + "; "); trace = tr.ToString(); return null; }
          int count = Marshal.ReadInt32(g);
          tr.Append("fetch=true got=" + got + " count=" + count + "; ");
          int stride = IntPtr.Size == 8 ? 16 : 8;
          // TOKEN_GROUPS: DWORD GroupCount at 0, then padding, Groups[] at offset 8
          // on x64 (PSID is 8-byte aligned). Using 4 reads garbage SID pointers.
          int baseOff = IntPtr.Size == 8 ? 8 : 4;
          StringBuilder sb = new StringBuilder();
          for (int i = 0; i < count; i++) {
            IntPtr entry = new IntPtr(g.ToInt64() + baseOff + i * stride);
            IntPtr sid = Marshal.ReadIntPtr(entry);
            IntPtr str;
            if (ConvertSidToStringSid(sid, out str)) {
              sb.Append(Marshal.PtrToStringUni(str)).Append(';');
              CoTaskMemFree(str);
            }
          }
          trace = tr.ToString();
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
$u = Add-Type -MemberDefinition $sig -Name AcV3b -Namespace P -PassThru

$name = 'conductor.exec.' + (Get-Date -Format 'yyyyMMddHHmmss')
"canary profile: $name"
"isAdmin: " + (New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

$sid = [IntPtr]::Zero
$hr = $u::CreateAppContainerProfile($name, $name, 'Conductor execution canary', [IntPtr]::Zero, 0, [ref]$sid)
"create hr=0x{0:X8}" -f $hr
if ($hr -ne 0) { throw ("create failed hr=0x{0:X8}" -f $hr) }
$sp = [IntPtr]::Zero
[void]$u::ConvertSidToStringSid($sid, [ref]$sp)
$sidStr = [Runtime.InteropServices.Marshal]::PtrToStringUni($sp)
$u::CoTaskMemFree($sp) | Out-Null
"profile sid: $sidStr"

$pids = @()
try {
  # --- T1: execution inside the container ---
  $e = 0; $p1 = 0
  $c1 = [AcV3]::Run('cmd.exe /c exit 7', $sid, [ref]$e, [ref]$p1)
  if ($p1) { $pids += $p1 }
  "T1 launch: exit=$c1 win32=$e pid=$p1"
  if ($c1 -eq 7) { "T1 VERDICT: EXECUTION CONFIRMED" } elseif ($c1 -eq -1) { "T1 VERDICT: LAUNCH DENIED win32=$e" } else { "T1 VERDICT: INCONCLUSIVE exit=$c1" }

  # --- T2: live child token carries the profile SID and IsAppContainer ---
  $e = 0; $p2 = 0
  $c2 = [AcV3]::Launch('cmd.exe /c "for /l %i in (1,1,40000000) do @set x=1"', $sid, [ref]$e, [ref]$p2)
  if ($p2) { $pids += $p2 }
  Start-Sleep -Milliseconds 500
  $isAc = $false; $te = 0; $tr2 = ''
  $groups = [AcV3]::QueryToken($p2, [ref]$isAc, [ref]$te, [ref]$tr2)
  $ue = 0
  $userSid = [AcV3]::QueryUserSid($p2, [ref]$ue)
  $re = 0
  $restricted = [AcV3]::QueryRestrictedSids($p2, [ref]$re)
  $ae = 0
  $acSid = [AcV3]::QueryAppContainerSid($p2, [ref]$ae)
  $hasSid = ($groups -ne $null) -and $groups.Contains($sidStr)
  $userMatch = ($userSid -eq $sidStr)
  $restrictedMatch = ($restricted -ne $null) -and $restricted.Contains($sidStr)
  $acMatch = ($acSid -eq $sidStr)
  "T2 token: launch=$c2 pid=$p2 win32=$e isAppContainer=$isAc userSid=$userSid acSid=$acSid acSidMatches=$acMatch restrictedMatch=$restrictedMatch sidInGroups=$hasSid queryErr=$te groupCount=$(if($groups){($groups.TrimEnd(';') -split ';').Count}else{0})"
  "T2 trace: $tr2"
  if ($isAc -and $acMatch) { "T2 VERDICT: TOKEN CONFIRMED (IsAppContainer=1 and TokenAppContainerSid equals the profile SID)" }
  elseif ($acSid -eq $null) { "T2 VERDICT: INCONCLUSIVE (AppContainer SID query failed err=$ae)" }
  else { "T2 VERDICT: TOKEN MISMATCH (isAppContainer=$isAc acSid=$acSid expected=$sidStr)" }

  # --- T3: descendant token stays inside the same boundary ---
  # cmd.exe /c ping spawns ping.exe as a real child, so the descendant is
  # observable by ParentProcessId without any extra plumbing.
  $e = 0; $p3 = 0
  $c3 = [AcV3]::Launch('cmd.exe /c "start /b cmd.exe /c for /l %i in (1,1,40000000) do @set x=1"', $sid, [ref]$e, [ref]$p3)
  if ($p3) { $pids += $p3 }
  Start-Sleep -Milliseconds 700
  $kids = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$p3" -ErrorAction SilentlyContinue)
  "T3 children of $p3 : " + (($kids | ForEach-Object { "$($_.Name)/$($_.ProcessId)" }) -join ',')
  $gc = $kids | Select-Object -First 1
  if ($gc) {
    $pids += $gc.ProcessId
    $isAc3 = $false; $te3 = 0; $tr3 = ''
    $g3 = [AcV3]::QueryToken($gc.ProcessId, [ref]$isAc3, [ref]$te3, [ref]$tr3)
    $ue3 = 0
    $u3 = [AcV3]::QueryUserSid($gc.ProcessId, [ref]$ue3)
    $re3 = 0
    $r3 = [AcV3]::QueryRestrictedSids($gc.ProcessId, [ref]$re3)
    $ae3 = 0
    $a3 = [AcV3]::QueryAppContainerSid($gc.ProcessId, [ref]$ae3)
    $has3 = ($g3 -ne $null) -and $g3.Contains($sidStr)
    $u3match = ($u3 -eq $sidStr)
    $r3match = ($r3 -ne $null) -and $r3.Contains($sidStr)
    $a3match = ($a3 -eq $sidStr)
    "T3 descendant: parent=$p3 grandchild=$($gc.ProcessId) name=$($gc.Name) isAppContainer=$isAc3 acSid=$a3 acSidMatches=$a3match restrictedMatch=$r3match sidInGroups=$has3 queryErr=$te3"
    "T3 trace: $tr3"
    if ($isAc3 -and $a3match) { "T3 VERDICT: DESCENDANT CONTAINED" }
    elseif ($a3 -eq $null) { "T3 VERDICT: INCONCLUSIVE (AppContainer SID query failed err=$ae3)" }
    else { "T3 VERDICT: DESCENDANT ESCAPED (isAppContainer=$isAc3 acSid=$a3)" }
  } else {
    "T3 descendant: no grandchild observed under pid=$p3"
    "T3 VERDICT: INCONCLUSIVE (grandchild not found)"
  }

  # --- T4: ICMP denial inside container ---
  $e = 0; $p4 = 0
  $c4 = [AcV3]::Run('cmd.exe /c "ping -n 1 -w 2000 1.1.1.1 >nul 2>&1 && exit 10 || exit 11"', $sid, [ref]$e, [ref]$p4)
  if ($p4) { $pids += $p4 }
  "T4 icmp: exit=$c4 win32=$e pid=$p4"
  if ($c4 -eq 11) { "T4 VERDICT: ICMP DENIED" } elseif ($c4 -eq 10) { "T4 VERDICT: ICMP ALLOWED" } elseif ($c4 -eq -1) { "T4 VERDICT: LAUNCH DENIED win32=$e" } else { "T4 VERDICT: INCONCLUSIVE exit=$c4" }

  # --- T5: TCP/HTTPS denial inside container (harmless, non-inference) ---
  $e = 0; $p5 = 0
  $c5 = [AcV3]::Run('cmd.exe /c "curl -s -m 5 -o nul https://example.com && exit 50 || exit 51"', $sid, [ref]$e, [ref]$p5)
  if ($p5) { $pids += $p5 }
  "T5 tcp-https: exit=$c5 win32=$e pid=$p5"
  if ($c5 -eq 51) { "T5 VERDICT: TCP/HTTPS DENIED" } elseif ($c5 -eq 50) { "T5 VERDICT: TCP/HTTPS ALLOWED" } elseif ($c5 -eq -1) { "T5 VERDICT: LAUNCH DENIED win32=$e" } else { "T5 VERDICT: INCONCLUSIVE exit=$c5" }

  # --- T6: external positive controls, identical commands outside ---
  & cmd.exe /c 'ping -n 1 -w 2000 1.1.1.1 >nul 2>&1'; $icmpOut = $LASTEXITCODE
  & cmd.exe /c 'curl -s -m 5 -o nul https://example.com'; $tcpOut = $LASTEXITCODE
  "T6 control-icmp: exit=$icmpOut"
  "T6 control-tcp: exit=$tcpOut"
  if ($icmpOut -eq 0) { "T6 ICMP CONTROL: VALID" } else { "T6 ICMP CONTROL: INVALID (already down outside; T4 proves nothing)" }
  if ($tcpOut -eq 0) { "T6 TCP CONTROL: VALID" } else { "T6 TCP CONTROL: INVALID (already down outside; T5 proves nothing)" }
}
finally {
  foreach ($p in $pids) { if (Get-Process -Id $p -ErrorAction SilentlyContinue) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue } }
  Start-Sleep -Milliseconds 400
  $hr2 = $u::DeleteAppContainerProfile($name)
  "delete hr=0x{0:X8}" -f $hr2
  "registryKeyExists=" + (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage\$name")
  "packageFolderExists=" + (Test-Path (Join-Path $env:LOCALAPPDATA ("Packages\" + $name)))
  $alive = @()
  foreach ($p in $pids) { if (Get-Process -Id $p -ErrorAction SilentlyContinue) { $alive += $p } }
  "canaryPids=" + ($pids -join ',')
  "canaryPidsStillAlive=" + ($alive -join ',')
  if ($alive.Count -eq 0) { "CLEANUP: no canary process remains" } else { "CLEANUP: RESIDUE pids=" + ($alive -join ',') }
}
