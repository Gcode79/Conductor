# Conductor 0.2B checkpoint - 2026-12-22 ~23:30 HST

## Readiness

| Item | Status | Confidence |
|---|---|---|
| A. Config B routing | PARTIAL - static resolution corrected in isolated B-policy-fixed; no live inference (Ollama absent) | 0.85 |
| B. Financial containment | PARTIAL - gate enforced at Conductor benchmark entry; no provider-side control; does not cover other OpenCode sessions | 0.9 |
| C. Model qualification | BLOCKED - no route passes the gate | 0.9 |
| D. ECC functional integration | BLOCKED - needs a zero-cost model | 0.85 |
| E. Graphify isolation | BLOCKED - canary never reached a tool call; restricted config is `null` | 0.95 |
| Operational acceptance | BLOCKED | 0.95 |

## Done this session

- `src/harness/route-eligibility.js`: local routes must be `ollama-local/*`, port 11434, no `:cloud`/`-cloud`, `noPaidFallback: true`; duplicate records denied.
- `scripts/iso/conductor-benchmark.js`: gate runs before any workspace or process is created.
- `test/bench-entry.test.js`: synthetic route fixture plus 2 tests. `npm test` 219/219 (baseline 217/217).
- Originals: `rollbacks/gate-20261222-232555/`.

## Open findings

- `evidence/permission-probe/canary-test.txt`: request went to `subquadratic/subq-savant-1.5` although the probe config set `omniroute` `gemini/gemini-3.1-flash-lite`. Rejected for credits; the message reports 17168 affordable tokens. Charges not checked.
- `config/conductor-beta.restricted.opencode.json` is 8 bytes (`null`). Do not load it.
- Hypothesis (unverified): deny rules written as `action: tool.use, resource: bash:graphify` may not match in OpenCode V2 if `action` is the tool name. Next step: check the V2 permission docs, then a harmless canary on a zero-cost route.
- Do not invoke Graphify.

## Holds (unchanged)

A/B/C preflights, 27-trial benchmark, production release.

## Needed from owner

1. A zero-cost route: reinstall Ollama, or confirm a provider-side zero-spend control.
2. Check the OpenRouter key cap and balance.
