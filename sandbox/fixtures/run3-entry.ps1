# Run 3 entry point. Runs inside Windows Sandbox via LogonCommand.
# Order: sandbox probes -> HTTP feasibility -> broker cases.
# Writes only to C:\Conductor\results. No credentials, no inference, no egress.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$res = 'C:\Conductor\results'
$node = 'C:\Conductor\node\node.exe'

"entry start " + (Get-Date -Format 'o') | Set-Content -Path (Join-Path $res 'entry-marker.txt') -Encoding UTF8

# 1. Eight containment probes.
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'C:\Conductor\fixtures\sandbox-probe.ps1' *> (Join-Path $res 'sandbox-probe-console.txt')

# 2. Sandbox-local HTTP feasibility.
if (Test-Path $node) {
  & $node 'C:\Conductor\fixtures\http-feasibility.js' *> (Join-Path $res 'http-feasibility-console.txt')
} else {
  "node absent" | Set-Content -Path (Join-Path $res 'http-feasibility.txt') -Encoding UTF8
}

# 3. Nine broker acceptance cases against the host file broker.
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File 'C:\Conductor\fixtures\broker-probe.ps1' *> (Join-Path $res 'broker-probe-console.txt')

"entry done " + (Get-Date -Format 'o') | Set-Content -Path (Join-Path $res 'entry-done.txt') -Encoding UTF8
