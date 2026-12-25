# Eligibility Proposal — `kilo/nvidia/nemotron-3.5-super-vl:free` (PROPOSAL ONLY)

- **Status:** PROPOSAL. Not implemented. Not approved. Not an eligibility assertion.
- **Round:** Conductor Beta 0.2B r21 preflight, 2026-12-24 (HST).
- **Scope:** exactly one route, `kilo/nvidia/nemotron-3.5-super-vl:free`, anonymous mode only.
- **Decision owner:** independent reviewer. This document does not decide.
- **Commercial positioning (preserved exactly):** *Intelligence is supplied by the
  model. Reliability is engineered into Conductor.*

Nothing in this document has been applied. `src/harness/route-eligibility.js` is
unmodified, no trusted provenance source was added, and
`evidence/conductor-route-registry.json` was not touched.

---

## 1. Why a proposal is needed at all

The current gate in `src/harness/route-eligibility.js` cannot pass this route, and
that is correct behaviour rather than a defect:

1. `evaluateRouteEligibility` requires a registry record. The frozen registry has
   **no `kilo/` route**, so the broker denies `UNVERIFIED` before pricing evidence
   or dispatch is consulted.
2. `PREVENTIVE_REMOTE` accepts only `provider-zero-spend-key-cap`,
   `nonbillable-credential` or `account-zero-spend-lock`. The documented
   anonymous-free-model restriction is a **model-class** restriction and is none of
   the three.
3. `TRUSTED_PROVENANCE_SOURCES` contains no Kilo catalog source, so any Kilo
   provenance record would be rejected `UNTRUSTED_SOURCE`.
4. The module explicitly rejects free-model labels as preventive guarantees:
   *"Free-model labels, historical cost snapshots, application allowlists,
   post-charge alerts and reactive kill switches are NOT accepted as guarantees."*

So the question for review is not "does the code work" but "should a fourth
preventive class, and a fifth provenance source, exist for anonymous free-model
gateway access".

## 2. Evidence available to the reviewer

### 2.1 Documented provider architecture (not enforcement)

From https://kilo.ai/docs/contributing/architecture/cloud-security, retrieved
2026-12-24 HST (full capture: `evidence/kilo-cloud-security-20261224.md`):

> "Paid model requests require authentication."
> "Anonymous access applies only to eligible free models."
> "Anonymous context derives from request IP and uses synthetic ID format
> `anon:{ip_address}`."
> "Anonymous free requests also use promotion limit by IP."

and the decision flow contains a distinct terminal node
`reject["Reject paid unauthenticated request"]` reached by `auth -->|no, paid| reject`.

**This is documentation, not enforcement evidence.** The same page states:

> "Static source does not prove live production enablement, rollout percentages,
> exact regions, retention enforcement, backup policy, WAF rules, credential
> rotation, or vendor settings."

No live paid-model request was made, so no observed 401/403 corroborates the
reject branch. The reviewer should treat §2.1 as an architecture claim.

### 2.2 Captured catalog metadata (single authorized GET, UNAPPROVED)

From `evidence/kilo-anonymous-catalog-20261224T100952Z.json`
(SHA-256 `13ead69604d6685f16717bdaf90baa49850efe6917357ac1a0ee184951476ff4`,
HTTP 200, 643983 bytes, 0 redirects, 0 retries, no Authorization/cookie sent),
derived summary in `evidence/kilo-anonymous-catalog-20261224T100952Z.derived.json`:

| Fact | Value |
|---|---|
| Exact identifier present | yes, exactly 1 match on `id` |
| `isFree` | `true` |
| `pricing.prompt` | `"0"` (explicit zero) |
| `pricing.completion` | `"0"` (explicit zero) |
| `pricing.input_cache_read` / `input_cache_write` / `request` / `image` / `web_search` / `internal_reasoning` / `discount` | **NOT EXPOSED** for this entry |
| `supported_parameters` contains `tools` and `tool_choice` | yes (advertised only) |
| `mayTrainOnYourPrompts` | `true` |
| `context_length` / `max_completion_tokens` | 1000000 / 131072 |
| Paid sibling `nvidia/nemotron-3.5-super-vl` | present, `isFree: false`, nonzero `prompt`/`completion`/`input_cache_read` |

The catalog schema *does* expose cached, request, image, web_search,
internal_reasoning and discount components for other entries (union of pricing keys
across all 480 entries). The target entry exposes none of them. **Absence is
recorded as NOT EXPOSED, never as zero.** No value was invented.

## 3. Proposed change set (for review, not applied)

### 3.1 Proposed provenance source

Add exactly one string to `TRUSTED_PROVENANCE_SOURCES`:

```
kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models
```

Conditions the reviewer should attach:

- the source string is bound to the exact URL and method, not to the host;
- a record must carry `verifiedAt` and a positive `maxAgeMs`; the existing
  `checkProvenance` age/expiry/future-dating logic then applies unchanged;
- the record must cite the captured artifact path and its SHA-256 so the evidence
  chain is auditable;
- the source is **catalog metadata**, so it can never by itself satisfy a
  preventive-control requirement — it only satisfies provenance.

### 3.2 Proposed preventive control class

Add exactly one value to `PREVENTIVE_REMOTE_CONTROLS`:

```
anonymous-free-model-only-gateway
```

and require, conjunctively, for a record claiming it:

| # | Requirement | Satisfied by |
|---|---|---|
| 1 | Documented unauthenticated free-model-only restriction | `evidence/kilo-cloud-security-20261224.md` §1.3 |
| 2 | Fresh catalog pricing evidence binding route id **and** provider model id | catalog capture + derived summary |
| 3 | Every **exposed** chargeable component explicitly zero | `prompt` = `"0"`, `completion` = `"0"` |
| 4 | No credential, cookie, organization or BYOK header on the wire | transport `ANONYMOUS` header allowlist |
| 5 | No paid fallback, no auto-routing | transport `FALLBACK_FORBIDDEN`, `AUTH_OVERRIDE_REFUSED` |
| 6 | Stop on 429 / quota / nonzero cost / missing usage | transport response validation |
| 7 | Mechanical cap ≤ 5 calls and ≤ 120 s | broker anonymous clamp |
| 8 | Route eligibility still evaluated first | broker LIVE branch order |

### 3.3 Proposed registry record (NOT written)

Shape only, for reviewer comment. It must not be inserted by this round:

```json
{
  "model": "kilo/nvidia/nemotron-3.5-super-vl:free",
  "classification": "PREVENTIVE_REMOTE",
  "providerSidePreventiveControl": "anonymous-free-model-only-gateway",
  "noPaidFallback": true,
  "quotaState": "healthy",
  "costClass": "free",
  "provenance": {
    "source": "kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models",
    "verifiedAt": "<capture timestamp>",
    "maxAgeMs": "<reviewer-set>",
    "artifact": "evidence/kilo-anonymous-catalog-20261224T100952Z.json",
    "artifactSha256": "13ead69604d6685f16717bdaf90baa49850efe6917357ac1a0ee184951476ff4"
  }
}
```

Note the tension the reviewer must resolve: requirement 3 above is satisfied only
for the two exposed components. If the reviewer requires *every* chargeable
component to be explicitly zero, this route cannot pass on the current catalog
response, because cached/request/image components are not exposed for it. That is a
reviewer decision, not a Conductor inference.

## 4. Residual risks the reviewer must accept explicitly

| # | Residual risk | Why it remains |
|---|---|---|
| R1 | Per-IP shared allowance, size and reset window undocumented | docs give the 429 shape, not the numbers |
| R2 | NVIDIA free-endpoint trial terms: trial use only, logged for security and product improvement, consent to NVIDIA API Trial Terms | catalog `description`; `mayTrainOnYourPrompts: true` |
| R3 | "Some free models require data collection" is not model-specific | docs do not identify which models or how an anonymous caller consents |
| R4 | Catalog availability and pricing can change without notice | docs: "Availability changes; check the live model catalog" |
| R5 | No explicit no-paid-fallback statement for anonymous access | docs never use that phrase or describe a provider-side zero-spend lock |
| R6 | Documented separation is not demonstrated runtime enforcement | page's own static-source disclaimer |
| R7 | Catalog response was served from edge cache (`X-Vercel-Cache: HIT`, `Age: 53`) | capture evidences what the edge served, not origin freshness |
| R8 | `:free` eligibility is inferred from a general rule plus the tag | the model page does not state anonymous eligibility |

## 5. What this proposal deliberately does not do

- It does not modify `src/harness/route-eligibility.js`.
- It does not add a trusted provenance source to production code.
- It does not register the route in `evidence/conductor-route-registry.json`.
- It does not create `evidence/kilo-anonymous-pricing.json`.
- It does not assert eligibility, zero cost for unexposed components, or runtime
  enforcement.
- It does not execute live inference.

## 6. Reviewer checklist

1. Accept or reject the new provenance source string (§3.1).
2. Accept or reject the new preventive control class (§3.2).
3. Decide whether "every exposed component zero" is sufficient, or whether
   unexposed cached/request/image components must be proven zero (§3.3 note).
4. Accept or reject each residual risk R1–R8 in writing.
5. Only then authorize a registry change through the authorized review process.
