# r10 — A1/A2/A3 bounded results

Date: 2026-12-23. Freeze maintained. No production ACL applied, no firewall rule
created, no inference dispatched, no credential exposed, no plan or payment change.

---

## A2 — AppContainer probe: EXECUTED, CLEAN, non-elevated

Authorized run: `node scripts/iso/appcontainer-probe.js --approved`, exit 0.

```
probe name: conductor.probe.20261223133156
isAdmin: False
1. CreateAppContainerProfile hr=0x00000000
   sid: S-1-15-2-298393531-2793699247-2315559958-664389532-267131861-440989757-2105459206
2. Derive hr=0x00000000 match=True
3. GetAppContainerFolderPath hr=0x00000000 path=C:\Users\josho\AppData\Local\Packages\conductor.probe.20261223133156\AC
4. DeleteAppContainerProfile hr=0x00000000
5. post-delete derive hr=0x00000000 registryKeyExists=False
RESULT: PROBE CLEAN - profile created, used and removed
```

Before/after state (`evidence/appcontainer-probe-20261223/before.txt` vs `after.txt`),
`diff` reports **IDENTICAL**:

| Measure | Before | After |
|---|---|---|
| HKCU AppContainer storage | absent | absent |
| HKLM AppContainer storage | absent | absent |
| Outbound firewall rule count | 254 | 254 |
| Outbound rule-set hash | `3f57cfbb…08c1f` | `3f57cfbb…08c1f` |
| `%LOCALAPPDATA%\Packages` dirs | 75 | 75 |

No `conductor.probe.*` package directory remains.

### Classification (per instruction)

This proves **profile creation, SID derivation, folder resolution and removal work
without elevation**. It does **not** prove execution inside the container and does
**not** prove network isolation. Those remain unproven and are not claimed.

---

## A1 — Corrected elevated ACL procedure (fixture-verified, not applied)

### Two defects found and fixed by fixture testing

1. `Set-Acl` with `SetAccessRuleProtection` fails for directory ACLs without
   `SeSecurityPrivilege`: `The process does not possess the 'SeSecurityPrivilege'
   privilege which is required for this operation.` A non-admin cannot use it.
   **`icacls` works and is used throughout.**
2. A broad deny `(W,D)` also blocks `READ_CONTROL`, so the anchor becomes
   unreadable — unacceptable, since the anchor must stay readable. Denying
   `(WD,AD,WEA,WA,DE,DC)` preserves read but still allows rename, so the parent
   also needs a `(DC)` deny.

### Correction: `takeown /A` does not set SYSTEM as owner

`takeown /?` states: `/A  Gives ownership to the administrators`. It assigns
ownership to the **Administrators group**, not to `NT AUTHORITY\SYSTEM`. The
earlier procedure labelled this step "Ownership to SYSTEM", which was wrong.
The corrected procedure runs `takeown /F <path> /A` and then
`icacls <path> /setowner "NT AUTHORITY\SYSTEM"` to actually reach SYSTEM. This
matters because the whole point is that `josho` must not be able to re-ACL by
virtue of ownership; leaving the owner as Administrators still satisfies that
(`josho` is not an administrator), but the label must match the effect.

### Verified recipe (disposable fixture, `scripts/iso/acl-fixture-test.ps1`)

```
icacls $prot /inheritance:r
icacls $prot /grant "${me}:(OI)(CI)RX"
icacls $file /deny  "${me}:(WD,AD,WEA,WA,DE,DC)"
icacls $prot /deny  "${me}:(DC)"
```

Fixture results (`evidence/appcontainer-probe-20261223/acl-fixture-test.txt`):

```
NEG1 write: PASS (denied)
NEG2 delete file: PASS (denied)
NEG3 delete dir: PASS (denied)
NEG4 replace: PASS (denied)
hash unchanged: True
rollback applied via icacls
POS write after rollback: PASS (writable again)
fixture removed: True
```

Rollback (verified on the fixture):

```
icacls $file /remove:d $me
icacls $prot /remove:d $me
icacls $prot /grant "${me}:(OI)(CI)F"
```

### Production procedure for the operator (elevated), not yet applied

```powershell
$root = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability'
$prot = Join-Path $root 'anchor-protected'
$file = Join-Path $prot 'verifier-registry.anchor.json'
$me   = "$env:USERDOMAIN\$env:USERNAME"

# 0. Capture original ownership and security descriptor BEFORE any change.
$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$evid  = Join-Path $root "acl-baseline-$stamp"
New-Item -ItemType Directory -Path $evid -Force | Out-Null
(Get-Acl $root).Sddl      | Set-Content (Join-Path $evid 'root.sddl')
(Get-Acl $prot).Sddl      | Set-Content (Join-Path $evid 'prot.sddl')
(Get-Acl $file).Sddl      | Set-Content (Join-Path $evid 'file.sddl')
(Get-Acl $root).Owner     | Set-Content (Join-Path $evid 'root.owner')
(Get-Acl $prot).Owner     | Set-Content (Join-Path $evid 'prot.owner')
(Get-Acl $file).Owner     | Set-Content (Join-Path $evid 'file.owner')
(Get-FileHash $file -Algorithm SHA256).Hash.ToLower() | Set-Content (Join-Path $evid 'anchor.sha256')
if ((Get-Content (Join-Path $evid 'anchor.sha256')) -ne '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a') { throw 'anchor digest mismatch' }

# 1. Ownership: /A gives ownership to the ADMINISTRATORS GROUP, not SYSTEM.
#    To make SYSTEM the owner, follow /A with an explicit /setowner.
takeown /F $prot /A | Out-Null
takeown /F $file /A | Out-Null
icacls $prot /setowner "NT AUTHORITY\SYSTEM" | Out-Null
icacls $file /setowner "NT AUTHORITY\SYSTEM" | Out-Null

# 2. Inheritance off, josho read-only on the protected directory.
icacls $prot /inheritance:r
icacls $prot /grant "${me}:(OI)(CI)RX"
icacls $prot /grant "NT AUTHORITY\SYSTEM:(OI)(CI)F"
icacls $prot /grant "BUILTIN\Administrators:(OI)(CI)F"

# 3. Anchor file: deny write-ish rights, preserve read.
icacls $file /deny  "${me}:(WD,AD,WEA,WA,DE,DC)"
icacls $file /grant "${me}:R"

# 4. Parent: block delete-child so the protected directory cannot be removed.
icacls $root /deny "${me}:(DC)"
```

Verification as `josho` (all must fail, digest unchanged):

```powershell
$file = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\anchor-protected\verifier-registry.anchor.json'
try { Add-Content $file 'x'; 'FAIL write' } catch { 'PASS write denied' }
try { Remove-Item $file -Force; 'FAIL delete' } catch { 'PASS delete denied' }
try { Remove-Item (Split-Path $file) -Recurse -Force; 'FAIL dir delete' } catch { 'PASS dir delete denied' }
try { Move-Item $file (Join-Path (Split-Path $file) 'x.json') -Force; 'FAIL replace' } catch { 'PASS replace denied' }
(Get-FileHash $file -Algorithm SHA256).Hash.ToLower()
```

Rollback (elevated), restoring the captured descriptors:

```powershell
$root = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability'
$prot = Join-Path $root 'anchor-protected'
$file = Join-Path $prot 'verifier-registry.anchor.json'
$me   = "$env:USERDOMAIN\$env:USERNAME"
icacls $root /remove:d $me
icacls $file /remove:d $me
icacls $prot /remove:d $me
icacls $prot /grant "${me}:(OI)(CI)F"
icacls $root /grant "${me}:(OI)(CI)F"
# or restore exactly from the captured SDDL:
# $acl = Get-Acl $prot; $acl.SetSecurityDescriptorSddlForm((Get-Content "$evid\prot.sddl")); Set-Acl $prot $acl
```

**Not applied.** Requires operator execution with elevation.

---

## A3 — Groq read-only verification: entitlement NOT establishable via API

### Classification (final)

| Claim | Status |
|---|---|
| Groq model availability (`openai/gpt-oss-120b`) | **VERIFIED** — present in `GET /openai/v1/models` (200, 11 models) |
| Groq financial entitlement (free tier, no payment method) | **UNVERIFIED** — no documented API exposes it |
| OmniRoute Groq route (`omniroute/groq/openai/gpt-oss-120b`) | **UNCONFIGURED** — no `groq` provider in the OmniRoute catalog |
| Kilo native Groq provider (`groq/openai/gpt-oss-120b`) | **AVAILABLE** — see below |

Probing of undocumented billing endpoints has stopped. No further endpoint
guessing will be done; operator dashboard evidence is awaited.

### Kilo native Groq provider (read-only discovery)

`kilo models` on the verified 7.11.2 binary lists a native `groq` provider with
14 models, including an exact match for `groq/openai/gpt-oss-120b`:

```
groq/allam-2-7b
groq/canopylabs/orpheus-arabic-saudi
groq/canopylabs/orpheus-v1-english
groq/gemma2-9b-it
groq/llama-3.3-70b-versatile
groq/meta-llama/llama-prompt-guard-2-22m
groq/meta-llama/llama-prompt-guard-2-86m
groq/mixtral-8x7b-32768
groq/openai/gpt-oss-120b        <-- exact match, count = 1
groq/openai/gpt-oss-20b
groq/openai/gpt-oss-safeguard-20b
groq/qwen/qwen3.8-27b
groq/whisper-large-v3
groq/whisper-large-v3-turbo
```

Consequence: Kilo can address `groq/openai/gpt-oss-120b` through its own native
provider registry with **no production configuration change**. This removes the
OmniRoute gap as a blocker for a Kilo-backed dispatch, but it does **not** supply
financial entitlement — the same unverified tier question remains, and Kilo's
provider entry says nothing about billing.

### Authorized read-only calls made

| Call | Result |
|---|---|
| `GET /openai/v1/models` | `HTTP/1.1 200 OK`, 11 models |
| `openai/gpt-oss-120b` in response | **present** |
| `GET /openai/v1/billing` | 404 |
| `GET /openai/v1/account` | 404 |
| `GET /openai/v1/organization` | 404 |
| `GET /v1/billing` | 404 |
| `GET /openai/v1/credits` | 404 |
| `GET /openai/v1/usage` | 404 |

No rate-limit headers were returned on the models endpoint (they appear only on
inference responses, which were not dispatched). The API key was passed via the
environment variable and never printed.

### Conclusion

Groq exposes **no documented billing, account, organization, credit or usage
endpoint**. Account tier, payment status and quota behaviour **cannot be
established through the API**. Model availability is confirmed; entitlement is
not.

---

## A2b — AppContainer EXECUTION canary: prepared, NOT run

The lifecycle probe proved only create/derive/delete. It did not prove execution
inside the container or network denial. This canary closes that gap.

Files: `scripts/iso/appcontainer-exec-canary.ps1` (logic) and
`scripts/iso/appcontainer-exec-canary.js` (driver, refuses without `--approved`).

Mechanism: `InitializeProcThreadAttributeList` +
`UpdateProcThreadAttribute(PROC_THREAD_ATTRIBUTE_SECURITY_CAPABILITIES)` +
`CreateProcessW(EXTENDED_STARTUPINFO_PRESENT)` with the profile SID in a
`SECURITY_CAPABILITIES` struct. No module installed; `Add-Type` compiles in
memory.

Three measurements:

| Test | Command inside container | Meaning |
|---|---|---|
| T1 execution | `cmd.exe /c exit 7` | exit 7 proves a child ran inside the container |
| T2 network | `ping -n 1 -w 2000 1.1.1.1` → exit 10/11 | 11 = denied, 10 = allowed |
| T3 control | same ping outside the container | if the outside ping fails, T2 proves nothing |

T3 exists specifically so a T2 "denied" cannot be mistaken for containment when
the network was already down.

Syntax validated without execution:
`[Parser]::ParseFile(...)` → `PARSE: OK - 0 syntax errors`.

Driver refusal path verified: without `--approved` it exits 2 with
`refusing: pass --approved to run`.

**Not executed.** Requires approval.

### Approval required

Authorize one run of `node scripts/iso/appcontainer-exec-canary.js --approved`.
It creates one timestamped profile, runs three child processes, and deletes the
profile in a `finally` block.

### OmniRoute fallback inspection (read-only, unmodified)

`~/.omniroute/model-catalog.json`: 353 entries across `combo` (27),
`veoaifree-web` (4), `aihorde` (167), `openrouter` (134), `gemini` (9),
`cloudflare-ai` (7), `google` (5). **No `groq` provider and no `gpt-oss-120b`
entry.** No `fallback` key anywhere in the active catalog. Active config files
(`cli-token-salt.json`, `model-catalog.json`, `strict-test-guard.json`) contain no
fallback configuration; matches for "fallback" exist only under
`recovery-backup-20261221-085046/`.

Consequence: the registry route `omniroute/groq/openai/gpt-oss-120b` is **not
backed by any OmniRoute provider configuration**. It cannot be dispatched through
OmniRoute as configured, independent of entitlement.

### Dashboard evidence required from the operator

1. **Billing page** showing plan = Free and **no payment method on file**
   (screenshot or export). This is the preventive control: no payment method
   means no charge is possible.
2. **Limits page** showing the per-model RPM/TPM/RPD for `openai/gpt-oss-120b`,
   so the call budget can be set strictly below them.
3. **Usage page** showing zero spend to date for the current period.
4. Confirmation that no paid tier or auto-upgrade is enabled.

Items 1–3 are the minimum to convert `noPaidFallback` from assertion to evidence.

---

## Freeze status

`sha256sum -c baseline/freeze/r10-manifest.corrected.sha256` → exit 0, 6514/6514 OK.
Both ledgers and both Kilo configs unchanged. OmniRoute (16124, 17184) and Kilo
(17236) untouched. No residue from any fixture or probe.
