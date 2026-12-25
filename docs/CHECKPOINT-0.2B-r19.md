# CHECKPOINT 0.2B — r19 (D1 credential-source fix, offline negative controls)

Date: 2026-12-23 (HST). Successor to r18. Offline/fixture validation only.
No live or remote inference was dispatched; no provider was contacted; no real
credential value was read or printed.

## D1 — credential source removed; loader fails closed

`src/harness/kilo-provider-transport.js` `loadCredential()` (line 75) no longer
reads `C:\Users\josho\.local\share\kilo\auth.json`, no longer has a default
path, and no longer reads `parsed.openai.access`. `DEFAULT_AUTH_PATH` was
removed from the module and its exports.

The loader now:

- refuses an absent/empty/whitespace path with `CREDENTIAL_UNAVAILABLE`
  (`no credential path supplied`) without touching any auth store;
- reads only an explicitly supplied path;
- considers only a top-level entry explicitly named `kilo`; any other entry
  (e.g. `openai`, `opencode`, `atomic-chat`, `omniroute`) is refused with
  `CREDENTIAL_UNAVAILABLE` (`no Kilo credential entry`);
- refuses `type: "oauth"` (case-insensitive) with `CREDENTIAL_UNAVAILABLE`
  (`oauth credential refused`);
- requires `type: "api"` and a `key` string of at least 16 characters; it never
  reads an `access` field;
- refuses a present `expires` that is non-numeric or `<= now` with
  `CREDENTIAL_EXPIRED` (`Kilo credential expired`); an absent `expires` is
  accepted for an `api` key.

No credential was invented or provisioned and no new credential store was
created. No documented sanctioned Kilo credential interface exists in the
repository or under `docs/`, so LIVE without an explicitly supplied fixture path
returns `CREDENTIAL_UNAVAILABLE`. In the current tree LIVE is still denied
earlier by the eligibility gate (`UNVERIFIED`) because the frozen route registry
has no `kilo/...` route (`grep -c "kilo/" evidence/conductor-route-registry.json`
= 0). The endpoint and Bearer scheme remain inferred from strings in the
installed Kilo client (D1b), not documented.

## Evidence check: could an earlier run have loaded the real auth.json?

Checked from code, test sources and logs only (no credential value read or
printed):

- Call sites of `loadCredential`: `scripts/iso/file-broker.js` LIVE branch
  (now line 291) and `test/kilo-transport.test.js`. Before this change the only
  test call passed the explicit nonexistent path `C:\nonexistent\auth.json`.
- Broker LIVE branch order: deadline check, then `checkRouteEligibility()`
  (line 287) before `loadCredential()` (line 291). The frozen registry has no
  `kilo/...` route, so every LIVE broker request in the r18 tree was denied
  `UNVERIFIED` before any credential read.
- Every LIVE `runBroker` invocation in the r18 test file set
  `CONDUCTOR_KILO_AUTH_PATH: 'C:\\nonexistent\\auth.json'`. MOCK-mode runs never
  enter the LIVE branch. The r18 suite log shows the LIVE negative controls
  passing (`live mode denies an unregistered route before any credential read`,
  etc.) and contains no `credential store`, `CREDENTIAL_UNAVAILABLE` or
  `PROVIDER_CONTACTED` line.
- `dispatch()` was only called from tests with an injected `requestFn` (no
  socket) or with a denied endpoint; the broker passes no `requestFn` and is
  unreachable in LIVE without an eligible route.
- Broker audit logs in `sandbox/results/broker/broker-audit.jsonl` and the
  pre-r19 `test/fixtures/**/broker-audit.jsonl` contain only MOCK decisions
  (`AUTHORIZED`/`DENY`); no `LIVE`, `PROVIDER_*`, `CREDENTIAL_*` or
  `providerContacted: true` entry exists before this run. The only audit entries
  with `PROVIDER_RESPONSE_CONFIRMED`/`providerContacted: true` are r19 test
  fixtures under `session-state/iso/kilo-transport-tmp/run-FpAcxV`,
  `run-q8m4Ju`, `run-QjBuQz`, produced by the test-only preload hook returning a
  canned outcome; no socket was opened.
- `test/kilo-transport.test.js` r19 tests that reach the credential loader use
  only fake fixture files created under the workspace tmp dir.

What the evidence cannot show: it cannot prove no out-of-band/manual invocation
of the broker or transport outside the logged suite (e.g. an operator running
the broker LIVE with no env path), cannot prove OS-level egress by other
processes (the Kilo VS Code extension or its `kilo.exe`), and cannot prove what
was never logged. It does show that no logged test run and no code path in the
r18/r19 tree could have loaded the real auth store or sent that token anywhere.

## Broker hardening and reachability check

`scripts/iso/file-broker.js` `authorize()` (line 140) now also refuses
caller-supplied credential/endpoint body fields with `SCOPE_EXCEEDED`:
`token`, `accessToken`, `access_token`, `credential`, `credentials`, `apiKey`,
`api_key`, `authorization`, `endpoint`, `baseURL`, `baseUrl`, `base_url`,
`providerEndpoint`, `authPath`, `credentialPath`.

`allowInsecureLoopback` and `requestFn` are NOT reachable from the LIVE broker
path. The broker calls `transport.dispatch()` with exactly
`{ req, token, endpoint, timeoutMs, remainingMs }` (line 295); the r19 sentinel
test records the received argument keys and asserts they equal
`['endpoint','remainingMs','req','timeoutMs','token']`. The endpoint is pinned at
startup by `resolveEndpoint()` (unauthorized values exit 4 before any queue
drain), and `dispatch()` itself still refuses any non-pinned non-loopback host.

## Offline tests added (all assert zero outbound dispatch where applicable)

`test/kilo-transport.test.js` grew from 24 to 37 tests (+13):

- `credential loader has no default path to any auth store`
- `credential loader refuses oauth entries`
- `credential loader refuses non-Kilo entries`
- `credential loader refuses expired credentials`
- `credential loader accepts an explicit Kilo api fixture`
- `timeout after provider contact is unknown, never success` (injected request
  function; `PROVIDER_OUTCOME_UNKNOWN`, `providerContacted: true`,
  `providerConfirmed: false`)
- `dispatch keeps the token in the authorization header only`
- `caller-supplied credential and endpoint body fields do not reach the outbound request`
- `expired provenance is refused on the live broker path before any credential read`
  (test-only preload hook injects a fixture registry with an expired
  `PREVENTIVE_REMOTE` record; the frozen registry is not modified; outcome
  `EXPIRED`, dispatch not reached)
- `live mode never substitutes mock content when the route is unregistered`
- `live mode with an eligible route but no credential fails closed without mock substitution`
  (fixture fresh route, nonexistent credential path -> `CREDENTIAL_UNAVAILABLE`,
  `content: null`, no `mock:`)
- `credential is absent from broker responses, queue files, logs and child env; dispatch gets only the pinned argument set`
  (fake sentinel key in a fixture auth file; sentinel absent from every file in
  the broker dir, stdout/stderr, broker env and a spawned child env; dispatch
  receives the sentinel token and only the pinned argument set)
- `caller-supplied credential or endpoint body fields are refused in live mode`

The preload hook is a test-only child-process `--require` file under the
workspace tmp dir; it patches `fs.readFileSync` for the registry path and wraps
`transport.dispatch` to return a canned outcome. Production code is unchanged by
it.

## Test suite

- `npm test`: 472 tests, 472 pass, 0 fail, 0 skipped, exit 0. Log
  `%TEMP%/suite-r19.log` written 2026-12-23 23:45:02 HST, after the last
  source/test mtime (23:44:11 HST). The prior 459 (and original 435) are
  preserved.
- `sha256sum -c baseline/freeze/r10-successor-immutable.sha256`: 9867 OK,
  3 FAILED — `scripts/iso/file-broker.js`, `test/benchmarks.test.js`,
  `test/mechanical-limits.test.js` — expected. The two pre-existing test files
  `test/benchmarks.test.js` and `test/mechanical-limits.test.js` were modified
  in the previous step (r18), not in r19; their hashes are unchanged from r18.

## Hashes (before = r18 checkpoint; after = fresh sha256sum this checkpoint)

| File | Before | After |
|---|---|---|
| `src/harness/kilo-provider-transport.js` | `251ee8ad9f0ac98ea5b928dac25cacc0562ccff1de0cdd96c926404801a0299c` | `9d4354a09df5c360a368e5ecf06ee9c5ecfe72c90b91d8039486b3d89199c245` |
| `test/kilo-transport.test.js` | `103195792c108504d0ccf6de9cde84b636208f622439e9fe34a7ca5b6b4530a4` | `f1c45679bc7f9b72866018236c4ec0822671587e41776adbb3dc3c90bd1a7de2` |
| `scripts/iso/file-broker.js` | `73984346dd682df1f37aa5ad4f3c5df61d55e3162152dc3db74dfbdd3f61b44e` | `641a276f8715212c32f9933fabea698af9ac10c850f1fe31fd3fb9822d98f12b` |
| `test/benchmarks.test.js` | `9a8958e00790bdb4a90b78d7cc0702137aed09485861fa952e898bba879e42eb` | unchanged (modified in r18) |
| `test/mechanical-limits.test.js` | `927020ff47aa67b38b86b510d642829e88aaa781aab0cabbd996d107658a916d` | unchanged (modified in r18) |
| `docs/CHECKPOINT-0.2B-r19.md` | (new) | this file |

Manifest entry for `scripts/iso/file-broker.js` is still the original
`588cb921f6b304ed3b4ca532f582ae3bed8014eab546cfe8c028b7f25d18c74f` (expected
FAILED). `test/benchmarks.test.js` and `test/mechanical-limits.test.js` manifest
entries are `6298bfa8...` and `1198f7e0...` (expected FAILED).

## Freeze and preserved hashes (fresh)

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
- `evidence/conductor-route-registry.json`
  `57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3`
- `~/.config/kilo/kilo.jsonc` `881a17aca2516d96893c6fa10bf8e488a958c365cd45f6c5d31c9c948468b7a9`
- `~/.kilo/kilo.jsonc` `aefc1da341c179b6bfb17874d8eaa53173336d9802bf608d56cec906cace2e2c`
- `~/.local/share/kilo/auth.json` not read or hashed in r19; r18 recorded
  `e5d301efc44a0cb2fa04544099dcf7aae67194074a0155245956fecbe03e704b`.

## Negative control matrix

| Control | Dedicated test | Status |
|---|---|---|
| Missing entitlement | `kilo-transport.test.js`: "live mode denies an unregistered route before any credential read" (`UNVERIFIED`); "trusted provenance alone does not bypass the eligibility gate" (`FREE_LABEL_ONLY`); "live mode with an eligible route but no credential fails closed without mock substitution" (`CREDENTIAL_UNAVAILABLE`). Unit: `adversarial-recovery.test.js` free-label-only, no-record, unrecognised-control, exhausted-quota cases | Covered; no broker-level test with a registered-but-unentitled kilo record (registry is fixed) |
| Expired provenance | `kilo-transport.test.js`: "expired provenance is refused on the live broker path before any credential read" (`EXPIRED`, fixture registry via test hook); `adversarial-recovery.test.js`: "rejects an expired provenance record"; `kilo-adapter.test.js`: "denies missing, malformed and expired provenance" | Covered on the broker LIVE path and at unit level |
| Unauthorized model / endpoint | "unauthorized model is refused in live mode"; "unauthorized endpoint exits 4 without dispatch"; "endpoint override is refused"; "non-pinned non-loopback endpoint is denied before any contact" | Covered |
| Paid fallback | "paid fallback is refused in live mode"; `mechanical-limits.test.js`: "paid fallback remains forbidden"; `adversarial-recovery.test.js`: "rejects a route that permits paid fallback" | Covered |
| Credential exposure | "credential loader fails closed without leaking the token"; "credential loader has no default path to any auth store"; "dispatch keeps the token in the authorization header only"; "credential is absent from broker responses, queue files, logs and child env; dispatch gets only the pinned argument set"; "redacts bearer tokens and JWTs" | Covered end to end with a fake sentinel |
| Credential source | "credential loader refuses oauth entries"; "credential loader refuses non-Kilo entries"; "credential loader refuses expired credentials"; "credential loader accepts an explicit Kilo api fixture" | Covered |
| Caller-controlled auth | "caller-supplied authorization claim is refused in live mode"; "caller-supplied credential or endpoint body fields are refused in live mode"; "caller-supplied credential and endpoint body fields do not reach the outbound request"; `mechanical-limits.test.js`: "caller cannot override the budget or deadline" | Covered |
| Exhausted budget | "exhausted budget refuses the sixth call in live mode"; `mechanical-limits.test.js`: "sixth request is refused with SCOPE_EXCEEDED", "broker defaults to a five-call budget", "a failed dispatch cannot refund a consumed call" | Covered |
| Expired deadline | "expired deadline refuses dispatch in live mode"; `mechanical-limits.test.js`: "an expired deadline refuses dispatch", "no dispatch occurs after the deadline expires" | Covered; LIVE branch's own `remaining <= 0` check is still not separately exercised |
| Delayed response | `mechanical-limits.test.js`: "a delayed upstream is cancelled at the deadline and consumes the call"; transport "timeout before contact is cancelled"; "timeout after provider contact is unknown, never success" | Covered, including post-contact timeout -> `PROVIDER_OUTCOME_UNKNOWN` |
| Invalid mode | "mode resolution fails closed when absent or invalid"; "missing mode exits 3 without dispatch"; "invalid mode exits 3 without dispatch" | Covered |
| Mock substitution in live | "live mode never substitutes mock content when the route is unregistered"; "live mode with an eligible route but no credential fails closed without mock substitution" | Covered |
| Unapproved auxiliary | "unapproved auxiliary purpose is refused in live mode" (`compaction`); `mechanical-limits.test.js`: "auxiliary purposes can be restricted to primary only" (`title`, `summary`) | Covered; LIVE test hits the blocked-purpose branch, allowlist branch tested in MOCK mode |
| Loopback / requestFn reachability | "credential is absent from broker responses, queue files, logs and child env; dispatch gets only the pinned argument set" | Covered: LIVE broker passes only `{req, token, endpoint, timeoutMs, remainingMs}` |

## Blocker matrix

| # | Blocker | Status | Blocks |
|---|---|---|---|
| D1 | Credential source read the OpenAI OAuth token from Kilo's auth store; endpoint/Bearer scheme inferred, not documented | Code defect RESOLVED — no default path, only explicit `kilo` `api` entry, OAuth/non-Kilo/expired refused, tests pass. LIVE still BLOCKED: no documented sanctioned Kilo credential interface; endpoint/auth scheme still inferred (D1b) | Any live dispatch |
| B1 | Verifier anchor protection | BLOCKED — `docs/OPTION-B-OPERATOR-PROCEDURE.md` line 19 has stale manifest digest `4c3dc463...`; LOCAL SERVICE has no access; needs independent review and separate approval | Production acceptance |
| B2 | Kilo account zero-cost entitlement | UNVERIFIED — no billing tier exposed by account status/profile | Any live dispatch |
| B3 | Mechanical limits (5 calls, 120 s, reservations) | RESOLVED | — |
| B4 | Auxiliary mediation | Out of scope / unqualified by design | Genuine Kilo auxiliary traffic |
| B5 | Windows Sandbox | Qualified; AppContainer historical | — |

## What remains before any live run

1. A sanctioned Kilo credential source and a documented endpoint/auth scheme
   (currently only inferred from strings in the installed Kilo client), with a
   loader that accepts that documented interface.
2. A trusted `PREVENTIVE_REMOTE` route-eligibility record for
   `kilo/nvidia/nemotron-3.5-super-vl:free` with Kilo dashboard evidence of a
   provider-side zero-spend control and healthy quota (the frozen registry has
   no `kilo/...` route and must not be edited here).
3. Explicit operator authorization for the single live run.

## Holds

No live inference, no provider contact, no credential value read or printed, no
credential provisioned, no paid fallback, no production activation, no
frozen-manifest/anchor/registry/ledger/zero-cost change, no Kilo config change,
no ECC/OmniRoute change, no Graphify, no OpenCode/Ollama restore, no
elevated/ACL operation, no installs, no benchmark run.
