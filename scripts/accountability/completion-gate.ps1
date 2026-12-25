#!/usr/bin/env pwsh
# completion-gate.ps1
# Mechanical rejection of false completion claims.
#
# A "Traceability:" or "Verified by:" field being PRESENT is not enough: the gate
# independently validates the CONTENT of every entry against fixed rules and
# against the mandatory acceptance criteria. Classification alone never passes.
#
# Usage:
#   .\completion-gate.ps1 -LedgerPath <path> [-AcceptanceCriteriaPath <path>]
#                         [-TrustedVerifiers <string[]>] [-AllowSelfVerification]
#
# Exit codes:
#   0 = every entry independently validated AND all acceptance criteria VERIFIED
#   1 = completion BLOCKED (false or unsupported claim rejected)
#   2 = ledger or acceptance-criteria file error (cannot evaluate)

param(
    [Parameter(Mandatory=$true)]
    [string]$LedgerPath,

    [string]$AcceptanceCriteriaPath,

    # Comma-separated trusted verifier identities. Empty = no allowlist check.
    [string]$TrustedVerifiers = '',

    [switch]$AllowSelfVerification
)

$TrustedVerifierList = @()
if (-not [string]::IsNullOrWhiteSpace($TrustedVerifiers)) {
    $TrustedVerifierList = @($TrustedVerifiers.Split(',') | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne '' })
}

$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

$blockers = New-Object System.Collections.ArrayList
function Add-Blocker([string]$code, [string]$detail) {
    [void]$blockers.Add([pscustomobject]@{ Code = $code; Detail = $detail })
}

# ---------------------------------------------------------------- ledger file
if (-not (Test-Path -LiteralPath $LedgerPath)) {
    Write-Output "LEDGER NOT FOUND: $LedgerPath"
    Write-Output "COMPLETION BLOCKED: Cannot verify without evidence ledger."
    exit 2
}

$ledgerContent = Get-Content -LiteralPath $LedgerPath -Raw
if ($null -eq $ledgerContent) { $ledgerContent = "" }

Write-Output "=== Completion Gate ==="
Write-Output "Timestamp: $timestamp"
Write-Output "Ledger: $LedgerPath"

# ------------------------------------------------------------ entry splitting
# An entry starts at a "### [" heading. Everything before the first heading is
# preamble and is not an entry.
$entryPattern = '(?ms)^###\s*\[[^\]]*\]\s*(.*?)(?=^###\s*\[|\z)'
$entryMatches = [regex]::Matches($ledgerContent, $entryPattern)

if ($entryMatches.Count -eq 0) {
    Add-Blocker "EMPTY_LEDGER" "ledger contains no evidence entries"
}

$selfPattern = '^(self|self-review|self review|agent-self|agent self|none|n/a|tbd|-)?\s*(\(.*\))?$'
$placeholderPattern = '^(none|n/a|tbd|todo|-|criterion not defined|missing)\s*$'
$isoPattern = '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$'

function Get-Field([string]$body, [string]$name) {
    $fm = [regex]::Match($body, "(?m)^\s*-\s*$([regex]::Escape($name))\s*:\s*(.*)$")
    if ($fm.Success) { return $fm.Groups[1].Value.Trim() }
    return $null
}

$index = 0
foreach ($m in $entryMatches) {
    $index++
    $body = $m.Groups[1].Value
    $label = "entry#$index"

    $classification = Get-Field $body "Classification"
    $traceability   = Get-Field $body "Traceability"
    $verifiedBy     = Get-Field $body "Verified by"
    $entryTimestamp = Get-Field $body "Timestamp"

    # --- required fields (presence is necessary, never sufficient)
    if ([string]::IsNullOrWhiteSpace($classification)) { Add-Blocker "MALFORMED" "$label missing Classification" }
    if ([string]::IsNullOrWhiteSpace($traceability))   { Add-Blocker "MALFORMED" "$label missing Traceability" }
    if ([string]::IsNullOrWhiteSpace($verifiedBy))     { Add-Blocker "MALFORMED" "$label missing Verified by" }

    # --- classification must be exactly VERIFIED
    if (-not [string]::IsNullOrWhiteSpace($classification) -and $classification -ne 'VERIFIED') {
        Add-Blocker "UNSUPPORTED_CLASSIFICATION" "$label classification '$classification' is not VERIFIED"
    }

    # --- traceability content must be real, not a placeholder
    if (-not [string]::IsNullOrWhiteSpace($traceability) -and $traceability -match $placeholderPattern) {
        Add-Blocker "UNTRACEABLE" "$label traceability is a placeholder ('$traceability')"
    }

    # --- timestamp must be ISO-8601 when supplied
    if (-not [string]::IsNullOrWhiteSpace($entryTimestamp) -and $entryTimestamp -notmatch $isoPattern) {
        Add-Blocker "INVALID_TIMESTAMP" "$label timestamp '$entryTimestamp' is not ISO-8601"
    }

    # --- artifact hashes must be well formed when claimed
    if (-not [string]::IsNullOrWhiteSpace($traceability)) {
        foreach ($hm in [regex]::Matches($traceability, 'sha256:\s*([0-9a-fA-F]+)')) {
            if ($hm.Groups[1].Value.Length -ne 64) {
                Add-Blocker "INVALID_ARTIFACT_HASH" "$label sha256 digest is $($hm.Groups[1].Value.Length) hex chars, expected 64"
            }
        }
    }

    # --- verifier identity: never self, and trusted when a list is supplied
    if (-not [string]::IsNullOrWhiteSpace($verifiedBy)) {
        $isSelf = $verifiedBy -match $selfPattern
        if ($isSelf -and -not $AllowSelfVerification) {
            Add-Blocker "SELF_VERIFICATION" "$label verified by '$verifiedBy' (self-verification is not independent)"
        }
        if ($TrustedVerifierList.Count -gt 0) {
            $trusted = $false
            foreach ($v in $TrustedVerifierList) {
                if ($verifiedBy -like "*$v*") { $trusted = $true; break }
            }
            if (-not $trusted) {
                Add-Blocker "UNTRUSTED_VERIFIER" "$label verifier '$verifiedBy' is not in the trusted verifier set"
            }
        }
    }
}

# ------------------------------------------------------- acceptance criteria
if ([string]::IsNullOrWhiteSpace($AcceptanceCriteriaPath)) {
    Add-Blocker "MISSING_ACCEPTANCE_CRITERIA" "no acceptance criteria supplied; completion cannot be judged"
} elseif (-not (Test-Path -LiteralPath $AcceptanceCriteriaPath)) {
    Write-Output "ACCEPTANCE CRITERIA NOT FOUND: $AcceptanceCriteriaPath"
    Write-Output "COMPLETION BLOCKED: Cannot verify without acceptance criteria."
    exit 2
} else {
    $criteriaContent = Get-Content -LiteralPath $AcceptanceCriteriaPath -Raw
    if ($null -eq $criteriaContent) { $criteriaContent = "" }

    $unchecked = [regex]::Matches($criteriaContent, '\[[^xX]\]')
    if ($unchecked.Count -gt 0) {
        Add-Blocker "UNCHECKED_CRITERIA" "$($unchecked.Count) acceptance criteria unchecked"
    }

    $criteriaUnverified = [regex]::Matches($criteriaContent, '(?m)^\s*-\s*Classification:\s*(NOT_CHECKED|INFERRED|EXECUTED_UNVERIFIED|FAILED|BLOCKED)')
    if ($criteriaUnverified.Count -gt 0) {
        Add-Blocker "UNVERIFIED_CRITERIA" "$($criteriaUnverified.Count) acceptance criteria not VERIFIED"
    }

    if ($criteriaContent -notmatch '(?m)^\s*-\s*Classification:\s*VERIFIED') {
        Add-Blocker "MISSING_ACCEPTANCE_CRITERIA" "acceptance criteria file declares no VERIFIED criterion"
    }
}

# ------------------------------------------------------------------- verdict
Write-Output "Entries evaluated: $($entryMatches.Count)"
Write-Output "Blockers: $($blockers.Count)"
Write-Output ""

if ($blockers.Count -gt 0) {
    Write-Output "COMPLETION BLOCKED: $($blockers.Count) blocker(s)."
    foreach ($b in $blockers) {
        Write-Output "  - [$($b.Code)] $($b.Detail)"
    }
    Write-Output ""
    Write-Output "Resolve every blocker before declaring completion."
    exit 1
}

Write-Output "COMPLETION ALLOWED: every entry independently validated and all acceptance criteria VERIFIED."
exit 0
