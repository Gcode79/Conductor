# Kilo startup canary (r39, revised r42). Runs INSIDE Windows Sandbox, in the real
# logon context.
#
# Non-inference: it never asks Kilo to run a task. It exercises only the launch
# mechanism the rehearsal depends on, using the same launch form as the
# qualification launcher, and validates the exit-code measurement against a
# process whose exit code is known by construction:
#
#   variant A  cmd.exe /c exit 7        (known exit-code control)
#   variant B  kilo --version           (the real executable)
#
# For each variant it records process creation, stdout and stderr bytes, exit
# code, and whether the bounded wait terminated the process. Nothing here
# contacts a provider or consumes an authorization.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$res = 'C:\Conductor\results'
$log = Join-Path $res 'canary-result.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Line([string]$s) { $lines.Add($s); Write-Host $s; $lines | Set-Content -Path $log -Encoding UTF8 }

Add-Line ("canary start " + (Get-Date -Format 'o'))
Add-Line ("user = " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)

$kilo = 'C:\Conductor\kilo\bin\kilo.exe'
Add-Line ("kilo present = " + (Test-Path $kilo))
if (-not (Test-Path $kilo)) {
  Add-Line 'CANARY_ABORT kilo missing'
  Set-Content -Path (Join-Path $res 'canary-done.txt') -Value 'aborted' -Encoding UTF8
  exit 1
}
Add-Line ("kilo sha256 = " + (Get-FileHash -Path $kilo -Algorithm SHA256).Hash)

function Invoke-Variant([string]$name, [string]$file, [string[]]$arguments, [int]$waitMs) {
  $out = Join-Path $res ("canary-" + $name + "-stdout.txt")
  $err = Join-Path $res ("canary-" + $name + "-stderr.txt")
  $started = Get-Date
  # Same launch form as the qualification launcher: System.Diagnostics.Process,
  # no stdin redirection, redirected stdout/stderr, bounded wait. Start-Process
  # -PassThru does not retain the handle, so ExitCode is unavailable without
  # -Wait; this form reports it reliably.
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $file
  $psi.Arguments = ($arguments -join ' ')
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardInput = $false
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WorkingDirectory = $res
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  try {
    $null = $p.Start()
  } catch {
    Add-Line ("V-" + $name + " launch_failed = " + $_.Exception.Message)
    return
  }
  Add-Line ("V-" + $name + " created = True pid = " + $p.Id + " stdin_redirected = False")
  $exited = $p.WaitForExit($waitMs)
  $elapsed = [int]((Get-Date) - $started).TotalMilliseconds
  if (-not $exited) {
    try { $p.Kill() } catch { }
    Add-Line ("V-" + $name + " bounded_termination = True elapsed_ms = " + $elapsed)
    Add-Line ("V-" + $name + " exit_code = TIMEOUT")
  } else {
    Add-Line ("V-" + $name + " bounded_termination = False elapsed_ms = " + $elapsed)
    Add-Line ("V-" + $name + " exit_code = " + $p.ExitCode)
  }
  $otext = $p.StandardOutput.ReadToEnd()
  $etext = $p.StandardError.ReadToEnd()
  Set-Content -Path $out -Value $otext -Encoding UTF8 -NoNewline
  Set-Content -Path $err -Value $etext -Encoding UTF8 -NoNewline
  Add-Line ("V-" + $name + " stdout_bytes = " + $otext.Length + " stderr_bytes = " + $etext.Length)
  if ($otext) { Add-Line ("V-" + $name + " stdout = " + ($otext.Trim() -replace "`r?`n", ' | ')) }
  if ($etext) { Add-Line ("V-" + $name + " stderr = " + ($etext.Trim().Substring(0, [Math]::Min(400, $etext.Trim().Length)) -replace "`r?`n", ' | ')) }
}

# Control first: a process whose exit code is known by construction. If the
# measurement cannot report 7 here, no exit code it reports for Kilo is trusted.
Invoke-Variant 'a-exit-control' $env:ComSpec @('/c', 'exit 7') 20000
Invoke-Variant 'b-kilo-version' $kilo @('--version') 20000

Add-Line 'CANARY_COMPLETE'
Set-Content -Path (Join-Path $res 'canary-done.txt') -Value 'done' -Encoding UTF8
