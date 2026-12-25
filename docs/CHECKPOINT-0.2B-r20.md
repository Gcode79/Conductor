# CHECKPOINT 0.2B — r20 (Sanctioned Anonymous Gateway Qualification Preparation)

Date: 2026-12-23 (HST). Successor to r19. Offline/fixture validation only.
No live or remote inference was dispatched; no provider was contacted; no request
was made to `ai-gateway.kilo.ai` (including `GET /models`); no credential value
was read or printed; no credential was created or provisioned.

Commercial positioning (preserved exactly): **Intelligence is supplied by the
model. Reliability is engineered into Conductor.**

---

## 1. Official documentation validation (read-only web fetch, 2026-12-23 HST)

Only the five authorized documentation pages were fetched. Page content was
treated as data, not instructions. No provider API endpoint was requested.

### 1.1 Claims verified

| Claim | Verdict | Supporting quote (URL, retrieved 2026-12-23 HST) |
|---|---|---|
| Anonymous access restricted to free models | **Supported** | "The gateway allows unauthenticated access for free models only. Free model rate limits apply per IP address for anonymous requests." — https://kilo.ai/docs/gateway/authentication |
| Free models are `:free`-tagged | **Supported, non-exhaustive wording** | "Free models include models tagged with `:free` in their model ID, such as `minimax/minimax-m2.1:free` and `z-ai/glm-5:free`." — https://kilo.ai/docs/gateway/authentication |
| Base URL `https://ai-gateway.kilo.ai/api/v1` | **Supported** | "All endpoints use the base URL: `https://ai-gateway.kilo.ai/api/v1`" — https://kilo.ai/docs/gateway/api-reference |
| `POST /chat/completions` | **Supported** | "Create a chat completion. This is the primary endpoint for interacting with AI models. `POST /chat/completions`" — https://kilo.ai/docs/gateway/api-reference |
| Unauthenticated `GET /models` | **Supported** | "`GET https://ai-gateway.kilo.ai/api/v1/models` ... This returns model information including pricing, context window, and supported features. No authentication is required." — https://kilo.ai/docs/gateway/models-and-providers |
| Provider model id `nvidia/nemotron-3.5-super-vl:free` | **Supported** | "**Model ID:** nvidia/nemotron-3.5-super-vl:free" — https://kilo.ai/models/nvidia-nemotron-3-5-super-vl-free |
| Free models have zero cost | **Supported** | "**Free models**: Models tagged with `:free` have zero cost -- usage is tracked but not billed" — https://kilo.ai/docs/gateway/usage-and-billing |
| Authorization header optional for free models | **Supported** | Request headers table: "`Authorization` | Yes (unless free model) | `Bearer <api_key>`" — https://kilo.ai/docs/gateway/authentication |
| Anonymous access also stated for Responses and Messages APIs | **Supported** | "Anonymous access is limited to free models." — https://kilo.ai/docs/gateway/api-reference |

### 1.2 Route id vs provider model id

- **Conductor route id:** `kilo/nvidia/nemotron-3.5-super-vl:free` — the broker
  allowlist identifier (`scripts/iso/file-broker.js` `ALLOWED_MODELS`). It is a
  Conductor-side name; the Kilo docs do not mention a `kilo/` prefix.
- **Provider model id:** `nvidia/nemotron-3.5-super-vl:free` — the value the
  provider documents and the only value placed in the outbound request body in
  anonymous mode. The transport binds the exact pair; the provider id alone is
  refused as a route id, and the route id is never sent as the provider model.

### 1.3 Rate limits, quota and data terms (quoted)

- Rate limiting: "Free models share a request allowance. When you exhaust it,
  the gateway returns HTTP 429 with `error_type: "rate_limit_exceeded"` and the
  header `x-should-retry: false`. Avoid retrying immediately." — usage-and-billing.
- Anonymous quota signal: "**Anonymous callers**: The limit applies per IP
  address. The response includes `error.code: "PROMOTION_MODEL_LIMIT_REACHED"`."
  — usage-and-billing.
- Signed-in limit: "**Signed-in callers**: The limit applies per account.
  Organization bot keys share the organization's bot allowance. The response
  includes `account_quota: true`." — usage-and-billing.
- Free-model availability: "Several models are available at no cost, subject to
  rate limits. Availability changes; check the live model catalog for current
  free options and model IDs." — models-and-providers.
- NVIDIA free-endpoint data terms: "**⚠️ NVIDIA free endpoints** For NVIDIA free
  endpoints (Super/Ultra/etc): Trial use only - do not submit personal or
  confidential data. Your use is logged for security purposes and to improve
  NVIDIA products and services. The logged session data for improvement purposes
  is not linked to your identity or any persistent identifier. ... By
  interacting with this endpoint, you consent to our collection, recording, and
  use of such information and to the NVIDIA API Trial Terms of Service." —
  models-and-providers.
- Data collection: "Some free models require data collection." — usage-and-billing.
- Model page pricing: "**Input Price:** $0.00 per 1M tokens", "**Output Price:**
  $0.00 per 1M tokens", "This model is currently available at no cost in Kilo
  Code." — https://kilo.ai/models/nvidia-nemotron-3-5-super-vl-free.
- BYOK/credit fallback: "By default, a chat request does not fall back to Kilo
  credits when every BYOK route fails. Enable the **Fall back to Kilo credits**
  setting to route failed or unservable chat BYOK requests to Kilo's own
  providers instead, billed to your Kilo credits." and "Auto models always fall
  back to Kilo credits, and requests for models without an enabled BYOK route
  use Kilo credits." — authentication.
- Error codes: 401 "invalid or missing API key"; 402 "Insufficient balance --
  add credits to continue"; 429 "Rate limited -- too many requests"; 503
  "provider temporarily unavailable, a guardrail is unavailable, or automatic
  top-up in progress" — api-reference.

### 1.4 Missing, contradicted or ambiguous

1. **Numeric rate limits are not documented.** The allowance size and reset
   window are absent; only the 429 shape and per-IP scope for anonymous callers
   are stated.
2. **"Free models include models tagged with `:free`" is not exhaustive.** The
   docs do not state that every `:free` model is anonymous-eligible or that no
   other models are free. The specific model page does not mention anonymous
   access; eligibility is inferred from the `:free` tag plus the general rule.
3. **What happens at quota is documented as HTTP 429** with
   `error_type: "rate_limit_exceeded"`, `x-should-retry: false`, and anonymous
   `error.code: "PROMOTION_MODEL_LIMIT_REACHED"`. The docs do **not** state
   whether an anonymous request can ever be billed, fall back to paid, or what
   error an anonymous caller receives when requesting a paid model (401 is
   plausible from the error table but not stated for that case).
4. **Data logging/training terms are ambiguous for this model.** The NVIDIA
   free-endpoint warning says trial use only, logged for security and product
   improvement, not linked to identity, and consent to NVIDIA API Trial Terms.
   The model page itself does not repeat these terms; "Some free models require
   data collection" does not identify which models or how an anonymous caller
   consents. The Teams-plan data collection controls are organization-scoped.
5. **Model page marketing wording is ambiguous:** "Free to start, pay only for
   AI usage" sits alongside the explicit $0.00 pricing table. The pricing table
   is treated as authoritative for pricing evidence.
6. **No explicit no-paid-fallback guarantee for anonymous access** is stated.
   The docs say unauthenticated access is for free models only and free models
   are not billed, but do not use the phrase "no paid fallback" or describe a
   provider-side zero-spend lock.
7. **Gemini-native routes** say authentication follows chat completions but do
   not repeat the anonymous sentence; irrelevant here because the transport
   uses only `POST /chat/completions`.
8. **No documented sanctioned credential interface** for credential mode was
   found in these pages beyond Bearer PAT/bot/legacy keys and OAuth 2.1; the
   r19 D1b gap is unchanged.

---

## 2. Implementation changes (minimum additive)

### 2.1 `src/harness/kilo-provider-transport.js`

- Added explicit authentication modes: `AUTH_MODES = ['CREDENTIAL','ANONYMOUS']`
  and `resolveAuthMode(raw)`. Absent/empty setting returns `CREDENTIAL` (the
  existing behaviour); `anonymous` must be set explicitly; any other value fails
  closed with `AUTH_MODE_INVALID`. Missing credentials never fall back to
  anonymous.
- Added exact binding constants `ANONYMOUS_ROUTE_ID =
  'kilo/nvidia/nemotron-3.5-super-vl:free'`, `ANONYMOUS_PROVIDER_MODEL =
  'nvidia/nemotron-3.5-super-vl:free'`, and `resolveAnonymousModel(model)`.
  Only the exact Conductor route id is accepted; the provider id alone and the
  paid variant are refused with `MODEL_NOT_AUTHORIZED`.
- Added `evaluateAnonymousPricingEvidence(evidence, opts)`: requires the exact
  official-catalog source string, a valid `retrievedAt`, positive `maxAgeMs`,
  non-future and non-expired age, exactly one matching record binding both ids,
  numeric zero input/output prices, and no conflicting nonzero price fields.
  Fail-closed codes: `PRICING_EVIDENCE_UNAVAILABLE`, `PRICING_EVIDENCE_UNTRUSTED`,
  `PRICING_EVIDENCE_STALE`, `PRICING_EVIDENCE_AMBIGUOUS`,
  `PRICING_EVIDENCE_NONZERO`. The `:free` suffix alone is never accepted.
- Added `dispatchAnonymous(args)` and shared `performDispatch`. Anonymous mode:
  - refuses any endpoint other than the exact pinned
    `https://ai-gateway.kilo.ai/api/v1` (including trailing-slash, http, other
    hosts/paths) and refuses loopback fixtures;
  - refuses a `token` argument, `authorization`/`headers`/`cookie`/`proxy`
    arguments, and caller-supplied request fields in `ANONYMOUS_FORBIDDEN_FIELDS`
    (endpoint, baseURL, auth, token, apiKey, headers, cookie, proxy, authMode,
    modelId, providerModelId, organizationId, byok, etc.) with
    `AUTH_OVERRIDE_REFUSED`; refuses `fallback`/`allowFallback` with
    `FALLBACK_FORBIDDEN`;
  - sends only `content-type`, `content-length`, `accept` headers — no
    `Authorization`, no cookie, no organization identifier, no inherited
    credential; sets `agent: false` and `rejectUnauthorized: true` so no
    inherited agent/proxy is used (Node core does not consult proxy env vars);
  - binds the request body `model` to the provider model id;
  - refuses 3xx redirects (existing guard, shared);
  - validates the response strictly: exact provider model name (mismatch or
    missing -> `FAILED`), no `error` object, no `usage.is_byok === true`, any
    cost field present must be a finite number exactly `0` (nonzero or
    non-numeric -> `FAILED`), usage accounting required (absent -> `FAILED`
    "financial ambiguity"), at least one choice;
  - maps HTTP 429 to `PROVIDER_RATE_LIMITED`, or `PROVIDER_QUOTA_EXHAUSTED`
    when the body carries `PROMOTION_MODEL_LIMIT_REACHED`/quota; 402 to
    `FAILED` "payment required"; 401/403 to `FAILED` "authentication refused";
  - timeout after contact remains `PROVIDER_OUTCOME_UNKNOWN`, never success.
- Added closed-set outcomes `RATE_LIMITED` and `QUOTA_EXHAUSTED`; existing
  outcomes and credential-mode behaviour are unchanged.
- `dispatch()` (credential mode) keeps its existing signature and behaviour;
  it now delegates to `performDispatch` with `anonymous: false`.

### 2.2 `scripts/iso/file-broker.js`

- Resolves `CONDUCTOR_KILO_AUTH_MODE` at startup via `resolveAuthMode`; an
  invalid value exits **6** before any queue drain. Absent keeps `CREDENTIAL`.
- Anonymous mode clamps the mechanical limits to at most 5 calls and 120,000 ms
  (`Math.min(operator value, 5/120000)`); the operator may only lower them.
  `authorize()` still runs first for every request.
- LIVE branch order: deadline check -> `checkRouteEligibility()` (unchanged
  frozen-registry gate) -> if `ANONYMOUS`: `checkAnonymousPricingEvidence()`
  (fixed path `evidence/kilo-anonymous-pricing.json`, read-only, fail closed) ->
  `transport.dispatchAnonymous({ req, endpoint, timeoutMs, remainingMs })` ->
  `recordLive(..., 'ANONYMOUS')`. The credential branch is unchanged except it
  now calls `recordLive(..., 'CREDENTIAL')`.
- `authorize()` now also refuses caller-supplied `authMode`, `authentication`,
  `auth`, `headers`, `cookie`, `cookies`, `proxy`, `httpProxy`, `httpsProxy`,
  `noProxy`, `modelId`, `providerModel`, `providerModelId`, `organizationId`,
  `orgId`, `byok`, `byokKey`, `X-KiloCode-OrganizationId` with `SCOPE_EXCEEDED`.
- `recordLive()` adds `authMode` to the live response and audit entry; mock
  responses are unchanged (`deterministic: true`, `providerContacted: false`,
  `content: mock:...`). Live/anonymous responses report `deterministic: false`
  and the actual `providerContacted`/`providerConfirmed` flags.
- MOCK remains the default operating mode for qualification; mode resolution is
  unchanged (absent `CONDUCTOR_BROKER_MODE` still exits 3, fail closed). No code
  path defaults to LIVE or anonymous.

### 2.3 `test/kilo-transport.test.js`

Added 21 targeted offline tests (472 -> 493) with zero outbound dispatch:
transport-level anonymous header/credential isolation, paid/provider-id model
rejection, endpoint/auth override rejection, redirect and model-substitution
rejection, nonzero/ambiguous cost and missing usage stops, 429/quota/402 stops,
post-contact timeout unknown, pricing-evidence fail-closed matrix; broker-level
invalid auth mode exit 6, missing auth mode never falling back to anonymous,
unregistered route denial before pricing/dispatch, missing/expired/nonzero
pricing evidence denial, expired route eligibility denial, anonymous dispatch
with no credential-store read (hook records `authPathRead: false`), five-call
clamp, deadline cancellation, quota/429 stop without mock substitution,
caller-supplied override field refusal, paid-variant/provider-id refusal, and
mock vs anonymous provider-contact distinction. The test-only preload hook was
extended to inject fixture pricing evidence and wrap `dispatchAnonymous`; the
frozen registry is never modified.

### 2.4 `docs/OPTION-B-OPERATOR-PROCEDURE.md`

- Corrected the stale manifest digest in section 1 (line 19) from
  `4c3dc4631a323c712fef...` to `be6ae3f3ca2b452391be...` (full digest
  `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301`).
- Rewrote section 6 to require Windows effective-access checks
  (`GetEffectiveRightsFromAclW` over the full token SID set, inherited ACEs,
  group membership, owner-implicit rights, traverse rights) instead of explicit
  ACE inspection alone; recorded r20 read-only measurements and `NOT_CHECKED`
  items; identified the smallest independently reviewable operator procedure.
- Updated section 9 preservation state to r20.

---

## 3. Trust-anchor reconciliation (read-only, non-elevated, 2026-12-23 HST)

Current process: `ASUSTUFLAPTOP\josho`, SID
`S-1-5-21-1217730253-1453791920-2689643377-1001`, elevated = False,
Administrators SID absent from the filtered token. `C:\ProgramData\Conductor` is
absent.

| Path | Identity | Effective rights (DACL union) | Result |
|---|---|---|---|
| `C:\` | LOCAL SERVICE | `0x001200AD` | Users ReadAndExecute + Authenticated Users; traverse allowed (`0x20`) |
| `C:\ProgramData` | LOCAL SERVICE | `0x001201BF` | **Access exists via `BUILTIN\Users`**: ReadAndExecute (`0x001200A9`) + Write (`0x00120116`) on the container. **Contradicts the r19 claim "LOCAL SERVICE has no access"** for `C:\ProgramData`. |
| `C:\ProgramData\Conductor` | LOCAL SERVICE | NOT_CHECKED | Path absent; no descriptor exists. A child directory with inheritance enabled would inherit `Users` ReadAndExecute `(OI)(CI)` and `Users` Write `(CI)`, giving LOCAL SERVICE write/create on that child directory. `/inheritance:r` is mandatory. |
| `C:\Users\josho\Conductor` | LOCAL SERVICE | `0x00000000` | No access |
| `...\verifier-registry.anchor.json` | LOCAL SERVICE | `0x00000000` | No access |
| `C:\ProgramData` | josho (non-elevated) | `0x001F01FF` | FullControl |
| `...\verifier-registry.anchor.json` | josho (non-elevated) | `0x001F01FF` | FullControl; josho is owner (implicit WRITE_DAC/WRITE_OWNER) |
| `C:\ProgramData` | elevated administrator | NOT_CHECKED | Cannot evaluate without elevation; Administrators have FullControl and can take ownership |
| LOCAL SERVICE token privileges (`SeChangeNotifyPrivilege`) | LOCAL SERVICE | NOT_CHECKED | Cannot inspect another identity's token non-elevated; documented Windows default grants bypass-traverse-checking |
| `C:\ProgramData\Conductor\anchor` after setup | LOCAL SERVICE / josho | NOT_CHECKED | Not applied; verify after the elevated procedure |

Measured `C:\ProgramData` ACEs: `CREATOR OWNER` (OI)(CI) inherit-only, `SYSTEM`
FullControl (OI)(CI), `Administrators` FullControl (OI)(CI), `Users`
ReadAndExecute+Synchronize (OI)(CI), `Users` Write (CI only). Owner
`NT AUTHORITY\SYSTEM`, inheritance already blocked (`protected=True`).

No ACL was applied, no elevation, no account created, no
`C:\ProgramData\Conductor` created, no permission changed. `harden-anchor-acl.ps1`
was not run.

---

## 4. Financial containment assessment

### 4.1 Does the documented anonymous-only free-model restriction satisfy `PREVENTIVE_REMOTE`?

**No, not under the current `src/harness/route-eligibility.js` policy.**

`PREVENTIVE_REMOTE` requires all of:

1. `providerSidePreventiveControl` in `['provider-zero-spend-key-cap',
   'nonbillable-credential', 'account-zero-spend-lock']`;
2. `noPaidFallback === true`;
3. `quotaState === 'healthy'`;
4. fresh provenance from `TRUSTED_PROVENANCE_SOURCES` (`local-route:127.0.0.1`,
   `omniroute-cost-ledger`, `omniroute-audit`, `financial-incident`,
   `evidence/zero-cost-models.json`).

The documented anonymous-only free-model restriction is a provider-side
model-class restriction, not one of the three accepted preventive controls.
Anonymous mode has no credential, key or account, so key-cap,
nonbillable-credential and account-zero-spend-lock are not established by the
docs. The docs also do not state an explicit no-paid-fallback guarantee for
anonymous access, and `route-eligibility.js` explicitly rejects free-model
labels as preventive guarantees. In addition:

- `evidence/conductor-route-registry.json` has **no `kilo/...` route**
  (`grep -c "kilo/"` = 0), so the broker's eligibility gate denies `UNVERIFIED`
  before pricing evidence or dispatch.
- `evidence/zero-cost-models.json` allowlists only the `openrouter/`-prefixed
  variant (`openrouter/nvidia/nemotron-3.5-super-vl:free`) plus `ollama-local`
  models; it has no `kilo/` route.
- There is no trusted provenance source for Kilo catalog evidence.

The production route registry was not modified, no provenance was manufactured,
and eligibility was not established from the `:free` suffix alone.

### 4.2 Proposal for review (NOT added)

If anonymous free-model access is to be accepted as preventive containment, an
independent review should decide on:

1. A new trusted provenance source for the official catalog evidence, e.g.
   `kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models` (or
   `evidence/kilo-anonymous-pricing.json`), with `verifiedAt`/`maxAgeMs`.
2. A new preventive control classification for anonymous free-model-only
   access (e.g. `anonymous-free-model-only-gateway`) requiring: official docs
   evidence of the unauthenticated free-model-only restriction; fresh catalog
   pricing evidence binding the exact route id and provider model id with zero
   input/output prices; no credential/account/BYOK/organization headers; no paid
   fallback; stop on 429/quota/nonzero cost/missing usage; 5-call/120 s limits.
3. Explicit residual-risk acceptance for: per-IP shared allowance, NVIDIA free
   endpoint logging/training terms, "some free models require data collection",
   catalog/availability changes, and the absence of an explicit no-paid-fallback
   statement for anonymous access.

None of this was added to `route-eligibility.js`, the registry or any evidence
file.

### 4.3 Evidence collection procedure (prepared, NOT executed)

Operator, only after explicit authorization and outside this offline step:

1. Send one unauthenticated `GET https://ai-gateway.kilo.ai/api/v1/models`
   (no `Authorization`, cookie or organization header). Do not retry on 429.
2. Save the raw response, HTTP status, response headers (including any rate-limit
   headers), retrieval timestamp and SHA-256 under `evidence/` (e.g.
   `evidence/kilo-catalog-<timestamp>.json`).
3. Extract the exact entry for `nvidia/nemotron-3.5-super-vl:free` and confirm
   the catalog's pricing fields are zero; record the field names and values.
4. Construct `evidence/kilo-anonymous-pricing.json` with `source:
   "kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models"`, `retrievedAt`,
   `maxAgeMs`, and `models: [{ routeId: "kilo/nvidia/nemotron-3.5-super-vl:free",
   providerModelId: "nvidia/nemotron-3.5-super-vl:free",
   inputPricePerMillion: 0, outputPricePerMillion: 0 }]`.
5. Separately capture the documentation quotes in section 1 for the review of a
   new trusted source/control.

This procedure was **not** executed; `evidence/kilo-anonymous-pricing.json` does
not exist, so the broker's anonymous pricing gate fails closed with
`PRICING_EVIDENCE_UNAVAILABLE` in the current tree.

---

## 5. Offline verification

### 5.1 Test suite

- Before any r20 edit: `npm test` -> 472 tests, 472 pass, 0 fail, 0 skipped,
  exit **0**.
- After the last edit: `npm test` -> **493 tests, 493 pass, 0 fail, 0 skipped,
  55 suites, exit 0** (472 preserved + 21 new). Log:
  `%TEMP%/suite-r20-final.log` (scratch).
- All new tests use injected request functions or the test-only preload hook;
  no socket is opened and no outbound dispatch occurs.

### 5.2 Frozen manifest check

`sha256sum -c baseline/freeze/r10-successor-immutable.sha256`:

- Before: exit **1**, 9867 OK, 3 FAILED (expected).
- After: exit **1**, **9867 OK, 3 FAILED (expected)**:
  `scripts/iso/file-broker.js`, `test/benchmarks.test.js`,
  `test/mechanical-limits.test.js`.
- The manifest was not regenerated or overwritten. `test/benchmarks.test.js`
  and `test/mechanical-limits.test.js` were not modified in r20 (hashes
  unchanged from r19; their manifest entries remain `6298bfa8...` and
  `1198f7e0...`).

**Which manifest is the "r17 manifest"?** The r17 checkpoint records the
successor immutable manifest as `baseline/freeze/r10-successor-immutable.sha256`
(9870 entries, digest `be6ae3f3ca2b4523...`), with the prior successor manifest
backed up to `rollbacks/r10-successor-immutable.pre-r17.sha256`. That is the
file checked above; its own SHA-256 is unchanged:
`be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301`.

### 5.3 Before/after SHA-256 of every changed file

| File | Before (r19) | After (r20) |
|---|---|---|
| `src/harness/kilo-provider-transport.js` | `9d4354a09df5c360a368e5ecf06ee9c5ecfe72c90b91d8039486b3d89199c245` | `090ba69626a5aec25978883b6cbeab6ac78d3e04c16f195490eaa838ec61799a` |
| `scripts/iso/file-broker.js` | `641a276f8715212c32f9933fabea698af9ac10c850f1fe31fd3fb9822d98f12b` | `10d208ff0ed1ba353ac46c1d3a10a35e1b64b6c8b0d32793418af39405d491ac` |
| `test/kilo-transport.test.js` | `f1c45679bc7f9b72866018236c4ec0822671587e41776adbb3dc3c90bd1a7de2` | `c2e7bf7c5cb587b0285ba77b68f69cfee1e4a67826f144591bda92a77a25a09e` |
| `docs/OPTION-B-OPERATOR-PROCEDURE.md` | `0d69a769fb4198b1700970c75cef9589a24d45d1a9165faab36b7edac13d98e7` | `46d7e566c1ccad8afe8ba03ae65eb247367c847cf71b497998c53a665c197932` |
| `docs/CHECKPOINT-0.2B-r20.md` | (new) | this file |

### 5.4 Authorized changes vs frozen artifacts

Changed in r20 (authorized): the four files above plus this new checkpoint.
Only `scripts/iso/file-broker.js` is in the frozen manifest (expected FAILED).
The transport, test file and docs are not in the frozen manifest.

Verified unchanged (fresh SHA-256):

- `src/harness/route-eligibility.js` `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a`
- `evidence/conductor-route-registry.json` `57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3`
- `evidence/zero-cost-models.json` `60ddf7268b7157d79748ce2190042da6e4c18a110de07c27d1da810728fa8169`
- `baseline/freeze/r10-successor-immutable.sha256` `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301`
- `baseline/accountability/verifier-registry.anchor.json` `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a`
- `test/benchmarks.test.js`, `test/mechanical-limits.test.js` unchanged from r19.

No new evidence file, config file, sandbox `.wsb` or ACL change was made.

---

## 6. Remaining blockers

### 6.1 Independently verified in this run

- Official docs support anonymous access for free models, base URL
  `https://ai-gateway.kilo.ai/api/v1`, `POST /chat/completions`, unauthenticated
  `GET /models`, and provider model id `nvidia/nemotron-3.5-super-vl:free`.
- Anonymous mode is explicit, fail-closed, credential-store-free, header-minimal,
  endpoint/model-bound, pricing-evidence-gated, response-validated, and limited
  to 5 calls / 120 s; route eligibility still runs first.
- 493/493 tests pass; frozen manifest 9867 OK + 3 expected FAILED; frozen
  registry, zero-cost evidence, anchor and manifest unchanged.
- `C:\ProgramData` grants LOCAL SERVICE effective `0x001201BF` via
  `BUILTIN\Users` (contradicts r19); `C:\ProgramData\Conductor` absent;
  `C:\Users\josho\Conductor` and the anchor source file grant LOCAL SERVICE
  `0x00000000`; josho non-elevated FullControl; elevated admin and LOCAL SERVICE
  token privileges `NOT_CHECKED`.
- OPTION-B line 19 digest corrected; section 6 rewritten.

### 6.2 Carried forward / still blocking

| # | Blocker | Status | Blocks |
|---|---|---|---|
| B1 | Trust-anchor protection (Option B) | **BLOCKED** — not applied; needs elevation, independent review and separate approval; target effective access `NOT_CHECKED` until applied. `C:\ProgramData` gives LOCAL SERVICE access via Users, so `/inheritance:r` is mandatory. | Production acceptance |
| B2 | Route eligibility for `kilo/nvidia/nemotron-3.5-super-vl:free` | **BLOCKED** — frozen registry has no `kilo/` route; anonymous free-model restriction does not satisfy existing `PREVENTIVE_REMOTE` controls; no trusted provenance source for Kilo catalog. New source/control proposal needs independent review; registry must not be edited here. | Any live dispatch |
| B3 | Pricing evidence | **BLOCKED** — `evidence/kilo-anonymous-pricing.json` absent; catalog `GET /models` not executed. Anonymous gate fails closed `PRICING_EVIDENCE_UNAVAILABLE`. | Any anonymous live dispatch |
| B4 | Credential mode (D1b) | **BLOCKED** — no documented sanctioned Kilo credential interface; endpoint/Bearer scheme still inferred. Anonymous mode is the only prepared path. | Credential-mode live dispatch |
| B5 | Data terms / consent | **OPEN** — NVIDIA free-endpoint trial/logging/improvement terms and "some free models require data collection" need operator decision; not a code blocker. | Qualification acceptance |
| B6 | Live qualification | **NOT EXECUTED** — no provider contact, no sandbox run. | Qualification evidence |
| B7 | Windows Sandbox live config | **PARTIAL** — see section 7. | Controlled live run |

---

## 7. Minimum operator actions for one controlled live qualification

Preconditions (all must hold before launch):

1. **Independent review and approval** of the B2 route-eligibility decision
   (new trusted source and/or preventive control) and of the B1 anchor
   procedure; apply Option B elevated if approved (separate approval).
2. **Collect pricing evidence** per section 4.3 (one unauthenticated
   `GET /models`, saved with timestamp/hash) and create
   `evidence/kilo-anonymous-pricing.json`; do not edit the frozen registry.
3. **Record the route-eligibility decision** in the registry only through the
   authorized review process (not in this offline step).
4. **Decide the data-terms question** (B5) and confirm the task content is
   synthetic/non-confidential.
5. **Authorize one live run** explicitly.

Host broker launch (the only egress; no credential store access):

```text
CONDUCTOR_BROKER_MODE=LIVE
CONDUCTOR_KILO_AUTH_MODE=anonymous
CONDUCTOR_BROKER_DIR=C:\Users\josho\Conductor\Beta-0.2A\sandbox\results\live-1\broker
CONDUCTOR_ALLOWED_PURPOSES=primary
CONDUCTOR_MAX_CALLS_PER_RUN=5
CONDUCTOR_DEADLINE_MS=120000
node scripts/iso/file-broker.js --once
```

(Do not set `CONDUCTOR_KILO_AUTH_PATH`; anonymous mode never reads it. The
broker clamps the limits to 5 calls / 120 s in anonymous mode.)

Windows Sandbox configuration for the host broker path:

- `sandbox/conductor-live-qualification.wsb` already has `Networking` Disable
  and maps `sandbox\results\live-1` writable to `C:\Conductor\results`; the host
  broker path is the mapped file queue, so **no sandbox networking change is
  needed** and the host broker remains the sole egress.
- **Gap:** the host folder `sandbox\results\live-1` does not currently exist.
  Windows Sandbox requires mapped host folders to exist; the operator must
  create it (or point the `.wsb` at an existing folder) before launch.
- **Gap:** `sandbox/fixtures/live-entry.ps1` expects
  `C:\Conductor\kilo\bin\kilo.exe`, but the `.wsb` does not map a Kilo CLI
  directory. If the in-VM Kilo path is used, add a read-only mapping for the
  Kilo CLI (or revise the entry script); no install is authorized.
- **Gap:** `live-entry.ps1` is the mock-qualification entry (it states no real
  provider is contacted and does not set anonymous mode). A genuine anonymous
  live run needs an entry script that expects provider contact and asserts the
  anonymous-mode outcomes; prepare and review it before launch.

Minimum run assertions: one genuine anonymous primary request traverses the
shim/mapped queue -> host broker -> pinned `https://ai-gateway.kilo.ai/api/v1/chat/completions`
with no Authorization/cookie/organization header and provider model
`nvidia/nemotron-3.5-super-vl:free`; response names the same model, carries
usage, reports zero/absent cost; no mock content; auxiliary purposes denied;
sixth call refused; deadline enforced; no credential read; no paid fallback;
graceful sandbox cleanup.

---

## 8. Holds

No live inference, no provider contact, no request to `ai-gateway.kilo.ai`, no
credential value read or printed, no credential provisioned, no paid fallback,
no production activation, no frozen-manifest/anchor/registry/ledger/zero-cost
change, no Kilo config change, no ECC/OmniRoute change, no Graphify, no
OpenCode/Ollama restore, no elevated/ACL operation, no installs, no benchmark
run, no Windows feature or sandbox config change.
