# r10 — TCP denial proven, qualification config, broker, ACL script

Date: 2026-12-23. Freeze maintained. No live inference, no global config change,
no firewall change, no credential change, no production activation.

Suite: **377 tests, 377 pass, 0 fail, 0 skipped, exit 0**. The 358 baseline is
preserved intact; 19 new tests added in `test/qualification-config.test.js`.

---

## 1. TCP denial — now PROVEN

Fixture ACL grant: `icacls <fixture> /grant "*<containerSid>:(OI)(CI)RX"` on a
disposable directory holding `ping.exe` and `curl.exe`. No elevation needed — the
fixture is owned by the current user, so the owner can grant the container SID.
Grant succeeded, revoke succeeded (`revokeExit=0`), ACE absent afterwards.

| Test | Inside | Outside | Reading |
|---|---|---|---|
| L1 `ping.exe` loopback | exit 1 | — | launched, ICMP refused |
| L2 `ping.exe` 1.1.1.1 | exit 1 | 0 | ICMP denied |
| L3 `curl http://1.1.1.1` (raw IP, no DNS, no TLS) | **exit 7** | 0 | **genuine TCP connect failure** |
| L4 `curl https://1.1.1.1` (raw IP, TLS) | **exit 7** | 0 | denied before TLS (7, not 35/60) |
| L5 `curl http://127.0.0.1:11434` | exit 7 | 7 | loopback denied; nothing listening either way |

curl exit 7 is `failed to connect`. With a raw IP there is no DNS and no TLS in
the path, so a non-zero exit can only be the connection boundary. This is the
demonstration the earlier canary could not make: the process launches and fails
at connect, not at load.

Loopback is denied too, which is why the broker design in section 4 uses a file
exchange rather than a loopback socket.

## 2. Model qualification — documented, not operationally verified

Source: `https://kilo.ai/models/nvidia-nemotron-3-5-super-vl-free`.

| Property | Value | Status |
|---|---|---|
| Input price | $0.00 / 1M tokens | documented |
| Output price | $0.00 / 1M tokens | documented |
| Function calling | supported | documented |
| Tool choice | supported | documented |
| Structured outputs | JSON schema validation | documented |
| Context window | 1,000,000 tokens | documented |

Recorded as **documented capabilities, not live operational verification**. No
inference was dispatched, so tool calling, structured output and context handling
remain unexercised.

## 3. Effective model settings — all billable in production

`kilo debug config` plus the config file:

| Slot | Production value | Class |
|---|---|---|
| `model` | `omniroute/gemini/gemini-3.1-flash-lite` | BILLABLE |
| `small_model` | `omniroute/gemini/gemini-3.1-flash-lite` | BILLABLE |
| `subagent_model` | `omniroute/gemini/gemini-3.1-flash-lite` | BILLABLE |
| `compaction.model` | `omniroute/gemini/gemini-3.1-flash-lite` | BILLABLE |
| `memory_model` | absent | MISSING |
| per-agent `model` | none defined | — |

So the paid-fallback path documented by Kilo is live: titling and subagent calls
route to a billable model. A free primary alone would not have been safe.

### Isolated qualification config (new, additive)

`config/kilo-qualification.jsonc` — every slot including `memory_model` and
`compaction.model` set to `kilo/nvidia/nemotron-3.5-super-vl:free`,
`enabled_providers: ["kilo"]`, `snapshots: false`, `share: "disabled"`. Global and
project Kilo settings untouched.

## 4. Broker enforces authorization per request

`src/harness/inference-broker.js`. The dispatch-level gate runs once before a
process exists; Kilo then emits its own internal requests that never pass through
it. The broker authorizes each one by purpose:

- purposes: `primary`, `title`, `summarize`, `subagent`, `compaction`, `memory`
- denies `MISSING_PURPOSE`, `UNKNOWN_PURPOSE`, `MISSING_MODEL`, `MODEL_NOT_ALLOWED`
- a broker constructed with no allowlist authorizes nothing (`NO_ALLOWLIST`)
- every decision is appended to an audit log
- `authorizeAll` stops at the first denial

Verified: all six purposes authorized for the free model; a billable model on
`title` denied; unknown purpose denied; batch stops at the first denial.

Contained processes reach inference through a file exchange, not a socket: the
parent holds credentials and is the only egress point; the child reads a request
file and writes a result file. The child has no token and no socket, and loopback
is denied anyway (L5).

## 5. Containment fails closed in production

`src/harness/containment-policy.js`:

| Mode | Containment | Result |
|---|---|---|
| production | absent | `CONTAINMENT_REQUIRED`, refused |
| production | enabled, unverified | `CONTAINMENT_UNVERIFIED`, refused |
| production | enabled + verified | `CONTAINED`, allowed |
| test + testMode | absent | `UNCONTAINED_TEST`, allowed with `fallback: true` recorded |
| test, no testMode | absent | `CONTAINMENT_REQUIRED`, refused |

An optional launcher therefore cannot silently degrade to unrestricted execution.

## 6. Elevated anchor ACL script

`scripts/iso/harden-anchor-acl.ps1`, parse-verified (`PARSE: OK`), not run.
Captures SDDL and owner for all three paths, verifies the anchor digest first,
refuses if not elevated, applies `takeown /A` then `/setowner SYSTEM`, disables
inheritance, grants SYSTEM/Administrators full and `josho` read-execute, denies
`(WD,AD,WEA,WA,DE,DC)` on the file and `(DC)` on the parent, then prints
verification. Rollback restores from the captured SDDL.

## 7. Freeze status

| Artifact | Value |
|---|---|
| Manifest | exit 1, **6513 of 6514 OK** |
| Historical ledger | `813eb085…fad21` unchanged |
| Qualification ledger | `8e22c78b…77809` unchanged |
| Global `kilo.jsonc` | `881a17ac…68b7a9` unchanged |
| Project `kilo.jsonc` | `aefc1da3…ce2e2c` unchanged |
| AppContainer keys | 0 |
| Processes | node=2, kilo=1 (same PIDs) |

The single manifest failure is `evidence/qualification-ledger/verification-records.md`
(`723b958d…ddb33`, 148 lines), which is the designated sink for verification
records and grows append-only by design. It is not a regression, but the manifest
pins a mutable file. Excluding it, like the self-entry, would make the manifest
stable — awaiting your decision.

## 8. Blockers

| # | Blocker | Status |
|---|---|---|
| B1 | Anchor protection | OPEN — script ready, needs elevated run |
| B2 | Network containment | **PASS (offline)** — TCP/ICMP/loopback denial proven; production wiring not implemented |
| B3 | Zero-cost route | **PARTIAL** — zero cost and capabilities documented; account payment status unverified |
| B4 | Live qualification | OPEN — depends on B3 |

## 9. Approvals needed

1. Run `scripts/iso/harden-anchor-acl.ps1` elevated.
2. Confirm account payment status / org balance for the Kilo free tier (dashboard;
   no API exposes it).
3. Authorize the spawn-path wiring (`appcontainer-launcher.js` + optional
   `containment` parameter) in an isolated test environment.
4. Decide whether to exclude `verification-records.md` from the freeze manifest.

Holds unchanged: live inference, A/B/C preflights, 27-trial benchmark, production
release, firewall/WFP, protected configs, accounts/permissions, OpenCode/Ollama
restoration, Graphify.
