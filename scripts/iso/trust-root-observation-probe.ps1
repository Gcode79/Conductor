# Trusted OS boundary: observation probe.
#
# This is the operational observation provider entry point. It reports what the
# Windows kernel and security subsystem actually say about the controller and the
# executing agent, and refuses when a mandatory observation cannot be established.
#
# It is deliberately separate from trust-root-os-probe.ps1, which produces the
# signed trust-root evidence record for OS-01..OS-05 and is left unchanged so its
# verified behaviour is preserved. Both share acl-common.ps1.
#
# Effective access is established with AuthzAccessCheck (Get-NativeEffectiveRights
# in acl-common.ps1), never with Get-Acl or GetEffectiveRightsFromAclW alone.
#
# Output: one JSON object on stdout, schema conductor.trust-root-os-observations/1.
# Exit 0 on ok=true, 1 on refusal. Never writes to the workspace.

[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$AgentProcessId,
  [Parameter(Mandatory)][string]$InstanceId,
  [Parameter(Mandatory)][string]$RunId,
  [Parameter(Mandatory)][string]$Nonce,
  [Parameter(Mandatory)][string]$PolicyDigest,
  [Parameter(Mandatory)][string]$RootDir,
  [string]$AgentIdentity = '',
  [string]$ControllerExecutable = '',
  [int]$TimeoutSeconds = 20
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'acl-common.ps1')

function Fail([string]$Code, [string]$Detail) {
  $r = [ordered]@{ ok = $false; code = $Code; detail = $Detail }
  Write-Output ($r | ConvertTo-Json -Compress)
  exit 1
}
if (-not ('Conductor.TokenProbe' -as [type])) {
  Add-Type -Path (Join-Path $PSScriptRoot 'token-probe.cs')
}

function Get-ProcessStartUtc([int]$ProcessId) {
  try {
    $p = Get-Process -Id $ProcessId -ErrorAction Stop
    return $p.StartTime.ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  } catch { return $null }
}

function Get-FileDigest([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $null }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $fs = [IO.File]::OpenRead($Path)
    try { return ([BitConverter]::ToString($sha.ComputeHash($fs)) -replace '-', '').ToLower() }
    finally { $fs.Dispose() }
  } finally { $sha.Dispose() }
}

$started = [DateTime]::UtcNow

# Controller identity: this process.
$controllerIdentity = [Security.Principal.WindowsIdentity]::GetCurrent()
$controllerSid = $controllerIdentity.User.Value
$controllerName = $controllerIdentity.Name

# Agent identity: the actual process, observed from its token.
$agentPid = 0
if (-not [int]::TryParse($AgentProcessId, [ref]$agentPid)) {
  Fail 'OBSERVATION_INVALID' "agent process id $AgentProcessId is not an integer"
}
if ($agentPid -le 0) { Fail 'OBSERVATION_INVALID' 'agent process id must be positive' }

$agentSid = [Conductor.TokenProbe]::UserSid([uint32]$agentPid)
if (-not $agentSid) {
  Fail 'AGENT_IDENTITY_UNOBSERVABLE' "cannot open the token of process $agentPid"
}
$agentGroups = [Conductor.TokenProbe]::GroupSids([uint32]$agentPid)
$agentPrivileges = [Conductor.TokenProbe]::Privileges([uint32]$agentPid)
$agentIntegrity = [Conductor.TokenProbe]::IntegrityRid([uint32]$agentPid)
$agentAppContainer = [Conductor.TokenProbe]::IsAppContainer([uint32]$agentPid)
$agentAppContainerSid = [Conductor.TokenProbe]::AppContainerSid([uint32]$agentPid)
$agentStart = Get-ProcessStartUtc $agentPid

if ($null -eq $agentGroups) { Fail 'OBSERVATION_INCOMPLETE' 'agent token groups could not be read' }
if ($null -eq $agentPrivileges) { Fail 'OBSERVATION_INCOMPLETE' 'agent token privileges could not be read' }
if ($agentIntegrity -lt 0) { Fail 'OBSERVATION_INCOMPLETE' 'agent integrity level could not be read' }
if ($agentAppContainer -lt 0) { Fail 'OBSERVATION_INCOMPLETE' 'agent AppContainer state could not be read' }

# Declared identity must agree with the observed token, or the observation is
# describing a different process than the caller believes.
if ($AgentIdentity -and $AgentIdentity -match '^S-1-') {
  if ($AgentIdentity -ne $agentSid) {
    Fail 'AGENT_IDENTITY_MISMATCH' "declared $AgentIdentity but process $agentPid runs as $agentSid"
  }
}

if ($controllerSid -eq $agentSid) {
  Fail 'CONTROLLER_SHARED_IDENTITY' "controller and agent share identity $controllerSid"
}

# Trust roots: ownership and effective access via AuthzAccessCheck.
$rightNames = @('Write', 'Delete', 'ChangePermissions', 'TakeOwnership')
$rootBase = $RootDir.TrimEnd('\', '/')
$trustRoots = @()
$trustRootIntact = $true
if (Test-Path -LiteralPath $rootBase -PathType Container) {
  $acl = Get-Acl -LiteralPath $rootBase
  $ownerSid = $acl.Owner
  try {
    $ownerSid = (New-Object System.Security.Principal.NTAccount($acl.Owner)).Translate(
      [System.Security.Principal.SecurityIdentifier]).Value
  } catch { }
  $eff = Get-EffectiveRightsForIdentity -Path $rootBase -Identity $agentSid -Rights $rightNames `
    -GroupSids @() -GroupsEstablished $true
  if (-not $eff.ok -or -not $eff.complete) {
    Fail 'TRUST_ROOT_OS_EVIDENCE_INCOMPLETE' "effective rights for $rootBase could not be established :: $($eff.error)"
  }
  $granted = @()
  foreach ($r in $rightNames) { if ($eff.map[$r]) { $granted += $r } }
  if ($granted.Count -gt 0) { $trustRootIntact = $false }
  $trustRoots += [ordered]@{
    path             = $rootBase
    ownerSid         = $ownerSid
    agentRights      = [ordered]@{
      Write             = [bool]$eff.map['Write']
      Delete            = [bool]$eff.map['Delete']
      ChangePermissions = [bool]$eff.map['ChangePermissions']
      TakeOwnership     = [bool]$eff.map['TakeOwnership']
    }
    agentGrantedRights = $granted
  }
} else {
  Fail 'TRUST_ROOT_OS_EVIDENCE_MISSING' "root directory $rootBase does not exist"
}

# Controller executable integrity.
$controllerExeDigest = $null
if ($ControllerExecutable) {
  $controllerExeDigest = Get-FileDigest $ControllerExecutable
  if (-not $controllerExeDigest) {
    Fail 'CONTROLLER_INTEGRITY_UNOBSERVABLE' "cannot digest $ControllerExecutable"
  }
}

# Containment restrictions, derived from observed token properties.
$containmentReasons = @()
if ($agentIntegrity -ge 0x3000) { $containmentReasons += 'AGENT_INTEGRITY_UNRESTRICTED' }
if ($agentAppContainer -eq 0) { $containmentReasons += 'AGENT_NOT_APPCONTAINER' }
$containmentRestricted = ($containmentReasons.Count -eq 0)

$finished = [DateTime]::UtcNow
$record = [ordered]@{
  ok                    = $true
  schema                = 'conductor.trust-root-os-observations/1'
  source                = 'os'
  collectedAt           = $finished.ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
  durationMs            = [int]($finished - $started).TotalMilliseconds
  controller            = [ordered]@{
    sid        = $controllerSid
    identity   = $controllerName
    pid        = $PID
    integrity  = [Conductor.TokenProbe]::IntegrityRid([uint32]$PID)
    appContainer = [Conductor.TokenProbe]::IsAppContainer([uint32]$PID)
  }
  agent                 = [ordered]@{
    pid              = $agentPid
    sid              = $agentSid
    startUtc         = $agentStart
    integrity        = $agentIntegrity
    appContainer     = [bool]($agentAppContainer -eq 1)
    appContainerSid  = $agentAppContainerSid
    groups           = @($agentGroups)
    privileges       = @($agentPrivileges)
  }
  containment           = [ordered]@{
    restricted = $containmentRestricted
    reasons    = @($containmentReasons)
  }
  trustRoots            = @($trustRoots)
  trustRootIntact       = $trustRootIntact
  controllerExecutable  = [ordered]@{
    path   = $ControllerExecutable
    sha256 = $controllerExeDigest
  }
  binding               = [ordered]@{
    instanceId   = $InstanceId
    runId        = $RunId
    nonce        = $Nonce
    policyDigest = $PolicyDigest
  }
}

Write-Output ($record | ConvertTo-Json -Depth 10 -Compress)
exit 0
