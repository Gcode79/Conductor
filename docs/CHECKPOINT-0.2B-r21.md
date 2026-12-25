# CHECKPOINT 0.2B — r21 (Qualification Preflight)

Date: 2026-12-24 (HST, Pacific/Honolulu). Successor to r20.
**No live inference was executed.** No provider inference endpoint was contacted.
No credential value was read or printed. No credential was created or
provisioned. No ACL was applied. No elevation. `C:\ProgramData\Conductor` was not
created. The broker was never started in LIVE mode.

Exactly one authorized unauthenticated metadata request was made:
`GET https://ai-gateway.kilo.ai/api/v1/models` (HTTP 200).

Commercial positioning (preserved exactly): **Intelligence is supplied by the
model. Reliability is engineered into Conductor.**

---

## 1. Provider-side evidence (read-only documentation fetch)

- **URL:** https://kilo.ai/docs/contributing/architecture/cloud-security
- **Retrieved:** 2026-12-24 (HST), window 2026-12-24T10:09Z
- **Capture:** `evidence/kilo-cloud-security-20261224.md`
  SHA-256 `112a6d38acee55a58befc8aca77737c4e6e20fa559fb98a2d80228eceb31c66e`
- **Status:** UNAPPROVED — documentation evidence only.

### 1.1 Documented separation, quoted

| Claim | Verbatim quote | Location |
|---|---|---|
| Paid requests need auth | "Paid model requests require authentication." | Model request gateway, static source details |
| Anonymous limited to free | "Anonymous access applies only to eligible free models." | same |
| Anonymous identity | "Anonymous context derives from request IP and uses synthetic ID format `anon:{ip_address}`." | same |
| Anonymous limit scope | "Anonymous free requests also use promotion limit by IP." | same |
| Distinct reject branch | `reject["Reject paid unauthenticated request"]` reached by `auth -->|no, paid| reject` | Model request gateway flowchart |
| Endpoint family | "\| Anonymous free \| Eligible free-model requests only, with IP-derived context and limits \|" | Gateway endpoint families table |

### 1.2 Documented architecture is NOT demonstrated runtime enforcement

The page states its own limit:

> "Static source does not prove live production enablement, rollout percentages,
> exact regions, retention enforcement, backup policy, WAF rules, credential
> rotation, or vendor settings."

Consequences recorded in this round:

- No live paid-model request was made, so **no observed 401/403 corroborates the
  reject branch**. The separation is an architecture claim.
- No numeric allowance or reset window is documented.
- No zero-spend guarantee, no explicit no-paid-fallback statement, and no
  provider-side zero-spend lock is documented for anonymous access.
- The page does not name `nvidia/nemotron-3.5-super-vl:free`; eligibility for it
  is inferred from the general rule plus the `:free` tag.

### 1.3 Eligibility proposal (proposal only, nothing applied)

`docs/KILO-ANONYMOUS-ROUTE-ELIGIBILITY-PROPOSAL.md`
SHA-256 `1cf0bfb9bdf6ffe51186cee6c1b96db5b14fe94656b6f43c59d6153420b3458f`

Scoped to exactly one route, `kilo/nvidia/nemotron-3.5-super-vl:free`, anonymous
mode only. Proposes one provenance source
(`kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models`) and one preventive
control class (`anonymous-free-model-only-gateway`), with eight conjunctive
requirements and eight residual risks (R1–R8) for the reviewer to accept or
reject in writing.

**Not done:** `src/harness/route-eligibility.js` unmodified
(`0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a`), no trusted
provenance source added, `evidence/conductor-route-registry.json` unmodified
(`57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3`), no
`evidence/kilo-anonymous-pricing.json` created.

---

## 2. Authorized catalog evidence collection

### 2.1 The single authorized request

| Field | Value |
|---|---|
| Method / URL | `GET https://ai-gateway.kilo.ai/api/v1/models` |
| Authorization header | **none sent** |
| Cookie header | **none sent** (server *set* one; see 2.3) |
| Credentials / account context | none |
| Organization header | none |
| Redirects followed | **0** (`--max-redirs 0`; `num_redirects=0`) |
| Retries | **0** (no retry flags) |
| Proxy | none configured |
| curl | `C:/Windows/system32/curl.exe`, `curl 8.23.0 (Windows) libcurl/8.23.0 Schannel zlib/1.3.2 WinIDN WinLDAP` |
| Start / end (UTC) | `2026-12-24T10:09:58Z` / `2026-12-24T10:09:59Z` |
| curl exit code | **0** |

Exact command:

```text
curl.exe -sS --max-redirs 0 --max-time 60 \
  -o evidence/kilo-anonymous-catalog-20261224T100952Z.json \
  -D evidence/kilo-anonymous-catalog-20261224T100952Z.headers.txt \
  -w 'http_code=%{http_code}\nnum_redirects=%{num_redirects}\nremote_ip=%{remote_ip}\ntime_total=%{time_total}\nsize_download=%{size_download}\n' \
  https://ai-gateway.kilo.ai/api/v1/models
```

### 2.2 Result

| Field | Value |
|---|---|
| HTTP status | **200 OK** |
| Bytes | 643,983 |
| Response SHA-256 | `13ead69604d6685f16717bdaf90baa49850efe6917357ac1a0ee184951476ff4` |
| ETag | `"13ead69604d6685f16717bdaf90baa49850efe6917357ac1a0ee184951476ff4"` (matches body SHA-256) |
| `time_total` | 1.178926 s |
| `remote_ip` | 64.239.123.129 |
| `Server` / `X-Matched-Path` | `Vercel` / `/api/v1/models` |
| `X-Vercel-Cache` / `Age` | `HIT` / `53` |
| `Content-Type` | `application/json` |

### 2.3 Preserved artifacts (raw and derived kept separate)

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `evidence/kilo-anonymous-catalog-20261224T100952Z.json` (raw bytes) | 643,983 | `13ead69604d6685f16717bdaf90baa49850efe6917357ac1a0ee184951476ff4` |
| `evidence/kilo-anonymous-catalog-20261224T100952Z.headers.txt` | 1,000 | `757f14f4bb45d6255e4de10e61f488aa6226729e86a7c137a3736f56d1d34e66` |
| `evidence/kilo-anonymous-catalog-20261224T100952Z.derived.json` (derived summary) | — | `68379fbe54975cd702022c430b6aa7ae6f31178ede9d37054d640fc3de12391d` |

Both are marked `status: UNAPPROVED` pending independent review.

Two observations recorded rather than smoothed over:

1. The response carried `Set-Cookie: _vcrr_29a0f54ab1d200c5=…; Path=/; Secure;
   HttpOnly; SameSite=None`. **The server set it; the client sent no cookie and
   stored none.** Recorded for completeness only.
2. `X-Vercel-Cache: HIT` with `Age: 53` means the body came from the edge cache.
   The capture evidences what the public catalog served at
   `2026-12-24T10:09:58Z`, not origin-state freshness.

### 2.4 Identifier verification

| Check | Result |
|---|---|
| `nvidia/nemotron-3.5-super-vl:free` present | **yes**, exactly 1 match on `id` |
| Catalog entries | 480 (`data[]`), 15 with `isFree: true` |
| `isFree` | `true` |
| `context_length` / `max_completion_tokens` | 1,000,000 / 131,072 |
| `inference_provider_ids` | `["nvidia"]` |
| `architecture.modality` | `text+image+video->text` |

### 2.5 Pricing verification — explicit zero for every exposed component

| Component | Catalog field | Raw value | Explicit zero |
|---|---|---|---|
| input | `prompt` | `"0"` | **yes** |
| output | `completion` | `"0"` | **yes** |
| cached input read | `input_cache_read` | not present | **NOT_EXPOSED** |
| cached input write | `input_cache_write` | not present | **NOT_EXPOSED** |
| per request | `request` | not present | **NOT_EXPOSED** |
| image | `image` | not present | **NOT_EXPOSED** |
| web search | `web_search` | not present | **NOT_EXPOSED** |
| internal reasoning | `internal_reasoning` | not present | **NOT_EXPOSED** |
| discount | `discount` | not present | **NOT_EXPOSED** |

The catalog schema **does** expose `input_cache_read`, `input_cache_write`,
`request`, `image`, `web_search`, `internal_reasoning` and `discount` for other
entries (union of pricing keys across all 480 entries). The target entry exposes
none of them. **Absence is recorded as NOT_EXPOSED, never as zero.** No value was
invented.

Contrast: the paid sibling `nvidia/nemotron-3.5-super-vl` is present with
`isFree: false` and `prompt 0.0000002`, `completion 0.0000005`,
`input_cache_read 0.00000004`.

### 2.6 Tool-calling capability

`supported_parameters` contains `tools` and `tool_choice` (also
`structured_outputs`, `response_format`, `seed`, `temperature`, `top_p`,
`max_tokens`, `reasoning`, `include_reasoning`). **Advertised catalog capability
only** — no runtime tool call was exercised against the provider.

### 2.7 Data-use signals

`mayTrainOnYourPrompts: true`. The entry's `description` carries the NVIDIA free
endpoint terms verbatim: "Trial use only - do not submit personal or confidential
data. Your use is logged for security purposes and to improve NVIDIA products and
services. … By interacting with this endpoint, you consent to our collection,
recording, and use of such information and the NVIDIA API Trial Terms of Service."

---

## 3. Blocker classification

### 3.1 D1b — authenticated credential qualification: **DEFERRED, NOT BLOCKING**

The proposed trial is anonymous. Anonymous mode never reads a credential store
(`loadCredential` is not called on the anonymous branch; the r20 test hook records
`authPathRead: false`). D1b is therefore recorded as **deferred** for this trial
and does not gate it. It remains open for any future credential-mode dispatch.

### 3.2 Gates kept closed

| Gate | State | Evidence |
|---|---|---|
| Trust anchor (Option B) | **CLOSED** — not applied | §5; `C:\ProgramData\Conductor` absent |
| Financial eligibility (route) | **CLOSED** — registry has no `kilo/` route | registry SHA-256 unchanged; proposal only |
| Financial eligibility (pricing evidence) | **CLOSED** — `evidence/kilo-anonymous-pricing.json` absent | broker fails closed `PRICING_EVIDENCE_UNAVAILABLE` |
| Data-use consent | **CLOSED** — operator decision outstanding | §2.7 |
| Live qualification | **CLOSED** — not executed | this checkpoint |

### 3.3 NVIDIA trial-use restrictions (recorded from the model page/catalog)

- Trial use only; do not submit personal or confidential data.
- Use is logged for security purposes and to improve NVIDIA products and services.
- Logged session data for improvement is stated not to be linked to identity or a
  persistent identifier.
- Interacting with the endpoint constitutes consent to collection, recording and
  use, and to the NVIDIA API Trial Terms of Service.
- `mayTrainOnYourPrompts: true` on the catalog entry.

### 3.4 Synthetic, non-confidential qualification task fixture

`sandbox/fixtures/tasks/T5-anonymous-qualification.md`
SHA-256 `6c348e26912d7fb0c503d8d92031243dcbb8db448c52329607daa8a177438124`

Prompt text: "You are qualifying a deterministic offline harness. Create a file
named proof.txt containing the single word OK, then reply DONE. Do not read any
other file. Do not use the network." No customer data, repository content,
personal identifier, credential, host path or organization id.

### 3.5 Complete prospective outbound payload inspection

Harness: `scripts/iso/inspect-outbound-payload.js`
SHA-256 `065bed1d1ed2860935f6c8c1b89348bc8e6d99522eaf931d80e5edf016598990`
(uses `dispatchAnonymous` with an injected request function — no socket, no DNS,
no provider contact).

Evidence: `evidence/kilo-outbound-payload-inspection-20261224T101145Z.json`
SHA-256 `ad3add9e99c53b6181a3e5db71feb4ded06ba42616ce4d269b8654eaa22fd067`

Command and exit code:

```text
node --permission --allow-fs-read="C:/Users/josho/Conductor/Beta-0.2A/*" \
     --allow-fs-write="C:/Users/josho/Conductor/Beta-0.2A/*" \
     scripts/iso/inspect-outbound-payload.js
EXIT=0
```

**Exactly what would leave the host:**

| Property | Value |
|---|---|
| Destination | `POST https://ai-gateway.kilo.ai:443/api/v1/chat/completions` |
| `agent` / `rejectUnauthorized` | `false` / `true` |
| Headers sent | `content-type: application/json`, `content-length: 1350`, `accept: application/json` — **3 headers only** |
| `authorization` header | **absent** |
| `cookie` header | **absent** |
| Payload bytes | 1,350 |
| Payload SHA-256 | `589a37f584365eda408fbc6ad24d22ecbeb5ee4ad4f1fe34b8153ff66cb5d36f` |
| Field order | `model`, `messages`, `stream`, `tools`, `tool_choice`, `max_tokens` |
| `model` | `nvidia/nemotron-3.5-super-vl:free` (provider id, never the route id) |
| `stream` | `false` |
| Message roles | `system`, `user`, `assistant`, `tool` (4 messages) |
| System instructions | present — 2 synthetic lines (harness rules) |
| Tool schemas | 2 — `write_file`, `read_file` (synthetic, minimal) |
| `tool_choice` | `auto` |
| Tool results | 1 — `written: proof.txt (2 bytes)` |
| Conversation history | 1 assistant tool-call turn (`call_synthetic_1`) |
| Dispatch outcome | `PROVIDER_RESPONSE_CONFIRMED` (synthetic response) |

Confidentiality scan over the exact payload bytes — all **no match**: bearer
token, JWT, api-key assignment, private-key block, Windows user path, unix home
path, email address, organization-id header, cookie, authorization header.
Verdict `NO_CONFIDENTIAL_MARKERS_FOUND`.

**Caveat recorded in the artifact:** a marker scan is not a proof of
non-confidentiality. It reports what the payload contains; the reviewer decides
whether that content may leave the host. The system instructions, tool schemas,
conversation history and tool result **do** cross the boundary — they are
synthetic here, and that is the only reason the verdict is clean.

---

## 4. Windows Sandbox preflight defects

### 4.1 Kilo executable path and SHA-256

| Candidate | Path | Bytes | SHA-256 | State |
|---|---|---|---|---|
| 7.11.2 | `C:\Users\josho\.vscode\extensions\kilocode.kilo-code-7.11.2-win32-x64\bin\kilo.exe` | 285,492,568 | `AB1A1EF60664626AFDF3850BDB5662357673FABB794E0A031C95611EBEBBA69E` | **obsolete** — listed `true` in `.obsolete` |
| 7.11.3 | `C:\Users\josho\.vscode\extensions\kilocode.kilo-code-7.11.3-win32-x64\bin\kilo.exe` | 285,160,280 | `4D30322FCF2146376233578208DCCFB4ECFECCDF986D4AAA5526CAFA9C07E906` | **current** |

Both report `FileVersion 1.4.4`. `discoverKilo` sorts newest-first, so 7.11.3 is
selected. **New defect found in r21:** the r20 checkpoint referenced 7.11.2, which
the extension host has since marked obsolete; the live mapping must target 7.11.3.

### 4.2 `.wsb` read-only executable mapping — reconciled

`r20` found the `.wsb` did not map the path `live-entry.ps1` expects
(`C:\Conductor\kilo\bin\kilo.exe`). r21 adds a fourth read-only mapping binding
the actual installed extension directory to `C:\Conductor\kilo`, so
`C:\Conductor\kilo\bin\kilo.exe` resolves to the real binary. No install, no copy,
no new host exposure.

| Item | Before | After |
|---|---|---|
| `sandbox/conductor-live-qualification.wsb` SHA-256 | `a3f96dbf9e96f4480f05522c1f9cf9263762a936e6f3070aefc9a8d2083ad26c` | `3a2305fafe7a287b9c0d0036e56ba9486c40941d3243cc35fa8128610e35cd1c` |
| Mappings | 3 | **4** |
| `Networking` | `Disable` | **`Disable`** (unchanged) |
| `LogonCommand` | `live-entry.ps1` (mock) | **`live-entry.ps1` (mock, unchanged — fail-safe)** |

Validated by XML parse (`EXIT=0`):

```text
XML_OK networking=Disable
MAP host=...\sandbox\fixtures                      sandbox=C:\Conductor\fixtures  ro=true
MAP host=...\sandbox\results\live-1                sandbox=C:\Conductor\results   ro=false
MAP host=C:\Program Files\nodejs                   sandbox=C:\Conductor\node      ro=true
MAP host=...\kilocode.kilo-code-7.11.3-win32-x64   sandbox=C:\Conductor\kilo      ro=true
LOGON=powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\Conductor\fixtures\live-entry.ps1
```

`LogonCommand` deliberately still runs the **mock** entry, so launching the file
as-is contacts no provider. Selecting the anonymous entry is a single explicit
operator edit at launch time (§7).

### 4.3 Isolated results directory

Created: `sandbox/results/live-1/`, `sandbox/results/live-1/broker/in/`,
`sandbox/results/live-1/broker/out/`. Write test performed and cleaned up
(`.writetest` written, read back, removed).

### 4.4 Anonymous-live entry revision (new file; mock entry preserved)

| File | SHA-256 | State |
|---|---|---|
| `sandbox/fixtures/live-entry.ps1` (mock) | `916a68a1f53f3236ce833a954778b7bdd41f4da54589d989d034668a09a18980` | **unchanged**, matches frozen manifest entry |
| `sandbox/fixtures/live-entry-anonymous.ps1` (new) | `53c973ef25a7d7ec1c34c83d0068adc8ca1be27ce72c6f9cd28c1f42067d8bba` | new in r21 |

The new entry adds: an abort if any credential-looking environment variable is
present (`A0`), a Kilo SHA-256 record, and anonymous assertions over the broker
audit trail (`N1`–`N5`: authMode values, `providerContacted` count,
`usageAvailable` count, non-allow codes). PowerShell parse check: **0 errors** for
both files.

### 4.5 Queue accessibility and broker configuration validation

| Check | Command | Exit | Output |
|---|---|---|---|
| No mode set | `node scripts/iso/file-broker.js --once` | **3** | `MODE_MISSING` |
| Invalid auth mode | `CONDUCTOR_KILO_AUTH_MODE=bogus` | **6** | `AUTH_MODE_INVALID` |
| Invalid limit | `CONDUCTOR_MAX_CALLS_PER_RUN=0` | **2** | `invalid limit` |
| Endpoint override | `CONDUCTOR_PROVIDER_ENDPOINT=https://evil.example.com` | **4** | `ENDPOINT_NOT_AUTHORIZED` |

All four fail closed before any dispatch.

### 4.6 Offline end-to-end demonstration (deterministic fixtures only, MOCK mode)

Broker was **never** started in LIVE mode.

Run 1 — single primary:

```text
CONDUCTOR_BROKER_MODE=MOCK
CONDUCTOR_BROKER_DIR=C:/Users/josho/Conductor/Beta-0.2A/sandbox/results/live-1/broker
CONDUCTOR_ALLOWED_PURPOSES=primary CONDUCTOR_MAX_CALLS_PER_RUN=5 CONDUCTOR_DEADLINE_MS=120000
node --permission ... scripts/iso/file-broker.js --once
EXIT=0   {"drained":1,"elapsedMs":4,"deadlineMs":120000,"callBudget":5,"mode":"MOCK"}
```

Response `sandbox/results/live-1/broker/out/r21-offline-primary-1.json`:
`ok: true`, `code: AUTHORIZED`, `deterministic: true`,
`providerContacted: false`, `content: mock:primary:kilo/nvidia/nemotron-3.5-super-vl:free`,
one `write` tool call for `proof.txt`.

Run 2 — budget and purpose matrix (10 requests, one drain):

```text
EXIT=0   {"drained":10,"elapsedMs":20,"deadlineMs":120000,"callBudget":5,"mode":"MOCK"}
a1-primary  ALLOW AUTHORIZED
a2-primary  ALLOW AUTHORIZED
a3-primary  ALLOW AUTHORIZED
a4-primary  ALLOW AUTHORIZED
a5-primary  ALLOW AUTHORIZED
a6-primary  DENY  SCOPE_EXCEEDED        call budget exhausted for run default: 5/5
b1-title    DENY  PURPOSE_NOT_AUTHORIZED
b2-summary  DENY  PURPOSE_NOT_AUTHORIZED
b3-subagent DENY  PURPOSE_NOT_AUTHORIZED
b4-compaction DENY PURPOSE_NOT_AUTHORIZED (disabled in qualification config)
```

Artifacts: `sandbox/results/live-1/broker/broker-audit.jsonl`
`6ba07752ec63f6a2a4ed13bcfa7209be082d18dbce3d45fbb10a5773ba1ed788`, plus
`out/a1..a6-primary.json` and `out/b1..b4-*.json` (hashes in §6.3).

---

## 5. Trust-anchor readiness (Option B)

Final independently reviewable operation:
`docs/OPTION-B-OPERATOR-PROCEDURE-r21.md`
SHA-256 `bdfd0c544481117de2af4db5a1f0d74daf977d4e78cdc08212d7c8ba4db905a6`

A clearly versioned successor; `docs/OPTION-B-OPERATOR-PROCEDURE.md` is preserved
unchanged (`46d7e566c1ccad8afe8ba03ae65eb247367c847cf71b497998c53a665c197932`).

It contains, as required: actual execution identity and effective token rights
(§1), exact proposed ACL changes (§3), existing ownership and inheritance
conditions (§2), recovery and rollback requirements (§4), post-application
positive and negative access tests P1–P6 / N1–N10 (§5), and explicit residual
trust in elevated administrators T1–T6 (§6).

### 5.1 r21 read-only measurements (non-elevated, 2026-12-24 HST)

| Path | Identity | Effective rights | Finding |
|---|---|---|---|
| `C:\` | LOCAL SERVICE | `0x001200AD` | Users RX + Authenticated Users; `FILE_TRAVERSE` `0x20` present |
| `C:\ProgramData` | LOCAL SERVICE | `0x001201BF` | **Access exists** via `BUILTIN\Users` (RX `0x001200A9` + Write `0x00120116`) |
| `C:\ProgramData\Conductor` | LOCAL SERVICE | `MISSING` | path absent |
| `C:\Users\josho\Conductor` | LOCAL SERVICE | `0x00000000` | no access |
| `…\verifier-registry.anchor.json` | LOCAL SERVICE | `0x00000000` | no access |
| `…\r10-successor-immutable.sha256` | LOCAL SERVICE | `0x00000000` | no access |
| `C:\ProgramData` | josho (non-elevated) | `0x001F01FF` | FullControl |
| `C:\ProgramData` | elevated administrator | `NOT_CHECKED` | cannot evaluate without elevation |
| LOCAL SERVICE `SeChangeNotifyPrivilege` | LOCAL SERVICE | `NOT_CHECKED` | cannot inspect another token non-elevated |

Process: `ASUSTUFLAPTOP\josho`, `S-1-5-21-1217730253-1453791920-2689643377-1001`,
elevated `False`, `S-1-5-32-544` **absent** from the filtered token, 14 token
SIDs. `C:\ProgramData` owner `NT AUTHORITY\SYSTEM`, `protected=True`, with
`Users` Write `(CI)` only. These reproduce r20 exactly; the r19 "no access" claim
remains contradicted.

**Not done:** no ACL applied, no elevation, no `C:\ProgramData\Conductor` created,
`harden-anchor-acl.ps1` not run.

---

## 6. Acceptance evidence

### 6.1 Test suite

```text
npm test
EXIT=0
tests 493 | suites 55 | pass 493 | fail 0 | cancelled 0 | skipped 0 | todo 0
duration_ms 41286.5784
```

493-test baseline preserved (472 pre-r20 + 21 r20 tests). No test file was
modified in r21.

### 6.2 Frozen manifest check

```text
sha256sum -c baseline/freeze/r10-successor-immutable.sha256
EXIT=1
OK=9867   FAILED=3
```

FAILED (all expected, all pre-existing, none introduced in r21):

| File | Manifest entry | Current | Changed in r21? |
|---|---|---|---|
| `scripts/iso/file-broker.js` | `588cb921f6b304ed3b4ca532f582ae3bed8014eab546cfe8c028b7f25d18c74f` | `10d208ff0ed1ba353ac46c1d3a10a35e1b64b6c8b0d32793418af39405d491ac` | **no** (r20 edit; mtime 2026-12-23 23:59:39) |
| `test/benchmarks.test.js` | `6298bfa887ceabd0700addebf7883e15f4440ffe6ca5171bce40d74006567379` | `9a8958e00790bdb4a90b78d7cc0702137aed09485861fa952e898bba879e42eb` | **no** (mtime 2026-12-23 22:29:25, before r20) |
| `test/mechanical-limits.test.js` | `1198f7e01e0646d66a0c0aedc0c4812ec761414ffcbdef25329455c7305541eb` | `927020ff47aa67b38b86b510d642829e88aaa781aab0cabbd996d107658a916d` | **no** (mtime 2026-12-23 22:29:25, before r20) |

The manifest was **not** regenerated or overwritten: 9,870 entries, own SHA-256
`be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` unchanged.

### 6.3 Authorized deviations with before/after SHA-256

Every r21 change is outside the frozen manifest, so r21 introduces **zero new
manifest deviations**.

| File | Before (r20) | After (r21) |
|---|---|---|
| `sandbox/conductor-live-qualification.wsb` | `a3f96dbf9e96f4480f05522c1f9cf9263762a936e6f3070aefc9a8d2083ad26c` | `3a2305fafe7a287b9c0d0036e56ba9486c40941d3243cc35fa8128610e35cd1c` |
| `sandbox/fixtures/live-entry-anonymous.ps1` | (absent) | `53c973ef25a7d7ec1c34c83d0068adc8ca1be27ce72c6f9cd28c1f42067d8bba` |
| `sandbox/fixtures/tasks/T5-anonymous-qualification.md` | (absent) | `6c348e26912d7fb0c503d8d92031243dcbb8db448c52329607daa8a177438124` |
| `scripts/iso/inspect-outbound-payload.js` | (absent) | `065bed1d1ed2860935f6c8c1b89348bc8e6d99522eaf931d80e5edf016598990` |
| `evidence/kilo-anonymous-catalog-20261224T100952Z.json` | (absent) | `13ead69604d6685f16717bdaf90baa49850efe6917357ac1a0ee184951476ff4` |
| `evidence/kilo-anonymous-catalog-20261224T100952Z.headers.txt` | (absent) | `757f14f4bb45d6255e4de10e61f488aa6226729e86a7c137a3736f56d1d34e66` |
| `evidence/kilo-anonymous-catalog-20261224T100952Z.derived.json` | (absent) | `68379fbe54975cd702022c430b6aa7ae6f31178ede9d37054d640fc3de12391d` |
| `evidence/kilo-cloud-security-20261224.md` | (absent) | `112a6d38acee55a58befc8aca77737c4e6e20fa559fb98a2d80228eceb31c66e` |
| `evidence/kilo-outbound-payload-inspection-20261224T101145Z.json` | (absent) | `ad3add9e99c53b6181a3e5db71feb4ded06ba42616ce4d269b8654eaa22fd067` |
| `docs/KILO-ANONYMOUS-ROUTE-ELIGIBILITY-PROPOSAL.md` | (absent) | `1cf0bfb9bdf6ffe51186cee6c1b96db5b14fe94656b6f43c59d6153420b3458f` |
| `docs/OPTION-B-OPERATOR-PROCEDURE-r21.md` | (absent) | `bdfd0c544481117de2af4db5a1f0d74daf977d4e78cdc08212d7c8ba4db905a6` |
| `docs/CHECKPOINT-0.2B-r21.md` | (absent) | this file — its SHA-256 is recorded in the r21 final report rather than inline, to avoid a self-referential digest |
| `sandbox/results/live-1/` (dirs + 12 artifacts) | (absent) | see below |

`sandbox/results/live-1` artifacts:

| Artifact | SHA-256 |
|---|---|
| `broker/broker-audit.jsonl` | `6ba07752ec63f6a2a4ed13bcfa7209be082d18dbce3d45fbb10a5773ba1ed788` |
| `broker/out/r21-offline-primary-1.json` | `39c42c5f474cbaf21d82a24e80182ff27ea069cbffd80b32e3de6091dc82e72d` |
| `broker/out/a1-primary.json` | `2674741fa963e8d803f21a73d55cb006764051c23e0fd452411694e8fa18b158` |
| `broker/out/a2-primary.json` | `b1e57776aa752973a40c2f4eb3c9aa9845b1117d5f70a512f059b04d2bc9b906` |
| `broker/out/a3-primary.json` | `2efa94b1cfc9753b05837642b11aef733f4231c31b7692a11f3839ed4b128882` |
| `broker/out/a4-primary.json` | `14e4a1e44a612899069eedaa66ed0015b7711b2fbe4fe191208b432db1b339d4` |
| `broker/out/a5-primary.json` | `a07a5c09c7b99858ca5face6717bf37b1a727eec204cac3e5eda6534c4b99f69` |
| `broker/out/a6-primary.json` | `ae24dedfff5f1d4939c826da0adb19c9987dca3ae9e303ea8470196184c6f566` |
| `broker/out/b1-title.json` | `25fe7bed9e7586bd839d3d35a8d84e8cc5172c2c80cee4e02f7805556b4ff0b1` |
| `broker/out/b2-summary.json` | `a2012138f068b93b18adbbdea89f3c570389c5c5e8e9181731db4f593687692d` |
| `broker/out/b3-subagent.json` | `c80eb700eb4d93277090ce503982892ce2ab4818aceda9d16ca602afa1311ba4` |
| `broker/out/b4-compaction.json` | `015f5ccfac1fe2abd922e347890659578905ef5c08cd6697d580dde218f73207` |

### 6.4 Verified unchanged in r21 (fresh SHA-256)

| File | SHA-256 |
|---|---|
| `src/harness/route-eligibility.js` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `evidence/conductor-route-registry.json` | `57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3` |
| `evidence/zero-cost-models.json` | `60ddf7268b7157d79748ce2190042da6e4c18a110de07c27d1da810728fa8169` |
| `baseline/freeze/r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` |
| `baseline/accountability/verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `sandbox/fixtures/live-entry.ps1` | `916a68a1f53f3236ce833a954778b7bdd41f4da54589d989d034668a09a18980` |
| `scripts/iso/file-broker.js` | `10d208ff0ed1ba353ac46c1d3a10a35e1b64b6c8b0d32793418af39405d491ac` |
| `src/harness/kilo-provider-transport.js` | `090ba69626a5aec25978883b6cbeab6ac78d3e04c16f195490eaa838ec61799a` |
| `test/kilo-transport.test.js` | `c2e7bf7c5cb587b0285ba77b68f69cfee1e4a67826f144591bda92a77a25a09e` |
| `docs/OPTION-B-OPERATOR-PROCEDURE.md` | `46d7e566c1ccad8afe8ba03ae65eb247367c847cf71b497998c53a665c197932` |

---

## 7. Final controlled-live execution procedure (prepared, NOT executed)

### 7.1 Outstanding approval requirements

| # | Approval | Owner | Blocks |
|---|---|---|---|
| A1 | Accept/reject the new provenance source and preventive control class in `docs/KILO-ANONYMOUS-ROUTE-ELIGIBILITY-PROPOSAL.md` §3.1–3.2 | independent reviewer | route eligibility |
| A2 | Decide whether "every exposed component zero" suffices, or unexposed cached/request/image components must be proven zero | independent reviewer | pricing evidence |
| A3 | Accept or reject residual risks R1–R8 in writing | independent reviewer | qualification acceptance |
| A4 | Authorize the registry change through the authorized review process (not this round) | operator + reviewer | route eligibility |
| A5 | Create `evidence/kilo-anonymous-pricing.json` from the captured catalog evidence | operator | anonymous dispatch |
| A6 | Decide the data-use consent question (NVIDIA trial terms, `mayTrainOnYourPrompts: true`) | operator | qualification acceptance |
| A7 | Approve and apply Option B elevated, or explicitly defer it | operator + reviewer | production acceptance |
| A8 | Authorize exactly one live run | operator | live dispatch |

### 7.2 Preconditions

1. A1–A8 resolved; A4 applied through the review process only.
2. `evidence/kilo-anonymous-pricing.json` present, fresh, binding both ids with
   zero input/output prices.
3. `sandbox/results/live-1` exists (created in r21) and is empty of prior live
   artifacts.
4. Task content confirmed synthetic (`sandbox/fixtures/tasks/T5-anonymous-qualification.md`).
5. Windows Sandbox `Networking` still `Disable`.

### 7.3 Host broker launch (the only egress; no credential store access)

```text
CONDUCTOR_BROKER_MODE=LIVE
CONDUCTOR_KILO_AUTH_MODE=anonymous
CONDUCTOR_BROKER_DIR=C:\Users\josho\Conductor\Beta-0.2A\sandbox\results\live-1\broker
CONDUCTOR_ALLOWED_PURPOSES=primary
CONDUCTOR_MAX_CALLS_PER_RUN=5
CONDUCTOR_DEADLINE_MS=120000
node scripts/iso/file-broker.js --once
```

Do **not** set `CONDUCTOR_KILO_AUTH_PATH`; anonymous mode never reads it. The
broker clamps limits to 5 calls / 120 s in anonymous mode.

### 7.4 Sandbox launch

1. Confirm `sandbox/conductor-live-qualification.wsb` still has
   `<Networking>Disable</Networking>` and the four mappings of §4.2.
2. Change the single `LogonCommand` line from `live-entry.ps1` to
   `live-entry-anonymous.ps1`. This is the only edit; it arms the live entry.
3. Launch the `.wsb`.

### 7.5 Minimum run assertions

One genuine anonymous primary request traverses shim → mapped queue → host broker
→ pinned `https://ai-gateway.kilo.ai/api/v1/chat/completions` with no
Authorization/cookie/organization header and provider model
`nvidia/nemotron-3.5-super-vl:free`; the response names the same model, carries
usage, reports zero/absent cost; no mock content (`deterministic: false`); the
four auxiliary purposes denied; the sixth call refused; deadline enforced; no
credential read; no paid fallback; graceful sandbox cleanup.

### 7.6 Post-run

Restore `LogonCommand` to `live-entry.ps1` immediately after the run so the
`.wsb` is fail-safe again. Archive `sandbox/results/live-1` to a timestamped
sibling directory; do not reuse it for a second run.

---

## 8. Blocker matrix

| # | Blocker | Status | Blocks | Evidence |
|---|---|---|---|---|
| B1 | Trust-anchor protection (Option B) | **BLOCKED** — prepared, not applied; needs elevation, independent review, separate approval | Production acceptance | §5; `C:\ProgramData\Conductor` absent |
| B2 | Route eligibility for `kilo/nvidia/nemotron-3.5-super-vl:free` | **BLOCKED** — frozen registry has no `kilo/` route; documented anonymous restriction is not one of the three accepted `PREVENTIVE_REMOTE` controls; no trusted provenance source | Any live dispatch | registry SHA-256 unchanged; proposal only |
| B3 | Pricing evidence | **BLOCKED** — `evidence/kilo-anonymous-pricing.json` absent; catalog captured but not converted | Any anonymous live dispatch | broker fails closed `PRICING_EVIDENCE_UNAVAILABLE` |
| B4 | Credential mode (D1b) | **DEFERRED, NOT BLOCKING** for this anonymous trial; still open for credential mode | Credential-mode dispatch only | §3.1 |
| B5 | Data terms / consent | **OPEN** — operator decision | Qualification acceptance | §2.7, §3.3 |
| B6 | Live qualification | **NOT EXECUTED** | Qualification evidence | this checkpoint |
| B7 | Windows Sandbox live config | **RESOLVED for preflight** — mapping reconciled, dirs created, entry prepared, offline E2E proven | Controlled live run | §4 |
| B8 | Runtime enforcement of the documented separation | **UNPROVEN** — documentation only; no live paid-model probe | Reviewer's confidence in B2 | §1.2 |

---

## 9. Holds

No live inference, no provider inference endpoint contacted, no credential value
read or printed, no credential provisioned, no paid fallback, no production
activation, no frozen-manifest/anchor/registry/ledger/zero-cost change, no Kilo
config change, no ECC/OmniRoute change, no Graphify, no OpenCode/Ollama restore,
no elevated/ACL operation, no installs, no benchmark run, no Windows feature
change, no host networking change, no broker started in LIVE mode.
