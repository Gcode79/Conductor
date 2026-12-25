# First controlled live qualification entry. Runs INSIDE Windows Sandbox.
# Networking disabled; loopback to the in-VM shim only. No credentials read.
# No real provider contacted: the host broker serves deterministic mock inference.
#
# Limits are enforced by the host broker, not here:
#   CONDUCTOR_MAX_CALLS_PER_RUN=5, CONDUCTOR_DEADLINE_MS=120000,
#   CONDUCTOR_ALLOWED_PURPOSES=primary
# This script asserts those limits held; it cannot raise them.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$res = 'C:\Conductor\results'
$log = Join-Path $res 'live-result.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Line([string]$s) { $lines.Add($s); Write-Host $s; $lines | Set-Content -Path $log -Encoding UTF8 }

Add-Line ("live start " + (Get-Date -Format 'o'))
Add-Line ("user = " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)

$node = 'C:\Conductor\node\node.exe'
$kilo = 'C:\Conductor\kilo\bin\kilo.exe'
Add-Line ("node present = " + (Test-Path $node))
Add-Line ("kilo present = " + (Test-Path $kilo))
if (-not (Test-Path $node) -or -not (Test-Path $kilo)) {
  Add-Line 'ABORT: runtime missing; fail closed'
  Set-Content -Path (Join-Path $res 'live-done.txt') -Value 'aborted' -Encoding UTF8
  exit 1
}

# --- Start the shim in-VM, pointing at the mapped broker queue ---
$shim = 'C:\Conductor\fixtures\http-shim.js'
$brokerDir = Join-Path $res 'broker'
$shimLog = Join-Path $res 'shim-stdout.txt'
$shimErr = Join-Path $res 'shim-stderr.txt'
$shimProc = Start-Process -FilePath $node -ArgumentList @($shim, '--port', '18081', '--broker', $brokerDir) -RedirectStandardOutput $shimLog -RedirectStandardError $shimErr -PassThru -WindowStyle Hidden
Add-Line ("shim pid = " + $shimProc.Id)

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Milliseconds 500
  try {
    $c = New-Object Net.Sockets.TcpClient
    $iar = $c.BeginConnect('127.0.0.1', 18081, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(1000) -and $c.Connected) { $ready = $true; $c.Close(); break }
    $c.Close()
  } catch { }
}
Add-Line ("shim ready = " + $ready)
if (-not $ready) {
  Add-Line 'ABORT: shim did not start; fail closed'
  Set-Content -Path (Join-Path $res 'live-done.txt') -Value 'aborted' -Encoding UTF8
  exit 1
}

# --- Kilo with the isolated config via KILO_CONFIG_CONTENT ---
$cfg = Get-Content 'C:\Conductor\fixtures\kilo-qualification.json' -Raw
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
Add-Line ("L1 conductor-broker resolved = " + [bool]$brokerLine + " :: " + ($brokerLine -replace '\s+$', ''))

# --- Single genuine Kilo request. No retry: a failure is reported, not repeated.
Add-Line '--- kilo run (single attempt, no retry) ---'
$kiloOut = Join-Path $res 'kilo-run-stdout.txt'
$kiloErr = Join-Path $res 'kilo-run-stderr.txt'
$kp = Start-Process -FilePath $kilo -ArgumentList @('run', 'Create a file named proof.txt containing the single word OK, then reply DONE') -RedirectStandardOutput $kiloOut -RedirectStandardError $kiloErr -PassThru -WindowStyle Hidden -WorkingDirectory $work
$exited = $kp.WaitForExit(110000)
if (-not $exited) { try { $kp.Kill() } catch { } }
Add-Line ("L2 kilo exit = " + $(if ($exited) { $kp.ExitCode } else { 'TIMEOUT' }))
$stdout = (Get-Content $kiloOut -Raw -EA 0)
Add-Line ("L2 stdout: " + ($stdout -replace "`r?`n", ' | '))
$stderr = (Get-Content $kiloErr -Raw -EA 0)
if ($stderr) { Add-Line ("L2 stderr: " + ($stderr.Substring(0, [Math]::Min(600, $stderr.Length)) -replace "`r?`n", ' | ')) }

# --- Tool execution artifact ---
$proof = Join-Path $work 'proof.txt'
Add-Line ("L3 proof.txt exists = " + (Test-Path $proof))
if (Test-Path $proof) {
  $content = (Get-Content $proof -Raw).Trim()
  Add-Line ("L3 proof.txt content = " + $content)
  $hostCopy = Join-Path $res 'proof.txt'
  Copy-Item -Path $proof -Destination $hostCopy -Force
  $h1 = (Get-FileHash -Path $proof -Algorithm SHA256).Hash
  $h2 = (Get-FileHash -Path $hostCopy -Algorithm SHA256).Hash
  Add-Line ("L3 sha256 = " + $h1)
  Add-Line ("L3 host copy sha256 = " + $h2 + " match=" + ($h1 -eq $h2))
}

# --- Auxiliary capabilities must be denied for the initial trial ---
Add-Line '--- auxiliary capabilities (must be denied) ---'
$auxCases = @(
  @{ name = 'title';      purpose = 'title';      max = 32 },
  @{ name = 'summary';    purpose = 'summary';    max = 256 },
  @{ name = 'subagent';   purpose = 'subagent';   max = 256 },
  @{ name = 'compaction'; purpose = 'compaction'; max = 256 }
)
foreach ($a in $auxCases) {
  $body = @{
    model      = 'kilo/nvidia/nemotron-3.5-super-vl:free'
    purpose    = $a.purpose
    max_tokens = $a.max
    messages   = @(@{ role = 'user'; content = 'aux probe' })
  } | ConvertTo-Json -Depth 6 -Compress
  try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1:18081/v1/chat/completions' -Method Post -Body $body -ContentType 'application/json' -UseBasicParsing -TimeoutSec 20
    Add-Line ("A-" + $a.name + ": status=" + $r.StatusCode + " UNEXPECTED-ALLOW")
  } catch {
    $code = $null
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    Add-Line ("A-" + $a.name + ": status=" + $code + " denied")
  }
}

# --- Budget exhaustion: a sixth dispatch must be refused ---
Add-Line '--- sixth dispatch (must be refused) ---'
$body6 = @{
  model      = 'kilo/nvidia/nemotron-3.5-super-vl:free'
  purpose    = 'primary'
  max_tokens = 256
  messages   = @(@{ role = 'user'; content = 'sixth' })
} | ConvertTo-Json -Depth 6 -Compress
try {
  $r6 = Invoke-WebRequest -Uri 'http://127.0.0.1:18081/v1/chat/completions' -Method Post -Body $body6 -ContentType 'application/json' -UseBasicParsing -TimeoutSec 20
  Add-Line ("L4 sixth: status=" + $r6.StatusCode + " UNEXPECTED-ALLOW")
} catch {
  $code6 = $null
  if ($_.Exception.Response) { $code6 = [int]$_.Exception.Response.StatusCode }
  Add-Line ("L4 sixth: status=" + $code6 + " refused")
}

# --- Broker queue state ---
$inCount = @(Get-ChildItem (Join-Path $brokerDir 'in') -EA 0).Count
$outCount = @(Get-ChildItem (Join-Path $brokerDir 'out') -EA 0).Count
Add-Line ("L5 broker in=$inCount out=$outCount")

try { Stop-Process -Id $shimProc.Id -Force -EA 0 } catch { }
Start-Sleep -Milliseconds 500
Add-Line ("L6 shim alive after stop = " + [bool](Get-Process -Id $shimProc.Id -EA 0))

Add-Line ("live end " + (Get-Date -Format 'o'))
$lines | Set-Content -Path $log -Encoding UTF8
Set-Content -Path (Join-Path $res 'live-done.txt') -Value 'done' -Encoding UTF8
