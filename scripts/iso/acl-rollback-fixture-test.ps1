# Transactional rollback demonstration on a DISPOSABLE FIXTURE.
#
# Injects a mid-apply failure and proves the handler restores every captured
# descriptor and owner, validates each restore operation, and independently
# compares the live descriptor against the capture.
#
# Non-elevated. Ownership steps are skipped because takeown and setowner to
# SYSTEM require elevation; the ownership comparison still runs and must show no
# drift. Nothing outside the fixture is touched.

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'acl-common.ps1')
. (Join-Path $PSScriptRoot 'acl-harden-core.ps1')

$user = "$env:USERDOMAIN\$env:USERNAME"
$fx   = Join-Path $env:TEMP ('acl-fixture-' + (Get-Date -Format 'yyyyMMddHHmmss'))
$sub  = Join-Path $fx 'anchor-protected'
$cap  = Join-Path $fx 'capture'

New-Item -ItemType Directory -Path $sub -Force | Out-Null
$anchor   = Join-Path $sub 'verifier-registry.anchor.json'
$head     = Join-Path $fx  'chain.head'
$chain    = Join-Path $fx  'chain.json'
$manifest = Join-Path $fx  'manifest.sha256'
'anchor-fixture'   | Set-Content $anchor   -Encoding ASCII
'head-fixture'     | Set-Content $head     -Encoding ASCII
'chain-fixture'    | Set-Content $chain    -Encoding ASCII
'manifest-fixture' | Set-Content $manifest -Encoding ASCII

# Normalise the fixture ACLs to reference only the current user, so the
# non-elevated icacls /restore path can assign every principal in the backup
# file. Without this, /restore returns 1300 (ERROR_NOT_ALL_ASSIGNED) because the
# saved ACL references SYSTEM and Administrators, which a non-elevated caller
# cannot assign. The production script runs elevated and does not need this.
foreach ($p in @($fx, $sub, $anchor, $head, $chain, $manifest)) {
  & icacls $p /inheritance:r /grant:r "${user}:F" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "fixture acl normalise failed for $p exit=$LASTEXITCODE" }
}
"fixture acls normalised to ${user} only"

$targets = @(
  @{ name = 'root';     path = $fx },
  @{ name = 'prot';     path = $sub },
  @{ name = 'freeze';   path = $fx },
  @{ name = 'anchor';   path = $anchor },
  @{ name = 'head';     path = $head },
  @{ name = 'chain';    path = $chain },
  @{ name = 'manifest'; path = $manifest }
)

"fixture: $fx"
"user: $user"
""

# Inject the failure after step 2 (the anchor inheritance+grant step), so several
# ACE changes have already landed and must be undone.
$r = Invoke-Hardening -Targets $targets -User $user -CaptureDir $cap -InjectFailureAfter 2 -SkipOwnership -SkipSystemGrants

""
"applied steps : $($r.applied)"
"failure       : $($r.failure)"
"rollback ok   : $($r.rollbackOk)"
"verify ok     : $($r.verifyOk)"
""
"--- per-target restore operations ---"
foreach ($rb in $r.rollback) {
  $ops = ($rb.ops | ForEach-Object { "$($_.op)=$($_.ok)" }) -join ','
  "  $($rb.path) ok=$($rb.ok) [$ops]"
  foreach ($o in $rb.ops) {
    if (-not $o.ok -and $o.reason) { "      $($o.op) reason: $($o.reason)" }
  }
}
""
"--- independent comparison ---"
$allMatch = $true
foreach ($v in $r.verification) {
  "  $($v.path) sddlMatch=$($v.sddlMatch) ownerMatch=$($v.ownerMatch)"
  if (-not ($v.sddlMatch -and $v.ownerMatch)) { $allMatch = $false }
}

$failureObserved = [bool]($r.failure -and $r.failure -like 'INJECTED FAILURE*')
$pass = $failureObserved -and $r.rollbackOk -and $r.verifyOk -and $allMatch

""
if ($pass) {
  "FIXTURE VERDICT: TRANSACTIONAL ROLLBACK VERIFIED (failure injected, all descriptors and owners restored and independently matched)"
} else {
  "FIXTURE VERDICT: FAILED (failureObserved=$failureObserved rollbackOk=$($r.rollbackOk) verifyOk=$($r.verifyOk) allMatch=$allMatch)"
}

Remove-Item $fx -Recurse -Force -ErrorAction SilentlyContinue
"fixtureRemoved=" + (-not (Test-Path $fx))

if (-not $pass) { exit 1 }
exit 0
