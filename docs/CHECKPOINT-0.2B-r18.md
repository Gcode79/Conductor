# CHECKPOINT 0.2B — r18 (Kilo provider transport, offline)

Date: 2026-12-23 (HST). Successor to r17. Offline/fixture validation only.
No live or remote inference has been dispatched; no provider was contacted.

## Defect D1 — credential source violates the directive; LIVE stays blocked

`src/harness/kilo-provider-transport.js:65-88` `loadCredential()` reads
`C:\Users\josho\.local\share\kilo\auth.json` (default; overridable by the
operator env `CONDUCTOR_KILO_AUTH_PATH`, `scripts/iso/file-broker.js:284`) and
takes `parsed.openai.access` (lines 79-80). It returns that string as the bearer
token, and `dispatch()` sends it as `Authorization: Bearer <token>` to
`https://ai-gateway.kilo.ai/api/v1/chat/completions` (lines 22-23, 153).

Inspection of the auth store by key name and type only (no value was printed or
copied):

| Top-level key | Fields (name: type) |
|---|---|
| `opencode` | `type: string` ("api"), `key: string` (len 51) |
| `openai` | `type: string` ("oauth"), `refresh: string` (len 196), `access: string` (len 1801, JWT-shaped), `expires: number`, `accountId: string` (len 36) |
| `atomic-chat` | `type: string` ("api"), `key: string` (len 5) |
| `omniroute` | `type: string` ("api"), `key: string` (len 35) |

`docs/R10-CANARY-AND-ROUTES.md:167-174` records `kilo auth list` as five entries:
OpenCode api, OpenAI oauth, Atomic Chat api, omniroute api, Kilo managed account
(personal). The auth store holds the four non-managed entries; the `openai`
entry is the OpenAI OAuth connection, not the Kilo managed account. The same
document (lines 190-194) states the OpenAI OAuth connection is a subscription
entitlement whose overage behaviour is unknown and is not a zero-cost candidate.

So the transport, if LIVE were reachable, would extract an OAuth access token
from a different provider's entry and send it to Kilo's gateway. That is the
exact case the directive prohibited. The code path is currently latent because
the eligibility gate denies first (see below), but it is present and would run
the moment a `kilo/...` route is registered.

Additional defects in the same area:

- D1a: `loadCredential()` ignores the `expires` field; an expired token would be
  sent.
- D1b: the endpoint and Bearer scheme are INFERRED from strings in the installed
  Kilo client (`c:\Users\josho\.vscode\extensions\kilocode.kilo-code-7.11.2-win32-x64\bin\kilo.exe`
  contains `https://ai-gateway.kilo.ai/api/v1`). No file under `docs/` mentions
  the endpoint or the auth scheme; the only occurrence in the repository is the
  transport module itself. No documented auth interface for the Kilo managed
  account was found in the repository.
- D1c: `dispatch()` accepts `allowInsecureLoopback: true` (line 132) and an
  injectable `requestFn` (line 164). The broker passes neither, so the production
  path is pinned, but the module's own guard is weaker than "pinned endpoint
  only".

Recommended fix: remove the `parsed.openai.access` read; source the credential
only through a sanctioned Kilo auth interface (or a credential provisioned for
Conductor), add a loader test that refuses `type: "oauth"` entries and entries
not explicitly named for Kilo, and check `expires`. Until then LIVE must remain
blocked.

## What loadCredential reads

| Item | Value |
|---|---|
| File | `C:\Users\josho\.local\share\kilo\auth.json` (default), or `CONDUCTOR_KILO_AUTH_PATH` |
| Top-level key | `openai` |
| Field | `access` (string, minimum length 16) |
| Returned | `{ ok: true, token }` or `{ ok: false, code: 'CREDENTIAL_UNAVAILABLE' }` |
| Never | logged, written to an artifact, or placed in a child environment |

## What resolveEndpoint / dispatch allow

- `resolveEndpoint(requested)` (line 53): absent/null returns the pinned
  `https://ai-gateway.kilo.ai/api/v1`; any other string returns
  `ENDPOINT_NOT_AUTHORIZED`; the exact pinned value is accepted.
- `dispatch()` (line 110): POST to `<endpoint>/chat/completions`, body is
  `model`, `messages`, `stream: false`, optional `tools`, `tool_choice`,
  `max_tokens`. One attempt, no retry, no model substitution, no fallback.
  Redirects (3xx) are refused. Non-2xx is `PROVIDER_FAILED`; unparseable body is
  `PROVIDER_OUTCOME_UNKNOWN`; 2xx with usage is `PROVIDER_RESPONSE_CONFIRMED`;
  2xx without usage is `PROVIDER_USAGE_UNAVAILABLE`. Timeout or transport error
  before contact is `CANCELLED`/`FAILED`; after contact it is
  `PROVIDER_OUTCOME_UNKNOWN`. Non-pinned non-loopback endpoints are
  `DENIED_BEFORE_DISPATCH` unless `allowInsecureLoopback: true` and the host is
  `127.0.0.1`/`localhost` over `http:`.

## Broker LIVE path

`scripts/iso/file-broker.js`: mode from `CONDUCTOR_BROKER_MODE` (missing/invalid
exits 3), endpoint from `CONDUCTOR_PROVIDER_ENDPOINT` (unauthorized exits 4),
budget `CONDUCTOR_MAX_CALLS_PER_RUN` (default 5), deadline
`CONDUCTOR_DEADLINE_MS` (default 120000, monotonic hrtime). `authorize()` refuses
caller-supplied authorization claims, unauthorized models, paid fallback,
blocked/unapproved purposes, out-of-scope maxTokens, an expired deadline and an
exhausted budget, and reserves the slot before dispatch (never refunded). The
LIVE branch (line 274) checks the deadline, then `checkRouteEligibility()`
(line 280) against `evidence/conductor-route-registry.json` before any
credential read (line 284). The registry has no `kilo/...` route, so LIVE
currently always denies `UNVERIFIED` before `loadCredential()` is reached.

## Test suite

- `npm test`: 459 tests, 459 pass, 0 fail, 0 skipped, exit 0. Log
  `%TEMP%/suite-r18.log` written 2026-12-24T09:28:49Z, after the last source/test
  mtime (09:27:59Z). The 24 new tests in `test/kilo-transport.test.js` all pass
  (log lines 326-353); the prior 435 are preserved.
- A fresh re-run was attempted and refused by the AUTO MODE GATE; the result
  above is the existing log, not a second run.

## Hashes

Before = entry in `baseline/freeze/r10-successor-immutable.sha256`. After = fresh
`sha256sum` this checkpoint.

| File | Before | After |
|---|---|---|
| `scripts/iso/file-broker.js` | `588cb921f6b304ed3b4ca532f582ae3bed8014eab546cfe8c028b7f25d18c74f` | `73984346dd682df1f37aa5ad4f3c5df61d55e3162152dc3db74dfbdd3f61b44e` |
| `test/benchmarks.test.js` | `6298bfa887ceabd0700addebf7883e15f4440ffe6ca5171bce40d74006567379` | `9a8958e00790bdb4a90b78d7cc0702137aed09485861fa952e898bba879e42eb` |
| `test/mechanical-limits.test.js` | `1198f7e01e0646d66a0c0aedc0c4812ec761414ffcbdef25329455c7305541eb` | `927020ff47aa67b38b86b510d642829e88aaa781aab0cabbd996d107658a916d` |
| `src/harness/kilo-provider-transport.js` | (new) | `251ee8ad9f0ac98ea5b928dac25cacc0562ccff1de0cdd96c926404801a0299c` |
| `test/kilo-transport.test.js` | (new) | `103195792c108504d0ccf6de9cde84b636208f622439e9fe34a7ca5b6b4530a4` |
| `evidence/conductor-route-registry.json` | `57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3` | unchanged (manifest check OK) |

The two modified test files are changes to existing test code: `benchmarks.test.js`
permits exactly the transport module in the network-import guard;
`mechanical-limits.test.js` sets `CONDUCTOR_BROKER_MODE: 'MOCK'` in its broker
helper (the broker now requires an explicit mode).

## Freeze and preserved hashes (fresh)

- `sha256sum -c baseline/freeze/r10-successor-immutable.sha256`: 9867 OK, 3
  FAILED (the three modified files above), expected.
- `baseline/freeze/r10-successor-immutable.sha256` unchanged:
  `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301`. No successor
  manifest created.
- Roadmap v2 `cb7597fd0786249326833e41fb426b17f04179ef0f673da3fb6cf978eb186c93`
- Roadmap v1 `57aaf65c987e97793def25fd46309e393815c11ea8303939818a7e876934346f`
- `baseline/accountability/verifier-registry.anchor.json`
  `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a`
- Historical ledger `evidence/accountability/accountability-evidence-ledger.md`
  `813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21`
- `evidence/zero-cost-models.json`
  `60ddf7268b7157d79748ce2190042da6e4c18a110de07c27d1da810728fa8169`
- `~/.config/kilo/kilo.jsonc` `881a17aca2516d96893c6fa10bf8e488a958c365cd45f6c5d31c9c948468b7a9`
- `~/.kilo/kilo.jsonc` `aefc1da341c179b6bfb17874d8eaa53173336d9802bf608d56cec906cace2e2c`
- `~/.local/share/kilo/auth.json` `e5d301efc44a0cb2fa04544099dcf7aae67194074a0155245956fecbe03e704b`

## Negative control matrix

| Control | Dedicated test | Status |
|---|---|---|
| Missing entitlement | `kilo-transport.test.js`: "live mode denies an unregistered route before any credential read" (UNVERIFIED); "trusted provenance alone does not bypass the eligibility gate" (FREE_LABEL_ONLY). Unit: `adversarial-recovery.test.js` free-label-only, no-record, unrecognised-control, exhausted-quota cases | Covered at unit level and for the unregistered-route broker path; no broker-level test with a registered-but-unentitled kilo record (registry is fixed) |
| Expired provenance | `adversarial-recovery.test.js`: "rejects an expired provenance record" (EXPIRED); `kilo-adapter.test.js`: "denies missing, malformed and expired provenance" | Covered only by the older route-eligibility and adapter tests; no dedicated broker/transport LIVE test |
| Unauthorized model / endpoint | "unauthorized model is refused in live mode"; "unauthorized endpoint exits 4 without dispatch"; "endpoint override is refused"; "non-pinned non-loopback endpoint is denied before any contact" | Covered |
| Paid fallback | "paid fallback is refused in live mode"; `mechanical-limits.test.js`: "paid fallback remains forbidden"; `adversarial-recovery.test.js`: "rejects a route that permits paid fallback" | Covered |
| Credential exposure | "credential loader fails closed without leaking the token"; "redacts bearer tokens and JWTs" | Partial: loader failure and redaction helper only; no end-to-end assertion that the token is absent from the output artifact, audit log and child environment |
| Caller-controlled auth | "caller-supplied authorization claim is refused in live mode" (`authorized: true`); `mechanical-limits.test.js`: "caller cannot override the budget or deadline" | Partial: authorization/budget claims covered; no test for a caller-supplied credential path, token or endpoint field in the body (unknown body fields are ignored, not refused) |
| Exhausted budget | "exhausted budget refuses the sixth call in live mode"; `mechanical-limits.test.js`: "sixth request is refused with SCOPE_EXCEEDED", "broker defaults to a five-call budget", "a failed dispatch cannot refund a consumed call" | Covered |
| Expired deadline | "expired deadline refuses dispatch in live mode"; `mechanical-limits.test.js`: "an expired deadline refuses dispatch", "no dispatch occurs after the deadline expires" | Covered; the LIVE test reaches cancellation through the pre-LIVE delay branch, so the LIVE branch's own `remaining <= 0` check is not separately exercised |
| Delayed response | `mechanical-limits.test.js`: "a delayed upstream is cancelled at the deadline and consumes the call"; "expired deadline refuses dispatch in live mode"; transport "timeout before contact is cancelled" | Partial: pre-contact timeout and mock delay covered; no test for a timeout after the provider was contacted (contacted=true -> UNKNOWN) |
| Invalid mode | "mode resolution fails closed when absent or invalid"; "missing mode exits 3 without dispatch"; "invalid mode exits 3 without dispatch" | Covered |
| Mock substitution in live | None | No dedicated test asserts that a LIVE-mode failure never returns mock content or `deterministic: true`; the closest are the LIVE denial tests asserting `ok: false` and `providerContacted !== true` |
| Unapproved auxiliary | "unapproved auxiliary purpose is refused in live mode" (`compaction`); `mechanical-limits.test.js`: "auxiliary purposes can be restricted to primary only" (`title`, `summary`) | Covered; the LIVE test hits the blocked-purpose branch, the allowlist branch is tested in MOCK mode |

## Blocker matrix

| # | Blocker | Status | Blocks |
|---|---|---|---|
| D1 | Credential source reads the OpenAI OAuth token from Kilo's auth store; endpoint/Bearer scheme inferred, not documented | OPEN — defect, LIVE must stay blocked | Any live dispatch |
| B1 | Verifier anchor protection | BLOCKED — `docs/OPTION-B-OPERATOR-PROCEDURE.md` has stale manifest digest `4c3dc463...`; needs correction, independent review, separate operator approval | Production acceptance |
| B2 | Kilo account zero-cost entitlement | UNVERIFIED — no billing tier exposed by account status/profile | Any live dispatch |
| B3 | Mechanical limits (5 calls, 120 s, reservations) | RESOLVED | — |
| B4 | Auxiliary mediation | Out of scope / unqualified | Genuine Kilo auxiliary traffic |
| B5 | Windows Sandbox | Qualified; AppContainer historical | — |

## Approvals needed for one controlled live run

1. Fix D1: a sanctioned Kilo auth interface (or a Conductor-provisioned
   credential) replacing the `openai.access` read, with loader tests refusing
   OAuth and non-Kilo entries; documented endpoint and auth scheme.
2. A trusted `kilo/nvidia/nemotron-3.5-super-vl:free` route-eligibility record
   with a real provider-side zero-spend control (`PREVENTIVE_REMOTE`), plus
   provider-side zero-cost confirmation for the Kilo managed account.
3. Operator explicit authorization for the single live run.

## Processes (rechecked)

`node.exe` = 2 (OmniRoute: pid 25536 and its child 25444), `kilo.exe` = 1
(pid 28500, VS Code Kilo extension). No orphaned test processes.

## Holds

No live inference, no provider contact, no credential value printed or copied,
no paid fallback, no production activation, no frozen-manifest or anchor change,
no Kilo config change, no ECC/OmniRoute change, no Graphify, no OpenCode/Ollama
restore, no elevated/ACL operation.
