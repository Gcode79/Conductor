# Conductor — operational LOCAL SERVICE probe orchestrator (r30).
#
# Elevated. Registers exactly one temporary task running as NT AUTHORITY\LOCAL
# SERVICE, collects the evidence, then removes the task and the disposable probe
# artifacts. It never modifies the trust store: it only reads hashes from it.
#
#   powershell -File ops-probe-run.ps1
#
# Exit codes: 0 probe passed, 1 probe failed, 2 refused, 3 probe did not report.

param(
  [string]$AnchorDir = 'C:\ProgramData\Conductor\anchor',
  [string]$ParentDir = 'C:\ProgramData\Conductor',
  [int]$TimeoutSeconds = 120
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$runId = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$taskName = "ConductorOpsProbe-$runId"
$probeDir = "C:\ProgramData\Conductor-probe-$runId"
$resultsDir = Join-Path $probeDir 'results'
$evidenceDir = Join-Path $env:TEMP "ops-probe-evidence-$runId"

$pins = [ordered]@{
  'verifier-registry.anchor.json'  = '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a'
  'r10-evidence-chain.head'        = '2fba73b6a25c28d6295c76ec39f141724bf1e6ef92cc91625eea0940eaba9525'
  'r10-evidence-chain.json'        = 'eb39353869720ff5131407a271c0c7407a8d3831cdb05b56a4f77dae88b62593'
  'r10-successor-immutable.sha256' = 'be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301'
}

$log = New-Object System.Collections.Generic.List[object]
function Note([string]$id, [bool]$ok, [string]$detail) {
  $log.Add([ordered]@{ id = $id; ok = $ok; detail = $detail })
  Write-Host ("{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail)
}
function Refuse([string]$code, [string]$detail) {
  Write-Host ("REFUSED {0} {1}" -f $code, $detail)
  exit 2
}

$isAdmin = (New-Object Security.Principal.WindowsPrincipal(
  [Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Refuse 'REQUIRES_ELEVATION' 'run from an elevated shell' }

if (-not (Test-Path -LiteralPath $AnchorDir)) { Refuse 'ANCHOR_ABSENT' $AnchorDir }
if (Test-Path -LiteralPath $probeDir) { Refuse 'PROBE_DIR_EXISTS' $probeDir }
if (@(Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue).Count -ne 0) { Refuse 'TASK_EXISTS' $taskName }
Note 'E1' $true 'anchor present, probe dir absent, task name free'

$sys = [System.Security.Principal.SecurityIdentifier]'S-1-5-18'
$ba = [System.Security.Principal.SecurityIdentifier]'S-1-5-32-544'
$ls = [System.Security.Principal.SecurityIdentifier]'S-1-5-19'
$RX = 0x001200A9
$M = 0x001301BF
$F = 0x001F01FF

function New-DirAcl([string]$path, [int]$lsRights) {
  $sd = New-Object System.Security.AccessControl.DirectorySecurity
  $sd.SetOwner($ba)
  $sd.SetAccessRuleProtection($true, $false)
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ba, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ls, [System.Security.AccessControl.FileSystemRights]$lsRights, 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  [System.IO.Directory]::CreateDirectory($path, $sd) | Out-Null
}

$taskRegistered = $false
try {
  New-DirAcl $probeDir $RX
  New-DirAcl $resultsDir $M
  Note 'A1' $true ("probe dir read-only to LOCAL SERVICE: " + $probeDir)
  Note 'A2' $true ("results dir writable to LOCAL SERVICE: " + $resultsDir)

  $repo = 'C:\Users\josho\Conductor\Beta-0.2A'
  Copy-Item -LiteralPath (Join-Path $repo 'scripts\iso\ops-probe-payload.ps1') -Destination (Join-Path $probeDir 'ops-probe-payload.ps1')
  Copy-Item -LiteralPath (Join-Path $repo 'scripts\iso\ops-probe-verifier-check.js') -Destination (Join-Path $probeDir 'ops-probe-verifier-check.js')
  $verifierSrc = Join-Path $repo 'src\core\verifier.js'
  $verifierCopy = Join-Path $probeDir 'verifier.js'
  Copy-Item -LiteralPath $verifierSrc -Destination $verifierCopy
  $canonicalSrc = Join-Path $repo 'src\core\canonical.js'
  $canonicalCopy = Join-Path $probeDir 'canonical.js'
  Copy-Item -LiteralPath $canonicalSrc -Destination $canonicalCopy
  $srcHash = (Get-FileHash -LiteralPath $verifierSrc -Algorithm SHA256).Hash.ToLower()
  $copyHash = (Get-FileHash -LiteralPath $verifierCopy -Algorithm SHA256).Hash.ToLower()
  Note 'A3' ($srcHash -eq $copyHash) ("verifier copy matches reviewed source sha256=" + $copyHash)
  $canonSrcHash = (Get-FileHash -LiteralPath $canonicalSrc -Algorithm SHA256).Hash.ToLower()
  $canonCopyHash = (Get-FileHash -LiteralPath $canonicalCopy -Algorithm SHA256).Hash.ToLower()
  Note 'A3b' ($canonSrcHash -eq $canonCopyHash) ("canonical copy matches reviewed source sha256=" + $canonCopyHash)

  $cfg = [ordered]@{
    anchorDir = $AnchorDir
    parentDir = $ParentDir
    resultsDir = $resultsDir
    nodePath = 'C:\Program Files\nodejs\node.exe'
    verifierCheckPath = (Join-Path $probeDir 'ops-probe-verifier-check.js')
    pins = $pins
  }
  $cfg | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $probeDir 'probe-config.json') -Encoding UTF8
  Note 'A4' $true 'probe config written'

  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + (Join-Path $probeDir 'ops-probe-payload.ps1') + '"')
  $principal = New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\LOCAL SERVICE' -LogonType ServiceAccount -RunLevel Limited
  Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Force | Out-Null
  $taskRegistered = $true
  Note 'A5' $true ("task registered " + $taskName + " as NT AUTHORITY\LOCAL SERVICE")

  Start-ScheduledTask -TaskName $taskName
  $resultPath = Join-Path $resultsDir 'probe-result.json'
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline -and -not (Test-Path -LiteralPath $resultPath)) {
    Start-Sleep -Milliseconds 500
  }
  if (-not (Test-Path -LiteralPath $resultPath)) {
    Note 'A6' $false 'probe did not report within the timeout'
    exit 3
  }
  Note 'A6' $true 'probe reported'

  New-Item -ItemType Directory -Path $evidenceDir -Force | Out-Null
  foreach ($f in @('probe-result.json', 'verifier-result.json', 'negative-control.json')) {
    $p = Join-Path $resultsDir $f
    if (Test-Path -LiteralPath $p) { Copy-Item -LiteralPath $p -Destination (Join-Path $evidenceDir $f) }
  }
  Note 'A7' $true ("evidence collected " + $evidenceDir)

  $probe = Get-Content -LiteralPath $resultPath -Raw | ConvertFrom-Json
  Note 'A8' ($probe.failed -eq 0) ("probe total=" + $probe.total + " passed=" + $probe.passed + " failed=" + $probe.failed)
} finally {
  if ($taskRegistered) {
    try { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction Stop; Note 'C1' $true 'task removed' }
    catch { Note 'C1' $false ("task removal failed: " + $_.Exception.Message) }
  }
  if (Test-Path -LiteralPath $probeDir) {
    try { Remove-Item -LiteralPath $probeDir -Recurse -Force -ErrorAction Stop; Note 'C2' $true 'probe dir removed' }
    catch { Note 'C2' $false ("probe dir removal failed: " + $_.Exception.Message) }
  }
}

$post = $true
foreach ($name in $pins.Keys) {
  $h = (Get-FileHash -LiteralPath (Join-Path $AnchorDir $name) -Algorithm SHA256).Hash.ToLower()
  $ok = ($h -eq $pins[$name])
  if (-not $ok) { $post = $false }
  Note ('Z-' + $name) $ok ("post-probe hash=" + $h)
}
Note 'Z0' $post 'all four protected trust files unchanged after the probe'

$failed = @($log | Where-Object { -not $_.ok }).Count
$summary = [ordered]@{ runId = $runId; taskName = $taskName; evidenceDir = $evidenceDir; failed = $failed; steps = $log }
$summary | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $evidenceDir 'orchestrator-summary.json') -Encoding UTF8
Write-Host ("orchestrator failed=" + $failed)
exit $(if ($failed -eq 0) { 0 } else { 1 })
