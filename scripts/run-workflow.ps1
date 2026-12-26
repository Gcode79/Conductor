# Conductor production workflow launcher (PowerShell).
#
# Native PowerShell entry point for scripts/run-workflow.js. It does four things
# and nothing else:
#   1. verifies the Node runtime actually supports the flags it is about to use,
#      instead of assuming they exist;
#   2. removes inherited test-mode activation from the child environment, so a
#      production run cannot be silently downgraded to synthetic execution;
#   3. scopes filesystem permission to the authorized workspace only - the Kilo
#      configuration directory is deliberately NOT granted;
#   4. invokes the runner and propagates its exit code.
#
# It never reads, prints or persists a credential, and it does not modify the
# operator's environment: every change is applied to the child process only.
#
# Usage:
#   pwsh -File scripts/run-workflow.ps1 -Objective "<text>" -Authorization <path> `
#        [-Ledger <dir>] [-Workspace <root>] [-Candidate <sha256>] `
#        [-Transport mock|live] [-Json]

[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$Objective,
  [Parameter(Mandatory = $true)][string]$Authorization,
  [string]$Ledger = "",
  [string]$Workspace = "",
  [string]$Candidate = "",
  [ValidateSet("mock", "live")][string]$Transport = "mock",
  [string]$Attestation = "",
  [string]$AttestationKey = "",
  [string]$OperatorKey = "",
  [string]$VerifierAnchor = "",
  [switch]$OfflineQualification,
  [switch]$Json
)

$ErrorActionPreference = "Stop"

function Fail([string]$Code, [string]$Detail) {
  $payload = [ordered]@{ ok = $false; code = $Code; detail = $Detail }
  Write-Output ($payload | ConvertTo-Json -Compress)
  exit 2
}

$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$runner = Join-Path $root "scripts/run-workflow.js"
if (-not (Test-Path -LiteralPath $runner -PathType Leaf)) { Fail "RUNNER_MISSING" $runner }

# 1. Node runtime and flag support, verified rather than assumed.
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Fail "NODE_MISSING" "node is not on PATH" }
$versionText = (& node --version) 2>$null
if ($LASTEXITCODE -ne 0 -or -not $versionText) { Fail "NODE_UNUSABLE" "node --version failed" }
$version = [version]($versionText.TrimStart("v"))
if ($version.Major -lt 20) { Fail "NODE_UNSUPPORTED" "node $versionText is below the supported major 20" }

$probe = & node -e "process.exit(process.allowedNodeEnvironmentFlags.has('--permission') ? 0 : 1)" 2>$null
if ($LASTEXITCODE -ne 0) { Fail "PERMISSION_FLAG_UNSUPPORTED" "this node build does not expose --permission" }

# 2. Child environment. The operator's own environment is never mutated: the
#    filtered copy exists only for the child process.
$childEnv = @{}
foreach ($entry in [System.Environment]::GetEnvironmentVariables().GetEnumerator()) {
  $childEnv[$entry.Key] = [string]$entry.Value
}
$removed = @()
foreach ($name in @("CONDUCTOR_TEST_MODE", "NODE_OPTIONS")) {
  if ($childEnv.ContainsKey($name)) { $childEnv.Remove($name); $removed += $name }
}
$childEnv["CONDUCTOR_BACKEND"] = "kilo"
if ($Transport -eq "live") { $childEnv["CONDUCTOR_ENV"] = "production" } else { $childEnv.Remove("CONDUCTOR_ENV") }

# 3. Filesystem scope: the authorized workspace only. The Kilo configuration
#    directory is intentionally absent from the allowlist.
$scopeRoot = if ($Workspace -ne "") { $Workspace } else { $root }
$allowRead = "$scopeRoot/*"
$allowWrite = "$scopeRoot/*"

$nodeArgs = @(
  "--permission",
  "--allow-child-process",
  "--allow-fs-read=$allowRead",
  "--allow-fs-write=$allowWrite",
  $runner,
  "--objective", $Objective,
  "--authorization", $Authorization,
  "--transport", $Transport
)
if ($Ledger -ne "") { $nodeArgs += @("--ledger", $Ledger) }
if ($Workspace -ne "") { $nodeArgs += @("--workspace", $Workspace) }
if ($Candidate -ne "") { $nodeArgs += @("--candidate", $Candidate) }
if ($Attestation -ne "") { $nodeArgs += @("--attestation", $Attestation) }
if ($AttestationKey -ne "") { $nodeArgs += @("--attestation-key", $AttestationKey) }
if ($OperatorKey -ne "") { $nodeArgs += @("--operator-key", $OperatorKey) }
if ($VerifierAnchor -ne "") { $nodeArgs += @("--verifier-anchor", $VerifierAnchor) }
if ($OfflineQualification) { $nodeArgs += "--offline-qualification" }
if ($Json) { $nodeArgs += "--json" }

# 4. Invoke and propagate. Environment is applied per-process, not globally.
$previous = @{}
foreach ($name in @("CONDUCTOR_TEST_MODE", "NODE_OPTIONS", "CONDUCTOR_BACKEND", "CONDUCTOR_ENV")) {
  $previous[$name] = [System.Environment]::GetEnvironmentVariable($name, "Process")
}
try {
  foreach ($name in @("CONDUCTOR_TEST_MODE", "NODE_OPTIONS")) {
    [System.Environment]::SetEnvironmentVariable($name, $null, "Process")
  }
  [System.Environment]::SetEnvironmentVariable("CONDUCTOR_BACKEND", "kilo", "Process")
  if ($Transport -eq "live") {
    [System.Environment]::SetEnvironmentVariable("CONDUCTOR_ENV", "production", "Process")
  } else {
    [System.Environment]::SetEnvironmentVariable("CONDUCTOR_ENV", $null, "Process")
  }
  & node @nodeArgs
  $code = $LASTEXITCODE
} finally {
  foreach ($name in $previous.Keys) {
    [System.Environment]::SetEnvironmentVariable($name, $previous[$name], "Process")
  }
}

if ($removed.Count -gt 0) {
  Write-Verbose ("removed from child environment: " + ($removed -join ", "))
}
exit $code
