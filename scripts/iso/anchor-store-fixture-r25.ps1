# Conductor protected trust store — fixture validation of the production script (r25).
#
# Runs scripts/iso/provision-anchor-store.ps1 against DISPOSABLE roots only. No
# elevation, no C:\ProgramData object, no production ACL application. The
# production guard is itself exercised: the production target must be refused
# without -AuthorizeProduction, and C:\ProgramData\Conductor must still be absent
# afterwards.
#
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File anchor-store-fixture-r25.ps1
# Exit 0 only when every case passes.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()

$results = New-Object System.Collections.Generic.List[string]
function Record([string]$id, [bool]$ok, [string]$detail) {
  $line = "{0} {1} {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $id, $detail
  $results.Add($line)
  Write-Host $line
}

$script = Join-Path $PSScriptRoot 'provision-anchor-store.ps1'
$ps = (Get-Process -Id $PID).Path

function Invoke-Provision([string[]]$extra) {
  $argv = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $script, '-EmitJson') + $extra
  $raw = & $ps @argv 2>&1 | ForEach-Object { "$_" }
  $code = $LASTEXITCODE
  $lines = @($raw)
  $start = -1; $end = -1
  for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i].Trim() -eq '{' -and $start -lt 0) { $start = $i } }
  for ($i = $lines.Count - 1; $i -ge 0; $i--) { if ($lines[$i].Trim() -eq '}' -and $end -lt 0) { $end = $i } }
  $obj = $null
  if ($start -ge 0 -and $end -gt $start) {
    $json = ($lines[$start..$end] -join "`n")
    try { $obj = $json | ConvertFrom-Json } catch { $obj = $null }
  }
  return [ordered]@{ code = $code; json = $obj; raw = $lines }
}

$root = Join-Path $env:TEMP ('store-fx-' + [guid]::NewGuid().ToString('N').Substring(0, 10))
New-Item -ItemType Directory -Path $root -Force | Out-Null
$target = Join-Path $root 'Conductor\anchor'
$journal = Join-Path $root 'provision-journal.json'

try {
  # ------------------------------------------------------------ F1 dry run
  $dryTarget = Join-Path $root 'dry\Conductor\anchor'
  $dry = Invoke-Provision @('-TargetRoot', $dryTarget)
  Record 'F1.1' ($dry.code -eq 0 -and $dry.json.code -eq 'DRY_RUN') ("dry run exit=" + $dry.code + " code=" + $dry.json.code)
  Record 'F1.2' (-not (Test-Path -LiteralPath $dryTarget)) 'dry run created nothing'
  Record 'F1.3' ($dry.json.mutated -eq $false) 'dry run reports mutated=false'

  # ------------------------------------------------------------ F2 apply
  $applied = Invoke-Provision @('-Apply', '-TargetRoot', $target, '-JournalPath', $journal)
  Record 'F2.1' ($applied.code -eq 0 -and $applied.json.code -eq 'PROVISIONED') ("apply exit=" + $applied.code + " code=" + $applied.json.code)
  Record 'F2.2' ((Test-Path -LiteralPath $target) -and (Test-Path -LiteralPath (Split-Path -Parent $target))) 'parent and anchor created'
  Record 'F2.3' (Test-Path -LiteralPath $journal) 'journal created'

  $pa = Get-Acl -LiteralPath (Split-Path -Parent $target)
  $da = Get-Acl -LiteralPath $target
  Record 'F2.4' ($pa.AreAccessRulesProtected -and $da.AreAccessRulesProtected) 'inheritance removed on parent and anchor'
  $lsAce = @($da.Access | Where-Object { $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq 'S-1-5-19' })
  Record 'F2.5' ($lsAce.Count -eq 1 -and [int]$lsAce[0].FileSystemRights -eq 0x001000A0) 'LOCAL SERVICE traverse+read-attr only'
  $deny = @($da.Access | Where-Object { $_.AccessControlType -eq 'Deny' })
  Record 'F2.6' ($deny.Count -eq 0) 'no deny ACE in the applied descriptor'

  $j = Get-Content -LiteralPath $journal -Raw | ConvertFrom-Json
  Record 'F3.1' ($j.created.Count -eq 2) ("journal records two objects, got " + $j.created.Count)
  $idsOk = $true
  foreach ($e in $j.created) {
    if (-not $e.fileId) { $idsOk = $false }
    if ($e.fileId -notmatch '^[0-9a-f]{16}:[0-9a-f]{32}$') { $idsOk = $false }
  }
  Record 'F3.2' $idsOk 'journal records a volume-serial plus 128-bit file id for every object'
  Record 'F3.3' ($j.targetExistedBefore -eq $false) 'journal records target pre-existence'

  # ------------------------------------------------------------ F4 rollback refuses a non-empty dir
  $stray = Join-Path $target 'stray.txt'
  Set-Content -LiteralPath $stray -Value 'x' -Encoding UTF8
  $rb1 = Invoke-Provision @('-Rollback', '-TargetRoot', $target, '-JournalPath', $journal)
  Record 'F4.1' ($rb1.code -eq 3 -and $rb1.json.code -eq 'ROLLBACK_REFUSED') ("rollback refused exit=" + $rb1.code + " code=" + $rb1.json.code)
  Record 'F4.2' (Test-Path -LiteralPath $target) 'anchor survives a refused rollback (non-recursive, no force)'
  Remove-Item -LiteralPath $stray -Force

  # ------------------------------------------------------------ F5 rollback succeeds, idempotent
  $rb2 = Invoke-Provision @('-Rollback', '-TargetRoot', $target, '-JournalPath', $journal)
  Record 'F5.1' ($rb2.code -eq 0 -and $rb2.json.code -eq 'ROLLED_BACK') ("rollback exit=" + $rb2.code + " code=" + $rb2.json.code)
  Record 'F5.2' (-not (Test-Path -LiteralPath $target)) 'anchor removed non-recursively'
  $rb3 = Invoke-Provision @('-Rollback', '-TargetRoot', $target, '-JournalPath', $journal)
  Record 'F5.3' ($rb3.code -eq 0 -and $rb3.json.removed -eq 0) ("second rollback is a no-op, removed=" + $rb3.json.removed)

  # ------------------------------------------------------------ F6 identity mismatch refuses deletion
  $target2 = Join-Path $root 'id\Conductor\anchor'
  $journal2 = Join-Path $root 'id-journal.json'
  $null = Invoke-Provision @('-Apply', '-TargetRoot', $target2, '-JournalPath', $journal2)
  $j2 = Get-Content -LiteralPath $journal2 -Raw | ConvertFrom-Json
  $anchorEntry = @($j2.created | Where-Object { $_.path -like '*anchor' })[0]
  $forged = [ordered]@{
    target = $j2.target
    targetExistedBefore = $j2.targetExistedBefore
    created = @([ordered]@{ seq = 1; path = $anchorEntry.path; type = 'dir'; sha = $null; fileId = '0000000000000000:00000000000000000000000000000000'; existedBefore = $false })
  }
  Set-Content -LiteralPath $journal2 -Value ($forged | ConvertTo-Json -Depth 6) -Encoding UTF8
  $rb4 = Invoke-Provision @('-Rollback', '-TargetRoot', $target2, '-JournalPath', $journal2)
  Record 'F6.1' ($rb4.code -eq 3) ("forged file id refused, exit=" + $rb4.code)
  Record 'F6.2' (Test-Path -LiteralPath $target2) 'object survives an identity mismatch'

  # ------------------------------------------------------------ F7 production guard
  $prodBefore = Test-Path -LiteralPath 'C:\ProgramData\Conductor'
  $prod = Invoke-Provision @('-Apply', '-TargetRoot', 'C:\ProgramData\Conductor\anchor')
  Record 'F7.1' ($prod.code -eq 2 -and $prod.json.code -eq 'PRODUCTION_NOT_AUTHORIZED') ("production refused exit=" + $prod.code + " code=" + $prod.json.code)
  $prodAfter = Test-Path -LiteralPath 'C:\ProgramData\Conductor'
  Record 'F7.2' ($prodBefore -eq $prodAfter -and -not $prodAfter) 'C:\ProgramData\Conductor still absent after the refusal'

  # ------------------------------------------------------------ F8 collision-safe task registration
  $target3 = Join-Path $root 'task\Conductor\anchor'
  $journal3 = Join-Path $root 'task-journal.json'
  $t1 = Invoke-Provision @('-Apply', '-TargetRoot', $target3, '-JournalPath', $journal3, '-RegisterTask', '-TaskName', 'ConductorAnchorStoreFixture')
  $t2 = Invoke-Provision @('-Apply', '-TargetRoot', $target3, '-JournalPath', $journal3, '-RegisterTask', '-TaskName', 'ConductorAnchorStoreFixture')
  $tasks = @(Get-ScheduledTask -TaskName 'ConductorAnchorStoreFixture' -ErrorAction SilentlyContinue)
  $t1step = @($t1.json.steps | Where-Object { $_.id -eq 'T1' })[0]
  Record 'F8.1' ($t1.code -eq 0) ("apply with -RegisterTask exits 0 even when registration is denied, got " + $t1.code)
  Record 'F8.2' ($null -ne $t1step) 'registration outcome is reported as a step, never swallowed'
  Record 'F8.3' ($t2.code -eq 0) ("second apply with an existing task exits 0, got " + $t2.code)
  Record 'F8.4' ($tasks.Count -le 1) ("no duplicate task created, count=" + $tasks.Count)
  if ($tasks.Count -gt 0) { Unregister-ScheduledTask -TaskName 'ConductorAnchorStoreFixture' -Confirm:$false -ErrorAction SilentlyContinue }

  # ------------------------------------------------------------ F9 journal inside target refused
  $inside = Invoke-Provision @('-Apply', '-TargetRoot', $target3, '-JournalPath', (Join-Path $target3 'provision-journal.json'))
  Record 'F9.1' ($inside.code -eq 2 -and $inside.json.code -eq 'JOURNAL_INSIDE_TARGET') ("journal inside target refused exit=" + $inside.code + " code=" + $inside.json.code)

} finally {
  Remove-Item $root -Recurse -Force -ErrorAction SilentlyContinue
}

$failed = @($results | Where-Object { $_ -like 'FAIL *' }).Count
Write-Host ''
Write-Host ("total={0} pass={1} fail={2}" -f $results.Count, ($results.Count - $failed), $failed)
if ($failed -gt 0) { exit 1 }
exit 0
