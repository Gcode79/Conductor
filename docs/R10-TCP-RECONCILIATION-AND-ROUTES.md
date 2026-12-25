# r10 — TCP reconciliation, Kilo entitlement, spawn-path proposal, ACL procedure

Date: 2026-12-23. Freeze maintained. No live inference, no firewall change, no
payment change, no provider config change, no production activation.

---

## 1. Canary exit-code reconciliation — earlier verdicts were WRONG

The user required reconciling mapped exit codes with underlying errors. Doing so
overturned two earlier PASS verdicts.

### Measured launch behaviour inside the container

`scripts/iso/appcontainer-launch-probe.ps1`:

| Case | Inside | Outside |
|---|---|---|
| `cmd.exe /c exit /b 7` (builtin) | **exit 7** | — |
| `cmd.exe /c echo hi` (builtin) | **exit 0** | — |
| `cmd.exe /c whoami` | **exit 1** | exit 0 |
| `cmd.exe /c ping -n 1 127.0.0.1` | **exit 1** | exit 0 |
| `cmd.exe /c curl --version` | **exit 1** | exit 0 |
| `cmd.exe /c cmd.exe /c exit /b 5` | **exit 1** | — |

Builtins execute; **every external executable fails to launch** with exit 1, and
even a nested `cmd.exe` fails. Outside the container all of them succeed.

### Consequence

| Earlier verdict | Actual cause | Corrected verdict |
|---|---|---|
| T4 "ICMP DENIED" | `ping.exe` never launched | **UNPROVEN** |
| T5 "TCP/HTTPS DENIED" | `curl.exe` never launched | **UNPROVEN** |

The `&& exit 10 \|\| exit 11` mapping could not distinguish "network refused"
from "program never started". Both produced the failure branch.

### TCP probe, corrected

`scripts/iso/appcontainer-tcp-probe.ps1`, propagating curl's own exit code:

| Target | Inside | Outside |
|---|---|---|
| `http://1.1.1.1` (raw IP, no DNS, no TLS) | exit 1 | exit 0 |
| `https://1.1.1.1` (raw IP, TLS) | exit 1 | exit 0 |
| `https://example.com` (DNS) | exit 1 | exit 0 |
| `http://127.0.0.1:11434` (loopback) | exit 1 | exit 7 |

Exit 1 is cmd's launch-failure code, not curl's 6/7/28/35/60. **Genuine TCP
connection denial is therefore NOT demonstrated.** What is demonstrated is that
external executables cannot start inside the container, which blocks the
measurement rather than proving the control.

Two measurement defects were found and fixed en route: `%ERRORLEVEL%` expands at
parse time inside a single cmd line (always 0), and nested quotes made cmd exit 1
unconditionally.

### What would prove TCP denial

Grant the container read+execute on one directory holding a test binary (an ACL
change on a fixture directory, requiring approval), then re-run the raw-IP probe.
Until then TCP denial stays **UNPROVEN**.

---

## 2. Kilo Gateway entitlement — `kilo/nvidia/nemotron-3.5-super-vl:free`

Sources: `https://kilo.ai/docs/gateway/usage-and-billing`,
`https://kilo.ai/docs/getting-started/using-kilo-for-free`.

| Requirement | Finding | Status |
|---|---|---|
| Zero-cost entitlement | "Models tagged with `:free` carry a zero-dollar cost; usage is tracked by the Kilo AI Gateway, it is not billed to your account" | **VERIFIED (documented)** |
| Quota behaviour | Shared request allowance; on exhaustion HTTP **429 `rate_limit_exceeded`**; guidance is to switch free model | **VERIFIED (documented)** |
| Absence of paid fallback | Free models do not require credits, **but** background tasks (session titling) default to "Auto Small", which consumes credits, and may fall back to the primary model — charged if that model is paid | **RISK CONFIRMED** |
| Account payment status | Not exposed by any read-only interface; org guardrails require a positive org balance or requests fail with **402 `Organization Credits Required`** | **UNVERIFIED** |
| Tool capabilities | Not stated in either document; `kilo models` lists the id but no capability flags | **UNVERIFIED** |
| Auxiliary model calls | Titling uses small model; `subagent_model` also configured | **RISK CONFIRMED** |

### Paid-fallback risk in the live configuration

`~/.kilo/kilo.jsonc` currently sets:

```
"small_model":    "omniroute/gemini/gemini-3.1-flash-lite"
"subagent_model": "omniroute/gemini/gemini-3.1-flash-lite"
```

`omniroute/gemini/gemini-3.1-flash-lite` is classified **BILLABLE** in
Conductor's registry. Per the Kilo documentation this is exactly the
paid-fallback path: titling and subagent calls route to a billable model. A
zero-cost primary model alone does **not** make the route financially safe.

Correcting it means setting `small_model` and `subagent_model` to a `:free`
model — a protected configuration change, not authorized, not made.

### Minimum remaining evidence

1. Tool-calling support for `nemotron-3.5-super-vl:free` (capability flag or
   documented function calling).
2. Account payment status and org balance (dashboard; no API).
3. Approval to point `small_model` and `subagent_model` at a `:free` model.

---

## 3. How contained processes reach inference without egress or credentials

The container has no network and cannot launch external executables, so it
cannot and must not make provider calls. Proposed split:

```
Conductor parent (uncontained, holds credentials)
  |-- inference broker: all provider HTTP, credential in parent memory only
  |-- writes request/response to a per-run exchange directory
  |
  +-- AppContainer child (zero network, zero credentials)
        reads request file, does local tool work, writes result file
```

- The child never holds a token, never opens a socket, never resolves a name.
- The broker is the only egress point and is already covered by the existing
  financial gate, which runs before any process is created.
- Exchange directory is the only shared surface: created per run, ACL'd to the
  container SID, deleted on completion.
- No loopback exemption and no capability SID are needed, so no elevation and no
  firewall change.

This satisfies "access the authorized inference route without unrestricted
egress or provider credentials" by construction: the contained process has
neither.

---

## 4. Smallest spawn-path integration proposal (NOT implemented)

Isolated test environment only, per instruction. r10 stays immutable.

New file `src/adapters/appcontainer-launcher.js` (additive, no existing file
edited):

```
launchContained({ command, profileName, deadlineMs, exchangeDir })
  -> { pid, exitCode, timedOut, profileDeleted, residue: [] }
```

Wiring: `kilo-transport.js` gains an optional `containment` parameter; when
present, `spawn` is replaced by `launchContained`. Absent, behaviour is
unchanged, so the 358-test baseline is untouched.

Rollback: delete `appcontainer-launcher.js`, revert the single `containment`
parameter, delete `session-state/iso/appcontainer/`. No config, registry or
firewall state is created, so rollback is file-only.

Prerequisite before wiring: TCP denial must be proven (section 1), otherwise the
launcher would ship an unverified control.

---

## 5. Elevated ACL procedure (NOT applied)

Target: `baseline\accountability\anchor-protected\verifier-registry.anchor.json`,
digest `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a`.

`takeown /A` gives ownership to the **Administrators group**, not SYSTEM
(`takeown /?`), so it is followed by an explicit `/setowner`.

```powershell
$root = 'C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability'
$prot = Join-Path $root 'anchor-protected'
$file = Join-Path $prot 'verifier-registry.anchor.json'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$cap = Join-Path $root "acl-capture-$stamp"
New-Item -ItemType Directory -Path $cap -Force | Out-Null
foreach ($p in @($root, $prot, $file)) {
  $tag = ($p -replace '[\\:]','_')
  (Get-Acl $p).Sddl  | Set-Content (Join-Path $cap "$tag.sddl")
  (Get-Acl $p).Owner | Set-Content (Join-Path $cap "$tag.owner")
}
if ((Get-FileHash $file -Algorithm SHA256).Hash.ToLower() -ne '4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a') { throw 'anchor digest mismatch' }

takeown /F $prot /A | Out-Null
takeown /F $file /A | Out-Null
icacls $prot /setowner "NT AUTHORITY\SYSTEM" | Out-Null
icacls $file /setowner "NT AUTHORITY\SYSTEM" | Out-Null

icacls $prot /inheritance:r
icacls $prot /grant:r "NT AUTHORITY\SYSTEM:(OI)(CI)F" "BUILTIN\Administrators:(OI)(CI)F" "ASUSTUFLAPTOP\josho:(OI)(CI)RX"
icacls $file /inheritance:r
icacls $file /grant:r "NT AUTHORITY\SYSTEM:F" "BUILTIN\Administrators:F" "ASUSTUFLAPTOP\josho:RX"

icacls $file /deny "ASUSTUFLAPTOP\josho:(WD,AD,WEA,WA,DE,DC)"
icacls $prot /deny "ASUSTUFLAPTOP\josho:(DC)"
```

Verification as `josho` (all four must fail, read must work, digest unchanged):

```powershell
try { Add-Content $file 'x'; 'FAIL write' } catch { 'PASS write denied' }
try { Remove-Item $file -Force; 'FAIL delete' } catch { 'PASS delete denied' }
try { Rename-Item $file "$file.bak"; 'FAIL rename' } catch { 'PASS rename denied' }
try { Remove-Item $prot -Recurse -Force; 'FAIL dir delete' } catch { 'PASS dir delete denied' }
Get-Content $file -Raw | Out-Null; 'PASS read works'
(Get-FileHash $file -Algorithm SHA256).Hash.ToLower()
```

Rollback (elevated):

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

Or restore exactly from capture: `icacls <path> /setowner <owner>` then
`icacls <path> /restore <cap>`.

---

## 6. Blocker matrix

| # | Blocker | Status |
|---|---|---|
| B1 | Anchor not independently protected | OPEN — procedure ready, needs elevated run |
| B2 | Network containment | **PARTIAL** — token/descendant containment proven; TCP denial UNPROVEN (launch failure blocks measurement) |
| B3 | Zero-cost route | **PARTIAL** — zero-cost documented; tool capability, payment status and paid-fallback risk open |
| B4 | Controlled live qualification | OPEN — depends on B3 |

## 7. Approvals needed

1. Run the elevated ACL procedure (section 5).
2. Authorize an ACL grant on a fixture directory so a test binary can launch
   inside the container, to prove TCP denial.
3. Authorize pointing `small_model` and `subagent_model` at a `:free` model.
4. Supply tool-calling evidence and account payment status for
   `nemotron-3.5-super-vl:free`.

Holds unchanged: live inference, A/B/C preflights, 27-trial benchmark, production
release, firewall/WFP, protected configs, accounts/permissions, OpenCode/Ollama
restoration, Graphify.
