#!/usr/bin/env pwsh
# completion-gate.ps1
# Mechanical rejection of false completion claims
# Reads the evidence ledger and blocks completion if any acceptance criterion
# is not classified VERIFIED.
#
# Usage: .\completion-gate.ps1 --ledger <path> [--acceptance-criteria <path>]
#
# Exit codes:
#   0 = All acceptance criteria VERIFIED (completion allowed)
#   1 = One or more criteria not VERIFIED (completion BLOCKED - false claim rejected)
#   2 = Ledger or criteria file error

param(
    [Parameter(Mandatory=$true)]
    [string]$LedgerPath,

    [string]$AcceptanceCriteriaPath
)

$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

# Read ledger
if (-not (Test-Path -LiteralPath $LedgerPath)) {
    Write-Output "LEDGER NOT FOUND: $LedgerPath"
    Write-Output "COMPLETION BLOCKED: Cannot verify without evidence ledger."
    exit 2
}

$ledgerContent = Get-Content -LiteralPath $LedgerPath -Raw

# Parse ledger entries - find classifications that are not VERIFIED
$unverifiedPattern = '- Classification:\s*(NOT_CHECKED|INFERRED|EXECUTED_UNVERIFIED|FAILED|BLOCKED)'
$matches = [regex]::Matches($ledgerContent, $unverifiedPattern, [System.Text.RegularExpressions.RegexOptions]::Multiline)

$unverifiedCount = $matches.Count

Write-Output "=== Completion Gate ==="
Write-Output "Timestamp: $timestamp"
Write-Output "Unverified claims in ledger: $unverifiedCount"

# Read acceptance criteria if provided
$criteriaUnverified = 0
if ($AcceptanceCriteriaPath -and (Test-Path -LiteralPath $AcceptanceCriteriaPath)) {
    $criteriaContent = Get-Content -LiteralPath $AcceptanceCriteriaPath -Raw
    # Look for unchecked checkboxes [- [ ]]
    $uncheckedPattern = '\[[^xX]\]'
    $critMatches = [regex]::Matches($criteriaContent, $uncheckedPattern)
    $criteriaUnverified = $critMatches.Count
    Write-Output "Unchecked acceptance criteria: $criteriaUnverified"
}

$totalUnverified = $unverifiedCount + $criteriaUnverified
Write-Output ""

if ($totalUnverified -gt 0) {
    Write-Output "COMPLETION BLOCKED: $totalUnverified item(s) not VERIFIED."
    foreach ($match in $matches) {
        $classification = $match.Groups[1].Value
        $start = [math]::Max(0, $match.Index - 200)
        $context = $ledgerContent.Substring($start, 250)
        $firstLine = ($context.Trim() | Select-Object -First 1)
        Write-Output "  - [$classification] $firstLine"
    }
    Write-Output ""
    Write-Output "Resolve all unverified items before declaring completion."
    exit 1
} else {
    Write-Output "COMPLETION ALLOWED: All acceptance criteria VERIFIED."
    exit 0
}
