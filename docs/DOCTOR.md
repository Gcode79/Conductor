# Doctor — Dialect Preflight for MCP Tool Schemas

`scripts/doctor.js` screens the local MCP tool surface against a
provider's schema dialect **before** a live run, so an incompatible
hosted schema (the zapier `negatable` incident: one extension key in
one tool rejected a 353-tool payload with a 400) is named locally
instead of discovered as a burned deadline.

## Usage

```powershell
node scripts/doctor.js                 # text report, exit 0/1
node scripts/doctor.js --json          # machine-readable report
node scripts/doctor.js --config <kilo.jsonc> --timeout-ms 90000
```

Exit codes: `0` no violations · `1` violations found · `2` config/
usage error.

## Verdicts per server

| Status | Meaning |
|---|---|
| `clean` | Enumerated; no dialect violations (risks may exist, counted separately) |
| `violations` | Enumerated; extension keys outside the dialect found (tool + path printed) |
| `auth-required` | Direct enumeration denied (401/403) — **unverified**, not clean |
| `error` | Enumeration failed otherwise (timeout, spawn, RPC) |
| `disabled` | `enabled:false` in config — skipped |

Findings use two severities (`src/core/schema-dialect.js`):
**violation** = custom/extension key in neither the Gemini allowlist
nor standard JSON Schema vocabulary (the `negatable` class — expect a
provider rejection if passed through verbatim); **risk** = standard
JSON Schema key outside the Gemini allowlist (the Kilo conversion may
handle it; reported for awareness). Only violations set exit 1.

## Quarantine guidance

When violations are found, doctor prints a `--disable <csv>`
recommendation naming exactly the offending servers. For combined/
live runs use the wrapper, which toggles only those servers (backup +
byte-identical restore):

```powershell
node scripts/run-combined-without-openrouter.js --disable <csv> -- --arm combined ...
```

## Limits (read before trusting a clean bill)

- Doctor enumerates **unauthenticated** tool lists where the server
  permits them. Kilo's authenticated view can differ (more tools,
  different schemas). `auth-required` servers are unverified by
  design; for suspected dialect rejections, ground truth remains the
  Kilo-driven bisect (`scripts/bisect-negatable-server.js --multi`,
  anchored evidence).
- Risk-tier keys are conversion-dependent: Kilo may strip or convert
  them correctly. Doctor flags them; it does not fail on them.
- Output contains server/tool names and schema paths only — never
  env values, headers, or URLs (fixture-verified).

## Dialect proxy (Phase 3a)

`scripts/dialect-proxy.js` is a local stripping proxy for the
Kilo → provider path:

```
Kilo --(OpenAI chat completions)--> dialect-proxy --> omniroute --> Gemini
```

It deletes violation-class extension keys (the `negatable` class)
from tool parameter schemas in flight — risk-tier standard keys are
kept for downstream conversion, and data subtrees
(`default`/`example`/`enum` values) are preserved verbatim. Responses,
including SSE streams, pass through untouched; every strip is logged
as count + tool:path (never headers or bodies). With the proxy in
path, offending servers can stay **enabled** — no quarantine
deviation. Point the Kilo provider baseURL at the proxy
(`http://127.0.0.1:20129/v1` by default) for the run's duration.

Status: sanitizer + proxy proven against a fake upstream in sandbox
(strip verified, SSE intact, secrets unlogged).

## Wrapper `--proxy` mode (Phase 3b)

`scripts/run-combined-without-openrouter.js --proxy` keeps **every MCP
server enabled** (zapier included, at full fidelity) and instead
rewrites the provider `baseURL` whose port is 20128 to the local
dialect proxy for the run's duration:

```powershell
node scripts/run-combined-without-openrouter.js --proxy -- --arm combined ...
```

- `--proxy` and `--disable` are mutually exclusive (exit 2 if both).
- Unknown wrapper flags fail closed (`USAGE_ERROR`, exit 2, before any
  config write) — runner arguments must follow `--`. (Hardened after a
  stale-checkout canary leaked `--proxy` into the runner as an
  "unknown argument" only after a wasted probe.)
- `--pace-ms <ms>` (proxy modes only; exit 2 without `--proxy`) spaces
  forwarded request *starts* at least that far apart in the dialect
  proxy (Phase 4a availability pacing — see `docs/WINDOWS-KILO-TESTING.md`).
  Positive waits log as `PROXY_LOG: PACE wait_ms=N`. Mechanism proven
  in sandbox and live (canary: gate engaged repeatedly); efficacy
  measured **negative** at 20s — the free-quota limiter is window
  budget vs cumulative dispatch mass, not burst rate. Kept opt-in
  with no efficacy claim for this route.
- Provider baseURLs on port 20128 are rewritten to
  `http://127.0.0.1:<proxyPort>` (path suffix preserved); if none
  match, the wrapper aborts before any write
  (`PROVIDER_BASEURL_NOT_FOUND`, exit 2). Per-replacement lines name
  provider and path only — never URLs with credentials.
- The proxy child is spawned (`--proxy-port <p>` default 20129,
  `--upstream <url>` default: the original baseURL origin); the
  wrapper waits for its port before probing. Proxy `STRIP` lines are
  relayed as `PROXY_LOG: ...`.
- The standard verify probe runs behind the proxy; if `negatable` is
  still IN, the wrapper aborts and points at quarantine mode
  (`--disable zapier`).
- Config is backed up to `<config>.bak-dialect-proxy` and restored
  byte-identical (sha256-verified) in `finally`/SIGINT; the proxy
  child is killed on exit.
- Status: proven end-to-end in sandbox (fake transport: zapier-on +
  original port → IN, zapier-on + proxy port → OUT, config restored,
  port freed; disable-mode regression re-proven) **and live**: the
  operator canary ran a full combined task behind the proxy —
  probe OUT with all servers enabled, 24 `STRIP count=27` lines,
  builder/verifier byte-exact; the chain DNF'd only on free-quota
  credential exhaustion (reviewer link), attributed in-band. See
  `docs/WINDOWS-KILO-TESTING.md` for the canary record.
