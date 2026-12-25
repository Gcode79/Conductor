#!/usr/bin/env pwsh
# capture-baseline.ps1
# Pre-change baseline capture for KiloCode accountability protocol
# Usage: .\capture-baseline.ps1 <change-description> <files-to-backup...>
# Creates timestamped backups and records in evidence ledger

param(
    [Parameter(Mandatory=$true)]
    [string]$ChangeDescription,

    [Parameter(Mandatory=$true)]
    [string[]]$FilesToBackup
)

$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupRoot = "C:\\Users\\josho\\Conductor\\Beta-0.2A\\baseline\\accountability"
$ledgerPath = "C:\\Users\josho\Conductor\Beta-0.2A\evidence\accountability\accountability-evidence-ledger.md"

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

