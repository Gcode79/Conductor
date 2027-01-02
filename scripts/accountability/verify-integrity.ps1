#!/usr/bin/env pwsh
# verify-integrity.ps1
# SHA-256 integrity verification with disposable rollback test
# Usage:
#   .\verify-integrity.ps1 --baseline <manifest-file>          # Verify current files against baseline
#   .\verify-integrity.ps1 --create-baseline <files...>        # Create SHA-256 baseline manifest
#   .\verify-integrity.ps1 --rollback-test <file> <backup>     # Disposable rollback test

param(
    [Parameter(Mandatory=$true)]
    [ValidateSet('create-baseline','verify','rollback-test')]
    [string]$Mode,

    [string[]]$Files,

    [string]$ManifestPath,

    [string]$BackupPath,

    # Ledger target. Defaults to the production evidence ledger; tests pass an
    # isolated fixture path so a test run never writes production evidence.
    [string]$LedgerPath = "C:\Users\josho\Conductor\Beta-0.2A\evidence\accountability\accountability-evidence-ledger.md"
)

# --- Deterministic module loading -------------------------------------------
# Get-FileHash / ConvertFrom-Json / ConvertTo-Json live in
# Microsoft.PowerShell.Utility. When launched from a PowerShell 7 session, a
# Windows PowerShell 5.1 child inherits PS7's session module path (captured
# at host startup, no $PSHOME\Modules entry for this host): Utility
# auto-load fails and the script dies mid-run ("The term 'Get-FileHash' is
# not recognized") leaving stdout empty. Editing $env:PSModulePath afterwards
# does not reliably re-target discovery either. So: repair the env path for
# child processes and, decisively, import Utility by explicit path from this
# host's own module directory, bypassing name-based discovery entirely.
# Only always-available cmdlets are used until the import.
$hostModuleDir = Join-Path $PSHOME 'Modules'
if (Test-Path -LiteralPath $hostModuleDir) {
    $modulePathParts = @($env:PSModulePath -split ';' | Where-Object { $_ })
    if ($modulePathParts -notcontains $hostModuleDir) {
        $env:PSModulePath = (@($hostModuleDir) + $modulePathParts) -join ';'
    }
}
$utilityManifest = Join-Path $hostModuleDir 'Microsoft.PowerShell.Utility\Microsoft.PowerShell.Utility.psd1'
if (Test-Path -LiteralPath $utilityManifest) {
    Import-Module $utilityManifest -Force -ErrorAction Stop
} else {
    Import-Module Microsoft.PowerShell.Utility -Force -ErrorAction Stop
}

$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"

# The historical accountability ledger is frozen evidence: it is pinned by
# SHA-256 and must never be mutated by a verification run. Any attempt to write
# to it is redirected to the separate qualification ledger, so verification is
# read-only with respect to the historical record.
$HistoricalLedgerPath = "C:\Users\josho\Conductor\Beta-0.2A\evidence\accountability\accountability-evidence-ledger.md"
$QualificationLedgerPath = "C:\Users\josho\Conductor\Beta-0.2A\evidence\qualification-ledger\verification-records.md"
$defaultVerifiedBy = "self (SHA-256 integrity check)"
$redirectedVerifiedBy = "verify-integrity.ps1 (SHA-256 integrity check)"
$script:verifiedBy = $defaultVerifiedBy

function Get-CanonicalPath {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
    return [System.IO.Path]::GetFullPath($Path).Replace('/', '\').TrimEnd('\').ToLowerInvariant()
}

function Resolve-LedgerTarget {
    param([string]$Path)
    $canonical = Get-CanonicalPath -Path $Path
    if ($canonical -eq (Get-CanonicalPath -Path $HistoricalLedgerPath)) {
        return $QualificationLedgerPath
    }
    return $Path
}

$ledgerPath = Resolve-LedgerTarget -Path $LedgerPath
if ((Get-CanonicalPath -Path $LedgerPath) -eq (Get-CanonicalPath -Path $HistoricalLedgerPath)) {
    $script:verifiedBy = $redirectedVerifiedBy
    Write-Host "LEDGER: historical ledger is frozen; verification record redirected to the qualification verification-records file"
}
$ledgerDir = Split-Path -Parent $ledgerPath
if ($ledgerDir -and -not (Test-Path -LiteralPath $ledgerDir)) {
    New-Item -ItemType Directory -Path $ledgerDir -Force | Out-Null
}

function Write-LedgerEntry {
    param([string]$Classification, [string]$Description, [string]$Traceability, [string]$Notes)
    $entry = @"
### [$timestamp] $Description
- Classification: $Classification
- Traceability: $Traceability
- Verified by: $script:verifiedBy
- Notes: $Notes

"@
    Add-Content -LiteralPath $ledgerPath -Value $entry
}

function Get-Sha256 {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    $hash = Get-FileHash -LiteralPath $Path -Algorithm SHA256
    return $hash.Hash
}

switch ($Mode) {
    'create-baseline' {
        if (-not $Files) { Write-Error "Files required for create-baseline mode" }
        $manifest = @{}
        foreach ($file in $Files) {
            if (-not (Test-Path -LiteralPath $file)) {
                Write-Output "SKIP (not found): $file"
                continue
            }
            $hash = Get-Sha256 -Path $file
            $manifest[$file] = $hash
            Write-Output "BASELINE: $file -> $hash"
        }
        if ($ManifestPath) {
            $manifest | ConvertTo-Json -Depth 10 | Out-File -FilePath $ManifestPath -Encoding utf8
            Write-Output "Manifest written to: $ManifestPath"
            Write-LedgerEntry -Classification "VERIFIED" -Description "SHA-256 baseline manifest created" -Traceability "$ManifestPath ($($manifest.Count) files)" -Notes "Integrity baseline for rollback verification"
        }
    }

    'verify' {
        if (-not $ManifestPath -or -not (Test-Path -LiteralPath $ManifestPath)) {
            Write-Error "Valid manifest required for verify mode"
        }
        $manifest = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
        $mismatches = @()

        # Canonicalise every manifest key so one file pinned twice under different
        # path spellings is detected. A conflicting duplicate is a hard failure:
        # silently selecting one of the two hashes would let a tampered artifact
        # hide behind the spelling that happens to match.
        $groups = @{}
        foreach ($file in $manifest.PSObject.Properties.Name) {
            $canonical = Get-CanonicalPath -Path $file
            if (-not $groups.ContainsKey($canonical)) { $groups[$canonical] = @() }
            $groups[$canonical] += @{ Key = $file; Hash = $manifest.$file }
        }

        $conflicts = @()
        foreach ($canonical in $groups.Keys) {
            $entries = $groups[$canonical]
            $distinct = @($entries | ForEach-Object { $_.Hash } | Sort-Object -Unique)
            if ($distinct.Count -gt 1) {
                $conflicts += @{ Canonical = $canonical; Entries = $entries }
            }
        }
        if ($conflicts.Count -gt 0) {
            foreach ($conflict in $conflicts) {
                $spellings = ($conflict.Entries | ForEach-Object { "$($_.Key)=$($_.Hash)" }) -join ' | '
                Write-Output "AMBIGUOUS: $($conflict.Canonical) pinned with conflicting hashes: $spellings"
            }
            Write-LedgerEntry -Classification "FAILED" -Description "SHA-256 manifest contains conflicting duplicate entries" -Traceability "$ManifestPath ($($conflicts.Count) ambiguous file(s))" -Notes "Conflicting duplicate manifest entries rejected; no hash was selected"
            Write-Output ""
            Write-Output "INTEGRITY CHECK FAILED: $($conflicts.Count) file(s) pinned with conflicting hashes. Refusing to select one."
            exit 1
        }

        foreach ($file in $manifest.PSObject.Properties.Name) {
            $expectedHash = $manifest.$file
            if (-not (Test-Path -LiteralPath $file)) {
                Write-Output "MISSING: $file"
                $mismatches += @{ File = $file; Reason = "MISSING"; Expected = $expectedHash; Actual = $null }
                continue
            }
            $actualHash = Get-Sha256 -Path $file
            if ($actualHash -ne $expectedHash) {
                Write-Output "TAMPERED: $file (expected $expectedHash, actual $actualHash)"
                $mismatches += @{ File = $file; Reason = "TAMPERED"; Expected = $expectedHash; Actual = $actualHash }
            } else {
                Write-Output "OK: $file"
            }
        }
        if ($mismatches.Count -gt 0) {
            Write-LedgerEntry -Classification "FAILED" -Description "SHA-256 integrity verification failed" -Traceability "$ManifestPath ($($mismatches.Count) files mismatched)" -Notes "Unauthorized modification detected; rollback required"
            Write-Output ""
            Write-Output "INTEGRITY CHECK FAILED: $($mismatches.Count) file(s) mismatched. Do not proceed without rollback."
            exit 1
        } else {
            Write-LedgerEntry -Classification "VERIFIED" -Description "SHA-256 integrity verification passed" -Traceability "$ManifestPath ($($manifest.Count) files verified)" -Notes "All files match baseline hashes"
            Write-Output ""
            Write-Output "INTEGRITY CHECK PASSED: all files match SHA-256 baseline."
            exit 0
        }
    }

    'rollback-test' {
        if (-not $Files -or $Files.Count -ne 1) { Write-Error "Exactly one file required for rollback-test mode" }
        if (-not $BackupPath -or -not (Test-Path -LiteralPath $BackupPath)) {
            Write-Error "Valid backup path required for rollback-test mode"
        }
        $targetFile = $Files[0]
        if (-not (Test-Path -LiteralPath $targetFile)) { Write-Error "Target file not found: $targetFile" }

        # Step 1: Record original hash
        $originalHash = Get-Sha256 -Path $targetFile
        $backupHash = Get-Sha256 -Path $BackupPath

        # Step 2: Tamper the target file (disposable - append a marker)
        $marker = "`n`n# ROLLBACK_TEST_MARKER_$timestamp"
        Add-Content -LiteralPath $targetFile -Value $marker
        $tamperedHash = Get-Sha256 -Path $targetFile

        # Step 3: Verify detection of tampering
        if ($tamperedHash -eq $originalHash) {
            Write-Output "ROLLBACK TEST FAILED: Tampering not detected (hash unchanged)"
            Write-LedgerEntry -Classification "FAILED" -Description "Rollback test: tampering not detected" -Traceability "$targetFile" -Notes "Integrity verification failed to detect modification"
            exit 1
        }
        Write-Output "Tampering detected: hash changed from $originalHash to $tamperedHash"

        # Step 4: Restore from backup
        Copy-Item -LiteralPath $BackupPath -Destination $targetFile -Force
        $restoredHash = Get-Sha256 -Path $targetFile

        # Step 5: Verify restoration
        if ($restoredHash -eq $originalHash) {
            Write-Output "Rollback successful: hash restored to $restoredHash"
            Write-LedgerEntry -Classification "VERIFIED" -Description "Rollback test: tampering detected and rolled back via SHA-256" -Traceability "$targetFile <- $BackupPath" -Notes "Disposable rollback test passed; integrity verification + restoration works"
            exit 0
        } else {
            Write-Output "ROLLBACK TEST FAILED: Restoration hash mismatch (expected $originalHash, actual $restoredHash)"
            Write-LedgerEntry -Classification "FAILED" -Description "Rollback test: restoration failed" -Traceability "$targetFile <- $BackupPath" -Notes "Backup restoration did not restore original hash"
            exit 1
        }
    }
}

