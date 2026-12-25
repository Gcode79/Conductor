# Transactional ACL hardening core. Dot-source after acl-common.ps1.
#
# Returns exactly one structured transaction result. The four outcomes are kept
# distinct so a caller cannot mistake one for another:
#
#   hardening   : 'success' | 'failure' | 'not-attempted'
#   rollback    : 'not-required' | 'success' | 'failure'
#   verification: 'hardened-verified' | 'original-verified' | 'failed'
#   ok          : true only when hardening succeeded and the hardened state was
#                 verified, or when a failure was fully rolled back and the
#                 original captured state was verified
#
# The target contract is validated in full before any mutation. Ancestor risks
# inside the boundary block the transaction. Final effective-access verification
# runs inside the transactional boundary, so a target that is still writable
# after hardening triggers a validated rollback rather than a success report.

function Test-TargetContract {
  param(
    [Parameter(Mandatory)][object[]]$Targets,
    [Parameter(Mandatory)][string]$Boundary
  )
  $errors = @()
  $seen = @{}
  $boundaryCanon = Get-CanonicalPath $Boundary

  foreach ($t in $Targets) {
    if (-not $t.name) { $errors += 'target with no name'; continue }
    if (-not $t.path) { $errors += "target $($t.name) has no path"; continue }
    if (-not (Test-Path -LiteralPath $t.path)) {
      $errors += "target $($t.name) missing: $($t.path)"
      continue
    }
    if (Test-ReparsePoint -Path $t.path) {
      $errors += "target $($t.name) is a reparse point: $($t.path)"
      continue
    }
    $canon = Get-CanonicalPath $t.path
    if ($seen.ContainsKey($canon)) {
      $errors += "duplicate canonical path: $($t.name) and $($seen[$canon]) both resolve to $canon"
      continue
    }
    $seen[$canon] = $t.name
    if (-not ($canon -eq $boundaryCanon -or $canon.StartsWith($boundaryCanon + '\'))) {
      $errors += "target $($t.name) outside boundary $Boundary"
    }
    $kind = Get-AclKind $t.path
    if ($t.kind -and $t.kind -ne $kind) {
      $errors += "target $($t.name) kind mismatch: declared $($t.kind), actual $kind"
    }
  }

  return [ordered]@{ ok = ($errors.Count -eq 0); errors = $errors; canonical = $seen }
}

function Invoke-Hardening {
  param(
    [Parameter(Mandatory)][object[]]$Targets,
    [Parameter(Mandatory)][string]$User,
    [Parameter(Mandatory)][string]$CaptureDir,
    [Parameter(Mandatory)][string]$Boundary,
    [string]$RiskBoundary = '',
    [int]$InjectFailureAfter = 0,
    [switch]$SkipOwnership,
    [switch]$SkipSystemGrants,
    [switch]$SkipAclModifyDeny,
    [switch]$Elevated
  )

  $ErrorActionPreference = 'Stop'
  $transactionId = [guid]::NewGuid().ToString()

  $result = [ordered]@{
    transactionId      = $transactionId
    contract           = $null
    ancestorRisks      = $null
    hardening          = 'not-attempted'
    hardeningFailure   = $null
    rollback           = 'not-required'
    rollbackFailure    = $null
    verification       = 'failed'
    verificationDetail = @()
    applied            = 0
    captureDir         = $CaptureDir
    captureIntegrity   = $null
    descendants        = 0
    elevated           = [bool]$Elevated
    boundary           = $Boundary
    riskBoundary       = $(if ($RiskBoundary) { $RiskBoundary } else { $Boundary })
    user               = $User
    ok                 = $false
  }

  # ---- 1. Contract validation. No mutation before this passes. --------------
  $contract = Test-TargetContract -Targets $Targets -Boundary $Boundary
  $result.contract = $contract
  if (-not $contract.ok) {
    $result.hardeningFailure = 'target contract invalid: ' + ($contract.errors -join '; ')
    return $result
  }

  # ---- 2. Ancestor risk. Blocking risks stop the transaction. ---------------
  $risks = [ordered]@{ blocking = @(); accepted = @() }
  $riskBoundary = if ($RiskBoundary) { $RiskBoundary } else { $Boundary }
  $targetPaths = @($Targets | ForEach-Object { $_.path })
  foreach ($t in $Targets) {
    $r = Get-AncestorRisk -Path $t.path -User $User -Boundary $riskBoundary -TargetPaths $targetPaths
    foreach ($b in $r.blocking)   { $risks.blocking += $b }
    foreach ($a in $r.accepted)   { $risks.accepted += $a }
  }
  $result.ancestorRisks = $risks
  if ($risks.blocking.Count -gt 0) {
    $result.hardeningFailure = 'blocking ancestor risk: ' + (($risks.blocking | ForEach-Object { $_.path + ' grants ' + ($_.allowed -join ',') }) -join '; ')
    return $result
  }

  # ---- 3. Capture. Captures live outside the target set. --------------------
  New-Item -ItemType Directory -Path $CaptureDir -Force | Out-Null
  $tags = @{}
  foreach ($t in $Targets) {
    $tags[$t.name] = Capture-AclState -Path $t.path -CaptureDir $CaptureDir
  }
  $descendants = @()
  foreach ($t in $Targets) {
    if ((Get-AclKind $t.path) -eq 'Directory') {
      $descendants += @(Get-DescendantAcls -Path $t.path)
    }
  }
  $result.descendants = $descendants.Count
  $reparseDesc = @($descendants | Where-Object { $_.reparse })
  if ($reparseDesc.Count -gt 0) {
    $result.hardeningFailure = 'unexpected reparse point among descendants: ' + (($reparseDesc | ForEach-Object { $_.path }) -join '; ')
    return $result
  }
  $descJson = if ($descendants.Count -gt 0) { $descendants | ConvertTo-Json -Depth 5 } else { '[]' }
  Set-Content -LiteralPath (Join-Path $CaptureDir 'descendants.json') -Value $descJson -Encoding UTF8
  $captureHashes = Get-CaptureHashes -CaptureDir $CaptureDir
  $result.captureIntegrity = [ordered]@{ ok = $true; files = $captureHashes.Count }

  $byName = @{}
  foreach ($t in $Targets) { $byName[$t.name] = $t.path }

  $denyRights = if ($SkipAclModifyDeny) { @('Write', 'Delete') } else { @('Write', 'Delete', 'ChangePermissions', 'TakeOwnership') }

  $steps = @(
    @{ desc = 'takeown /A accountability'; run = { Invoke-Native 'takeown' @('/F', $byName['accountability'], '/A') } },
    @{ desc = 'takeown /A anchor';         run = { Invoke-Native 'takeown' @('/F', $byName['anchor'], '/A') } },
    @{ desc = 'takeown /A head';           run = { Invoke-Native 'takeown' @('/F', $byName['head'], '/A') } },
    @{ desc = 'setowner SYSTEM accountability'; run = { Invoke-Native 'icacls' @($byName['accountability'], '/setowner', 'NT AUTHORITY\SYSTEM') } },
    @{ desc = 'setowner SYSTEM anchor';    run = { Invoke-Native 'icacls' @($byName['anchor'], '/setowner', 'NT AUTHORITY\SYSTEM') } },
    @{ desc = 'setowner SYSTEM head';      run = { Invoke-Native 'icacls' @($byName['head'], '/setowner', 'NT AUTHORITY\SYSTEM') } },
    @{ desc = 'deny anchor rights';   run = { Add-DenyRights -Path $byName['anchor']   -User $User -Rights $denyRights } },
    @{ desc = 'deny head rights';     run = { Add-DenyRights -Path $byName['head']     -User $User -Rights $denyRights } },
    @{ desc = 'deny chain rights';    run = { Add-DenyRights -Path $byName['chain']    -User $User -Rights $denyRights } },
    @{ desc = 'deny manifest rights'; run = { Add-DenyRights -Path $byName['manifest'] -User $User -Rights $denyRights } },
    @{ desc = 'baseline inheritance:r + grant:r'; run = {
        if ($SkipSystemGrants) {
          Invoke-Native 'icacls' @($byName['baseline'], '/inheritance:r', '/grant:r', "${User}:(OI)(CI)RX")
        } else {
          Invoke-Native 'icacls' @($byName['baseline'], '/inheritance:r', '/grant:r', 'NT AUTHORITY\SYSTEM:(OI)(CI)F', 'BUILTIN\Administrators:(OI)(CI)F', "${User}:(OI)(CI)RX")
        }
      } },
    @{ desc = 'accountability inheritance:r + grant:r'; run = {
        if ($SkipSystemGrants) {
          Invoke-Native 'icacls' @($byName['accountability'], '/inheritance:r', '/grant:r', "${User}:(OI)(CI)RX")
        } else {
          Invoke-Native 'icacls' @($byName['accountability'], '/inheritance:r', '/grant:r', 'NT AUTHORITY\SYSTEM:(OI)(CI)F', 'BUILTIN\Administrators:(OI)(CI)F', "${User}:(OI)(CI)RX")
        }
      } },
    @{ desc = 'anchor inheritance:r + grant:r'; run = {
        if ($SkipSystemGrants) {
          Invoke-Native 'icacls' @($byName['anchor'], '/inheritance:r', '/grant:r', "${User}:RX")
        } else {
          Invoke-Native 'icacls' @($byName['anchor'], '/inheritance:r', '/grant:r', 'NT AUTHORITY\SYSTEM:F', 'BUILTIN\Administrators:F', "${User}:RX")
        }
      } },
    @{ desc = 'deny (DC) accountability'; run = { Invoke-Native 'icacls' @($byName['accountability'], '/deny', "${User}:(DC)") } },
    @{ desc = 'deny (DC) baseline';  run = { Invoke-Native 'icacls' @($byName['baseline'], '/deny', "${User}:(DC)") } },
    @{ desc = 'deny (DC) freeze';    run = { Invoke-Native 'icacls' @($byName['freeze'], '/deny', "${User}:(DC)") } }
  )

  $applied = 0
  $failure = $null
  try {
    foreach ($s in $steps) {
      if ($SkipOwnership -and $s.desc -like 'takeown*') { continue }
      if ($SkipOwnership -and $s.desc -like 'setowner*') { continue }
      $null = & $s.run
      $applied++
      if ($InjectFailureAfter -gt 0 -and $applied -eq $InjectFailureAfter) {
        throw "INJECTED FAILURE after step $applied ($($s.desc))"
      }
    }
  } catch {
    $failure = $_.Exception.Message
  }
  $result.applied = $applied

  # ---- 4. Hardened-state acceptance, inside the boundary. -------------------
  $acceptance = @()
  if (-not $failure) {
    $probeRights = @('Write', 'Delete', 'ChangePermissions', 'TakeOwnership')
    foreach ($t in $Targets) {
      $cmp = Compare-AclState -Path $t.path -CaptureDir $CaptureDir -Tag $tags[$t.name]
      $eff = Compare-EffectiveAccess -Path $t.path -User $User -Rights $probeRights
      $stillAllowed = @($probeRights | Where-Object { $eff.native.map[$_] -eq 'allowed' })
      # Windows grants the owner implicit WRITE_DAC regardless of the DACL, and
      # GetEffectiveRightsFromAclW does not model that. It is therefore checked
      # separately so an owner-held target cannot be reported as hardened.
      $ownerIsAccount = ((Get-Acl -LiteralPath $t.path).Owner -eq $User)
      if ($ownerIsAccount -and ($stillAllowed -notcontains 'ChangePermissions')) {
        $stillAllowed += 'ChangePermissions(owner-implicit)'
      }
      $entry = [ordered]@{
        target        = $t.name
        descriptorChanged = (-not $cmp.sddlMatch)
        ownerChanged      = (-not $cmp.ownerMatch)
        nativeOk          = $eff.native.ok
        agree             = $eff.agree
        stillAllowed      = $stillAllowed
      }
      $acceptance += $entry
      if (-not $eff.native.ok) { $failure = "effective access check failed for $($t.name): $($eff.native.error)" }
      elseif (-not $eff.agree) { $failure = "custom/native disagreement for $($t.name): " + (($eff.diffs | ForEach-Object { "$($_.right) custom=$($_.custom) native=$($_.native)" }) -join ', ') }
      elseif ($stillAllowed.Count -gt 0) { $failure = "target $($t.name) still grants: $($stillAllowed -join ',')" }
    }
  }
  $result.verificationDetail = $acceptance

  # ---- 5. Rollback on any failure, then verify the original state. ---------
  if ($failure) {
    $result.hardening = 'failure'
    $result.hardeningFailure = $failure
    $ErrorActionPreference = 'Continue'
    Write-Host "apply failed: $failure"
    Write-Host "rolling back $($Targets.Count) target(s) and $($descendants.Count) descendant(s)"

    $integrity = Test-CaptureIntegrity -CaptureDir $CaptureDir -Expected $captureHashes
    if (-not $integrity.ok) {
      $result.rollback = 'failure'
      $result.rollbackFailure = 'capture integrity failed: ' + ($integrity.problems -join '; ')
      $result.verification = 'failed'
      return $result
    }

    $rollbackFailures = @()
    foreach ($t in $Targets) {
      try {
        $r = Restore-AclState -Path $t.path -CaptureDir $CaptureDir -Tag $tags[$t.name]
      } catch {
        $r = [ordered]@{ path = $t.path; ok = $false; strategy = 'none'; ops = @([ordered]@{ op = 'restore'; ok = $false; reason = $_.Exception.Message }) }
      }
      if (-not $r.ok) { $rollbackFailures += "$($t.name) unrestored ($($r.strategy))" }
      Write-Host ("  restore {0}: ok={1} strategy={2}" -f $t.name, $r.ok, $r.strategy)
    }

    $descRollback = @()
    foreach ($d in $descendants) {
      try {
        $sd = if ((Get-AclKind $d.path) -eq 'Directory') {
          New-Object System.Security.AccessControl.DirectorySecurity
        } else {
          New-Object System.Security.AccessControl.FileSecurity
        }
        $sd.SetSecurityDescriptorSddlForm($d.sddl)
        Set-Acl -LiteralPath $d.path -AclObject $sd -ErrorAction Stop
        $descRollback += [ordered]@{ path = $d.path; ok = $true }
      } catch {
        $descRollback += [ordered]@{ path = $d.path; ok = $false; reason = $_.Exception.Message }
      }
    }
    $descFailures = @($descRollback | Where-Object { -not $_.ok })
    foreach ($d in $descFailures) { $rollbackFailures += "descendant unrestored: $($d.path)" }

    $restored = @()
    foreach ($t in $Targets) {
      $restored += (Compare-AclState -Path $t.path -CaptureDir $CaptureDir -Tag $tags[$t.name])
    }
    $restoreOk = @($restored | Where-Object { -not ($_.sddlMatch -and $_.ownerMatch) }).Count -eq 0

    if ($rollbackFailures.Count -eq 0 -and $restoreOk) {
      $result.rollback = 'success'
      $result.verification = 'original-verified'
      $result.ok = $true
    } else {
      $result.rollback = 'failure'
      $result.rollbackFailure = ($rollbackFailures -join '; ')
      if (-not $restoreOk) {
        $bad = @($restored | Where-Object { -not ($_.sddlMatch -and $_.ownerMatch) } | ForEach-Object { $_.path })
        $result.rollbackFailure += '; descriptor mismatch after rollback: ' + ($bad -join ',')
      }
      $result.verification = 'failed'
      $result.ok = $false
    }
    return $result
  }

  # ---- 6. Success path: hardened state verified. ---------------------------
  $result.hardening = 'success'
  $result.verification = 'hardened-verified'
  $result.ok = $true
  return $result
}
