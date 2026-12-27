# OS-01 fixture test: effective rights are evaluated for the SID that is asked
# about, not for the identity that happens to be running the probe.
#
# This is a real Windows DACL check. It creates a temporary file, grants
# FullControl to BUILTIN\Users and nothing to BUILTIN\Guests, then evaluates the
# same rights for both SIDs. A probe that ignored its -Sid parameter would return
# the same answer twice; the test fails in that case.
#
# No elevation, no account creation, no service installation and no change to any
# existing host security configuration: the only ACL it writes is on a file it
# created under the current user's temp directory, and it removes it afterwards.

[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'acl-common.ps1')

$usersSid = 'S-1-5-32-545'
$guestsSid = 'S-1-5-32-546'
$rights = @('Write', 'Delete', 'ChangePermissions', 'TakeOwnership')

$dir = Join-Path ([IO.Path]::GetTempPath()) ("conductor-os01-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$target = Join-Path $dir 'fixture.key'
Set-Content -LiteralPath $target -Value 'fixture' -Encoding ASCII

try {
  $acl = Get-Acl -LiteralPath $target
  $acl.SetAccessRuleProtection($true, $false)
  foreach ($ace in @($acl.Access)) { $acl.RemoveAccessRule($ace) | Out-Null }
  $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
    (New-Object System.Security.Principal.SecurityIdentifier($usersSid)),
    [System.Security.AccessControl.FileSystemRights]::FullControl,
    [System.Security.AccessControl.AccessControlType]::Allow)
  $acl.AddAccessRule($rule)
  Set-Acl -LiteralPath $target -AclObject $acl

  $forUsers = Get-NativeEffectiveRights -Path $target -Rights $rights -Sid $usersSid
  $forGuests = Get-NativeEffectiveRights -Path $target -Rights $rights -Sid $guestsSid
  $forCurrent = Get-NativeEffectiveRights -Path $target -Rights $rights

  $incomplete = Get-EffectiveRightsForIdentity -Path $target -Identity 'BUILTIN\Guests' -Rights $rights -GroupsEstablished $false
  $complete = Get-EffectiveRightsForIdentity -Path $target -Identity 'BUILTIN\Users' -Rights $rights -GroupsEstablished $true

  $asymmetric = ($forUsers.map['Write'] -eq 'allowed') -and ($forGuests.map['Write'] -eq 'denied')
  $currentFlagged = ($forCurrent.evaluatedCurrentToken -eq $true)
  $incompleteFailsClosed = ($incomplete.ok -eq $false) -and ($incomplete.complete -eq $false)
  $completeOk = ($complete.ok -eq $true) -and ($complete.complete -eq $true) -and ($complete.map['Write'] -eq 'allowed')

  $result = [ordered]@{
    ok = ($asymmetric -and $currentFlagged -and $incompleteFailsClosed -and $completeOk)
    code = if ($asymmetric -and $currentFlagged -and $incompleteFailsClosed -and $completeOk) { 'OS01_IDENTITY_EVALUATION_VERIFIED' } else { 'OS01_IDENTITY_EVALUATION_FAILED' }
    usersWrite = $forUsers.map['Write']
    guestsWrite = $forGuests.map['Write']
    usersEvaluatedSid = $forUsers.sid
    guestsEvaluatedSid = $forGuests.sid
    currentTokenFlagged = $currentFlagged
    incompleteFailsClosed = $incompleteFailsClosed
    completeEstablished = $completeOk
    asymmetric = $asymmetric
  }
  Write-Output ($result | ConvertTo-Json -Compress)
  if (-not $result.ok) { exit 1 }
} finally {
  Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
}
