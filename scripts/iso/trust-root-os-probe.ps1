# Trust-root OS evidence probe.
#
# Produces the operating-system observation that src/harness/trust-root-os-evidence.js
# requires before an operational run may resolve its trust roots. It reads the
# real owner SID, the real DACL digest and the real effective rights of the
# contained agent identity, then signs the result with the operator key.
#
# OS-01: effective rights are evaluated for the AGENT SID and its observed group
# SIDs, not for the probe's own token. The probe records both identities and
# refuses when the agent's group membership was not established.
#
# OS-02: every security-relevant field is signed, in an explicit ordered pair
# list that the Node validator reproduces byte for byte.
#
# OS-03: the covered inventory is the mandatory artifact and directory set, not a
# caller-supplied list.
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
  [Parameter(Mandatory)][string]$InstanceId,
  [Parameter(Mandatory)][string]$RunId,
  [Parameter(Mandatory)][string]$Nonce,
  [string[]]$AgentGroupSids = @(),
  [switch]$AgentGroupsEstablished,
  [int]$ValidHours = 24
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'acl-common.ps1')
. (Join-Path $PSScriptRoot 'canonical-json.ps1')

function Fail([string]$Code, [string]$Detail) {
  $r = [ordered]@{ ok = $false; code = $Code; detail = $Detail }
  Write-Output ($r | ConvertTo-Json -Compress)
  exit 1
}

# RFC 8259 string escaping, so the canonical form this probe signs is the same
# byte sequence JSON.stringify produces in Node. The helpers live in
# canonical-json.ps1 and are shared with the interoperability self-test.
function JStrArr([string[]]$items) { return ConvertTo-CanonicalJsonStringArray $items }
function JRights($rights, [string[]]$order) { return ConvertTo-CanonicalJsonRights $rights $order }
function JStr([string]$s) { return ConvertTo-CanonicalJsonString $s }

if (-not (Test-Path -LiteralPath $RootDir -PathType Container)) {
  Fail 'TRUST_ROOT_OS_EVIDENCE_MISSING' "root directory $RootDir does not exist"
}
if (-not (Test-Path -LiteralPath $OperatorKeyPath -PathType Leaf)) {
  Fail 'TRUST_ROOT_OS_EVIDENCE_UNSIGNED' "operator key $OperatorKeyPath is not provisioned"
}

# The probe must run as the controller. If it runs as the agent, the observation
# is worthless: the agent would be reporting on its own access.
$probeIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$probeSid = $probeIdentity.User.Value
$probeName = $probeIdentity.Name

$agentSid = Resolve-IdentitySid $AgentIdentity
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

# OS-03: the mandatory inventory, derived from protected policy rather than from
# a caller-supplied list.
$artifactRels = @(
  'keys\engineering-authorization.key',
  'keys\containment-attestation.key',
  'verifier-registry-anchor.json',
  'trust-root-protection.json',
  'trust-root-os-evidence.json'
)
$directoryRels = @('.', 'keys')

$base = $RootDir.TrimEnd('\', '/')
$artifacts = @()
foreach ($rel in $artifactRels) { $artifacts += (Join-Path $base $rel) }
$directories = @()
foreach ($rel in $directoryRels) {
  if ($rel -eq '.') { $directories += $base } else { $directories += (Join-Path $base $rel) }
}

$policyCanonical = '[' + (JStr 'conductor.trust-root-inventory/1') + ',' + (JStr $base) + ',' +
  (JStrArr $artifacts) + ',' + (JStrArr $directories) + ']'
$policyDigest = ([BitConverter]::ToString(
  $sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($policyCanonical))) -replace '-', '').ToLower()

$rightNames = @('Write', 'Delete', 'ChangePermissions', 'TakeOwnership')
$agentRights = [ordered]@{}
$targets = @($artifacts) + @($directories)
foreach ($t in $targets) {
  if (-not (Test-Path -LiteralPath $t)) { Fail 'TRUST_ROOT_OS_INVENTORY_INCOMPLETE' "$t is not provisioned" }
  if (Test-ReparsePoint $t) { Fail 'TRUST_ROOT_LINKED' "$t is a reparse point" }
  $eff = Get-EffectiveRightsForIdentity -Path $t -Identity $AgentIdentity -Rights $rightNames `
    -GroupSids $AgentGroupSids -GroupsEstablished ([bool]$AgentGroupsEstablished)
  if (-not $eff.ok -or -not $eff.complete) {
    Fail 'TRUST_ROOT_OS_EVIDENCE_INCOMPLETE' "effective rights for $t could not be established :: $($eff.error)"
  }
  $agentRights[$t] = [ordered]@{
    Write             = $eff.map['Write']
    Delete            = $eff.map['Delete']
    ChangePermissions = $eff.map['ChangePermissions']
    TakeOwnership     = $eff.map['TakeOwnership']
  }
}

$observedAt = (Get-Date).ToUniversalTime()
$record = [ordered]@{
  schema                  = 'conductor.trust-root-os-evidence/2'
  rootDir                 = $base
  probeSid                = $probeSid
  probeIdentity           = $probeName
  controllerIdentity      = $ControllerIdentity
  controllerSid           = $probeSid
  agentIdentity           = $AgentIdentity
  agentSid                = $agentSid
  agentGroupSids          = @($AgentGroupSids)
  agentGroupsEstablished  = [bool]$AgentGroupsEstablished
  ownerSid                = $ownerSid
  aclDigest               = $aclDigest
  policyDigest            = $policyDigest
  instanceId              = $InstanceId
  runId                   = $RunId
  nonce                   = $Nonce
  observedAt              = $observedAt.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  expiresAt               = $observedAt.AddHours($ValidHours).ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  roots                   = $artifacts
  directories             = $directories
  agentRights             = $agentRights
}

# Sign over the same ordered pair list the validator uses.
$rightsJson = @()
foreach ($t in $targets) { $rightsJson += ((JStr $t) + ':' + (JRights $record.agentRights[$t] $rightNames)) }
$canonical = '[' + (@(
  '[' + (JStr 'schema') + ',' + (JStr $record.schema) + ']',
  '[' + (JStr 'rootDir') + ',' + (JStr $record.rootDir) + ']',
  '[' + (JStr 'probeSid') + ',' + (JStr $record.probeSid) + ']',
  '[' + (JStr 'probeIdentity') + ',' + (JStr $record.probeIdentity) + ']',
  '[' + (JStr 'controllerIdentity') + ',' + (JStr $record.controllerIdentity) + ']',
  '[' + (JStr 'controllerSid') + ',' + (JStr $record.controllerSid) + ']',
  '[' + (JStr 'agentIdentity') + ',' + (JStr $record.agentIdentity) + ']',
  '[' + (JStr 'agentSid') + ',' + (JStr $record.agentSid) + ']',
  '[' + (JStr 'agentGroupSids') + ',' + (JStrArr $record.agentGroupSids) + ']',
  '[' + (JStr 'agentGroupsEstablished') + ',' + $(if ($record.agentGroupsEstablished) { 'true' } else { 'false' }) + ']',
  '[' + (JStr 'ownerSid') + ',' + (JStr $record.ownerSid) + ']',
  '[' + (JStr 'aclDigest') + ',' + (JStr $record.aclDigest) + ']',
  '[' + (JStr 'policyDigest') + ',' + (JStr $record.policyDigest) + ']',
  '[' + (JStr 'instanceId') + ',' + (JStr $record.instanceId) + ']',
  '[' + (JStr 'runId') + ',' + (JStr $record.runId) + ']',
  '[' + (JStr 'nonce') + ',' + (JStr $record.nonce) + ']',
  '[' + (JStr 'observedAt') + ',' + (JStr $record.observedAt) + ']',
  '[' + (JStr 'expiresAt') + ',' + (JStr $record.expiresAt) + ']',
  '[' + (JStr 'roots') + ',' + (JStrArr $record.roots) + ']',
  '[' + (JStr 'directories') + ',' + (JStrArr $record.directories) + ']',
  '[' + (JStr 'agentRights') + ',' + ('{' + ($rightsJson -join ',') + '}') + ']'
) -join ',') + ']'

$key = [IO.File]::ReadAllBytes($OperatorKeyPath)
$hmac = New-Object System.Security.Cryptography.HMACSHA256(,$key)
$record.signature = ([BitConverter]::ToString(
  $hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes($canonical))) -replace '-', '').ToLower()

$record | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $OutFile -Encoding UTF8
Write-Output ([ordered]@{
  ok = $true
  code = 'TRUST_ROOT_OS_EVIDENCE_WRITTEN'
  outFile = $OutFile
  policyDigest = $policyDigest
  canonicalDigest = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($canonical))) -replace '-', '').ToLower()
} | ConvertTo-Json -Compress)
