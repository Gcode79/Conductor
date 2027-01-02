# Kilo Gateway — anonymous free-model authentication boundary

Captured: 2026-12-24T12:52:00.000Z
Method: unauthenticated documentation retrieval. No credentials, no cookies, no
inference. Excerpts are quoted from the three authoritative references named in the
operator directive.

Sources:
- https://kilo.ai/docs/gateway/authentication
- https://kilo.ai/docs/gateway/usage-and-billing
- https://kilo.ai/docs/contributing/architecture/cloud-security

## Authentication boundary

> While paid models strictly require authentication via a Bearer token
> (`Authorization: Bearer <your_api_key>`), the gateway permits unauthenticated
> access exclusively for models tagged with `:free`.

> When a request is made anonymously, the gateway processes it using an IP-derived
> context, assigning a synthetic identifier in the format `anon:{ip_address}`.

> The divergence between authenticated and anonymous requests occurs after the
> gateway performs model eligibility and free-model limit checks.

## Zero cost and billing

> Requests to models tagged as `:free` have zero cost; usage is tracked for
> metadata purposes but is not billed.

> When utilizing "Bring Your Own Key" (BYOK) configurations, the cost on the Kilo
> platform is set to $0, as the user is billed directly by their chosen upstream
> provider.

## Quotas and rate limiting

> Free model usage is subject to a shared request allowance. For anonymous callers,
> these rate limits are applied per IP address.

> If an anonymous request exceeds the allowed quota, the gateway returns an HTTP 429
> response with the error code `PROMOTION_MODEL_LIMIT_REACHED`.

## Paid fallback

> Enabled: If a BYOK chat request fails or is unservable, the gateway will
> automatically route the request to Kilo's own providers, billing the cost to the
> user's Kilo credit balance.

> Auto Models: Requests for "Auto" models always default to utilizing Kilo credits.

> Restrictions: By default, chat requests do not fall back to Kilo credits if all
> BYOK routes fail.

## Reading

The fallback mechanism is a BYOK configuration. It requires a BYOK route and a Kilo
credit balance to bill. An anonymous request has neither: it carries no credential,
no account and no credit balance. The fallback path therefore has no billing
subject to attach to, and the documented default is that chat requests do not fall
back at all.

These are provider-published statements. They are not independently verified
runtime behaviour, and nothing in this capture demonstrates enforcement observed
from this host.
