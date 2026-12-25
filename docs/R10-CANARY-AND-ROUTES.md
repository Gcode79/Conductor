# r10 — AppContainer execution canary results, ACL procedure, alternative routes

Date: 2026-12-23. Freeze maintained. No production ACL change, no firewall
change, no provider config change, no inference dispatched.

---

## 1. AppContainer execution canary — ALL SIX CHECKS PASS

Run: `node scripts/iso/appcontainer-exec-canary.js --approved`
Evidence: `evidence/appcontainer-canary-20261223/canary-run10.txt`
Profile: `conductor.exec.2026122313xxxx`, SID
`S-1-15-2-2106375014-835874916-1464101743-1619562651-1529141823-3709691206-2512094966`

| Test | Measurement | Verdict |
|---|---|---|
| T1 execution | `cmd.exe /c exit 7` → exit 7, pid 3800 | **EXECUTION CONFIRMED** |
| T2 token/SID | `IsAppContainer=True`, `TokenAppContainerSid` = profile SID, match=True | **TOKEN CONFIRMED** |
| T3 descendant | grandchild `conhost.exe` pid 16596, `IsAppContainer=True`, acSid match=True | **DESCENDANT CONTAINED** |
| T4 ICMP | `ping 1.1.1.1` → exit 11 | **ICMP DENIED** |
| T5 TCP/HTTPS | `curl https://example.com` → exit 51 | **TCP/HTTPS DENIED** |
| T6 controls | outside ICMP exit 0, outside TCP exit 0 | **BOTH CONTROLS VALID** |

Cleanup: `registryKeyExists=False`, `packageFolderExists=False`,
`canaryPidsStillAlive=` (empty), `CLEANUP: no canary process remains`.

### Four defects found and fixed during qualification

1. `whoami.exe` cannot execute inside the container (measured exit 21), and the
   AC folder is not writable by the container (exit 1). Token identity therefore
   had to be read externally.
2. `TOKEN_GROUPS.Groups` begins at offset 8 on x64, not 4. Reading at 4 produced
   garbage SID pointers and `ConvertSidToStringSid` failures.
3. `ping.exe` cannot run inside the container, so a `cmd /c ping` child exited
   instantly and `OpenProcess` returned `ERROR_INVALID_PARAMETER` (87). Replaced
   with a cmd-internal busy loop that spawns nothing.
4. The profile SID is **not** in `TokenGroups` and **not** in
   `TokenRestrictedSids` (both measured empty of it). It is only in
   `TokenAppContainerSid` (class 31). Checking groups alone would have produced a
   false "escaped" verdict.

### State comparison (requirement 5)

| Item | Pre | Post |
|---|---|---|
| Outbound firewall rules | 254 | 254, file **IDENTICAL** |
| Inbound firewall rules | 379 | 379, file **IDENTICAL** |
| HKCU AppContainer storage | absent | absent |
| HKLM AppContainer storage | absent | absent |
| node processes | 2 (16124, 17184) | 2, same PIDs, same start times |
| kilo process | 1 (17236) | 1, same PID, same start time |

OmniRoute and Kilo were unaffected.

---

## 2. Elevated ACL procedure (NOT applied)

Target: `baseline\accountability\anchor-protected\verifier-registry.anchor.json`
(digest `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a`).

### Correction: `takeown /A`

`takeown /?` states `/A  Gives ownership to the administrators`. It assigns
ownership to the **Administrators group**, not `NT AUTHORITY\SYSTEM`. The earlier
procedure mislabelled this. Corrected below.

### Step 0 — capture original ownership and security descriptors

```powershell
$root = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability'
$prot = Join-Path $root 'anchor-protected'
$file = Join-Path $prot 'verifier-registry.anchor.json'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$cap = Join-Path $root "acl-capture-$stamp"
New-Item -ItemType Directory -Path $cap -Force | Out-Null
foreach ($p in @($root, $prot, $file)) {
  $tag = ($p -replace '[\\:]','_')
  (Get-Acl $p).Sddl | Set-Content (Join-Path $cap "$tag.sddl")
  (Get-Acl $p).Owner | Set-Content (Join-Path $cap "$tag.owner")
}
if ((Get-FileHash $file -Algorithm SHA256).Hash.ToLower() -ne '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a') { throw 'anchor digest mismatch' }
```

### Step 1 — ownership

```powershell
takeown /F $prot /A | Out-Null
takeown /F $file /A | Out-Null
icacls $prot /setowner "NT AUTHORITY\SYSTEM" | Out-Null
icacls $file /setowner "NT AUTHORITY\SYSTEM" | Out-Null
```

### Step 2 — inheritance and grants

`Set-Acl` with `SetAccessRuleProtection` fails without `SeSecurityPrivilege`
(measured), so `icacls` is used.

```powershell
icacls $prot /inheritance:r
icacls $prot /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)F" "ASUSTUFLAPTOP\josho:(OI)(CI)RX"
icacls $file /inheritance:r
icacls $file /grant:r "NT AUTHORITY\SYSTEM:F" "BUILTIN\Administrators:F" "ASUSTUFLAPTOP\josho:RX"
```

### Step 3 — deny write and delete, preserving read

A broad `(W,D)` deny also blocks `READ_CONTROL`, making the anchor unreadable
(measured). The precise set is used instead.

```powershell
icacls $file /deny "ASUSTUFLAPTOP\josho:(WD,AD,WEA,WA,DE,DC)"
icacls $prot /deny "ASUSTUFLAPTOP\josho:(DC)"
```

### Verification (non-elevated, must all fail)

```powershell
try { Add-Content $file 'x'; 'FAIL write' } catch { 'PASS write denied' }
try { Remove-Item $file -Force; 'FAIL delete' } catch { 'PASS delete denied' }
try { Rename-Item $file "$file.bak"; 'FAIL rename' } catch { 'PASS rename denied' }
try { Remove-Item $prot -Recurse -Force; 'FAIL dir delete' } catch { 'PASS dir delete denied' }
Get-Content $file -Raw | Out-Null; 'PASS read still works'
(Get-FileHash $file -Algorithm SHA256).Hash.ToLower()   # must be unchanged
```

Fixture-verified: all four negatives denied, read preserved, digest unchanged,
rollback restored writability, fixture removed.

### Rollback (elevated)

```powershell
icacls $file /remove:d "ASUSTUFLAPTOP\josho"
icacls $prot /remove:d "ASUSTUFLAPTOP\josho"
icacls $prot /inheritance:e
icacls $file /inheritance:e
icacls $prot /grant "ASUSTUFLAPTOP\josho:(OI)(CI)F"
icacls $file /grant "ASUSTUFLAPTOP\josho:F"
icacls $prot /setowner "ASUSTUFLAPTOP\josho"
icacls $file /setowner "ASUSTUFLAPTOP\josho"
```

Or restore exactly from the captured SDDL:
`icacls <path> /setowner <owner>` then `icacls <path> /restore <cap>`.

---

## 3. Alternative zero-cost routes through Kilo (Groq deprioritized)

Groq is not a Conductor dependency and is deprioritized. Read-only discovery:

### Kilo Gateway free models — 10 available

```
kilo/~recursive/flint-latest:free
kilo/liquid/lfm-3-1.7b:free
kilo/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free
kilo/nvidia/nemotron-3-ultra-550b-a55b:free
kilo/nvidia/nemotron-3.5-lightning:free
kilo/nvidia/nemotron-3.5-super-vl:free
kilo/particle-ai/particle-1:free
kilo/prime-intellect/intellect-4:free
kilo/recursive/flint-v1.1:free
kilo/scaledown/toolcall:free
```

### Existing credentials (`kilo auth list`, 5)

```
OpenCode api
OpenAI oauth
Atomic Chat api
omniroute api
Kilo managed account (personal)
```

### Strongest alternative route

**`kilo/nvidia/nemotron-3.5-super-vl:free` via the Kilo managed account.**

Rationale: it is served by Kilo Gateway under the existing managed account, so
no new account, no payment method and no provider configuration change is
needed; the `:free` suffix is a gateway-side zero-price route rather than a
third-party label; and `nemotron-3.5-super-vl` is the same family already
recorded in Conductor's registry, so tool-calling behaviour is comparable.

Second choice: `kilo/scaledown/toolcall:free`, whose name indicates a
tool-call-specialised route.

The OpenAI OAuth connection is **not** a zero-incremental-cost candidate: it is
a subscription entitlement whose overage behaviour is unknown, and `kilo stats`
shows 21.7M input / 291.2K output tokens already consumed, so it cannot be
treated as free without operator evidence.

### Minimum remaining evidence for qualification

1. Gateway-side zero-price confirmation for the chosen `:free` model — that the
   route bills at 0 and has no paid overflow.
2. Tool-calling support for that model (a capability flag or documented
   function-calling support), since Conductor requires real `tool_use` events.
3. Quota limits (requests/tokens per window) so the call budget can be set below
   them.
4. Confirmation that the Kilo managed account has no payment method attached, so
   a limit breach cannot become a charge.

Items 1–4 are read-only and none has been attempted.

---

## 4. Blocker matrix

| # | Blocker | Status | Blocks |
|---|---|---|---|
| B1 | Verifier anchor not independently protected | OPEN — procedure ready, needs elevated run | Production acceptance |
| B2 | Network containment for execution processes | **RESOLVED for AppContainer** — all six checks pass; not yet wired into Conductor's spawn path | Production activation |
| B3 | Zero-cost route eligibility | OPEN — 10 gateway free candidates identified, entitlement unverified | Any live dispatch |
| B4 | Controlled live qualification | OPEN — depends on B3 | Benchmark readiness |

## 5. Authorization requests

- **A1:** run the elevated ACL procedure in section 2.
- **A2:** approve wiring the AppContainer launcher into Conductor's spawn path
  (implementation work, currently frozen).
- **A3:** authorize read-only Kilo Gateway entitlement reads for
  `kilo/nvidia/nemotron-3.5-super-vl:free` (items 1–4 above).

Holds unchanged: live inference, A/B/C preflights, 27-trial benchmark, production
release, firewall/WFP, protected configs, accounts/permissions, OpenCode/Ollama
restoration, Graphify.
