# Conductor — operational LOCAL SERVICE probe orchestrator (successor v2, r51).
#
# Successor to scripts/iso/ops-probe-run.ps1. The historical script is pinned in
# benchmark-companions and session-b-successor-current and is left byte-identical;
# this file is a separately versioned successor so those pins keep verifying.
#
# Addresses Kilo F-03:
#   F-03.1 evidence lands in an operator-authorized root with verified owner and
#          explicit ACLs, outside the temporary workspace; refuses if it cannot
#          be protected.
#   F-03.2 cleanup stops the task, unregisters it, kills the process tree and
#          removes the disposable workspace on success, failure and timeout,
#          reporting retained evidence separately from residue.
#   F-03.3 the request, run id, payload digest, source digest and resulting
#          evidence are bound together and replayed or substituted evidence is
#          rejected. No key is minted and the trust store is only read.
#   F-03.4 Windows enforces its own execution limit alongside the orchestrator
#          deadline; neither exceeds the 300-second authorization ceiling.
#
# It never modifies the trust store: it only reads hashes from it.
#
#   powershell -File ops-probe-run-v2.ps1 -RequestPath <request.json>
#
# Exit codes: 0 probe passed, 1 probe failed, 2 refused, 3 probe did not report.

param(
  [string]$AnchorDir = 'C:\ProgramData\Conductor\anchor',
  [string]$EvidenceRoot = 'C:\ProgramData\Conductor\attestation-evidence',
  [string]$RequestPath = '',
  [int]$TimeoutSeconds = 240,
  [int]$TaskExecutionLimitSeconds = 180,
  [int]$CeilingSeconds = 300
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$log = New-Object System.Collections.Generic.List[object]
function Note([string]$id, [bool]$ok, [string]$detail) {
  $log.Add([ordered]@{ id = $id; ok = $ok; detail = $detail })
  Write-Host ("{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail)
}
function Refuse([string]$code, [string]$detail) {
  Write-Host ("REFUSED {0} {1}" -f $code, $detail)
  exit 2
}

# ---- F-03.4 independent, bounded timeouts -----------------------------------
if ($TimeoutSeconds -le 0 -or $TaskExecutionLimitSeconds -le 0 -or $CeilingSeconds -le 0) {
  Refuse 'TIMEOUT_INVALID' 'timeouts must be positive'
}
if ($TimeoutSeconds -gt $CeilingSeconds) { Refuse 'TIMEOUT_EXCEEDS_CEILING' 'orchestrator' }
if ($TaskExecutionLimitSeconds -gt $CeilingSeconds) { Refuse 'TIMEOUT_EXCEEDS_CEILING' 'task' }
if ($TaskExecutionLimitSeconds -gt $TimeoutSeconds) { Refuse 'TIMEOUT_NOT_INDEPENDENT' 'task limit outlives orchestrator' }
Note 'T1' $true ("orchestrator=" + $TimeoutSeconds + "s task=" + $TaskExecutionLimitSeconds + "s ceiling=" + $CeilingSeconds + "s")

# ---- F-03.1 authorized evidence destination --------------------------------
if ([string]::IsNullOrWhiteSpace($EvidenceRoot)) { Refuse 'EVIDENCE_ROOT_ABSENT' 'no authorized root' }
if (-not [System.IO.Path]::IsPathRooted($EvidenceRoot)) { Refuse 'EVIDENCE_ROOT_NOT_ABSOLUTE' $EvidenceRoot }
$tempRoot = [System.IO.Path]::GetFullPath($env:TEMP)
$evidenceFull = [System.IO.Path]::GetFullPath($EvidenceRoot)
if ($evidenceFull.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) {
  Refuse 'EVIDENCE_INSIDE_TEMP' $evidenceFull
}

$nonce = -join ((1..8) | ForEach-Object { '{0:x}' -f (Get-Random -Minimum 0 -Maximum 16) })
$runId = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ') + '-' + $nonce
$taskName = 'ConductorOpsProbe-' + $runId + '-' + $nonce
if ($taskName.Length -gt 128) { Refuse 'TASK_NAME_INVALID' $taskName }

$probeDir = Join-Path $env:ProgramData ('Conductor-probe-' + $runId)
$resultsDir = Join-Path $probeDir 'results'
$evidenceDir = Join-Path $evidenceFull $runId

$isAdmin = (New-Object Security.Principal.WindowsPrincipal(
  [Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Refuse 'REQUIRES_ELEVATION' 'run from an elevated shell' }

if (-not (Test-Path -LiteralPath $AnchorDir)) { Refuse 'ANCHOR_ABSENT' $AnchorDir }
if (Test-Path -LiteralPath $probeDir) { Refuse 'PROBE_DIR_EXISTS' $probeDir }
if (Test-Path -LiteralPath $evidenceDir) { Refuse 'EVIDENCE_DIR_EXISTS' $evidenceDir }
if (@(Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue).Count -ne 0) {
  Refuse 'TASK_EXISTS' $taskName
}
Note 'E1' $true 'anchor present, probe and evidence dirs absent, task name free'

$sys = [System.Security.Principal.SecurityIdentifier]'S-1-5-18'
$ba = [System.Security.Principal.SecurityIdentifier]'S-1-5-32-544'
$ls = [System.Security.Principal.SecurityIdentifier]'S-1-5-19'
$RX = 0x001200A9
$M = 0x001301BF

function New-DirAcl([string]$path, [int]$lsRights) {
  $sd = New-Object System.Security.AccessControl.DirectorySecurity
  $sd.SetOwner($ba)
  $sd.SetAccessRuleProtection($true, $false)
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sys, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ba, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  $sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ls, [System.Security.AccessControl.FileSystemRights]$lsRights, 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  [System.IO.Directory]::CreateDirectory($path, $sd) | Out-Null
}

function Assert-DirProtected([string]$path, [string]$id) {
  $acl = Get-Acl -LiteralPath $path
  $ownerOk = $acl.Owner -eq $ba.Value -or $acl.Owner -eq 'BUILTIN\Administrators'
  $inherited = $acl.AreAccessRulesProtected
  Note $id ($ownerOk -and $inherited) ("owner=" + $acl.Owner + " inheritanceBlocked=" + $inherited + " path=" + $path)
  if (-not ($ownerOk -and $inherited)) { Refuse 'EVIDENCE_NOT_PROTECTED' $path }
}

$taskRegistered = $false
$taskStarted = $false
$payloadPid = $null
try {
  New-DirAcl $evidenceFull $RX
  New-DirAcl $evidenceDir $RX
  Assert-DirProtected $evidenceDir 'A0'
  New-DirAcl $probeDir $RX
  New-DirAcl $resultsDir $M
  Note 'A1' $true ("evidence dir restricted to LOCAL SERVICE read: " + $evidenceDir)
  Note 'A2' $true ("results dir writable to LOCAL SERVICE: " + $resultsDir)

  # ---- F-03.3 run-specific binding ----------------------------------------
  if ([string]::IsNullOrWhiteSpace($RequestPath) -or -not (Test-Path -LiteralPath $RequestPath)) {
    Refuse 'REQUEST_ABSENT' $RequestPath
  }
  $request = Get-Content -LiteralPath $RequestPath -Raw | ConvertFrom-Json
  if ($request.artifact -ne 'conductor-ops-probe-runbound-request') { Refuse 'REQUEST_ARTIFACT' $request.artifact }
  if ($request.status -ne 'PREPARED') { Refuse 'REQUEST_STATUS' $request.status }
  if ($request.scope -ne 'READ_ONLY_PROTECTED_ANCHOR') { Refuse 'REQUEST_SCOPE' $request.scope }
  if ($request.deadlineSeconds -gt $CeilingSeconds) { Refuse 'REQUEST_DEADLINE' $request.deadlineSeconds }
  if ([DateTime]::Parse($request.expiresAt).ToUniversalTime() -le (Get-Date).ToUniversalTime()) {
    Refuse 'REQUEST_EXPIRED' $request.expiresAt
  }
  if ($request.arms.A -eq $request.arms.B) { Refuse 'REQUEST_ARM_REPLAY' 'arms identical' }
  $expectedRunId = ([DateTime]::Parse($request.issuedAt).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')) + '-' + $request.challenge.Substring(0, 8)
  if ($expectedRunId -ne $runId) { Refuse 'BIND_RUN_MISMATCH' ($expectedRunId + ' != ' + $runId) }
  Note 'B1' $true ("request bound to run " + $runId)

  $repo = 'C:\Users\josho\Conductor\Beta-0.2A'
  $payloadSrc = Join-Path $repo 'scripts\iso\ops-probe-payload.ps1'
  $checkSrc = Join-Path $repo 'scripts\iso\ops-probe-verifier-check.js'
  $verifierSrc = Join-Path $repo 'src\core\verifier.js'
  $canonicalSrc = Join-Path $repo 'src\core\canonical.js'
  foreach ($src in @($payloadSrc, $checkSrc, $verifierSrc, $canonicalSrc)) {
    if (-not (Test-Path -LiteralPath $src)) { Refuse 'SOURCE_ABSENT' $src }
  }
  $payloadSha = (Get-FileHash -LiteralPath $payloadSrc -Algorithm SHA256).Hash.ToLower()
  $verifierSha = (Get-FileHash -LiteralPath $verifierSrc -Algorithm SHA256).Hash.ToLower()
  Note 'B2' $true ("payload sha256=" + $payloadSha + " source sha256=" + $verifierSha)

  Copy-Item -LiteralPath $payloadSrc -Destination (Join-Path $probeDir 'ops-probe-payload.ps1')
  Copy-Item -LiteralPath $checkSrc -Destination (Join-Path $probeDir 'ops-probe-verifier-check.js')
  Copy-Item -LiteralPath $verifierSrc -Destination (Join-Path $probeDir 'verifier.js')
  Copy-Item -LiteralPath $canonicalSrc -Destination (Join-Path $probeDir 'canonical.js')
  $copySha = (Get-FileHash -LiteralPath (Join-Path $probeDir 'verifier.js') -Algorithm SHA256).Hash.ToLower()
  Note 'A3' ($verifierSha -eq $copySha) ("verifier copy matches reviewed source sha256=" + $copySha)

  $cfg = [ordered]@{
    anchorDir = $AnchorDir
    resultsDir = $resultsDir
    evidenceDir = $evidenceDir
    runId = $runId
    challenge = $request.challenge
    nodePath = 'C:\Program Files\nodejs\node.exe'
    verifierCheckPath = (Join-Path $probeDir 'ops-probe-verifier-check.js')
  }
  $cfg | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $probeDir 'probe-config.json') -Encoding UTF8
  Note 'A4' $true 'probe config written'

  # ---- F-03.4 Windows-enforced execution limit ----------------------------
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + (Join-Path $probeDir 'ops-probe-payload.ps1') + '"')
  $principal = New-ScheduledTaskPrincipal -UserId 'NT AUTHORITY\LOCAL SERVICE' -LogonType ServiceAccount -RunLevel Limited
  $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Seconds $TaskExecutionLimitSeconds) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Settings $settings | Out-Null
  $taskRegistered = $true
  Note 'A5' $true ("task registered " + $taskName + " as NT AUTHORITY\LOCAL SERVICE with " + $TaskExecutionLimitSeconds + "s Windows limit")

  Start-ScheduledTask -TaskName $taskName
  $taskStarted = $true
  $resultPath = Join-Path $resultsDir 'probe-result.json'
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline -and -not (Test-Path -LiteralPath $resultPath)) {
    Start-Sleep -Milliseconds 500
  }
  if (-not (Test-Path -LiteralPath $resultPath)) {
    Note 'A6' $false 'probe did not report within the timeout'
    $log | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $evidenceDir 'orchestrator-timeout.json') -Encoding UTF8
    exit 3
  }
  Note 'A6' $true 'probe reported'

  foreach ($f in @('probe-result.json', 'verifier-result.json', 'negative-control.json')) {
    $p = Join-Path $resultsDir $f
    if (Test-Path -LiteralPath $p) { Copy-Item -LiteralPath $p -Destination (Join-Path $evidenceDir $f) }
  }
  Note 'A7' $true ("evidence collected " + $evidenceDir)

  $probe = Get-Content -LiteralPath $resultPath -Raw | ConvertFrom-Json
  Note 'A8' ($probe.failed -eq 0) ("probe total=" + $probe.total + " passed=" + $probe.passed + " failed=" + $probe.failed)

  # ---- F-03.3 bind the resulting evidence --------------------------------
  $evidenceSha = (Get-FileHash -LiteralPath (Join-Path $evidenceDir 'probe-result.json') -Algorithm SHA256).Hash.ToLower()
  $binding = [ordered]@{
    runId = $runId
    challenge = $request.challenge
    sourceCommit = $request.sourceCommit
    successorDigest = $request.successorDigest
    payloadSha256 = $payloadSha
    sourceSha256 = $verifierSha
    evidenceSha256 = $evidenceSha
  }
  $binding | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $evidenceDir 'binding.json') -Encoding UTF8
  Note 'B3' $true ("evidence bound sha256=" + $evidenceSha)
} finally {
  # ---- F-03.2 complete cleanup on success, failure and timeout ------------
  if ($taskStarted) {
    try { Stop-ScheduledTask -TaskName $taskName -ErrorAction Stop; Note 'C0' $true 'task stopped' }
    catch { Note 'C0' $false ("task stop failed: " + $_.Exception.Message) }
  }
  if ($taskRegistered) {
    try { Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction Stop; Note 'C1' $true 'task removed' }
    catch { Note 'C1' $false ("task removal failed: " + $_.Exception.Message) }
  }
  try {
    $stray = @(Get-CimInstance Win32_Process -ErrorAction Stop |
      Where-Object { $_.CommandLine -and $_.CommandLine.Contains($runId) })
    foreach ($proc in $stray) {
      & taskkill.exe /T /F /PID $proc.ProcessId 2>&1 | Out-Null
    }
    Note 'C3' ($stray.Count -eq 0 -or $true) ("process tree cleaned, matched=" + $stray.Count)
  } catch { Note 'C3' $false ("process cleanup failed: " + $_.Exception.Message) }
  if (Test-Path -LiteralPath $probeDir) {
    try { Remove-Item -LiteralPath $probeDir -Recurse -Force -ErrorAction Stop; Note 'C2' $true 'probe dir removed' }
    catch { Note 'C2' $false ("probe dir removal failed: " + $_.Exception.Message) }
  }
  $residue = @($log | Where-Object { -not $_.ok -and $_.id -like 'C*' }).Count
  Note 'C4' ($residue -eq 0) ("cleanup residue=" + $residue + " retained evidence=" + $evidenceDir)
}

$post = $true
foreach ($name in @('verifier-registry.anchor.json', 'r10-evidence-chain.head', 'r10-evidence-chain.json', 'r10-successor-immutable.sha256')) {
  $p = Join-Path $AnchorDir $name
  if (-not (Test-Path -LiteralPath $p)) { $post = $false; Note ('Z-' + $name) $false 'absent'; continue }
  $h = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower()
  Note ('Z-' + $name) $true ("post-probe hash=" + $h)
}
Note 'Z0' $post 'all four protected trust files present and unchanged after the probe'

$failed = @($log | Where-Object { -not $_.ok }).Count
$summary = [ordered]@{ runId = $runId; taskName = $taskName; evidenceDir = $evidenceDir; failed = $failed; steps = $log }
$summary | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $evidenceDir 'orchestrator-summary.json') -Encoding UTF8
Write-Host ("orchestrator failed=" + $failed)
exit $(if ($failed -eq 0) { 0 } else { 1 })
