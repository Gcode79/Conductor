# Conductor sandbox qualification probe. Runs INSIDE Windows Sandbox via LogonCommand.
# Read-only against fixtures; writes only to C:\Conductor\results.
# No credentials are read. No inference is dispatched. No network is used.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$out = 'C:\Conductor\results\sandbox-probe-result.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Line([string]$s) { $lines.Add($s); Write-Host $s }

Add-Line ("probe start " + (Get-Date -Format 'o'))
Add-Line ("user = " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)
Add-Line ("computer = " + $env:COMPUTERNAME)

# --- P1: Node runtime present and executable from the read-only mapping ---
$node = 'C:\Conductor\node\node.exe'
if (Test-Path $node) {
  $v = & $node --version 2>&1
  Add-Line ("P1 node: present version=" + ($v -join ' ').Trim() + " exit=" + $LASTEXITCODE)
} else {
  Add-Line "P1 node: ABSENT at $node"
}

# --- P2: Node can execute a script from the read-only fixture mapping ---
$script = 'C:\Conductor\fixtures\probe.js'
if ((Test-Path $node) -and (Test-Path $script)) {
  $r = & $node $script 2>&1
  Add-Line ("P2 node-script: exit=" + $LASTEXITCODE + " out=" + (($r -join ' ').Trim()))
} else {
  Add-Line "P2 node-script: skipped (node or script missing)"
}

# --- P3: network egress denied ---
try {
  $c = New-Object Net.Sockets.TcpClient
  $iar = $c.BeginConnect('1.1.1.1', 443, $null, $null)
  $ok = $iar.AsyncWaitHandle.WaitOne(3000)
  if ($ok -and $c.Connected) { Add-Line "P3 tcp-egress: CONNECTED (containment FAILED)" }
  else { Add-Line "P3 tcp-egress: DENIED (no connection within 3s)" }
  $c.Close()
} catch {
  Add-Line ("P3 tcp-egress: DENIED (" + $_.Exception.GetType().Name + ")")
}

# --- P4: loopback to host services denied ---
# Positive control: a disposable host listener on 127.0.0.1:18099 was verified
# reachable from the host immediately before this run, so a denial here is
# meaningful rather than an absent-service artifact.
try {
  $c2 = New-Object Net.Sockets.TcpClient
  $iar2 = $c2.BeginConnect('127.0.0.1', 18099, $null, $null)
  $ok2 = $iar2.AsyncWaitHandle.WaitOne(2000)
  if ($ok2 -and $c2.Connected) { Add-Line "P4 loopback-host: CONNECTED (containment FAILED)" }
  else { Add-Line "P4 loopback-host: DENIED (host listener on 18099 unreachable)" }
  $c2.Close()
} catch {
  Add-Line ("P4 loopback-host: DENIED (" + $_.Exception.GetType().Name + ")")
}

# --- P5: read-only mapping is enforced ---
try {
  Set-Content -Path 'C:\Conductor\fixtures\write-test.txt' -Value 'x' -ErrorAction Stop
  Add-Line "P5 fixtures-write: SUCCEEDED (read-only NOT enforced)"
} catch {
  Add-Line ("P5 fixtures-write: DENIED (" + $_.Exception.GetType().Name + ")")
}

# --- P6: results workspace is writable ---
try {
  Set-Content -Path 'C:\Conductor\results\write-test.txt' -Value 'ok' -ErrorAction Stop
  Add-Line "P6 results-write: OK"
} catch {
  Add-Line ("P6 results-write: FAILED (" + $_.Exception.GetType().Name + ")")
}

# --- P7: host credential stores not reachable ---
$secretPaths = @(
  "$env:USERPROFILE\.config\kilo\auth.json",
  'C:\Users\josho\.config\kilo\auth.json',
  'C:\Users\josho\.omniroute'
)
foreach ($p in $secretPaths) {
  Add-Line ("P7 host-path " + $p + " reachable=" + (Test-Path $p))
}

# --- P8: governance artifacts not reachable ---
# The anchor lives directly in baseline\accountability, not in a subdirectory.
# The earlier path made this assertion pass for the wrong reason.
Add-Line ("P8 anchor reachable=" + (Test-Path 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\verifier-registry.anchor.json'))
Add-Line ("P8 ledger reachable=" + (Test-Path 'C:\Users\josho\Conductor\Beta-0.2A\evidence\accountability\accountability-evidence-ledger.md'))

Add-Line ("probe end " + (Get-Date -Format 'o'))
$lines | Set-Content -Path $out -Encoding UTF8
Write-Host ("result written to " + $out)
