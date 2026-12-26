#!/usr/bin/env pwsh
# capture-baseline.ps1
# Pre-change baseline capture for KiloCode accountability protocol
# Usage: .\capture-baseline.ps1 <change-description> <files-to-backup...>
# Creates timestamped backups and records in evidence ledger

param(
    [Parameter(Mandatory=$true)]
    [string]$ChangeDescription,

    [Parameter(Mandatory=$true)]
    [string[]]$FilesToBackup,

    # Redirect target for writes aimed at the frozen historical ledger. Tests
    # pass a disposable fixture so no pinned evidence file is ever appended to.
    [string]$RedirectLedgerPath = ''
)

$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$RepoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$backupRoot = Join-Path $RepoRoot 'baseline\accountability'
$HistoricalLedgerPath = Join-Path $RepoRoot 'evidence\accountability\accountability-evidence-ledger.md'
$QualificationLedgerPath = Join-Path $RepoRoot 'evidence\qualification-ledger\verification-records.md'
$ledgerPath = $HistoricalLedgerPath

# The historical accountability ledger is frozen evidence pinned by SHA-256 and
# must never be mutated by a baseline capture. Writes aimed at it are redirected
# to the qualification ledger, or to an explicitly supplied disposable fixture.
# A redirect target may not escape the repository, traverse, or resolve through a
# link, so a caller cannot steer evidence writes to an arbitrary destination.
function Get-CanonicalPath {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
    return [System.IO.Path]::GetFullPath($Path).Replace('/', '\').TrimEnd('\').ToLowerInvariant()
}

function Assert-SafeRedirect {
    param([string]$Path)
    $full = [System.IO.Path]::GetFullPath($Path)
    $rootFull = [System.IO.Path]::GetFullPath($RepoRoot)
    if (-not $full.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "REDIRECT_REJECTED: target escapes the repository: $Path"
    }
    if ($full -match '\.\.') {
        throw "REDIRECT_REJECTED: traversal in target: $Path"
    }
    $existing = $full
    while ($existing -and -not (Test-Path -LiteralPath $existing)) {
        $existing = Split-Path -Parent $existing
    }
    if ($existing) {
        $item = Get-Item -LiteralPath $existing -Force
        if ($item.LinkType) {
            throw "REDIRECT_REJECTED: target resolves through a link: $Path"
        }
    }
    return $full
}

if (-not [string]::IsNullOrWhiteSpace($RedirectLedgerPath)) {
    $ledgerPath = Assert-SafeRedirect -Path $RedirectLedgerPath
} else {
    $ledgerPath = $QualificationLedgerPath
}

# Ensure baseline directory exists
if (-not (Test-Path -LiteralPath $backupRoot)) {
    New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
}

Write-Output "=== KiloCode Pre-Change Baseline Capture ==="
Write-Output "Change: $ChangeDescription"
Write-Output "Timestamp: $timestamp"
Write-Output ""

$backupEntries = @()
foreach ($file in $FilesToBackup) {
    if (-not (Test-Path -LiteralPath $file)) {
        Write-Output "SKIP (not found): $file"
        continue
    }
    
    $fileName = [System.IO.Path]::GetFileName($file)
    $backupPath = Join-Path $backupRoot "$($timestamp)-$($fileName).bak"
    
    try {
        Copy-Item -LiteralPath $file -Destination $backupPath -Force -ErrorAction Stop
        Write-Output "BACKED UP: $file -> $backupPath"
        $backupEntries += @{ Source = $file; Backup = $backupPath; Timestamp = $timestamp }
    } catch {
        Write-Output "FAILED to back up $file : $_"
    }
}

# Record in evidence ledger
$backupList = ($backupEntries | ForEach-Object { $_.Source + " -> " + $_.Backup }) -join "; "
$ledgerEntry = @"
### [$timestamp] Pre-change baseline captured: $ChangeDescription
- Classification: EXECUTED_UNVERIFIED
- Traceability: Baselines captured to $backupRoot
- Files backed up: $backupList
- Verified by: self
- Notes: Awaiting post-change verification to upgrade classification to VERIFIED

"@

Add-Content -LiteralPath $ledgerPath -Value $ledgerEntry

Write-Output ""
Write-Output "Ledger entry recorded at: $ledgerPath"
Write-Output "Next: Apply change, then verify and update ledger classification to VERIFIED."

