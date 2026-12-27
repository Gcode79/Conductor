# Canonical serialization interoperability self-test.
#
# The evidence signature is an HMAC over a canonical byte sequence produced by
# PowerShell and verified by Node.js. This script builds a fixture record, emits
# the canonical string and its digest, and lets the Node side recompute the same
# value from the same record. A mismatch means the two implementations disagree
# about field order or escaping, which would make every probe signature invalid
# or, worse, let a field be dropped on one side unnoticed.
#
# Read-only: it writes nothing and contacts nothing.

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'canonical-json.ps1')

$rootDir = 'C:\ProgramData\Conductor'
$artifacts = @(
  (Join-Path $rootDir 'keys\engineering-authorization.key'),
  (Join-Path $rootDir 'keys\containment-attestation.key'),
  (Join-Path $rootDir 'verifier-registry-anchor.json'),
  (Join-Path $rootDir 'trust-root-protection.json'),
  (Join-Path $rootDir 'trust-root-os-evidence.json')
)
$directories = @($rootDir, (Join-Path $rootDir 'keys'))
$rightNames = @('Write', 'Delete', 'ChangePermissions', 'TakeOwnership')

$agentRights = [ordered]@{}
foreach ($t in (@($artifacts) + @($directories))) {
  $agentRights[$t] = [ordered]@{ Write = 'denied'; Delete = 'denied'; ChangePermissions = 'denied'; TakeOwnership = 'denied' }
}

$record = [ordered]@{
  schema                 = 'conductor.trust-root-os-evidence/2'
  rootDir                = $rootDir
  probeSid               = 'S-1-5-21-1111111111-2222222222-3333333333-1001'
  probeIdentity          = 'CONDUCTOR-CTRL$'
  controllerIdentity     = 'CONDUCTOR-CTRL$'
  controllerSid          = 'S-1-5-21-1111111111-2222222222-3333333333-1001'
  agentIdentity          = 'CONDUCTOR-AGENT$'
  agentSid               = 'S-1-5-21-1111111111-2222222222-3333333333-2002'
  agentGroupSids         = @('S-1-5-32-545')
  agentGroupsEstablished = $true
  ownerSid               = 'S-1-5-21-1111111111-2222222222-3333333333-1001'
  aclDigest              = ('a' * 64)
  policyDigest           = ('b' * 64)
  instanceId             = 'instance-0001'
  runId                  = '44444444-4444-4444-8444-444444444444'
  nonce                  = 'nonce-0123456789abcdef'
  observedAt             = '2026-12-26T12:00:00.000Z'
  expiresAt              = '2026-12-27T12:00:00.000Z'
  roots                  = $artifacts
  directories            = $directories
  agentRights            = $agentRights
}

$rightsJson = @()
foreach ($t in (@($artifacts) + @($directories))) {
  $rightsJson += ((ConvertTo-CanonicalJsonString $t) + ':' + (ConvertTo-CanonicalJsonRights $record.agentRights[$t] $rightNames))
}

$canonical = '[' + (@(
  (ConvertTo-CanonicalJsonPair 'schema' (ConvertTo-CanonicalJsonString $record.schema)),
  (ConvertTo-CanonicalJsonPair 'rootDir' (ConvertTo-CanonicalJsonString $record.rootDir)),
  (ConvertTo-CanonicalJsonPair 'probeSid' (ConvertTo-CanonicalJsonString $record.probeSid)),
  (ConvertTo-CanonicalJsonPair 'probeIdentity' (ConvertTo-CanonicalJsonString $record.probeIdentity)),
  (ConvertTo-CanonicalJsonPair 'controllerIdentity' (ConvertTo-CanonicalJsonString $record.controllerIdentity)),
  (ConvertTo-CanonicalJsonPair 'controllerSid' (ConvertTo-CanonicalJsonString $record.controllerSid)),
  (ConvertTo-CanonicalJsonPair 'agentIdentity' (ConvertTo-CanonicalJsonString $record.agentIdentity)),
  (ConvertTo-CanonicalJsonPair 'agentSid' (ConvertTo-CanonicalJsonString $record.agentSid)),
  (ConvertTo-CanonicalJsonPair 'agentGroupSids' (ConvertTo-CanonicalJsonStringArray $record.agentGroupSids)),
  (ConvertTo-CanonicalJsonPair 'agentGroupsEstablished' $(if ($record.agentGroupsEstablished) { 'true' } else { 'false' })),
  (ConvertTo-CanonicalJsonPair 'ownerSid' (ConvertTo-CanonicalJsonString $record.ownerSid)),
  (ConvertTo-CanonicalJsonPair 'aclDigest' (ConvertTo-CanonicalJsonString $record.aclDigest)),
  (ConvertTo-CanonicalJsonPair 'policyDigest' (ConvertTo-CanonicalJsonString $record.policyDigest)),
  (ConvertTo-CanonicalJsonPair 'instanceId' (ConvertTo-CanonicalJsonString $record.instanceId)),
  (ConvertTo-CanonicalJsonPair 'runId' (ConvertTo-CanonicalJsonString $record.runId)),
  (ConvertTo-CanonicalJsonPair 'nonce' (ConvertTo-CanonicalJsonString $record.nonce)),
  (ConvertTo-CanonicalJsonPair 'observedAt' (ConvertTo-CanonicalJsonString $record.observedAt)),
  (ConvertTo-CanonicalJsonPair 'expiresAt' (ConvertTo-CanonicalJsonString $record.expiresAt)),
  (ConvertTo-CanonicalJsonPair 'roots' (ConvertTo-CanonicalJsonStringArray $record.roots)),
  (ConvertTo-CanonicalJsonPair 'directories' (ConvertTo-CanonicalJsonStringArray $record.directories)),
  (ConvertTo-CanonicalJsonPair 'agentRights' ('{' + ($rightsJson -join ',') + '}'))
) -join ',') + ']'

$out = [ordered]@{
  ok = $true
  code = 'CANONICAL_SERIALIZED'
  record = $record
  canonical = $canonical
  canonicalDigest = (Get-Sha256Hex $canonical)
}
Write-Output ($out | ConvertTo-Json -Compress -Depth 8)
