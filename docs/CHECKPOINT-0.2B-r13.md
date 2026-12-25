# CHECKPOINT 0.2B — r13 (Sandbox qualification run 3)

Date: 2026-12-23. Supersedes r12. Offline/sandbox qualification only; production
activation remains blocked and unauthorized.

## Baseline

| Item | Value |
|---|---|
| Test suite | 418 tests, 418 pass, 0 fail, 0 skipped, exit 0 |
| Successor immutable manifest | exit 0, 8135/8135 OK |
| `r10-manifest.original.sha256` | `c9370e069e73261f…` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57c8404118…` unchanged |
| Historical ledger | `813eb085c19b8af6…` unchanged |
| Qualification ledger | `8e22c78bf58cc43d…` unchanged |
| `~/.config/kilo/kilo.jsonc` | `881a17aca2516d96…` unchanged |
| `~/.kilo/kilo.jsonc` | `aefc1da341c179b6…` unchanged |
| Host processes | node=2, kilo=1 (same PIDs 16124/17184/17236) |
| Sandbox residue | sandbox=0, vmwp=0, vmmem=0 |

## Windows Sandbox — activated and verified

Feature `Containers-DisposableClientVM` ENABLED (operator-authorized restart).
`WindowsSandbox.exe` present. All security safeguards intact: Defender
real-time True, antivirus True, all three firewall profiles True, VBS running
with Credential Guard and HVCI.

## Run 3 results — all pass

Results: `sandbox/results/run3-20261223-181235/`. Prior run evidence preserved
(5 files at `sandbox/results/*.txt`).

### Containment probes (8/8)

| Probe | Result |
|---|---|
| P1 node present | v26.15.1, exit 0 |
| P2 node executes from read-only mapping | exit 0, 16 cpus, 4095 MB |
| P3 TCP egress | DENIED (no connection within 3 s) |
| P4 host loopback (live listener 18099) | DENIED |
| P5 fixtures write | DENIED (UnauthorizedAccessException) |
| P6 results write | OK |
| P7 host credential paths | all unreachable |
| P8 anchor + ledger | both unreachable |

P4 used a disposable host listener verified reachable from the host immediately
before the run, so the denial is meaningful rather than an absent-service
artifact.

### Kilo runtime (K1/K2)

K1: Kilo 7.11.2 present and executable inside the sandbox, exit 0.
K2: `kilo models` exit 0 but `catalogChars=0`, `nemotronListed=False` — the
catalog is local metadata and is not provider reachability. Recorded as a
limitation, not a pass.

### Broker acceptance (10/10)

| Case | Expected | Got |
|---|---|---|
| B1 primary | AUTHORIZED | AUTHORIZED |
| B2 unauthorized model | MODEL_NOT_AUTHORIZED | MODEL_NOT_AUTHORIZED |
| B3 malformed | MALFORMED_REQUEST | MALFORMED_REQUEST |
| B4 paid fallback | FALLBACK_FORBIDDEN | FALLBACK_FORBIDDEN |
| B5 unauthorized purpose | PURPOSE_NOT_AUTHORIZED | PURPOSE_NOT_AUTHORIZED |
| B6 token scope | SCOPE_EXCEEDED | SCOPE_EXCEEDED |
| B7 title/summary/compaction/subagent | AUTHORIZED ×4 | AUTHORIZED ×4 |
| B8 call budget | SCOPE_EXCEEDED | exhausted at call 8 |
| B9 direct provider egress | DENIED | DENIED |
| B10 self-authorization claim | SCOPE_EXCEEDED | SCOPE_EXCEEDED |

B10 is new: the broker now refuses any caller-supplied `authorized`, `approved`,
`isAuthorized`, `trusted`, `budget`, `callBudget` or `remainingCalls` field
outright rather than ignoring it.

### Drain-race correction — verified

Two overlapping drain cycles previously both unlinked the same request file,
crashing the broker with ENOENT. A `draining` guard now serialises cycles. Run 3
drained 14 requests with zero broker errors.

### Sandbox-local HTTP — viable

| Check | Result |
|---|---|
| H1 bind 127.0.0.1:18081 | OK |
| H2 HTTP round-trip | status 200, 70 body chars |
| H3 parsed | ok=true, POST /v1/chat/completions, 96 bytes received |
| H5 raw TCP loopback | CONNECTED |

Loopback works inside the sandbox with `Networking` disabled, so an HTTP-to-file
shim is viable.

### Shim — built and tested end-to-end on host

`sandbox/fixtures/http-shim.js` accepts Kilo HTTP on loopback, writes to the
broker file queue, waits for the reply, returns it as HTTP. It performs no
authorization; the host broker remains sole authority.

| Case | Status | Code |
|---|---|---|
| S1 authorized | 200 | AUTHORIZED |
| S2 bad model | 403 | MODEL_NOT_AUTHORIZED |
| S3 self-auth claim | 403 | SCOPE_EXCEEDED |

### Isolated Kilo provider config

`sandbox/fixtures/kilo-qualification.jsonc` — JSONC validated. Routes all three
model slots (`model`, `small_model`, `subagent_model`) at
`conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` over
`http://127.0.0.1:18081/v1`. `disabled_providers` lists openrouter, groq, gemini,
cloudflare-ai, nvidia, omniroute. Compaction auto and snapshots disabled. No
credential present. Never loaded by host Kilo; passed explicitly via `--config`.

## Defects found and fixed this run

1. Broker watched `sandbox/results/broker` while run 3 mapped a different
   directory — 13 requests queued unread. `CONDUCTOR_BROKER_DIR` now overrides.
2. Broker trusted caller-supplied authorization claims — now refused (B10).
3. Drain race on overlapping cycles — serialised.
4. Probe per-request timeout cut B8/B10 short — resolved by correct broker path.

## Remaining blockers

1. **Genuine Kilo-generated HTTP through the shim is unproven.** The shim was
   tested with synthetic HTTP clients, not with Kilo itself issuing requests.
   Kilo's `catalogChars=0` inside the sandbox means its provider registry did not
   load the isolated config, so no Kilo-originated request has traversed the
   shim. This is the outstanding item for item 5 of the directive.
2. **Anchor ACL** — `scripts/iso/harden-anchor-acl.ps1` still unexecuted.
3. **Zero-cost entitlement** — Kilo free-tier payment status unconfirmed.

## Holds

No live inference, no remote provider contact, no firewall change, no production
ACL change, no credential or provider configuration change, no OpenCode/Ollama
restoration, no Graphify invocation, no protected-process termination, no
production activation.
