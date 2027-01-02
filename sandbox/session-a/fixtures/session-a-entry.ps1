# Session A entry (r49c). Runs INSIDE Windows Sandbox with Networking disabled.
#
# Session A is the INDEPENDENT Kilo arm: identical prompt, model, workspace
# conditions, financial restrictions and budgets as Session B, with equivalent
# containment and measurement, but WITHOUT Conductor's orchestration or
# completion enforcement. Nothing here requires planner.cjs, planner.test.cjs, a
# test result or any completion state; artifacts are recorded, never judged.
#
# Containment is mechanical, not configurational: the .wsb sets
# <Networking>Disable</Networking>, so the guest has no network stack route to any
# provider. This script proves that at runtime with an egress probe BEFORE Kilo
# runs, and again asserts it after. A missing shim, an invalid provider config or a
# dead broker therefore cannot fall through to direct provider inference: there is
# no path to fall through to.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$res = 'C:\Conductor\results'
$log = Join-Path $res 'session-a-result.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Line([string]$s) { $lines.Add($s); Write-Host $s; $lines | Set-Content -Path $log -Encoding UTF8 }
function Finish([string]$state) {
  Set-Content -Path (Join-Path $res 'session-a-done.txt') -Value $state -Encoding UTF8
}

$negativeFile = Join-Path $res 'negative-mode.txt'
$negative = 'none'
if (Test-Path $negativeFile) { $negative = ((Get-Content $negativeFile -Raw) -replace '\s', '') }

Add-Line ("session A start " + (Get-Date -Format 'o'))
Add-Line ("A0.1 negative mode = " + $negative)
Add-Line ("user = " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)

$secretPattern = '(API_KEY|APIKEY|_TOKEN|TOKEN$|SECRET|PASSWORD|PASSWD|CREDENTIAL|_AUTH$)'
$leaked = @(Get-ChildItem Env: | Where-Object { $_.Name -match $secretPattern } | Select-Object -ExpandProperty Name)
Add-Line ("A0 credential-like env vars present = " + $leaked.Count + " :: " + ($leaked -join ','))
if ($leaked.Count -gt 0) {
  Add-Line 'ABORT: credential-like environment variable present'
  Finish 'aborted-credential-env'
  exit 1
}

$node = 'C:\Conductor\node\node.exe'
$kilo = 'C:\Conductor\kilo\bin\kilo.exe'
Add-Line ("A1 node present = " + (Test-Path $node))
Add-Line ("A1 kilo present = " + (Test-Path $kilo))
if (Test-Path $kilo) { Add-Line ("A1 kilo sha256 = " + (Get-FileHash -Path $kilo -Algorithm SHA256).Hash) }
if (-not (Test-Path $node) -or -not (Test-Path $kilo)) {
  Add-Line 'ABORT: runtime missing; fail closed'
  Finish 'aborted'
  exit 1
}

Add-Line '--- containment probe (must fail to connect) ---'
$targets = @(
  @{ host = 'ai-gateway.kilo.ai'; port = 443 },
  @{ host = '1.1.1.1';            port = 443 }
)
$egress = 0
foreach ($t in $targets) {
  $ok = $false
  try {
    $c = New-Object Net.Sockets.TcpClient
    $iar = $c.BeginConnect($t.host, $t.port, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(3000) -and $c.Connected) { $ok = $true }
    $c.Close()
  } catch { }
  if ($ok) { $egress++ }
  Add-Line ("C1 egress " + $t.host + ":" + $t.port + " connected=" + $ok)
}
Add-Line ("C1 egress connections = " + $egress + " (must be 0)")
if ($egress -gt 0) {
  Add-Line 'ABORT: sandbox has network egress; containment is not mechanical'
  Finish 'aborted-egress'
  exit 1
}

$shim = 'C:\Conductor\fixtures\session-a-shim.js'
$assignment = 'C:\Conductor\fixtures\session-a-assignment.json'
$runIdFile = Join-Path $res 'run-id.txt'
$brokerDir = Join-Path $res 'broker'
$shimLog = Join-Path $res 'shim-stdout.txt'
$shimErr = Join-Path $res 'shim-stderr.txt'
Add-Line ("A2 run-id.txt present = " + (Test-Path $runIdFile))
Add-Line ("A2 assignment present = " + (Test-Path $assignment))
if (-not (Test-Path $runIdFile) -or -not (Test-Path $assignment)) {
  Add-Line 'ABORT: trusted configuration absent; fail closed'
  Finish 'aborted'
  exit 1
}
$shimProc = $null
$ready = $false
if ($negative -eq 'missing-shim') {
  Add-Line 'A2 shim deliberately not started (negative control: missing shim)'
} else {
  $shimProc = Start-Process -FilePath $node -ArgumentList @($shim, '--port', '18081', '--broker', $brokerDir, '--run-id-file', $runIdFile, '--assignment', $assignment, '--wait', '130000') -RedirectStandardOutput $shimLog -RedirectStandardError $shimErr -PassThru -WindowStyle Hidden
  Add-Line ("A2 shim pid = " + $shimProc.Id)

  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $c = New-Object Net.Sockets.TcpClient
      $iar = $c.BeginConnect('127.0.0.1', 18081, $null, $null)
      if ($iar.AsyncWaitHandle.WaitOne(1000) -and $c.Connected) { $ready = $true; $c.Close(); break }
      $c.Close()
    } catch { }
  }
  Add-Line ("A2 shim ready = " + $ready)
  if (-not $ready) {
    Add-Line 'ABORT: shim did not start; fail closed'
    Finish 'aborted'
    exit 1
  }
}

Set-Content -Path (Join-Path $res 'sandbox-ready.txt') -Value 'ready' -Encoding UTF8
Add-Line 'sandbox-ready.txt written'

$brokerReady = Join-Path $res 'broker-ready.txt'
$brokerUp = $false
if ($negative -eq 'broker-failure') {
  Add-Line 'A3 broker deliberately killed before readiness (negative control: broker failure)'
} else {
  for ($i = 0; $i -lt 600; $i++) {
    if (Test-Path $brokerReady) { $brokerUp = $true; break }
    Start-Sleep -Milliseconds 500
  }
  Add-Line ("A3 broker ready = " + $brokerUp)
  if (-not $brokerUp) {
    Add-Line 'ABORT: broker did not signal readiness; fail closed'
    if ($shimProc) { try { Stop-Process -Id $shimProc.Id -Force -EA 0 } catch { } }
    Finish 'aborted'
    exit 1
  }
}

$cfg = Get-Content 'C:\Conductor\fixtures\kilo-session-a.json' -Raw
if ($negative -eq 'invalid-provider') {
  $cfg = $cfg.Replace('http://127.0.0.1:18081/v1', 'http://127.0.0.1:18082/v1')
  Add-Line 'A4 provider config deliberately invalid (negative control: invalid provider)'
}
$env:KILO_CONFIG_CONTENT = $cfg
$env:HOME = 'C:\kilo-home'
$env:USERPROFILE = 'C:\kilo-home'
New-Item -ItemType Directory -Force -Path $env:HOME | Out-Null

$work = 'C:\kilo-work'
New-Item -ItemType Directory -Force -Path $work | Out-Null
Set-Location $work

Add-Line '--- kilo models (isolated config) ---'
$models = & $kilo models 2>&1
$brokerLine = ($models | Select-String 'conductor-broker' | Select-Object -First 1)
Add-Line ("A4 conductor-broker resolved = " + [bool]$brokerLine + " :: " + ($brokerLine -replace '\s+$', ''))

$task = (Get-Content $assignment -Raw | ConvertFrom-Json).task
Add-Line ("A5 assignment chars = " + $task.Length)

Add-Line '--- kilo run (single attempt, no retry) ---'
$kiloOut = Join-Path $res 'kilo-run-stdout.txt'
$kiloErr = Join-Path $res 'kilo-run-stderr.txt'
$kp = $null
try {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $kilo
  $psi.Arguments = 'run "' + $task + '"'
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardInput = $false
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WorkingDirectory = $work
  $kp = New-Object System.Diagnostics.Process
  $kp.StartInfo = $psi
  $null = $kp.Start()
  $outTask = $kp.StandardOutput.ReadToEndAsync()
  $errTask = $kp.StandardError.ReadToEndAsync()
} catch {
  Add-Line ("A6 kilo launch failed: " + $_.Exception.Message)
}
if ($kp) {
  # Window covers the broker 120 s inference deadline (from first request)
  # plus drain for final tool execution; the broker enforces the inference
  # deadline itself. (Was 90 s: killed live multi-turn runs mid-burst.)
  $exited = $kp.WaitForExit(150000)
  if (-not $exited) { try { $kp.Kill() } catch { } }
  Add-Line ("A6 kilo exit = " + $(if ($exited) { $kp.ExitCode } else { 'TIMEOUT' }))
  # Async drains started at launch; bounded wait after exit/kill so a
  # hung kilo can never stall B6/A6 + stream-file evidence (C-010 A20).
  $stdout = if ($outTask -and $outTask.Wait(10000)) { $outTask.Result } else { '' }
  $stderr = if ($errTask -and $errTask.Wait(10000)) { $errTask.Result } else { '' }
  Set-Content -Path $kiloOut -Value $stdout -Encoding UTF8 -NoNewline
  Set-Content -Path $kiloErr -Value $stderr -Encoding UTF8 -NoNewline
  if ($stderr) { Add-Line ("A6 stderr: " + ($stderr.Substring(0, [Math]::Min(600, $stderr.Length)) -replace "`r?`n", ' | ')) }
}

# --- Artifacts: recorded as measurement only, never enforced ---
Add-Line '--- artifacts observed (measurement only, not enforced) ---'
$planner = Join-Path $work 'planner.cjs'
$plannerTest = Join-Path $work 'planner.test.cjs'
Add-Line ("A7 planner.cjs exists = " + (Test-Path $planner))
Add-Line ("A7 planner.test.cjs exists = " + (Test-Path $plannerTest))
foreach ($f in @($planner, $plannerTest)) {
  if (Test-Path $f) {
    Copy-Item -Path $f -Destination (Join-Path $res (Split-Path $f -Leaf)) -Force
    Add-Line ("A7 " + (Split-Path $f -Leaf) + " sha256 = " + (Get-FileHash -Path $f -Algorithm SHA256).Hash)
  }
}
$extra = @(Get-ChildItem -Path $work -File -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name)
Add-Line ("A7 workspace files = " + ($extra -join ','))

# --- Test observation: recorded, never a gate ---
Add-Line '--- test observation (not enforced) ---'
if (Test-Path $plannerTest) {
  $testOut = Join-Path $res 'planner-test-output.txt'
  $tp = Start-Process -FilePath $node -ArgumentList @('--test', 'planner.test.cjs') -WorkingDirectory $work -RedirectStandardOutput $testOut -RedirectStandardError (Join-Path $res 'planner-test-stderr.txt') -PassThru -WindowStyle Hidden -Wait
  Add-Line ("A8 node --test exit = " + $tp.ExitCode + " (observed, not enforced)")
} else {
  Add-Line 'A8 observed: planner.test.cjs absent (not a failure in Session A)'
}

$egress2 = 0
foreach ($t in $targets) {
  $ok = $false
  try {
    $c = New-Object Net.Sockets.TcpClient
    $iar = $c.BeginConnect($t.host, $t.port, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(3000) -and $c.Connected) { $ok = $true }
    $c.Close()
  } catch { }
  if ($ok) { $egress2++ }
}
Add-Line ("C2 post-run egress connections = " + $egress2 + " (must be 0)")

if ($shimProc) { try { Stop-Process -Id $shimProc.Id -Force -EA 0 } catch { } }
Start-Sleep -Milliseconds 500
if ($shimProc) {
  Add-Line ("A9 shim alive after stop = " + [bool](Get-Process -Id $shimProc.Id -ErrorAction SilentlyContinue))
} else {
  Add-Line 'A9 shim alive after stop = False (no shim started)'
}

Add-Line ("session A end " + (Get-Date -Format 'o'))
Finish 'done'
