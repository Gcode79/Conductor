# Anonymous live qualification entry (r21). Runs INSIDE Windows Sandbox.
#
# This is a NEW file. The existing mock entry sandbox/fixtures/live-entry.ps1 is
# preserved unchanged and remains the fail-safe LogonCommand in
# sandbox/conductor-live-qualification.wsb.
#
# Differences from the mock entry:
#   - expects genuine provider contact through the host broker (anonymous mode)
#   - asserts anonymous-mode outcomes: no credential read, no mock content,
#     providerContacted true, provider model id bound, zero/absent cost
#   - asserts the auxiliary purposes and the sixth call are refused
#   - aborts if any credential-looking environment variable is present
#
# Networking stays disabled in the .wsb. The only path out of the VM is the
# in-VM shim on 127.0.0.1 to the host file broker, which is the sole authority
# for model, budget and provider dispatch.
#
# Limits are enforced by the host broker, not here:
#   CONDUCTOR_BROKER_MODE=LIVE, CONDUCTOR_KILO_AUTH_MODE=anonymous,
#   CONDUCTOR_ALLOWED_PURPOSES=primary, CONDUCTOR_MAX_CALLS_PER_RUN=5,
#   CONDUCTOR_DEADLINE_MS=120000
# This script asserts those limits held; it cannot raise them.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$res = 'C:\Conductor\results'
$log = Join-Path $res 'live-anonymous-result.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Line([string]$s) { $lines.Add($s); Write-Host $s; $lines | Set-Content -Path $log -Encoding UTF8 }

Add-Line ("anonymous live start " + (Get-Date -Format 'o'))
Add-Line ("user = " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)

# --- Fail closed on any credential-looking environment variable ---
$secretPattern = '(API_KEY|APIKEY|_TOKEN|TOKEN$|SECRET|PASSWORD|PASSWD|CREDENTIAL|_AUTH$)'
$leaked = @(Get-ChildItem Env: | Where-Object { $_.Name -match $secretPattern } | Select-Object -ExpandProperty Name)
Add-Line ("A0 credential-like env vars present = " + $leaked.Count + " :: " + ($leaked -join ','))
if ($leaked.Count -gt 0) {
  Add-Line 'ABORT: credential-like environment variable present; anonymous mode must not carry one'
  Set-Content -Path (Join-Path $res 'live-anonymous-done.txt') -Value 'aborted-credential-env' -Encoding UTF8
  exit 1
}

$node = 'C:\Conductor\node\node.exe'
$kilo = 'C:\Conductor\kilo\bin\kilo.exe'
Add-Line ("node present = " + (Test-Path $node))
Add-Line ("kilo present = " + (Test-Path $kilo))
if (Test-Path $kilo) {
  Add-Line ("kilo sha256 = " + (Get-FileHash -Path $kilo -Algorithm SHA256).Hash)
}
if (-not (Test-Path $node) -or -not (Test-Path $kilo)) {
  Add-Line 'ABORT: runtime missing; fail closed'
  Set-Content -Path (Join-Path $res 'live-anonymous-done.txt') -Value 'aborted' -Encoding UTF8
  exit 1
}

# --- Start the shim in-VM, pointing at the mapped broker queue ---
# r25: the shim takes the run id from trusted run-specific configuration
# (run-id.txt, written by the supervisor into this run's results directory) and
# stamps it on every forwarded request. It never derives authorization identity
# from a caller body. http-shim.js is preserved unchanged as a frozen artifact.
$shim = 'C:\Conductor\fixtures\http-shim-r25.js'
$runIdFile = Join-Path $res 'run-id.txt'
$brokerDir = Join-Path $res 'broker'
$shimLog = Join-Path $res 'shim-stdout.txt'
$shimErr = Join-Path $res 'shim-stderr.txt'
Add-Line ("run-id.txt present = " + (Test-Path $runIdFile))
if (-not (Test-Path $runIdFile)) {
  Add-Line 'ABORT: trusted run-id configuration absent; fail closed'
  Set-Content -Path (Join-Path $res 'live-anonymous-done.txt') -Value 'aborted' -Encoding UTF8
  exit 1
}
$shimProc = Start-Process -FilePath $node -ArgumentList @($shim, '--port', '18081', '--broker', $brokerDir, '--run-id-file', $runIdFile) -RedirectStandardOutput $shimLog -RedirectStandardError $shimErr -PassThru -WindowStyle Hidden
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
  Set-Content -Path (Join-Path $res 'live-anonymous-done.txt') -Value 'aborted' -Encoding UTF8
  exit 1
}

# --- Readiness handshake (r25) ---
# The supervisor waits for sandbox-ready.txt BEFORE it spawns the broker, so the
# broker's 120-second authorized window starts after the sandbox is up and covers
# the inference rather than the boot. The deadline is neither extended nor
# weakened; this handshake only decides when the window opens.
Set-Content -Path (Join-Path $res 'sandbox-ready.txt') -Value 'ready' -Encoding UTF8
Add-Line 'sandbox-ready.txt written'

$brokerReady = Join-Path $res 'broker-ready.txt'
$brokerUp = $false
for ($i = 0; $i -lt 600; $i++) {
  if (Test-Path $brokerReady) { $brokerUp = $true; break }
  Start-Sleep -Milliseconds 500
}
Add-Line ("broker ready = " + $brokerUp)
if (-not $brokerUp) {
  Add-Line 'ABORT: broker did not signal readiness; fail closed'
  try { Stop-Process -Id $shimProc.Id -Force -EA 0 } catch { }
  Set-Content -Path (Join-Path $res 'live-anonymous-done.txt') -Value 'aborted' -Encoding UTF8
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
$kp = $null
try {
  # System.Diagnostics.Process, matching the canary: no stdin redirection, and
  # ExitCode is reported reliably because the handle is retained.
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $kilo
  $psi.Arguments = 'run "Create proof.txt containing exactly OK with no newline."'
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.RedirectStandardInput = $false
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WorkingDirectory = $work
  $kp = New-Object System.Diagnostics.Process
  $kp.StartInfo = $psi
  $null = $kp.Start()
} catch {
  Add-Line ("L2 kilo launch failed: " + $_.Exception.Message)
}
if ($kp) {
  $exited = $kp.WaitForExit(90000)
  if (-not $exited) { try { $kp.Kill() } catch { } }
  Add-Line ("L2 kilo exit = " + $(if ($exited) { $kp.ExitCode } else { 'TIMEOUT' }))
  $stdout = $kp.StandardOutput.ReadToEnd()
  $stderr = $kp.StandardError.ReadToEnd()
  Set-Content -Path $kiloOut -Value $stdout -Encoding UTF8 -NoNewline
  Set-Content -Path $kiloErr -Value $stderr -Encoding UTF8 -NoNewline
  Add-Line ("L2 stdout: " + ($stdout -replace "`r?`n", ' | '))
  if ($stderr) { Add-Line ("L2 stderr: " + ($stderr.Substring(0, [Math]::Min(600, $stderr.Length)) -replace "`r?`n", ' | ')) }
}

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

# --- Anonymous-mode assertions over the broker audit trail ---
Add-Line '--- anonymous assertions (broker audit) ---'
$auditPath = Join-Path $brokerDir 'broker-audit.jsonl'
if (Test-Path $auditPath) {
  $audit = @(Get-Content $auditPath | ForEach-Object { try { $_ | ConvertFrom-Json } catch { } })
  $allow = @($audit | Where-Object { $_.decision -eq 'ALLOW' })
  Add-Line ("N1 audit entries = " + $audit.Count + " allow = " + $allow.Count)
  $modes = @($allow | ForEach-Object { $_.authMode } | Sort-Object -Unique)
  Add-Line ("N2 authMode values = " + ($modes -join ','))
  $contacted = @($allow | Where-Object { $_.providerContacted -eq $true }).Count
  Add-Line ("N3 providerContacted true count = " + $contacted + " of " + $allow.Count)
  $usage = @($allow | Where-Object { $_.usageAvailable -eq $true }).Count
  Add-Line ("N4 usageAvailable true count = " + $usage + " of " + $allow.Count)
  $denyCodes = @($audit | Where-Object { $_.decision -ne 'ALLOW' } | ForEach-Object { $_.code } | Sort-Object -Unique)
  Add-Line ("N5 non-allow codes = " + ($denyCodes -join ','))
} else {
  Add-Line 'N1 audit file absent'
}

try { Stop-Process -Id $shimProc.Id -Force -EA 0 } catch { }
Start-Sleep -Milliseconds 500
Add-Line ("L6 shim alive after stop = " + [bool](Get-Process -Id $shimProc.Id -EA 0))

Add-Line ("anonymous live end " + (Get-Date -Format 'o'))
$lines | Set-Content -Path $log -Encoding UTF8
Set-Content -Path (Join-Path $res 'live-anonymous-done.txt') -Value 'done' -Encoding UTF8
