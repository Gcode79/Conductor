# OpenCode Desktop / OmniRoute / ECC — Operational Acceptance Record

**Date:** 2026-12-22
**Assignment:** Integrated operational acceptance after enabling the OmniRoute MCP entry.
**Overall outcome: PARTIAL ACCEPTANCE** — MCP/ECC/policy/intégrity/stability controls passed; model inference, streaming and multi-step tool execution are **FAILED / NOT TESTED — BLOCKED** due to upstream free-route model cooldown. Zero additional expenditure.

## 1. Change under test (exactly one intended change)

| Item | Value |
|---|---|
| File | `C:\Users\josho\.config\opencode\opencode.json` |
| Change | `omniroute` MCP server entry: `"disabled": true` → `false` |
| Diff vs backup | exactly 2 lines (the boolean flip) — verified via `Compare-Object` |
| Backup | `opencode.json.bak-mcpon-20261222-005947` (25,797 bytes) |
| Rollback | restore backup file; SHA-256 of pre-change config `5F8471429295CEB1C20550B5F7AC7C43990326712D8EBDFD2165FED2083EC7E4` |

## 2. Acceptance results

| # | Criterion | Result | Evidence |
|---|---|---|---|
| 1 | OmniRoute tool discovery | **PASS** | `omniroute` namespace exposes 19 allowlisted tools |
| 1 | Read-only health | **PASS** | `omniroute_get_health` → healthy, v3.8.55, aes-256-gcm, no circuit breakers |
| 1 | Route diagnostics | **PASS (partial)** | `radar_catalog(provider=openrouter)` returned catalog; `explain_route` NOT TESTED (requires live request ID) |
| 1 | Cost reporting | **PASS** | `cost_report` + `check_quota` executed |
| 2 | Model inference | **FAILED** | Run 1: 429 model cooldown; Run 2: same upstream cooldown body, 10 retries, no step completed |
| 2 | Streaming completion | **NOT TESTED — BLOCKED** | No tokens produced |
| 2 | Tool execution / multi-step | **NOT TESTED — BLOCKED** | Inference never produced a step |
| 3 | ECC instruction loading | **PASS** | 2 instruction files loaded in session |
| 3 | Skill discovery | **PASS** | 221 skills available |
| 3 | Selective skill loading | **PASS** | tdd-workflow, hexagonal-architecture loaded on demand |
| 3 | Specialist delegation | **PASS** | planner, architect, code-reviewer invoked |
| 3 | Independent verification | **PASS** | Separate reviewer subagents inspected evidence |
| 4 | Stability (post-enable) | **PASS (provisional)** | 0 execution failures after enable; no compaction events; both inference runs terminated with definitive error events (no hang) |
| 5 | Fresh-session persistence | **PASS** | `opencode mcp list` → `✓ omniroute connected`; namespace available in this session |
| 5 | Reconnection behavior | **NOT TESTED** | No restart performed (deliberately) |
| 6 | Read-only restrictions | **PASS** | Wildcard `omniroute_*` deny present; only allowlisted read-only tools exposed; no write endpoint invoked |
| 7 | Integrity | **PASS** | Single-change diff verified; backup preserved; rollback capability intact |
| 8 | Expenditure | **PASS** | Ledger before/after identical: total 1.408292, requests 3551→3566 (free route), cost delta **0.00** |

## 3. Inference failure detail (evidence-based)

| Run | Session | Events | Duration | Result |
|---|---|---|---|---|
| 1 | `ses_d6293be11ffe0Tuwv7rLO6nk8H` | 10 retries, 1 error | ~428 s | HTTP 429 `model_cooldown` (status 429), cost 0, tokens 0 |
| 2 | `ses_d628c5cebffedmLMLQQD5lYr0g` (trace persisted) | 10 retries, 1 error | 501.2 s | Upstream body: `rate_limit_error`, `model_cooldown`, reset 96s; recorded status alternates 200/429 (anomaly noted, not diagnosed), cost 0 |

**Classification:** External rate-limit constraint (upstream model cooldown), supported for both runs by explicit upstream error bodies. The HTTP status discrepancy in run 2 (200 vs 429) is an open observation, not resolved. No evidence of a local hang: both runs terminated with definitive error events within their retry budget.

## 4. Expenditure reconciliation

| Item | Value |
|---|---|
| Pre-test ledger total | 1.408292 (historical Gemini charges) |
| Post-test ledger total | 1.408292 |
| Delta | **0.00** |
| Paid fallback observed | None |
| Free-route requests during tests | +15 (all cost 0) |

## 5. Limitations

- Inference via free routes could not be demonstrated; the acceptance test could not complete.
- Streaming and multi-step tool execution remain unverified for this runtime.
- MCP reconnection behavior untested (no restart performed by design).
- `explain_route` untested (requires a live request ID).
- Independent verification by another party remains outstanding; earlier uploaded evidence files have expired and would need reupload for external inspection.
- OpenCode-level permission deny rules for bash commands were previously shown unenforced (Beta 0.1 finding); MCP tool-level filtering via catalog is what was observed here.

## 6. Conclusion

Infrastructure readiness (MCP connectivity, ECC integration, policy, integrity, stability, expenditure control) is demonstrated. Free-model availability is not, and is an upstream capacity constraint rather than a configuration defect. Troubleshooting is concluded; no further retries or configuration changes. Acceptable to resume commercial implementation in parallel; the inference criterion stays open until an upstream-capacity-available run succeeds.

## 7. Post-review findings (documented, root causes unverified)

### Finding 1 — No end-to-end deadline; retries are automatic runtime retries

- Run 2 executed for **501 s** despite a declared **200 s** tool timeout (and Run 1: ~428 s vs a declared 240 s timeout). The timeout moved the command to background rather than terminating it: **timeout enforcement is per tool-call wait, not an end-to-end execution deadline**.
- The 10 retries are evidenced as **automatic runtime retries**, not agent-initiated: each `retry` event carries `attempt` numbers 2–11, `nextRetryAt`, and upstream-derived `retryAfterMs` (85–94 s) with no agent tool call between them.
- Backoff observed: ~1.9–11.3 s after a status-200 error response; ~85–94 s (retry-after) after a status-429 response.
- **Classification of root cause: unverified.** The trace shows the behavior; why the timeout does not bound the lifecycle is not established from available internals.

### Finding 2 — Alternating HTTP status with consistent application-level error

- In Run 2's trace the recorded status **alternates 200 / 429** across the five retry pairs (attempts 2–11), while every response body is the same application-level error: `rate_limit_error`, `code: model_cooldown`.
- The status-200 responses carry an error body, so **transport success does not imply application success**; the error body is authoritative for classification.
- Possible explanations (application-level error in a 200 transport response, streaming error propagation, status recording variance) are **not confirmed** without OpenCode internals.

### Trace identity

- Run 2 session ID: `ses_d628c5cebffedmLMLQQD5lYr0g` (archived, title `beta-mcp-verify-2`).
- Sanitized raw trace: `C:\Users\josho\Conductor\Beta-0.2A\evidence\traces\inference-run-2.sanitized.jsonl` (12 events; credential IDs and keys redacted; 0 residual secret-like matches).
