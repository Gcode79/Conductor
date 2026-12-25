# run-environment.ps1 - launches one benchmark environment (A/B/C) for a frozen task.
#
# Isolation (verified 2026-12-22, evidence/isolation-3config/):
#   A (native)     : USERPROFILE/HOME -> session-state/iso/A   (no ECC, no Conductor)
#   B (ECC)        : real user profile (existing ECC installation, unmodified)
#   C (Conductor)  : USERPROFILE/HOME -> session-state/iso/C   (Conductor only, no ECC)
#
# Every environment goes through scripts/iso/conductor-benchmark.js, which applies
# the same transport-level guards; for C, Conductor owns planning/roles/dispatch/
# evidence/budgets/recovery/acceptance: Conductor runtime -> OpenCode adapter ->
# isolated OpenCode -> authorized zero-cost model.
#
# Live inference is GATED. Without -LiveInferenceApproved this refuses.
param(
  [Parameter(Mandatory)][ValidateSet('A', 'B', 'C')][string]$Environment,
  [Parameter(Mandatory)][string]$TaskFile,
  [int]$Trial = 1,
  [string]$Model = 'openrouter/nvidia/nemotron-3.5-super-vl:free',
  [switch]$LiveInferenceApproved
)
$ErrorActionPreference = 'Stop'
$root = 'C:\Users\josho\Conductor\Beta-0.2A'
Set-Location $root

if (-not $LiveInferenceApproved) {
  throw 'live inference is gated for this benchmark; pass -LiveInferenceApproved only after isolation, prerequisite corrections, adapter behavior and zero-cost safeguards are verified'
}
if (-not (Test-Path $TaskFile)) { throw "task file not found: $TaskFile" }

node scripts/iso/conductor-benchmark.js --env $Environment --task-file $TaskFile --trial $Trial --model $Model --live-approved
exit $LASTEXITCODE
