$ErrorActionPreference = 'Stop'
$Src = "$env:USERPROFILE\.omniroute\recovery-backup-20261221-085046\ollama-config\models"
$Dst = "$env:USERPROFILE\.ollama\models"

"== disk"
$d = Get-PSDrive C
"free GB {0:N1}" -f ($d.Free / 1GB)

"== source"
$srcFiles = Get-ChildItem $Src -Recurse -File -Force
"files {0} GB {1:N2}" -f $srcFiles.Count, (($srcFiles | Measure-Object Length -Sum).Sum / 1GB)
$srcBlobs = $srcFiles | Where-Object { $_.Directory.Name -eq 'blobs' -and $_.Name -like 'sha256-*' }
"blobs {0}" -f $srcBlobs.Count
$srcBad = @($srcBlobs | Where-Object { (Get-FileHash $_.FullName).Hash -ne $_.Name.Substring(7) })
"source hash mismatches {0}" -f $srcBad.Count
if ($srcBad.Count) { throw "source integrity failed" }

"== destination before"
$dstBefore = @(Get-ChildItem $Dst -Recurse -File -Force -ErrorAction SilentlyContinue)
"files {0}" -f $dstBefore.Count
$dstBefore | ForEach-Object { "  pre-existing: " + $_.FullName.Replace($env:USERPROFILE, '~') }

"== copy"
Copy-Item -LiteralPath $Src -Destination $Dst -Recurse -Force -ErrorAction Stop

"== destination after"
$dstFiles = Get-ChildItem $Dst -Recurse -File -Force
"files {0} GB {1:N2}" -f $dstFiles.Count, (($dstFiles | Measure-Object Length -Sum).Sum / 1GB)
$dstBlobs = $dstFiles | Where-Object { $_.Directory.Name -eq 'blobs' -and $_.Name -like 'sha256-*' }
"blobs {0}" -f $dstBlobs.Count
$dstBad = @($dstBlobs | Where-Object { (Get-FileHash $_.FullName).Hash -ne $_.Name.Substring(7) })
"destination hash mismatches {0}" -f $dstBad.Count
$dstBad | ForEach-Object { "  BAD " + $_.Name }

"== source still intact"
$srcAfter = @(Get-ChildItem $Src -Recurse -File -Force)
"source files {0}" -f $srcAfter.Count

if ($dstBad.Count -or $dstBlobs.Count -ne 19) { throw "restore verification failed" }
"RESTORE OK: 19/19 blob hashes verified"
