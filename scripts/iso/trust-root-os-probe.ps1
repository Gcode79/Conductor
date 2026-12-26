# Trust-root OS evidence probe.
#
# Produces the operating-system observation that src/harness/trust-root-os-evidence.js
# requires before an operational run may resolve its trust roots. It reads the
# real owner SID, the real DACL digest and the real effective rights of the
# contained agent identity, then signs the result with the operator key.
#
# This is the component that turns an operator-signed *assertion* into an
# observation. It reuses scripts/iso/acl-common.ps1, which evaluates effective
# access through advapi32!GetEffectiveRightsFromAclW against the token SID rather
# than a name string that could resolve differently.
#
# Read-only with respect to the trust directory: it never writes a key, never
# applies an ACL and never elevates. Its only output is the evidence file it is
# asked to write.

[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$RootDir,
  [Parameter(Mandatory)][string]$AgentIdentity,
  [Parameter(Mandatory)][string]$ControllerIdentity,
  [Parameter(Mandatory)][string]$OperatorKeyPath,
  [Parameter(Mandatory)][string]$OutFile,
  [string[]]$Roots = @(),
  [int]$ValidHours = 24
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'acl-common.ps1')

function Fail([string]$Code, [string]$Detail) {
  $r = [ordered]@{ ok = $false; code = $Code; detail = $Detail }
  Write-Output ($r | ConvertTo-Json -Compress)
  exit 1
}

if (-not (Test-Path -LiteralPath $RootDir -PathType Container)) {
  Fail 'TRUST_ROOT_OS_EVIDENCE_MISSING' "root directory $RootDir does not exist"
}
if (-not (Test-Path -LiteralPath $OperatorKeyPath -PathType Leaf)) {
  Fail 'TRUST_ROOT_OS_EVIDENCE_UNSIGNED' "operator key $OperatorKeyPath is not provisioned"
}

# The probe must run as the controller. If it runs as the agent, the observation
# is worthless: the agent would be reporting on its own access.
$probeSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value

function Resolve-Sid([string]$Identity) {
  try {
    return (New-Object System.Security.Principal.NTAccount($Identity)).Translate(
      [System.Security.Principal.SecurityIdentifier]).Value
  } catch {
    return $null
  }
}

$agentSid = Resolve-Sid $AgentIdentity
if (-not $agentSid) { Fail 'TRUST_ROOT_OS_EVIDENCE_INVALID' "cannot resolve agent identity $AgentIdentity" }

# Actual identity separation, observed rather than declared.
if ($probeSid -eq $agentSid) {
  Fail 'TRUST_ROOT_OS_SHARED_IDENTITY' "probe runs as $probeSid, which is the agent identity"
}

$acl = Get-Acl -LiteralPath $RootDir
$ownerSid = $acl.Owner
try {
  $ownerSid = (New-Object System.Security.Principal.NTAccount($acl.Owner)).Translate(
    [System.Security.Principal.SecurityIdentifier]).Value
} catch { }

# Canonical ACL digest over the sorted ACE signature, so the digest identifies
# the policy the OS actually holds.
$sig = Get-AclSignature $RootDir
$sha = [System.Security.Cryptography.SHA256]::Create()
$aclDigest = ([BitConverter]::ToString(
  $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($sig))) -replace '-', '').ToLower()

if (-not $Roots -or $Roots.Count -eq 0) {
  $Roots = @(
    (Join-Path $RootDir 'keys\engineering-authorization.key'),
    (Join-Path $RootDir 'keys\containment-attestation.key'),
    (Join-Path $RootDir 'verifier-registry-anchor.json')
  )
}

$agentRights = [ordered]@{}
$covered = @()
foreach ($r in $Roots) {
  if (-not (Test-Path -LiteralPath $r)) { continue }
  if (Test-ReparsePoint $r) { Fail 'TRUST_ROOT_LINKED' "$r is a reparse point" }
  $native = Get-NativeEffectiveRights -Path $r -Rights @('Write', 'Delete', 'ChangePermissions', 'TakeOwnership')
  if (-not $native.ok) { Fail 'TRUST_ROOT_OS_EVIDENCE_INVALID' "effective rights query failed for $r :: $($native.error)" }
  $agentRights[$r] = [ordered]@{
    Write             = $native.map['Write']
    Delete            = $native.map['Delete']
    ChangePermissions = $native.map['ChangePermissions']
    TakeOwnership     = $native.map['TakeOwnership']
  }
  $covered += $r
}

if ($covered.Count -eq 0) {
  Fail 'TRUST_ROOT_OS_EVIDENCE_INVALID' 'no trust root files were found to observe'
}

$observedAt = (Get-Date).ToUniversalTime()
$record = [ordered]@{
  schema             = 'conductor.trust-root-os-evidence/1'
  rootDir            = $RootDir
  probeSid           = $probeSid
  controllerIdentity = $ControllerIdentity
  agentIdentity      = $AgentIdentity
  agentSid           = $agentSid
  ownerSid           = $ownerSid
  aclDigest          = $aclDigest
  observedAt         = $observedAt.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  expiresAt          = $observedAt.AddHours($ValidHours).ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  roots              = $covered
  agentRights        = $agentRights
}

# Sign over the same canonical field order the validator uses.
$canonical = ConvertTo-Json -Compress -Depth 8 -InputObject @(
  $record.schema, $record.rootDir, $record.probeSid, $record.controllerIdentity,
  $record.agentIdentity, $record.ownerSid, $record.aclDigest, $record.observedAt,
  $record.expiresAt, $record.roots, $record.agentRights
)
$key = [IO.File]::ReadAllBytes($OperatorKeyPath)
$hmac = New-Object System.Security.Cryptography.HMACSHA256(,$key)
$record.signature = ([BitConverter]::ToString(
  $hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($canonical))) -replace '-', '').ToLower()

$record | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $OutFile -Encoding UTF8
Write-Output ([ordered]@{ ok = $true; code = 'TRUST_ROOT_OS_EVIDENCE_WRITTEN'; outFile = $OutFile } | ConvertTo-Json -Compress)
