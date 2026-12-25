param([string]$Out)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$hkcu = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\AppContainer\Storage'
$hklm = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\AppContainer\Storage'
$lines = @()

$hkcuExists = Test-Path $hkcu
$hkcuProfiles = ''
if ($hkcuExists) { $hkcuProfiles = ((Get-ChildItem $hkcu -ErrorAction SilentlyContinue).PSChildName -join ';') }
$lines += "HKCU_EXISTS=$hkcuExists"
$lines += "HKCU_PROFILES=$hkcuProfiles"

$hklmExists = Test-Path $hklm
$hklmProfiles = ''
if ($hklmExists) { $hklmProfiles = ((Get-ChildItem $hklm -ErrorAction SilentlyContinue).PSChildName -join ';') }
$lines += "HKLM_EXISTS=$hklmExists"
$lines += "HKLM_PROFILES=$hklmProfiles"

$fw = netsh advfirewall firewall show rule name=all dir=out 2>$null | Select-String 'Rule Name' | ForEach-Object { $_.Line.Trim() }
$lines += "FW_OUT_RULE_COUNT=" + $fw.Count
$joined = $fw -join "`n"
$sha = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($joined))
$lines += "FW_OUT_RULE_HASH=" + ([BitConverter]::ToString($sha).Replace('-', '').ToLower())

$pkg = Join-Path $env:LOCALAPPDATA 'Packages'
$pkgCount = 'absent'
if (Test-Path $pkg) { $pkgCount = (Get-ChildItem $pkg -Directory -ErrorAction SilentlyContinue).Count }
$lines += "PKG_DIRS=$pkgCount"

$lines | Set-Content -Path $Out -Encoding UTF8
$lines
