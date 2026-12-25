# package-evidence.ps1 - builds the sanitized evidence archive for independent inspection.
#
# Guarantees (Finding E):
#   - MANDATORY evidence artifacts are explicitly enumerated; packaging FAILS if any is missing.
#   - The candidate fingerprint is RECOMPUTED from source-hashes-final.json and must match
#     candidate-fingerprint.txt before packaging.
#   - The final green trace must exist and contain no failure markers.
#   - The archive is verified by REOPENING it and comparing every file hash against the manifest.
#   - BINDING.json ties the archive to the exact candidate fingerprint and trace hash.
param([string]$OutName = 'conductor-beta-0.2a-evidence-v2.zip', [switch]$Overwrite)
$ErrorActionPreference = 'Stop'
$root = 'C:\Users\josho\Conductor\Beta-0.2A'
$pkg = Join-Path $root 'evidence\package'
$stage = Join-Path $pkg 'stage'
$verify = Join-Path $pkg 'verify'
$zip = Join-Path $pkg $OutName
if ((Test-Path $zip) -and -not $Overwrite) { throw "archive already exists: $zip - use a unique -OutName or -Overwrite (existing evidence must not be silently replaced)" }

# ---- 1. Mandatory evidence (explicit enumeration) ----
$mandatory = @(
  'README.md', 'package.json',
  'docs/architecture.md', 'docs/rollback.md', 'docs/licensing-and-provenance.md',
  'docs/BENCHMARK-RECONCILIATION.md', 'docs/EXECUTION-LEDGER.md', 'docs/VERIFICATION-METHODOLOGY.md',
  'evidence/benchmark-results.json', 'evidence/containment.md', 'evidence/test-summary.json',
  'evidence/process-verification/single-process.json', 'evidence/process-verification/process-tree.json',
  'evidence/traces/FINAL-green.txt', 'evidence/traces/source-hashes-final.json',
  'evidence/traces/candidate-fingerprint.txt', 'evidence/traces/README.md',
  'evidence/traces/inference-run-2.sanitized.jsonl',
  'evidence/review/security-review-findings.md', 'evidence/review/code-review-findings.md',
  'evidence/review/final-review.md'
)
$missing = $mandatory | Where-Object { -not (Test-Path (Join-Path $root $_)) }
if ($missing) { throw "MANDATORY EVIDENCE MISSING: $($missing -join '; ') - packaging refused" }

# ---- 2. Fingerprint must recompute from the source manifest ----
$manifest = Get-Content (Join-Path $root 'evidence\traces\source-hashes-final.json') -Raw | ConvertFrom-Json
$joined = (($manifest | Sort-Object path | ForEach-Object { "$($_.path):$($_.sha256)" }) -join "`n")
$fp = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::HashData([System.Text.Encoding]::UTF8.GetBytes($joined))).Replace('-', '').ToLower()
$recorded = (Get-Content (Join-Path $root 'evidence\traces\candidate-fingerprint.txt') -Raw).Trim()
if ($fp -ne $recorded) { throw "FINGERPRINT MISMATCH: manifest recomputes to $fp but candidate-fingerprint.txt records $recorded" }

# ---- 3. Final trace must be green (ASCII anchors, encoding-independent) ----
$traceText = Get-Content (Join-Path $root 'evidence\traces\FINAL-green.txt') -Raw
if ($traceText -match 'failing tests') { throw 'FINAL-green.txt contains a failing-tests section - packaging refused' }
$testsMatch = [regex]::Match($traceText, 'tests\s+(\d+)')
if (-not $testsMatch.Success) { throw 'FINAL-green.txt has no test summary - packaging refused' }
$failMatch = [regex]::Match($traceText, 'fail\s+(\d+)')
if ($failMatch.Success -and [int]$failMatch.Groups[1].Value -ne 0) { throw "FINAL-green.txt reports $($failMatch.Groups[1].Value) failures - packaging refused" }

# ---- 3b. Machine-readable execution result must agree with the trace ----
$summaryPath = Join-Path $root 'evidence/test-summary.json'
$summary = Get-Content $summaryPath -Raw | ConvertFrom-Json
if ($summary.exitCode -ne 0) { throw "test-summary.json reports exitCode $($summary.exitCode) - packaging refused" }
if ($summary.fail -ne 0) { throw "test-summary.json reports $($summary.fail) failures - packaging refused" }
if ([int]$summary.tests -ne [int]$testsMatch.Groups[1].Value) { throw "test-summary.json ($($summary.tests) tests) disagrees with FINAL-green.txt ($($testsMatch.Groups[1].Value)) - stale evidence refused" }
if ($summary.fingerprint -ne $recorded) { throw "test-summary.json fingerprint does not match the candidate - stale evidence refused" }
$traceHashNow = (Get-FileHash (Join-Path $root 'evidence/traces/FINAL-green.txt') -Algorithm SHA256).Hash
if ($summary.traceSha256 -ne $traceHashNow) { throw 'test-summary.json is not bound to the current FINAL-green.txt - stale evidence refused' }

# ---- 4. Stage files ----
Remove-Item $stage, $verify -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$include = @()
$include += Get-ChildItem (Join-Path $root 'src') -Recurse -File -Filter *.js
$include += Get-ChildItem (Join-Path $root 'test') -Recurse -File -Filter *.js
$include += Get-ChildItem (Join-Path $root 'scripts') -Recurse -File | Where-Object { $_.Extension -in '.js', '.ps1' }
$include += Get-ChildItem (Join-Path $root 'docs') -Recurse -File -Filter *.md
$include += Get-ChildItem (Join-Path $root 'evidence\traces') -File | Where-Object { $_.Extension -in '.txt', '.json', '.jsonl', '.md' }
$include += Get-ChildItem (Join-Path $root 'evidence\review') -File -Filter *.md
$include += Get-ChildItem (Join-Path $root 'evidence\process-verification') -File -ErrorAction SilentlyContinue
$include += Get-ChildItem (Join-Path $root 'evidence\isolation-3config') -File -ErrorAction SilentlyContinue
$include += Get-ChildItem (Join-Path $root 'fixtures') -Recurse -File
$include += Get-Item (Join-Path $root 'README.md'), (Join-Path $root 'package.json'),
  (Join-Path $root 'evidence\benchmark-results.json'), (Join-Path $root 'evidence\containment.md'),
  (Join-Path $root 'evidence\zero-cost-models.json')

$entries = @()
foreach ($f in $include) {
  $rel = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
  $dest = Join-Path $stage $rel
  New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
  Copy-Item $f.FullName $dest
  $entries += [pscustomobject]@{ path = $rel; sha256 = (Get-FileHash $f.FullName -Algorithm SHA256).Hash; bytes = $f.Length }
}
$entries | ConvertTo-Json | Set-Content (Join-Path $pkg 'manifest.json')

# ---- 5. Bind the archive to the reviewed candidate ----
# Recompute the fingerprint from the STAGED sources (not from a possibly stale manifest).
$srcEntries = $entries | Where-Object { $_.path -match '^(src|test|scripts)/' } | Sort-Object path
$stagedJoined = (($srcEntries | ForEach-Object { "$($_.path):$($_.sha256)" }) -join "`n")
$stagedFp = [System.BitConverter]::ToString([System.Security.Cryptography.SHA256]::HashData([System.Text.Encoding]::UTF8.GetBytes($stagedJoined))).Replace('-', '').ToLower()
if ($stagedFp -ne $recorded) { throw "STAGED SOURCE FINGERPRINT MISMATCH: staged sources are $stagedFp but candidate-fingerprint.txt records $recorded - regenerate source-hashes-final.json" }
$fp = $stagedFp
$traceHash = (Get-FileHash (Join-Path $root 'evidence\traces\FINAL-green.txt') -Algorithm SHA256).Hash
@{ candidateFingerprint = $fp; finalTraceSha256 = $traceHash; manifestFiles = $entries.Count; generatedAt = (Get-Date -Format o) } |
  ConvertTo-Json | Set-Content (Join-Path $stage 'BINDING.json')
$entries += [pscustomobject]@{ path = 'BINDING.json'; sha256 = (Get-FileHash (Join-Path $stage 'BINDING.json') -Algorithm SHA256).Hash; bytes = (Get-Item (Join-Path $stage 'BINDING.json')).Length }
# Rewrite the manifest AFTER BINDING.json so the external manifest matches the archive exactly.
$entries | ConvertTo-Json | Set-Content (Join-Path $pkg 'manifest.json')

Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force

# ---- 6. Verify by REOPENING the archive ----
Expand-Archive -Path $zip -DestinationPath $verify -Force
$zipped = Get-ChildItem $verify -Recurse -File
$mismatch = @()
foreach ($m in $entries) {
  $vf = Join-Path $verify ($m.path -replace '/', '\')
  if (-not (Test-Path $vf)) { $mismatch += "MISSING: $($m.path)" }
  elseif ((Get-FileHash $vf -Algorithm SHA256).Hash -ne $m.sha256) { $mismatch += "HASH MISMATCH: $($m.path)" }
}
Remove-Item $stage, $verify -Recurse -Force
if ($mismatch) { throw "ARCHIVE VERIFICATION FAILED: $($mismatch -join '; ')" }
$zipHash = (Get-FileHash $zip -Algorithm SHA256).Hash
"PACKAGE OK: $zip"
"files: $($zipped.Count) | manifest: $($entries.Count) | mismatches: 0"
"candidate fingerprint: $fp"
"archive sha256: $zipHash"
