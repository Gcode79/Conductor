# Canonical JSON helpers shared by the trust-root probe and its self-test.
#
# The evidence signature is an HMAC over a canonical byte sequence. If PowerShell
# and Node.js disagree about that sequence by a single byte, every signature the
# probe produces is rejected by the validator -- or worse, a field could be
# dropped from one side without the other noticing. These helpers implement the
# same RFC 8259 escaping and the same ordered pair-list shape that
# JSON.stringify produces in Node, so the two sides can be compared directly.

function ConvertTo-CanonicalEscapedString([string]$s) {
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $s.ToCharArray()) {
    switch ($ch) {
      '"' { [void]$sb.Append('\"'); continue }
      '\' { [void]$sb.Append('\\'); continue }
      "`b" { [void]$sb.Append('\b'); continue }
      "`f" { [void]$sb.Append('\f'); continue }
      "`n" { [void]$sb.Append('\n'); continue }
      "`r" { [void]$sb.Append('\r'); continue }
      "`t" { [void]$sb.Append('\t'); continue }
      default {
        if ([int]$ch -lt 0x20) { [void]$sb.Append(('\u{0:x4}' -f [int]$ch)) } else { [void]$sb.Append($ch) }
      }
    }
  }
  return $sb.ToString()
}

function ConvertTo-CanonicalJsonString([string]$s) {
  if ($null -eq $s) { return 'null' }
  return '"' + (ConvertTo-CanonicalEscapedString $s) + '"'
}

function ConvertTo-CanonicalJsonStringArray([string[]]$items) {
  $parts = @()
  foreach ($i in $items) { $parts += (ConvertTo-CanonicalJsonString $i) }
  return '[' + ($parts -join ',') + ']'
}

function ConvertTo-CanonicalJsonRights($rights, [string[]]$order) {
  $parts = @()
  foreach ($k in $order) { $parts += ((ConvertTo-CanonicalJsonString $k) + ':' + (ConvertTo-CanonicalJsonString $rights[$k])) }
  return '{' + ($parts -join ',') + '}'
}

function ConvertTo-CanonicalJsonPair([string]$name, [string]$jsonValue) {
  return '[' + (ConvertTo-CanonicalJsonString $name) + ',' + $jsonValue + ']'
}

function Get-Sha256Hex([string]$text) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  return ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($text))) -replace '-', '').ToLower()
}
