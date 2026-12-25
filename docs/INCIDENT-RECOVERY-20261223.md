# Incident Recovery Report — Conductor Phase 2 Controlled Recovery

Date: 2026-12-23 (Pacific/Honolulu)
Workspace: `C:\Users\josho\Conductor\Beta-0.2A`
Scope: authorized remediation only. No software installed, no production enforcement
activated, no remote inference dispatched, no financial containment weakened, no
production release.

## 1. Incident summary

Two defects were confirmed by the independent recovery audit and reproduced here.

**F-1 — Unauthorized synthetic route in the production eligibility registry.**
`evidence/conductor-route-registry.json` carried a twelfth route
(`openrouter/nvidia/nemotron-3.5-super-vl:free`) with
`provenance.source = "test-synthetic-fixture"` and a future-dated
`verifiedAt = 2026-12-23T20:12:00-10:00` (evaluation clock was 11:22 -10:00, ~9 h ahead).
The gate rejected it only incidentally, because the future timestamp failed the age
check. Nothing rejected the *source*: any synthetic fixture with a plausible timestamp
would have been accepted as production eligibility.

**F-2 — Completion gate validated field presence, not content.**
`scripts/accountability/completion-gate.ps1` blocked only on a classification regex.
A fabricated `- Classification: VERIFIED` entry with no traceability passed (exit 0), and
an empty ledger passed (exit 0). `Traceability:` and `Verified by:` were never inspected,
so self-verification, placeholder traceability, malformed hashes and untrusted verifiers
were all accepted.

**F-3 — Tests wrote production evidence.**
`verify-integrity.ps1` hardcoded the production ledger path and appended to it on every
invocation, so each test run polluted production evidence (ledger grew 42 → 90 entries
across runs). Tests also asserted the vulnerable gate behaviour as correct.

## 2. Financial containment

### 2.1 Preserved incident evidence

Compromised files copied before any modification, with hashes, in
`evidence/incident-20261223/compromised/` and `compromised-sha256.txt`:

| File | SHA-256 (compromised) |
|---|---|
| conductor-route-registry.json | `2d1ae7f499a6d81ef527ea2199837543f1d66f6741ef91d646a75dde971be79e` |
| zero-cost-models.json | `f41edbbef1122413c44add0a7a43ff610a4444475f0ef31bb727dc08c441a5e7` |
| route-eligibility.js | `8730d799099304120091a07fa92b3089b247132512280e5c6ba3b30042eb61e2` |
| completion-gate.ps1 | `8d3b4b6ef1c509edcb99a5b016da5e1336f31ee12b980e744c782c7d069c12d0` |
| bench-entry.test.js | `d67327d5f410721652c20ad4dc36bf5b27c1bd468ab60d35119f0d6a2641c20f` |

### 2.2 Restored eligibility timestamp

`evidence/zero-cost-models.json` `generatedAt` had been moved to a future-dated
`2026-12-23T20:00:00-10:00`. Restored to the verified pre-change baseline value from the
archived evidence package (`conductor-beta-0.2a-evidence-v12.zip`):
`2026-12-22T03:31:33.7864500-10:00`.

The registry's own `generatedAt` was already the original
`2026-12-22T20:15:00-10:00` and is now pinned by a regression test.

### 2.3 Removed only the unauthorized route

Exactly one object was deleted from the registry; the eleven legitimate routes and the
registry header are byte-identical otherwise (see `authorized-diff.diff`). Route count
11, `synthetic_routes=0`.

### 2.4 Gate hardening (`src/harness/route-eligibility.js`)

- Added `TRUSTED_PROVENANCE_SOURCES`, a frozen allowlist of production sources.
  `test-synthetic-fixture` is deliberately absent.
- Replaced the boolean `freshProvenance` with `checkProvenance`, which returns a distinct
  classification per failure: `UNVERIFIED`, `UNTRUSTED_SOURCE`, `FUTURE_DATED`, `EXPIRED`.
- `evaluateRouteEligibility` and `evaluateAllRoutes` accept `trustedSources`; production
  uses the frozen default, tests inject their own explicit list.
- `evaluateRouteEligibility` accepts `nowMs` for a deterministic clock.

### 2.5 Rejection evidence (production registry, real clock)

`eligible_count=0` across all 11 routes and all 8 allowlisted models:

```
REJECTED  EXPIRED                ollama-local/llama3.2:3b
REJECTED  EXPIRED                ollama-local/qwen2.5-coder:7b
REJECTED  EXPIRED                ollama-local/qwen3:4b
REJECTED  FALLBACK_FORBIDDEN     omniroute/openrouter/nvidia/nemotron-3.5-super-vl:free
REJECTED  FALLBACK_FORBIDDEN     omniroute/gemini/gemini-3.1-flash-lite
REJECTED  UNVERIFIED             openrouter/nvidia/nemotron-3.5-super-vl:free
REJECTED  UNVERIFIED             openrouter/recursive/flint-v1.1:free
...
eligible_count=0
```

Deterministic-clock fixtures additionally prove `EXPIRED`, `FUTURE_DATED`,
`UNTRUSTED_SOURCE`, `UNVERIFIED`, `BILLABLE`, `FALLBACK_FORBIDDEN`, `QUOTA_EXHAUSTED`,
`FREE_LABEL_ONLY` and duplicate-record rejection (see `test/adversarial-recovery.test.js`).

### 2.6 Reconciliation without dispatch

Local execution records: 923 directories under `evidence/benchmark-runs/`, all offline
fixture trials; no live inference record exists. Billing records: `zero-cost-models.json`
(restored baseline) and the route registry (11 routes, all ineligible). No inference was
dispatched to produce this reconciliation.

## 3. Accountability enforcement

`completion-gate.ps1` rewritten to validate content independently. It now blocks on:

| Code | Condition |
|---|---|
| `EMPTY_LEDGER` | no `### [...]` entries |
| `MALFORMED` | missing Classification / Traceability / Verified by |
| `UNSUPPORTED_CLASSIFICATION` | classification not exactly `VERIFIED` |
| `UNTRACEABLE` | traceability is a placeholder (`none`, `n/a`, `tbd`, `-`, …) |
| `INVALID_TIMESTAMP` | timestamp not ISO-8601 |
| `INVALID_ARTIFACT_HASH` | `sha256:` digest not 64 hex chars |
| `SELF_VERIFICATION` | verifier is self / self-review / none |
| `UNTRUSTED_VERIFIER` | verifier outside `-TrustedVerifiers` |
| `MISSING_ACCEPTANCE_CRITERIA` | no criteria supplied, or none VERIFIED |
| `UNCHECKED_CRITERIA` | unchecked `[ ]` boxes |
| `UNVERIFIED_CRITERIA` | criteria classification not VERIFIED |

Exit codes preserved: 0 allowed, 1 blocked, 2 file error. Reuses the existing
`verify-integrity.ps1` manifest machinery and the Conductor evidence/policy/ledger modules;
no parallel infrastructure was introduced.

## 4. Test integrity

- Defective assertions corrected: the fabricated-VERIFIED and empty-ledger cases now assert
  `exit 1` / `COMPLETION BLOCKED` in both `powershell-accountability.integration.test.js`
  and `adversarial-accountability.test.js`.
- Legitimate requirements preserved: the "all VERIFIED" case still passes, now with a
  compliant ledger and a verified criteria file.
- New adversarial suite `test/adversarial-recovery.test.js` (26 tests).
- `verify-integrity.ps1` gained `-LedgerPath`; tests pass a fixture path, so no test writes
  production evidence.
- `adversarial-accountability.test.js` no longer writes the production ledger in `afterEach`.

Result: **305 tests, 305 pass, 0 fail, exit 0**. The pre-change suite reported 260; the
increase is the 26 new adversarial tests plus the additional PowerShell subtests that now
register and execute (previously they aborted on the denied `child_process` permission).
Production ledger hash identical before and after the suite (`813eb085…`).

## 5. Filesystem and preservation

All Conductor-owned files remain under `C:\Users\josho\Conductor\`. Preserved unchanged:
`C:\Users\josho\.config\kilo\kilo.jsonc` (`28947b0d…`, matches the audit baseline), ECC
skills (293), credentials, OAuth connections, provider settings, historical evidence
archive, rollbacks, checkpoints r1–r7.

## 6. Deliverables index

| Deliverable | Path |
|---|---|
| This report | `docs/INCIDENT-RECOVERY-20261223.md` |
| Authorized differentials | `evidence/incident-20261223/authorized-diff.diff` |
| Before/after SHA-256 manifest | `evidence/incident-20261223/sha256-before-after.json` |
| Compromised-file hashes | `evidence/incident-20261223/compromised-sha256.txt` |
| Acceptance commands/outputs/exit codes | `evidence/incident-20261223/acceptance-run.log` |
| Regression results | `evidence/incident-20261223/acceptance-run.log` (A1) |

## 7. Remaining vulnerabilities and activation prerequisites

1. **`--allow-child-process` in `npm test`.** Required for the PowerShell accountability
   controls to execute at all; it weakens Node's permission model for the test process.
   Prerequisite for removal: run the PowerShell suites in a separate, explicitly scoped
   invocation.
2. **Network egress containment not implemented.** Needs an authorized firewall/WFP rule.
3. **Ledger contains 90 entries, many from pre-fix test runs.** Preserved as historical
   evidence; a curated production ledger is a prerequisite for a clean completion claim.
4. **`verify-integrity.ps1` still records `Verified by: self`.** The gate now rejects that,
   so integrity entries can never satisfy completion until an independent verifier identity
   is wired in.
5. **No route is financially eligible.** A zero-cost route with live provenance
   (`source: live-audit`, fresh `verifiedAt`) is a prerequisite for any dispatch.
6. **Kilo permission enforcement remains unproven** (carried from r7); the provider package
   is absent from the Kilo cache.
7. **`conductor-benchmark.js`, `opencode-adapter.test.js` and `package.json` have no audited
   pre-change baseline** (`before: null` in the manifest); their prior hashes were not
   captured by the audit.

Final operational acceptance remains reserved for the operator following independent
verification.
