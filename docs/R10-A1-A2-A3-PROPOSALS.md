# r10 freeze — A1 elevated ACL procedure and A2 AppContainer feasibility

Date: 2026-12-23. Nothing applied. No ACL changed, no account or permission
modified, no firewall rule created, no software installed, no inference
dispatched.

---

## A1 — Exact elevated ACL procedure (for operator approval)

### Target

`C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\anchor-protected\`
containing `verifier-registry.anchor.json`
(current digest `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a`).

### Measured starting state

`baseline\accountability` ACL: `NT AUTHORITY\SYSTEM` FullControl,
`BUILTIN\Administrators` FullControl, `ASUSTUFLAPTOP\josho` FullControl.
Current identity `ASUSTUFLAPTOP\josho`, `IsInRole(Administrator)` = `False`.

### Procedure (run elevated, in this order)

```powershell
$root  = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability'
$prot  = Join-Path $root 'anchor-protected'
$file  = Join-Path $prot 'verifier-registry.anchor.json'

# 0. Precondition: anchor exists and matches the frozen digest.
if (-not (Test-Path $file)) { throw 'anchor missing' }
$pre = (Get-FileHash $file -Algorithm SHA256).Hash.ToLower()
if ($pre -ne '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a') { throw "anchor digest mismatch: $pre" }

# 1. Ownership: SYSTEM owns the protected directory, so josho cannot
#    re-ACL it by virtue of ownership (WRITE_DAC is not implied by ownership
#    once the owner is changed away from josho).
$acl = New-Object System.Security.AccessControl.DirectorySecurity
$acl.SetOwner([System.Security.Principal.NTAccount]'NT AUTHORITY\SYSTEM')

# 2. Inheritance: disable inheritance and drop inherited ACEs, so the parent's
#    josho FullControl does not flow down.
$acl.SetAccessRuleProtection($true, $false)

# 3. Grants: SYSTEM and Administrators full; josho read+execute only.
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule(
  'NT AUTHORITY\SYSTEM','FullControl','ContainerInherit,ObjectInherit','None','Allow')))
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule(
  'BUILTIN\Administrators','FullControl','ContainerInherit,ObjectInherit','None','Allow')))
$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule(
  'ASUSTUFLAPTOP\josho','ReadAndExecute','ContainerInherit,ObjectInherit','None','Allow')))
Set-Acl -Path $prot -AclObject $acl

# 4. Parent-directory deletion rights: josho holds FullControl on $root, which
#    includes DELETE_CHILD, so josho could delete the protected subdirectory
#    outright. Remove only DELETE_CHILD/DELETE from josho on the PARENT, leaving
#    the rest of the parent's permissions intact.
$pacl = Get-Acl $root
$josho = New-Object System.Security.Principal.NTAccount('ASUSTUFLAPTOP\josho')
$pacl.Access | Where-Object { $_.IdentityReference -eq $josho -and $_.AccessControlType -eq 'Allow' } |
  ForEach-Object { [void]$pacl.RemoveAccessRule($_) }
$pacl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule(
  $josho,'Modify','ContainerInherit,ObjectInherit','None','Allow')))
Set-Acl -Path $root -AclObject $pacl

# 5. Anchor-path replacement: deny josho write on the file itself so the file
#    cannot be swapped even if directory rights were regained.
$facl = Get-Acl $file
$facl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule(
  'ASUSTUFLAPTOP\josho','WriteData,AppendData,WriteAttributes,WriteExtendedAttributes,Delete','None','None','Deny')))
Set-Acl -Path $file -AclObject $facl
```

### Verification (non-elevated, run as josho — must all fail)

```powershell
$file = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\anchor-protected\verifier-registry.anchor.json'
try { Add-Content $file 'x'; 'FAIL: write succeeded' } catch { "PASS write denied: $($_.Exception.GetType().Name)" }
try { Remove-Item $file -Force; 'FAIL: delete succeeded' } catch { "PASS delete denied" }
try { Remove-Item (Split-Path $file) -Recurse -Force; 'FAIL: dir delete succeeded' } catch { "PASS dir delete denied" }
(Get-FileHash $file -Algorithm SHA256).Hash.ToLower()   # must still be 4e587d78...
```

### Rollback (elevated)

```powershell
$root = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability'
$prot = Join-Path $root 'anchor-protected'
icacls $prot /inheritance:e
icacls $prot /grant "ASUSTUFLAPTOP\josho:(OI)(CI)F"
icacls $root /grant "ASUSTUFLAPTOP\josho:(OI)(CI)F"
icacls (Join-Path $prot 'verifier-registry.anchor.json') /remove:d "ASUSTUFLAPTOP\josho"
```

### Approval required

Confirm the elevated procedure may be run. I cannot run it: `josho` is not an
administrator, and the standing constraint forbids account/permission changes
without approval.

---

## A2 — AppContainer feasibility (selected approach, evaluated)

### Correction to the previous determination

The earlier conclusion — "AppContainer requires administrator privileges" — was
**wrong**. It rested on the absence of a PowerShell cmdlet, which says nothing
about the native API. Microsoft's documentation states `CreateAppContainerProfile`
is designed for standard users, creates per-user storage under `%LOCALAPPDATA%`,
and requires no elevation when the caller creates a profile for its own identity;
minimum supported client is Windows 8. Elevation is only implicated for
cross-user impersonation, where the firewall registration step can return
`E_ACCESSDENIED`.

### Measured evidence (non-elevated, this session)

| Check | Result |
|---|---|
| `userenv.dll` loaded | True |
| export `CreateAppContainerProfile` | **present** |
| export `DeriveAppContainerSidFromAppContainerName` | **present** |
| export `DeleteAppContainerProfile` | **present** |
| export `GetAppContainerFolderPath` | **present** |
| `DeriveAppContainerSidFromAppContainerName('conductor.probe.derive')` | `hr=0x00000000`, SID derived |
| derived SID | `S-1-15-2-2526616167-2167828259-3845072861-3323704064-2176528932-3226714001-190961730` |
| `isAdmin` | **False** |
| HKCU AppContainer storage key | absent (no profiles yet) |
| HKLM AppContainer storage key | absent |
| `%LOCALAPPDATA%\Packages` present and writable | True |

The derive call is non-persistent — it computes a SID from a name and creates
nothing — so it was safe to run without approval and it already proves the
non-elevated API path works.

### Determination: VIABLE, non-elevated

AppContainer is feasible for Conductor without administrator rights. The
remaining unknown is only whether `CreateAppContainerProfile` itself succeeds in
this specific environment (profile loaded, no group-policy block), which the
bounded probe answers.

### Bounded reversible probe — prepared, NOT run

`scripts/iso/appcontainer-probe.ps1`, driven by
`scripts/iso/appcontainer-probe.js` (refuses without `--approved`).

Sequence: create a timestamped profile `conductor.probe.<yyyyMMddHHmmss>` →
derive and compare the SID → resolve the folder path → delete the profile →
re-derive and confirm the registry key is gone. It prints `PROBE CLEAN` or
`RESIDUE`.

Reversibility: `DeleteAppContainerProfile` removes the registry key and the
per-user storage folder; step 5 proves removal; the timestamped name cannot
collide with a real profile. No module is installed (`Add-Type` compiles in
memory). No firewall rule is created by the script.

One side effect to approve: `CreateAppContainerProfile` may register a firewall
entry for the profile SID, which `DeleteAppContainerProfile` removes. That is the
only persistent touch and it is undone in the same run.

### Approval required

Authorize one run of `node scripts/iso/appcontainer-probe.js --approved`.
Nothing runs until you say so.

### Effect on Kilo and OmniRoute

None. No shared executable is modified, no firewall rule is added by the probe,
and neither existing service is touched (OmniRoute 16124/17184, Kilo 17236
remain untouched).

---

## A3 — Provider eligibility: strongest candidate and required evidence

Astro's historical audit is treated as **unavailable**. Searching has stopped.
`C:\Users\josho\omniroute-audit-20261222-final\REPORT.md` does not exist and the
directory is absent. No further search will be made, the provider audit was not
repeated, and no inference was dispatched.

### Current registry state (read-only, unchanged)

| Route | Class | noPaidFallback | Provenance source |
|---|---|---|---|
| `ollama-local/*` (3) | PREVENTIVE_LOCAL | true | `local-route:127.0.0.1` |
| `omniroute/openrouter/*:free` (4) | FREE_LABEL_ONLY | false | `omniroute-cost-ledger` |
| `omniroute/cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast` | FREE_LABEL_ONLY | false | `omniroute-audit` |
| `omniroute/nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b` | FREE_LABEL_ONLY | false | `omniroute-audit` |
| `omniroute/gemini/gemini-3.1-flash-lite` | BILLABLE | false | `financial-incident` |
| `omniroute/groq/openai/gpt-oss-120b` | UNVERIFIED | false | `omniroute-audit` |

All eleven carry `verifiedAt 2026-12-22T12:24:28-10:00` with `maxAgeMs 21600000`;
all are expired and none is eligible. No provenance was refreshed.

### Strongest candidate: `omniroute/groq/openai/gpt-oss-120b`

Chosen because it is the only route where a **structural** zero-spend control is
plausible rather than a label: if the Groq account has no payment method
attached, paid inference is impossible by construction, not by policy. The other
candidates fail on `noPaidFallback=false` with no provider-side control to cite,
and the OpenRouter routes sit on an account already over its purchased credits
(10 purchased, 10.18 used).

### Exact evidence required to establish zero incremental expenditure

1. **Billing state, read-only** — a `GET` to the provider's billing/subscription
   endpoint showing plan = free and **no payment method on file**. This is the
   preventive control: without a payment method no charge can be raised.
2. **Entitlement record** — the exact model id `openai/gpt-oss-120b` present in
   the account's entitled-models response, not merely in the public catalogue.
3. **Documented limits** — the per-model RPM/TPM/RPD figures, so Conductor's call
   budget can be set strictly below them and a limit breach cannot silently
   become a paid overage.
4. **Absence of paid fallback, evidenced** — the provider config and Conductor's
   registry both showing no fallback route, with `noPaidFallback` set to `true`
   only on the strength of that evidence, not by assertion.
5. **A citable provenance record** — `source` naming the endpoint actually read
   and a `verifiedAt` from that read. Freshness must come from a real
   verification, never from editing the timestamp.

Items 1–3 require authenticated read-only calls to Groq. That is a remote call
carrying the API key, which the auto-mode gate has previously refused and which
remains unauthorized. Item 4 is a local registry change and is also
unauthorized. Nothing has been attempted.

### Approval required

Authorize the read-only Groq billing and entitlement reads (items 1–3) by
replying "yes, run that command". Without them no route can pass the gate and A4
stays on hold.

---

## Manifest correction (authorized, completed)

| Artifact | Lines | SHA-256 |
|---|---|---|
| `baseline/freeze/r10-manifest.original.sha256` (preserved) | 6515 | `c9370e069e73261f8eb47e0328ca92b543363b4385c05b4f283039b958bfe84e` |
| `baseline/freeze/r10-manifest.corrected.sha256` (self-entry excluded) | 6514 | `95a3dc57c840411841d36fbaeaa6d3433fa9c26e2ee94022b8fb73784128f6ba` |

`sha256sum -c baseline/freeze/r10-manifest.corrected.sha256` → exit 0,
**6514 of 6514 OK**, zero failures.
