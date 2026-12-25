# Sandbox entry point. Runs both probes in sequence and records a marker so a
# silent LogonCommand failure is distinguishable from a probe failure.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$marker = 'C:\Conductor\results\entry-marker.txt'
try {
  Set-Content -Path $marker -Value ("entry " + (Get-Date -Format 'o')) -Encoding UTF8 -ErrorAction Stop
} catch {
  # If even the marker cannot be written, nothing else can be trusted.
  exit 1
}

& 'C:\Conductor\fixtures\sandbox-probe.ps1'
& 'C:\Conductor\fixtures\broker-probe.ps1'

Set-Content -Path 'C:\Conductor\results\entry-done.txt' -Value ("done " + (Get-Date -Format 'o')) -Encoding UTF8
