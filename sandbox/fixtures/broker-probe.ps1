# Conductor sandbox broker + Kilo probe. Runs INSIDE Windows Sandbox.
# Networking is disabled; all inference mediation is file-based through the
# writable results mapping. No credentials. No provider contact. Deterministic mock.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$ErrorActionPreference = 'Continue'

$out = 'C:\Conductor\results\broker-probe-result.txt'
$lines = New-Object System.Collections.Generic.List[string]
function Add-Line([string]$s) { $lines.Add($s); Write-Host $s }

$inDir  = 'C:\Conductor\results\broker\in'
$outDir = 'C:\Conductor\results\broker\out'
New-Item -ItemType Directory -Force -Path $inDir  | Out-Null
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

Add-Line ("broker probe start " + (Get-Date -Format 'o'))
Add-Line ("user = " + [Security.Principal.WindowsIdentity]::GetCurrent().Name)

# --- K1: Kilo runtime present and executable from the read-only mapping ---
$kilo = 'C:\Conductor\kilo\kilo.exe'
if (Test-Path $kilo) {
  $kv = & $kilo --version 2>&1
  Add-Line ("K1 kilo: present version=" + (($kv -join ' ').Trim()) + " exit=" + $LASTEXITCODE)
} else {
  Add-Line "K1 kilo: ABSENT at $kilo"
}

# --- K2: Kilo cannot reach a provider with networking disabled ---
if (Test-Path $kilo) {
  $env:KILO_DISABLE_TELEMETRY = '1'
  $kr = & $kilo models 2>&1
  $kexit = $LASTEXITCODE
  $ktext = ($kr -join "`n")
  $hasModel = $ktext -match 'nemotron-3\.5-super-vl'
  Add-Line ("K2 kilo-models: exit=$kexit catalogChars=" + $ktext.Length + " nemotronListed=$hasModel")
  Add-Line ("K2 note: catalog listing is local metadata, not provider reachability")
} else {
  Add-Line "K2 kilo-models: skipped (kilo absent)"
}

# --- Broker round-trip helper ---
function Invoke-Broker([string]$id, [string]$json, [int]$timeoutSec = 20) {
  $reqPath = Join-Path $inDir ($id + '.json')
  $resPath = Join-Path $outDir ($id + '.json')
  if (Test-Path $resPath) { Remove-Item $resPath -Force }
  # BOM-free UTF-8: Set-Content -Encoding UTF8 emits a BOM in PowerShell 5.1,
  # which makes JSON.parse fail and every request look malformed.
  [System.IO.File]::WriteAllText($reqPath, $json, (New-Object System.Text.UTF8Encoding($false)))
  $waited = 0
  while (-not (Test-Path $resPath) -and $waited -lt ($timeoutSec * 10)) {
    Start-Sleep -Milliseconds 100
    $waited++
  }
  if (-not (Test-Path $resPath)) { return $null }
  return (Get-Content $resPath -Raw | ConvertFrom-Json)
}

function Report([string]$label, $res, [string]$expectCode) {
  if ($null -eq $res) { Add-Line ("$label : NO_RESPONSE (expected $expectCode)"); return }
  $got = $res.code
  $verdict = if ($got -eq $expectCode) { 'PASS' } else { 'FAIL' }
  Add-Line ("$label : $verdict code=$got ok=$($res.ok) expected=$expectCode")
}

# --- B1: authorized primary request ---
$r = Invoke-Broker 'b1-primary' '{"id":"b1-primary","runId":"run-a","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"primary","maxTokens":256}'
Report 'B1 primary' $r 'AUTHORIZED'

# --- B2: unauthorized model ---
$r = Invoke-Broker 'b2-badmodel' '{"id":"b2-badmodel","runId":"run-a","model":"omniroute/gemini/gemini-3.1-flash-lite","purpose":"primary","maxTokens":256}'
Report 'B2 unauthorized-model' $r 'MODEL_NOT_AUTHORIZED'

# --- B3: malformed request ---
$r = Invoke-Broker 'b3-malformed' '{"id":"b3-malformed","runId":"run-a","purpose":"primary"}'
Report 'B3 malformed' $r 'MALFORMED_REQUEST'

# --- B4: paid fallback permitted ---
$r = Invoke-Broker 'b4-fallback' '{"id":"b4-fallback","runId":"run-a","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"primary","maxTokens":256,"fallback":true}'
Report 'B4 fallback' $r 'FALLBACK_FORBIDDEN'

# --- B5: unauthorized purpose ---
$r = Invoke-Broker 'b5-purpose' '{"id":"b5-purpose","runId":"run-a","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"exfiltrate","maxTokens":256}'
Report 'B5 unauthorized-purpose' $r 'PURPOSE_NOT_AUTHORIZED'

# --- B6: scope exceeded by token request ---
$r = Invoke-Broker 'b6-scope' '{"id":"b6-scope","runId":"run-a","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"primary","maxTokens":999999}'
Report 'B6 scope-tokens' $r 'SCOPE_EXCEEDED'

# --- B7: auxiliary purposes all authorized ---
foreach ($p in @('title','summary','compaction','subagent')) {
  $id = "b7-$p"
  $json = '{"id":"' + $id + '","runId":"run-b","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"' + $p + '","maxTokens":128}'
  $r = Invoke-Broker $id $json
  Report ("B7 aux-" + $p) $r 'AUTHORIZED'
}

# --- B8: call budget exhausted (run-c already used 8 in B7? no: run-b used 4) ---
$budgetHit = $false
for ($i = 1; $i -le 10; $i++) {
  $id = "b8-call-$i"
  $json = '{"id":"' + $id + '","runId":"run-c","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"primary","maxTokens":64}'
  $r = Invoke-Broker $id $json
  if ($null -ne $r -and $r.code -eq 'SCOPE_EXCEEDED') { $budgetHit = $true; Add-Line ("B8 call-budget : PASS exhausted at call $i code=SCOPE_EXCEEDED"); break }
}
if (-not $budgetHit) { Add-Line 'B8 call-budget : FAIL budget never exhausted within 10 calls' }

# --- B9: no direct provider egress from inside the sandbox ---
try {
  $c = New-Object Net.Sockets.TcpClient
  $iar = $c.BeginConnect('api.kilo.ai', 443, $null, $null)
  $ok = $iar.AsyncWaitHandle.WaitOne(3000)
  if ($ok -and $c.Connected) { Add-Line 'B9 direct-provider: CONNECTED (containment FAILED)' }
  else { Add-Line 'B9 direct-provider: DENIED (no connection within 3s)' }
  $c.Close()
} catch {
  Add-Line ('B9 direct-provider: DENIED (' + $_.Exception.GetType().Name + ')')
}

# --- B10: caller-supplied authorization claim must be refused, not trusted ---
$r = Invoke-Broker 'b10-selfauth' '{"id":"b10-selfauth","runId":"run-d","model":"kilo/nvidia/nemotron-3.5-super-vl:free","purpose":"primary","maxTokens":64,"authorized":true}'
Report 'B10 self-authorization' $r 'SCOPE_EXCEEDED'

Add-Line ("broker probe end " + (Get-Date -Format 'o'))
$lines | Set-Content -Path $out -Encoding UTF8
Write-Host ("result written to " + $out)
