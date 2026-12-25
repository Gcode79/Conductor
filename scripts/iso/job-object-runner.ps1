param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [string]$ChildArgsJson = '[]',
  [int]$TimeoutMs = 30000,
  [int]$MaxProcesses = 1,
  [long]$MaxProcessMemoryMB = 512,
  [long]$MaxJobMemoryMB = 1024
)

# Preventive, kernel-enforced containment for a Conductor child process.
# Creates a Job Object BEFORE the child runs (CREATE_SUSPENDED), assigns it, then
# resumes. Limits are enforced by the Windows kernel, not by post-hoc monitoring:
#   - ACTIVE_PROCESS   : caps total processes in the job (blocks grandchildren)
#   - PROCESS_MEMORY   : per-process commit ceiling
#   - JOB_MEMORY       : whole-job commit ceiling
#   - KILL_ON_JOB_CLOSE: child dies if the supervisor dies or closes the job
#   - DIE_ON_UNHANDLED_EXCEPTION
# No network restriction is applied here; that needs a separate control.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$src = @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class JobRunner {
  [StructLayout(LayoutKind.Sequential)] public struct IO_COUNTERS {
    public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
    public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
  }
  [StructLayout(LayoutKind.Sequential)] public struct JOBOBJECT_BASIC_LIMIT_INFORMATION {
    public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
    public uint LimitFlags;
    public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
    public uint ActiveProcessLimit;
    public UIntPtr Affinity;
    public uint PriorityClass, SchedulingClass;
  }
  [StructLayout(LayoutKind.Sequential)] public struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION {
    public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
    public IO_COUNTERS IoInfo;
    public UIntPtr ProcessMemoryLimit, JobMemoryLimit;
    public UIntPtr PeakProcessMemoryUsed, PeakJobMemoryUsed;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct STARTUPINFO {
    public int cb;
    public string lpReserved, lpDesktop, lpTitle;
    public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags;
    public short wShowWindow, cbReserved2;
    public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError;
  }
  [StructLayout(LayoutKind.Sequential)] public struct PROCESS_INFORMATION {
    public IntPtr hProcess, hThread;
    public int dwProcessId, dwThreadId;
  }

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint len);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit,
    uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool GetExitCodeProcess(IntPtr process, out uint code);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool TerminateJobObject(IntPtr job, uint code);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool CloseHandle(IntPtr h);

  const uint CREATE_SUSPENDED = 0x00000004;
  const uint CREATE_NO_WINDOW = 0x08000000;
  const uint JOB_OBJECT_LIMIT_PROCESS_TIME = 0x2;
  const uint JOB_OBJECT_LIMIT_ACTIVE_PROCESS = 0x8;
  const uint JOB_OBJECT_LIMIT_PROCESS_MEMORY = 0x100;
  const uint JOB_OBJECT_LIMIT_JOB_MEMORY = 0x200;
  const uint JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION = 0x400;
  const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000;
  const int JobObjectExtendedLimitInformation = 9;

  public static string Run(string exe, string[] args, int timeoutMs, int maxProcs, long procMemMB, long jobMemMB) {
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    if (job == IntPtr.Zero) return "ERR createjob " + Marshal.GetLastWin32Error();

    var ext = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
    ext.BasicLimitInformation.LimitFlags =
      JOB_OBJECT_LIMIT_ACTIVE_PROCESS | JOB_OBJECT_LIMIT_PROCESS_MEMORY |
      JOB_OBJECT_LIMIT_JOB_MEMORY | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE |
      JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION;
    ext.BasicLimitInformation.ActiveProcessLimit = (uint)maxProcs;
    ext.ProcessMemoryLimit = (UIntPtr)(procMemMB * 1024L * 1024L);
    ext.JobMemoryLimit = (UIntPtr)(jobMemMB * 1024L * 1024L);

    int size = Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
    IntPtr p = Marshal.AllocHGlobal(size);
    try {
      Marshal.StructureToPtr(ext, p, false);
      if (!SetInformationJobObject(job, JobObjectExtendedLimitInformation, p, (uint)size))
        return "ERR setinfo " + Marshal.GetLastWin32Error();
    } finally { Marshal.FreeHGlobal(p); }

    var cmd = new StringBuilder();
    cmd.Append('"').Append(exe).Append('"');
    foreach (var a in args) cmd.Append(' ').Append('"').Append(a.Replace("\"", "\\\"")).Append('"');

    var si = new STARTUPINFO();
    si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
    PROCESS_INFORMATION pi;
    if (!CreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, false,
        CREATE_SUSPENDED | CREATE_NO_WINDOW, IntPtr.Zero, null, ref si, out pi))
      return "ERR createprocess " + Marshal.GetLastWin32Error();

    if (!AssignProcessToJobObject(job, pi.hProcess)) {
      TerminateJobObject(job, 1);
      return "ERR assign " + Marshal.GetLastWin32Error();
    }
    ResumeThread(pi.hThread);

    uint wait = WaitForSingleObject(pi.hProcess, (uint)timeoutMs);
    bool timedOut = wait == 0x102;
    if (timedOut) TerminateJobObject(job, 124);

    uint code;
    GetExitCodeProcess(pi.hProcess, out code);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    CloseHandle(job);
    return "OK exit=" + code + " timedOut=" + timedOut;
  }
}
'@

Add-Type -TypeDefinition $src -Language CSharp

$ChildArgs = @()
if ($ChildArgsJson -and $ChildArgsJson.Trim() -ne '') {
  $parsed = $ChildArgsJson | ConvertFrom-Json
  $ChildArgs = @($parsed | ForEach-Object { [string]$_ })
}

$result = [JobRunner]::Run($Exe, $ChildArgs, $TimeoutMs, $MaxProcesses, $MaxProcessMemoryMB, $MaxJobMemoryMB)
if ($env:JOB_RUNNER_DEBUG) {
  [Console]::Error.WriteLine("argv=[" + ($ChildArgs -join '|') + "] count=" + $ChildArgs.Count)
}
Write-Output $result
if ($result -notlike 'OK*') { exit 2 }
if ($result -match 'timedOut=True') { exit 124 }
exit 0
