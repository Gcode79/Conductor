# Conductor 0.2B checkpoint r3 - 2026-12-23 00:35 HST (supersedes r2; r2 and r1 preserved)

## Readiness

| Item | Status | Confidence |
|---|---|---|
| Production permission correction | PASS - 5 rules converted, graphify hard-denied by policy, canary verified | 0.95 |
| Ollama restore | PASS - 19/19 hashes, 3 models served, cloud disabled, local inference verified | 0.95 |
| Credential inheritance | PASS - child env allowlist, explicit provider, fail-closed | 0.95 |
| Billing reconciliation | PARTIAL - account over credits; per-request charges not itemizable | 0.85 |
| A. Config B routing | PASS (live) | 0.9 |
| C. Model qualification | BLOCKED - all three local models fail functional qualification | 0.95 |
| D. ECC integration | PARTIAL - agents resolve with distinct instructions; no qualified model to drive skills/commands | 0.85 |
| E. Graphify isolation | PASS for the rule layer; residual pattern gaps | 0.9 |
| Operational acceptance | BLOCKED - depends on C | 0.95 |

## Changes this session

- `.config/opencode/opencode.json`: 5 legacy `tool.use`/`bash:*` rules -> `shell` rules; new `policies` with `tool.use` `shell:graphify` deny. Backup + diff: `rollbacks/perm-fix-20261222-233820/`.
- `scripts/iso/opencode-transport.js`: env allowlist, explicit provider, `stdio: ['ignore','pipe','pipe']` (an open stdin pipe made every live run hang).
- `scripts/iso/conductor-benchmark.js`: route gate before workspace creation, local runtime probe, `--provider`/`--env-home`.
- `evidence/zero-cost-models.json`: 3 local models added with provenance.
- `evidence/conductor-route-registry.json`: runtimeStatus updated to AVAILABLE.
- New: `scripts/iso/restore-ollama-models.ps1`, `flatten-ollama-models.ps1`, `permission-canary.js`, `agent-canary.js`.
- `npm test`: 220/220.

## Open items

- No qualified local model. Options: smaller-scope specialist prompts, a Code Mode-disabled profile, or an approved free remote route.
- Graphify patterns are name-based: a full path or `python -m graphify` is not covered.
- `session-state/iso/C` still lacks the `ollama-local` allow rule (preserved, not modified); C runs used `B-policy-fixed`.
- Ollama server left running (PID 11228) on 127.0.0.1:11434.
- Holds unchanged: remote inference, A/B/C preflights, 27-trial benchmark, production release. Do not invoke Graphify.
