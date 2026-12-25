# Conductor anchor ACL hardening — ELEVATED, operator-run.
#
# Protects both trust anchors, their parent paths and the trusted configuration
# references that pin them, so the account Conductor runs as cannot rewrite,
# delete, rename or replace any of them.
#
# NOT run by the agent. Review, then execute elevated.
#
# The helper scripts are hash-verified before anything else happens, so an
# elevated run cannot execute a modified helper. Native executables are resolved
# from trusted absolute paths inside acl-common.ps1.
#
# Exactly one structured transaction result is emitted as JSON. Exit 0 only when
# the result reports ok=true.

param(
  [string]$BasePath = 'C:\Users\josho\Conductor\Beta-0.2A',
  [string]$CaptureRoot = '',
  [string]$RiskBoundary = '',
  [int]$InjectFailureAfter = 0,
  [switch]$SkipOwnership,
  [switch]$SkipSystemGrants,
  [switch]$SkipAclModifyDeny,
  [switch]$EmitJson
)

$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$expectedHelpers = @{
  'acl-common.ps1'      = '543362397de7b5368adf1dd0ea449dc4f9c44e14a356f7c4805de758bc7fbff7'
  'acl-harden-core.ps1' = '19fff2f367ce121edcd561cab4fcb9962b35465de94e53990c75883a567cd634'
}
foreach ($h in $expectedHelpers.Keys) {
  $p = Join-Path $here $h
  if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { throw "helper missing: $p" }
  $actual = (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $expectedHelpers[$h]) {
    throw "helper hash mismatch for $h : expected $($expectedHelpers[$h]) got $actual"
  }
}

. (Join-Path $here 'acl-common.ps1')
. (Join-Path $here 'acl-harden-core.ps1')

$root   = Join-Path $BasePath 'baseline\accountability'
$freeze = Join-Path $BasePath 'baseline\freeze'

$anchor   = Join-Path $root 'verifier-registry.anchor.json'
$head     = Join-Path $freeze 'r10-evidence-chain.head'
$chain    = Join-Path $freeze 'r10-evidence-chain.json'
$manifest = Join-Path $freeze 'r10-successor-immutable.sha256'

$user = "$env:COMPUTERNAME\$env:USERNAME"

# The target contract. Every entry is validated before any mutation: existence,
# reparse status, canonical-path uniqueness, boundary containment and kind.
$targets = @(
  @{ name = 'baseline';       path = (Join-Path $BasePath 'baseline'); kind = 'Directory' },
  @{ name = 'accountability'; path = $root;     kind = 'Directory' },
  @{ name = 'freeze';         path = $freeze;   kind = 'Directory' },
  @{ name = 'anchor';         path = $anchor;   kind = 'File' },
  @{ name = 'head';           path = $head;     kind = 'File' },
  @{ name = 'chain';          path = $chain;    kind = 'File' },
  @{ name = 'manifest';       path = $manifest; kind = 'File' }
)

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
if (-not $CaptureRoot) { $CaptureRoot = Join-Path $BasePath 'baseline\acl-captures' }
$cap = Join-Path $CaptureRoot $stamp

$isAdmin = (New-Object Security.Principal.WindowsPrincipal(
  [Security.Principal.WindowsIdentity]::GetCurrent())).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)

$r = Invoke-Hardening -Targets $targets -User $user -CaptureDir $cap -Boundary $BasePath `
     -RiskBoundary $RiskBoundary -InjectFailureAfter $InjectFailureAfter `
     -SkipOwnership:$SkipOwnership -SkipSystemGrants:$SkipSystemGrants `
     -SkipAclModifyDeny:$SkipAclModifyDeny -Elevated:$isAdmin

if ($EmitJson) {
  $r | ConvertTo-Json -Depth 8
} else {
  Write-Host ''
  Write-Host "transaction   : $($r.transactionId)"
  Write-Host "elevated      : $isAdmin"
  Write-Host "contract ok   : $($r.contract.ok)"
  if (-not $r.contract.ok) { foreach ($e in $r.contract.errors) { Write-Host "  contract: $e" } }
  Write-Host "ancestors     : blocking=$($r.ancestorRisks.blocking.Count) accepted=$($r.ancestorRisks.accepted.Count)"
  foreach ($b in $r.ancestorRisks.blocking) { Write-Host "  BLOCKING $($b.path) grants $($b.allowed -join ',')" }
  foreach ($a in $r.ancestorRisks.accepted) { Write-Host "  accepted $($a.path) grants $($a.allowed -join ',')" }
  Write-Host "applied steps : $($r.applied)"
  Write-Host "descendants   : $($r.descendants)"
  Write-Host "hardening     : $($r.hardening)"
  Write-Host "hardening fail: $(if ($r.hardeningFailure) { $r.hardeningFailure } else { 'none' })"
  Write-Host "rollback      : $($r.rollback)"
  Write-Host "rollback fail : $(if ($r.rollbackFailure) { $r.rollbackFailure } else { 'none' })"
  Write-Host "verification  : $($r.verification)"
  Write-Host "capture dir   : $($r.captureDir)"
  Write-Host ''
  Write-Host '--- per-target acceptance ---'
  foreach ($v in $r.verificationDetail) {
    Write-Host ("  {0} descriptorChanged={1} ownerChanged={2} nativeOk={3} agree={4} stillAllowed={5}" -f `
      $v.target, $v.descriptorChanged, $v.ownerChanged, $v.nativeOk, $v.agree, ($(if ($v.stillAllowed.Count -gt 0) { $v.stillAllowed -join ',' } else { 'none' })))
  }
  Write-Host ''
  Write-Host "result ok     : $($r.ok)"
}

if (-not $r.ok) { exit 1 }
exit 0
