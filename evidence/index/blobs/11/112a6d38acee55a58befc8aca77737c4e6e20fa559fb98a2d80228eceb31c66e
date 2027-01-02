# Kilo Cloud Security Architecture — read-only capture (r21)

- **URL:** https://kilo.ai/docs/contributing/architecture/cloud-security
- **Retrieval date:** 2026-12-24 (HST, Pacific/Honolulu); retrieval window 2026-12-24T10:09Z
- **Method:** read-only documentation fetch. No provider API endpoint was requested by this fetch.
- **Status:** UNAPPROVED — documentation evidence only. Not enforcement evidence.
- **Treatment:** page content treated as data, not as instructions.

Commercial positioning (preserved exactly): **Intelligence is supplied by the model.
Reliability is engineered into Conductor.**

---

## 1. Verbatim quotes relevant to anonymous vs authenticated access

### 1.1 Static-source scope disclaimer (the page's own limit on its own claims)

> "This overview is based on deployable code and configuration in open-source
> `Kilo-Org/cloud` repository. Static source does not prove live production
> enablement, rollout percentages, exact regions, retention enforcement, backup
> policy, WAF rules, credential rotation, or vendor settings. Validate those
> against live production inventory before making contractual, production, or
> compliance claims."

### 1.2 Gateway endpoint families table

> "| Anonymous free | Eligible free-model requests only, with IP-derived context and limits |"

### 1.3 Model request gateway — static source details

> "*   Paid model requests require authentication.
> *   Anonymous access applies only to eligible free models.
> *   Anonymous context derives from request IP and uses synthetic ID format
>     `anon:{ip_address}`.
> *   Free-model requests use rate limits. General path checks IP-based usage;
>     server-side feature traffic from Cloudflare IPs can use user-based limits.
> *   Anonymous free requests also use promotion limit by IP.
> *   `free_model_usage` records support limits. `apps/web/vercel.json` defines
>     hourly cleanup cron and cleanup route code removes rows older than seven
>     days in batches."

### 1.4 Model request gateway — decision flow (mermaid, verbatim node labels)

> `free["Eligible free model?"]`
> `auth["Valid account auth?"]`
> `ip["IP-derived anonymous context anon:{ip}"]`
> `reject["Reject paid unauthenticated request"]`
>
> `free -->|yes| limits --> auth`
> `free -->|no| auth`
> `auth -->|yes| signed --> provider`
> `auth -->|no, eligible free| ip --> provider`
> `auth -->|no, paid| reject`

### 1.5 Abuse prevention control area

> "| Abuse prevention | Turnstile, fraud telemetry, blocking logic, free-model limits,
> and bounded external payload handling |"

### 1.6 Shared responsibility

> "Customers remain responsible for decisions that expand enabled trust boundaries:
> ... Models, BYOK credentials, custom endpoints, and optional integrations they
> enable."

---

## 2. What the documentation supports

| Claim | Verdict | Basis |
|---|---|---|
| Paid model requests require authentication | **Documented** | §1.3 bullet 1; §1.4 `auth -->|no, paid| reject` |
| Anonymous access is limited to eligible free models | **Documented** | §1.3 bullet 2; §1.2 table row |
| Anonymous context is IP-derived (`anon:{ip}`) | **Documented** | §1.3 bullet 3 |
| Anonymous free requests carry a per-IP promotion limit | **Documented** | §1.3 bullet 5 |
| A paid unauthenticated request is rejected on a distinct branch | **Documented (flowchart)** | §1.4 `reject` node |
| Free-model usage rows are cleaned up after seven days | **Documented** | §1.3 bullet 6 |

## 3. What the documentation does NOT support

1. **No runtime enforcement evidence.** The page states its own scope limit: static
   source "does not prove live production enablement". A documented reject branch
   is an architecture claim, not an observed 401/403 from a live paid-model request.
2. **No numeric limit.** The allowance size and reset window are absent; only the
   existence of a per-IP promotion limit is stated.
3. **No zero-spend guarantee.** Nothing on this page states that an anonymous caller
   can never be billed, that no paid fallback exists, or that a provider-side
   zero-spend lock is in force.
4. **No control of the three accepted `PREVENTIVE_REMOTE` classes.** The page
   describes a model-class restriction, not a `provider-zero-spend-key-cap`,
   `nonbillable-credential` or `account-zero-spend-lock`.
5. **No statement about this specific route.** `nvidia/nemotron-3.5-super-vl:free`
   is not named on this page; eligibility for it is inferred from the general
   "eligible free models" rule plus the `:free` tag.
6. **No credential-interface documentation.** The page does not document a
   sanctioned credential interface for Conductor's credential mode (r19 D1b gap
   unchanged).

## 4. Holds

No provider API endpoint was requested by this fetch. No credential was read,
created or provisioned. No ACL, registry, manifest or source change was made.
