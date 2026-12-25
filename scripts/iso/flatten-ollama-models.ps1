$ErrorActionPreference = 'Stop'
$Root = "$env:USERPROFILE\.ollama\models"
$Nested = Join-Path $Root 'models'
if (-not (Test-Path $Nested)) { throw "nested directory not found" }

foreach ($sub in Get-ChildItem $Nested -Directory) {
  $target = Join-Path $Root $sub.Name
  if (-not (Test-Path $target)) { New-Item -ItemType Directory -Path $target | Out-Null }
  foreach ($child in Get-ChildItem $sub.FullName -Force) {
    Move-Item -LiteralPath $child.FullName -Destination $target -Force
  }
  if (@(Get-ChildItem $sub.FullName -Force).Count -ne 0) { throw "leftover in $($sub.Name)" }
  Remove-Item -LiteralPath $sub.FullName -Force
}
Remove-Item -LiteralPath $Nested -Force

"== flattened"
Get-ChildItem $Root -Force | ForEach-Object { "  {0}" -f $_.Name }
$blobs = Get-ChildItem (Join-Path $Root 'blobs') -File -Filter 'sha256-*'
"blobs {0}" -f $blobs.Count
$bad = @($blobs | Where-Object { (Get-FileHash $_.FullName).Hash -ne $_.Name.Substring(7) })
"hash mismatches {0}" -f $bad.Count
$manifests = @(Get-ChildItem (Join-Path $Root 'manifests-v2') -Recurse -File)
"manifests-v2 files {0}" -f $manifests.Count
if ($bad.Count -or $blobs.Count -ne 19) { throw "verification failed" }
"FLATTEN OK"
