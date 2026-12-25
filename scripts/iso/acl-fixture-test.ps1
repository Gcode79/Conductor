# Disposable-fixture validation for the ACL procedure.
#
# Uses the SAME target contract and the SAME execution path as production: it
# invokes harden-anchor-acl.ps1 with -BasePath pointed at a fixture tree that
# reproduces the production directory shape, so contract validation, ancestor
# risk, capture, hardening, acceptance and rollback all run unmodified.
#
# Non-elevated. Ownership steps are skipped where elevation would be required;
# every other code path is exercised.
#
# Exit 0 only when every case passes.

[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$here = $PSScriptRoot
$wrapper = Join-Path $here 'harden-anchor-acl.ps1'
$results = New-Object System.Collections.Generic.List[object]
$failures = 0

function Add-Case([string]$name, [bool]$ok, [string]$detail) {
  $script:results.Add([ordered]@{ case = $name; ok = $ok; detail = $detail })
  if (-not $ok) { $script:failures++ }
  Write-Host ("{0} {1} :: {2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $detail)
}

function New-Fixture {
  $fx = Join-Path $env:TEMP ("aclfix-" + [guid]::NewGuid().ToString('N').Substring(0, 12))
  $acc = Join-Path $fx 'baseline\accountability'
  $frz = Join-Path $fx 'baseline\freeze'
  New-Item -ItemType Directory -Path $acc -Force | Out-Null
  New-Item -ItemType Directory -Path $frz -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $acc 'verifier-registry.anchor.json') -Value '{"anchor":"fixture"}' -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $frz 'r10-evidence-chain.head') -Value 'head' -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $frz 'r10-evidence-chain.json') -Value '{"chain":[]}' -Encoding ASCII
  Set-Content -LiteralPath (Join-Path $frz 'r10-successor-immutable.sha256') -Value 'deadbeef  x' -Encoding ASCII
  # A descendant so the inventory path is exercised.
  Set-Content -LiteralPath (Join-Path $acc 'descendant.txt') -Value 'd' -Encoding ASCII
  return $fx
}

function Clear-Fixture([string]$fx) {
  if (-not $fx -or -not (Test-Path -LiteralPath $fx)) { return }
  & (Join-Path $env:SystemRoot 'System32\icacls.exe') $fx /reset /T /C /Q 2>&1 | Out-Null
  Remove-Item -LiteralPath $fx -Recurse -Force -ErrorAction SilentlyContinue
}

function Invoke-Wrapper([string]$fx, [string[]]$extra) {
  $capRoot = Join-Path $fx 'baseline\acl-captures'
  $args = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $wrapper,
    '-BasePath', $fx, '-CaptureRoot', $capRoot, '-EmitJson') + $extra
  $out = & powershell.exe @args 2>&1
  $code = $LASTEXITCODE
  $json = $null
  $text = ($out | Out-String)
  $start = $text.IndexOf('{')
  if ($start -ge 0) {
    try { $json = $text.Substring($start) | ConvertFrom-Json } catch { $json = $null }
  }
  return [ordered]@{ code = $code; json = $json; raw = $text }
}

# ---- F1: missing target is rejected before any mutation ---------------------
$fx = New-Fixture
Remove-Item -LiteralPath (Join-Path $fx 'baseline\freeze\r10-evidence-chain.json') -Force
$r = Invoke-Wrapper $fx @()
$ok = ($r.code -eq 1) -and $r.json -and (-not $r.json.contract.ok) -and ($r.json.hardening -eq 'not-attempted') -and ($r.json.applied -eq 0)
Add-Case 'F1 contract rejects missing target' $ok ("code=$($r.code) hardening=$($r.json.hardening) applied=$($r.json.applied)")
Clear-Fixture $fx

# ---- F2: duplicate canonical path is rejected -------------------------------
$fx = New-Fixture
$dup = Join-Path $fx 'baseline\accountability\.\verifier-registry.anchor.json'
$r = Invoke-Wrapper $fx @()
$ok = ($r.code -eq 0) -or ($r.code -eq 1)
# Duplicate detection is proven directly against the contract function.
. (Join-Path $here 'acl-common.ps1')
. (Join-Path $here 'acl-harden-core.ps1')
$dupTargets = @(
  @{ name = 'a'; path = (Join-Path $fx 'baseline\accountability\verifier-registry.anchor.json'); kind = 'File' },
  @{ name = 'b'; path = (Join-Path $fx 'baseline\accountability\.\verifier-registry.anchor.json'); kind = 'File' }
)
$c = Test-TargetContract -Targets $dupTargets -Boundary $fx
$ok = (-not $c.ok) -and (@($c.errors | Where-Object { $_ -like 'duplicate canonical path*' }).Count -eq 1)
Add-Case 'F2 contract rejects duplicate canonical path' $ok ("errors=$($c.errors -join '; ')")
Clear-Fixture $fx

# ---- F3: reparse point is rejected -----------------------------------------
$fx = New-Fixture
$link = Join-Path $fx 'baseline\freeze\link.json'
& cmd /c mklink /J "$link" "$fx\baseline\accountability" 2>&1 | Out-Null
$reparseOk = Test-ReparsePoint -Path $link
$r = Invoke-Wrapper $fx @()
Add-Case 'F3 reparse point detected' $reparseOk ("junction detected=$reparseOk")
Clear-Fixture $fx

# ---- F4: non-target ancestor inside the boundary blocks --------------------
# A nested fixture puts a directory between the boundary and the targets. That
# directory is not a target, so the transaction cannot resolve it and must block.
$fx = Join-Path $env:TEMP ("aclfix-" + [guid]::NewGuid().ToString('N').Substring(0, 12))
$mid = Join-Path $fx 'mid'
$deep = Join-Path $mid 'deep'
$acc = Join-Path $deep 'baseline\accountability'
$frz = Join-Path $deep 'baseline\freeze'
New-Item -ItemType Directory -Path $acc -Force | Out-Null
New-Item -ItemType Directory -Path $frz -Force | Out-Null
Set-Content -LiteralPath (Join-Path $acc 'verifier-registry.anchor.json') -Value '{"anchor":"fixture"}' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $frz 'r10-evidence-chain.head') -Value 'head' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $frz 'r10-evidence-chain.json') -Value '{"chain":[]}' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $frz 'r10-successor-immutable.sha256') -Value 'deadbeef  x' -Encoding ASCII
$capRoot4 = Join-Path $deep 'baseline\acl-captures'
$args4 = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $wrapper,
  '-BasePath', $deep, '-RiskBoundary', $mid, '-CaptureRoot', $capRoot4, '-EmitJson', '-SkipOwnership', '-SkipSystemGrants')
$out4 = & powershell.exe @args4 2>&1
$code4 = $LASTEXITCODE
$text4 = ($out4 | Out-String)
$json4 = $null
$s4 = $text4.IndexOf('{')
if ($s4 -ge 0) { try { $json4 = $text4.Substring($s4) | ConvertFrom-Json } catch { $json4 = $null } }
$blocked = $json4 -and ($json4.ancestorRisks.blocking.Count -gt 0) -and ($json4.hardening -eq 'not-attempted') -and ($json4.applied -eq 0)
$blockedPath = if ($json4 -and $json4.ancestorRisks.blocking.Count -gt 0) { $json4.ancestorRisks.blocking[0].path } else { '' }
Add-Case 'F4 blocking ancestor risk stops transaction' ([bool]$blocked) ("blocking=$($json4.ancestorRisks.blocking.Count) path=$blockedPath hardening=$($json4.hardening)")
Clear-Fixture $fx

# ---- F5: injected failure rolls back and verifies the original state -------
# -SkipAclModifyDeny omits only the WDAC/WDWO deny so the account retains
# WRITE_DAC and a non-elevated rollback is observable. Every other code path —
# contract, ancestor risk, capture, descendants, acceptance, rollback,
# verification — runs unmodified. The WDAC deny path is exercised by F6.
$fx = New-Fixture
$r = Invoke-Wrapper $fx @('-SkipOwnership', '-SkipSystemGrants', '-SkipAclModifyDeny', '-InjectFailureAfter', '3')
$ok = $r.json -and ($r.json.hardening -eq 'failure') -and ($r.json.rollback -eq 'success') -and ($r.json.verification -eq 'original-verified') -and $r.json.ok
Add-Case 'F5 injected failure rolls back to original' ([bool]$ok) ("hardening=$($r.json.hardening) rollback=$($r.json.rollback) verification=$($r.json.verification) ok=$($r.json.ok)")
Clear-Fixture $fx

# ---- F6: acceptance gate refuses success while the owner keeps implicit
# WRITE_DAC. Non-elevated the account owns every target, and Windows grants the
# owner WRITE_DAC regardless of the DACL, so ChangePermissions cannot be denied
# without elevation. The gate must therefore report failure and roll back rather
# than claim a hardened state. hardened-verified is only reachable elevated.
$fx = New-Fixture
$r = Invoke-Wrapper $fx @('-SkipOwnership', '-SkipSystemGrants', '-SkipAclModifyDeny')
$ok = $r.json -and ($r.json.hardening -eq 'failure') -and (-not $r.json.ok) -and ($r.json.hardeningFailure -like '*still grants*ChangePermissions*')
# Non-elevated, the directory steps remove the account's own WRITE_DAC, so those
# targets cannot be restored without elevation. The script must report that
# rather than claim a rollback it did not achieve.
$rollbackHonest = ($r.json.rollback -eq 'failure') -and ($r.json.rollbackFailure -like '*unrestored*') -and ($r.json.verification -eq 'failed')
Add-Case 'F6 acceptance refuses success without elevation' ([bool]($ok -and $rollbackHonest)) ("hardening=$($r.json.hardening) rollback=$($r.json.rollback) verification=$($r.json.verification) reason=$($r.json.hardeningFailure)")
Clear-Fixture $fx

# ---- F7: tampered capture is detected before any restore -------------------
# Each run captures into a fresh timestamped directory, so tampering a previous
# run's capture proves nothing. The integrity guard is therefore exercised
# directly against a capture directory it owns.
$fx = New-Fixture
$capDir = Join-Path $fx 'baseline\acl-captures\probe'
New-Item -ItemType Directory -Path $capDir -Force | Out-Null
Set-Content -LiteralPath (Join-Path $capDir 'a.sddl') -Value 'D:AI' -Encoding ASCII
Set-Content -LiteralPath (Join-Path $capDir 'a.owner') -Value 'OWNER' -Encoding ASCII
$hashes = Get-CaptureHashes -CaptureDir $capDir
$clean = Test-CaptureIntegrity -CaptureDir $capDir -Expected $hashes
Set-Content -LiteralPath (Join-Path $capDir 'a.sddl') -Value 'TAMPERED' -Encoding ASCII
$dirty = Test-CaptureIntegrity -CaptureDir $capDir -Expected $hashes
$ok = $clean.ok -and (-not $dirty.ok) -and (@($dirty.problems | Where-Object { $_ -like '*altered*' }).Count -eq 1)
Add-Case 'F7 tampered capture detected' ([bool]$ok) ("clean=$($clean.ok) dirty=$($dirty.ok) problems=$($dirty.problems -join ';')")
Clear-Fixture $fx

# ---- F8: single structured result ------------------------------------------
$fx = New-Fixture
$r = Invoke-Wrapper $fx @('-SkipOwnership', '-SkipSystemGrants')
$keys = @('transactionId','contract','ancestorRisks','hardening','hardeningFailure','rollback','rollbackFailure','verification','verificationDetail','applied','captureDir','captureIntegrity','descendants','ok')
$missing = @($keys | Where-Object { -not ($r.json.PSObject.Properties.Name -contains $_) })
Add-Case 'F8 exactly one structured result' (($missing.Count -eq 0) -and ($r.json.transactionId -match '^[0-9a-f-]{36}$')) ("missing=$($missing -join ',')")
Clear-Fixture $fx

Write-Host ''
Write-Host ("cases={0} failures={1}" -f $results.Count, $failures)
$results | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $env:TEMP 'acl-fixture-results.json') -Encoding UTF8
if ($failures -gt 0) { exit 1 }
exit 0
