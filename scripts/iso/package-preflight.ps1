# package-preflight.ps1 - packages the three-configuration preflight evidence.
# Mandatory artifacts are enumerated; packaging fails if any is missing.
# The candidate fingerprint is recomputed from source-hashes-final.json and must
# match candidate-fingerprint.txt. The archive is reopened and hash-verified.
param([string]$OutName = 'conductor-preflight-2026-12-22.zip', [switch]$Overwrite)
$ErrorActionPreference = 'Stop'
$root = 'C:\Users\josho\Conductor\Beta-0.2A'
$pkg = Join-Path $root 'evidence\package'
$stage = Join-Path $pkg 'preflight-stage'
$verify = Join-Path $pkg 'preflight-verify'
$zip = Join-Path $pkg $OutName
if ((Test-Path $zip) -and -not $Overwrite) { throw "archive already exists: $zip - use -Overwrite or a unique -OutName" }

$mandatory = @(
  'scripts/iso/run-environment.ps1',
  'docs/THREE-CONFIG-BENCHMARK.md',
  'docs/CONDUCTOR-THREAD-BOOTSTRAP.md',
  'evidence/isolation-3config/A-debug-config.txt',
  'evidence/isolation-3config/B-debug-config.txt',
  'evidence/isolation-3config/C-debug-config.txt',
  'evidence/isolation-3config/A-inventory.json',
  'evidence/isolation-3config/B-inventory.json',
  'evidence/isolation-3config/C-inventory.json',
  'evidence/isolation-3config/ponytail-investigation.md',
  'evidence/conductor-runtime/cli-demo.txt',
  'evidence/traces/candidate-fingerprint.txt',
  'evidence/traces/source-hashes-final.json'
)
$missing = $mandatory | Where-Object { -not (Test-Path (Join-Path $root $_)) }
if ($missing) { throw "MANDATORY EVIDENCE MISSING: $($missing -join '; ') - packaging refused" }

$manifest = Get-Content (Join-Path $root 'evidence\traces\source-hashes-final.json') -Raw | ConvertFrom-Json
$joined = (($manifest | Sort-Object path | ForEach-Object { "$($_.path):$($_.sha256)" }) -join "`n")
$fp = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::HashData([System.Text.Encoding]::UTF8.GetBytes($joined))).Replace('-', '').ToLower()
$recorded = (Get-Content (Join-Path $root 'evidence\traces\candidate-fingerprint.txt') -Raw).Trim()
if ($fp -ne $recorded) { throw "FINGERPRINT MISMATCH: sources recompute to $fp but recorded is $recorded" }

Remove-Item $stage, $verify -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$entries = @()
foreach ($rel in $mandatory) {
  $src = Join-Path $root ($rel -replace '/', '\')
  $dest = Join-Path $stage ($rel -replace '/', '\')
  New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
  Copy-Item $src $dest
  $entries += [pscustomobject]@{ path = $rel; sha256 = (Get-FileHash $src -Algorithm SHA256).Hash; bytes = (Get-Item $src).Length }
}
$entries | ConvertTo-Json | Set-Content (Join-Path $pkg 'preflight-manifest.json')
@{ candidateFingerprint = $fp; files = $entries.Count; generatedAt = (Get-Date -Format o) } | ConvertTo-Json | Set-Content (Join-Path $stage 'PREFLIGHT-BINDING.json')

Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
Expand-Archive -Path $zip -DestinationPath $verify -Force
$mismatch = @()
foreach ($m in $entries) {
  $vf = Join-Path $verify ($m.path -replace '/', '\')
  if (-not (Test-Path $vf)) { $mismatch += "MISSING: $($m.path)" }
  elseif ((Get-FileHash $vf -Algorithm SHA256).Hash -ne $m.sha256) { $mismatch += "HASH MISMATCH: $($m.path)" }
}
Remove-Item $stage, $verify -Recurse -Force
if ($mismatch) { throw "ARCHIVE VERIFICATION FAILED: $($mismatch -join '; ')" }
"PREFLIGHT PACKAGE OK: $zip"
"files: $($entries.Count) (manifest reconciled after reopen) | fingerprint: $fp"
"archive sha256: $((Get-FileHash $zip -Algorithm SHA256).Hash)"
