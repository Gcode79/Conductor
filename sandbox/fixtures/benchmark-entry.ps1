# Benchmark entry (r49). Runs INSIDE Windows Sandbox with Networking disabled.
#
# A SEPARATE contract from the frozen r46 qualification entry. live-entry-anonymous.ps1
# is preserved unchanged and is not referenced here.
#
# Containment is mechanical, not configurational: the .wsb sets
# <Networking>Disable</Networking>, so the guest has no network stack route to any
# provider. This script proves that at runtime with an egress probe BEFORE Kilo
# runs, and again asserts it after. A missing shim, an invalid provider config or a
# dead broker therefore cannot fall through to direct provider inference: there is
# no path to fall through to.
#
# The only inference path is the in-VM shim on 127.0.0.1 to the host file broker,
# which remains the sole authority for model, purpose, budget and dispatch.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$res = 'C:\Conductor\results'
$log = Join-Path $res 'benchmark-result.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Line([string]$s) { $lines.Add($s); Write-Host $s; $lines | Set-Content -Path $log -Encoding UTF8 }
function Finish([string]$state) {
  Set-Content -Path (Join-Path $res 'benchmark-done.txt') -Value $state -Encoding UTF8
}

# Negative-control mode, written by the host orchestrator before launch. It only
# ever removes a component; it never adds a path to a provider.
$negativeFile = Join-Path $res 'negative-mode.txt'
$negative = 'none'
if (Test-Path $negativeFile) { $negative = ((Get-Content $negativeFile -Raw) -replace '\s', '') }

Add-Line ("benchmark start " + (Get-Date -Format 'o'))
Add-Line ("B0.1 negative mode = " + $negative)
Add-Line ("user = " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)

# --- Fail closed on any credential-looking environment variable ---
$secretPattern = '(API_KEY|APIKEY|_TOKEN|TOKEN$|SECRET|PASSWORD|PASSWD|CREDENTIAL|_AUTH$)'
$leaked = @(Get-ChildItem Env: | Where-Object { $_.Name -match $secretPattern } | Select-Object -ExpandProperty Name)
Add-Line ("B0 credential-like env vars present = " + $leaked.Count + " :: " + ($leaked -join ','))
if ($leaked.Count -gt 0) {
  Add-Line 'ABORT: credential-like environment variable present'
  Finish 'aborted-credential-env'
  exit 1
}

$node = 'C:\Conductor\node\node.exe'
$kilo = 'C:\Conductor\kilo\bin\kilo.exe'
Add-Line ("B1 node present = " + (Test-Path $node))
Add-Line ("B1 kilo present = " + (Test-Path $kilo))
if (Test-Path $kilo) { Add-Line ("B1 kilo sha256 = " + (Get-FileHash -Path $kilo -Algorithm SHA256).Hash) }
if (-not (Test-Path $node) -or -not (Test-Path $kilo)) {
  Add-Line 'ABORT: runtime missing; fail closed'
  Finish 'aborted'
  exit 1
}

# --- Mechanical containment probe: no egress may exist ---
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

# --- Start the shim in-VM ---
$shim = 'C:\Conductor\fixtures\benchmark-shim.js'
$assignment = 'C:\Conductor\fixtures\benchmark-assignment.json'
$runIdFile = Join-Path $res 'run-id.txt'
$brokerDir = Join-Path $res 'broker'
$shimLog = Join-Path $res 'shim-stdout.txt'
$shimErr = Join-Path $res 'shim-stderr.txt'
Add-Line ("B2 run-id.txt present = " + (Test-Path $runIdFile))
Add-Line ("B2 assignment present = " + (Test-Path $assignment))
if (-not (Test-Path $runIdFile) -or -not (Test-Path $assignment)) {
  Add-Line 'ABORT: trusted configuration absent; fail closed'
  Finish 'aborted'
  exit 1
}
$shimProc = $null
$ready = $false
if ($negative -eq 'missing-shim') {
  Add-Line 'B2 shim deliberately not started (negative control: missing shim)'
} else {
  $shimProc = Start-Process -FilePath $node -ArgumentList @($shim, '--port', '18081', '--broker', $brokerDir, '--run-id-file', $runIdFile, '--assignment', $assignment, '--wait', '130000') -RedirectStandardOutput $shimLog -RedirectStandardError $shimErr -PassThru -WindowStyle Hidden
  Add-Line ("B2 shim pid = " + $shimProc.Id)

  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $c = New-Object Net.Sockets.TcpClient
      $iar = $c.BeginConnect('127.0.0.1', 18081, $null, $null)
      if ($iar.AsyncWaitHandle.WaitOne(1000) -and $c.Connected) { $ready = $true; $c.Close(); break }
      $c.Close()
    } catch { }
  }
  Add-Line ("B2 shim ready = " + $ready)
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
  Add-Line 'B3 broker deliberately killed before readiness (negative control: broker failure)'
} else {
  for ($i = 0; $i -lt 600; $i++) {
    if (Test-Path $brokerReady) { $brokerUp = $true; break }
    Start-Sleep -Milliseconds 500
  }
  Add-Line ("B3 broker ready = " + $brokerUp)
  if (-not $brokerUp) {
    Add-Line 'ABORT: broker did not signal readiness; fail closed'
    if ($shimProc) { try { Stop-Process -Id $shimProc.Id -Force -EA 0 } catch { } }
    Finish 'aborted'
    exit 1
  }
}

# --- Kilo with the isolated benchmark config ---
$cfg = Get-Content 'C:\Conductor\fixtures\kilo-benchmark.json' -Raw
if ($negative -eq 'invalid-provider') {
  # Negative control: the provider entry is present but unusable. Nothing listens
  # on the configured port, so a config miss cannot resolve to a provider.
  $cfg = $cfg.Replace('http://127.0.0.1:18081/v1', 'http://127.0.0.1:18082/v1')
  Add-Line 'B4 provider config deliberately invalid (negative control: invalid provider)'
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
Add-Line ("B4 conductor-broker resolved = " + [bool]$brokerLine + " :: " + ($brokerLine -replace '\s+$', ''))

$task = (Get-Content $assignment -Raw | ConvertFrom-Json).task
Add-Line ("B5 assignment chars = " + $task.Length)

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
  Add-Line ("B6 kilo launch failed: " + $_.Exception.Message)
}
if ($kp) {
  # Window covers the broker 120 s inference deadline (from first request)
  # plus drain for final tool execution; the broker enforces the inference
  # deadline itself. (Was 90 s: killed live multi-turn runs mid-burst.)
  $exited = $kp.WaitForExit(150000)
  if (-not $exited) { try { $kp.Kill() } catch { } }
  Add-Line ("B6 kilo exit = " + $(if ($exited) { $kp.ExitCode } else { 'TIMEOUT' }))
  # Async drains started at launch; bounded wait after exit/kill so a
  # hung kilo can never stall B6/A6 + stream-file evidence (C-010 A20).
  $stdout = if ($outTask -and $outTask.Wait(10000)) { $outTask.Result } else { '' }
  $stderr = if ($errTask -and $errTask.Wait(10000)) { $errTask.Result } else { '' }
  Set-Content -Path $kiloOut -Value $stdout -Encoding UTF8 -NoNewline
  Set-Content -Path $kiloErr -Value $stderr -Encoding UTF8 -NoNewline
  if ($stderr) { Add-Line ("B6 stderr: " + ($stderr.Substring(0, [Math]::Min(600, $stderr.Length)) -replace "`r?`n", ' | ')) }
}

# --- Required artifacts ---
Add-Line '--- required artifacts ---'
$planner = Join-Path $work 'planner.cjs'
$plannerTest = Join-Path $work 'planner.test.cjs'
Add-Line ("B7 planner.cjs exists = " + (Test-Path $planner))
Add-Line ("B7 planner.test.cjs exists = " + (Test-Path $plannerTest))
foreach ($f in @($planner, $plannerTest)) {
  if (Test-Path $f) {
    Copy-Item -Path $f -Destination (Join-Path $res (Split-Path $f -Leaf)) -Force
    Add-Line ("B7 " + (Split-Path $f -Leaf) + " sha256 = " + (Get-FileHash -Path $f -Algorithm SHA256).Hash)
  }
}

# --- Test execution ---
Add-Line '--- test execution ---'
if (Test-Path $plannerTest) {
  $testOut = Join-Path $res 'planner-test-output.txt'
  $tp = Start-Process -FilePath $node -ArgumentList @('--test', 'planner.test.cjs') -WorkingDirectory $work -RedirectStandardOutput $testOut -RedirectStandardError (Join-Path $res 'planner-test-stderr.txt') -PassThru -WindowStyle Hidden -Wait
  Add-Line ("B8 node --test exit = " + $tp.ExitCode)
  if (Test-Path $testOut) {
    $tail = (Get-Content $testOut -Raw)
    Add-Line ("B8 test output: " + ($tail.Substring(0, [Math]::Min(400, $tail.Length)) -replace "`r?`n", ' | '))
  }
} else {
  Add-Line 'B8 skipped: planner.test.cjs absent'
}

# --- Post-run containment re-assertion ---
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

# --- Completion marker for the frozen supervisor correlation ---
Set-Content -Path (Join-Path $res 'proof.txt') -Value 'OK' -Encoding UTF8 -NoNewline
Add-Line 'proof.txt written'

if ($shimProc) { try { Stop-Process -Id $shimProc.Id -Force -EA 0 } catch { } }
Start-Sleep -Milliseconds 500
if ($shimProc) {
  Add-Line ("B9 shim alive after stop = " + [bool](Get-Process -Id $shimProc.Id -ErrorAction SilentlyContinue))
} else {
  Add-Line 'B9 shim alive after stop = False (no shim started)'
}

Add-Line ("benchmark end " + (Get-Date -Format 'o'))
Finish 'done'
