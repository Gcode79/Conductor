# Conductor Beta 0.2A - Runtime Investigation Script
# PowerShell script to investigate OpenCode runtime behavior

$root = 'C:\Users\josho\Conductor\Beta-0.2A'
$outFile = "$root\evidence\runtime-investigation.txt"

function Write-Result($message) {
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss.fff"
    "$timestamp | $message" | Out-File $outFile -Append
    Write-Host $message
}

"=== CONDUCTOR BETA 0.2A - RUNTIME INVESTIGATION ===" | Out-File $outFile
Get-Date | Out-File $outFile -Append

# Test 1: Check opencode CLI version and help
Write-Output "=== TEST 1: OpenCode CLI help ===" | Out-File $outFile -Append
opencode --help 2>&1 | Out-File $outFile -Append

# Test 2: Check opencode config
Write-Output "" | Out-File $outFile -Append
Write-Output "=== TEST 2: OpenCode debug config ===" | Out-File $outFile -Append
opencode debug config 2>&1 | Out-File $outFile -Append

# Test 3: Check ECC install state
Write-Output "" | Out-File $outFile -Append
Write-Output "=== TEST 3: ECC install state ===" | Out-File $outFile -Append
Get-Content "C:\Users\josho\.config\opencode\ecc-install-state.json" | Out-File $outFile -Append

# Test 4: Check permissions model
Write-Output "" | Out-File $outFile -Append
Write-Output "=== TEST 4: Permission rules ===" | Out-File $outFile -Append
$cfg = Get-Content "C:\Users\josho\.config\opencode\opencode.json" -Raw | ConvertFrom-Json
$cfg.permissions | ForEach-Object { "  $($_.action): $($_.resource) -> $($_.effect)" } | Out-File $outFile -Append

# Test 5: Check if graphify is denied
Write-Output "" | Out-File $outFile -Append
Write-Output "=== TEST 5: Permission check - graphify deny rule ===" | Out-File $outFile -Append
$graphifyDeny = $cfg.permissions | Where-Object { $_.action -like 'tool.use' -and $_.resource -like 'bash:graphify*' -and $_.effect -eq 'deny' }
"Graphify deny rules count: $($graphifyDeny.Count)" | Out-File $outFile -Append
$graphifyDeny | ForEach-Object { "  $($_.action): $($_.resource) -> $($_.effect)" } | Out-File $outFile -Append

# Test 6: Try to launch OpenCode with a session
Write-Output "" | Out-File $outFile -Append
Write-Output "=== TEST 6: OpenCode run test ===" | Out-File $outFile -Append
try {
    $result = opencode run --session ses-beta-test-001 "Say hello in one word" 2>&1 | Select-Object -First 5
    $result | Out-File $outFile -Append
} catch {
    "ERROR: $($_.Exception.Message)" | Out-File $outFile -Append
}

# Test 7: Check if graphify command is blocked
Write-Output "" | Out-File $outFile -Append
Write-Output "=== TEST 7: graphify deny rule test ===" | Out-File $outFile -Append
try {
    $out2 = opencode run --session ses-beta-002 "Run the command: graphify --version" 2>&1 | Select-Object -First 5
    $out2 | Out-File $outFile -Append
} catch {
    "ERROR: $($_.Exception.Message)" | Out-File $outFile -Append
}

"=== END OF RUNTIME INVESTIGATION ===" | Out-File $outFile -Append
Get-Date | Out-File $outFile -Append

"Investigation complete. Results written to $outFile"