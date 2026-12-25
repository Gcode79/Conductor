# Conductor architectural transition report - 2026-12-23

Status: investigation only. No migration performed. No OpenCode or Ollama restored.

## 1. Retained components (no change required)

| Component | Path | Why it is portable |
|---|---|---|
| Orchestration runtime | `src/core/runtime.js` | Calls `adapterFactory()` and `adapter.execute(req)` only |
| DAG scheduler | `src/core/scheduler.js` | Pure graph/wave logic |
| Policy engine | `src/core/policy.js` | Pure rule evaluation over an immutable policy |
| Execution ledger | `src/core/ledger.js` | Append-only JSONL, no platform calls |
| Evidence validation | `src/core/evidence.js` | Pure hashing/claim validation |
| Capability + intent + roles | `src/core/*.js` | Pure descriptors |
| Budget enforcement | `src/harness/budget-enforcement.js` | Pure |
| Route eligibility | `src/harness/route-eligibility.js` | Pure; local-route rules become optional |
| Mock adapter | `src/adapters/mock-adapter.js` | Deterministic, platform-free |
| Fixture transport | `src/adapters/fixture-transport.js` | Reads recorded JSONL |
| 220 regression tests | `test/*.test.js` | 20 suites |

The runtime already satisfies the requested contract: agent selection (`roles.js`), delegation (`ROLE_ACTION`), structured results (`execute` return shape), tool execution (adapter), dependency coordination (`scheduler.buildDag`), permission enforcement (`policy.evaluatePolicy`), financial containment (`route-eligibility` + adapter cost checks), deadlines (`budgets.deadlineMs`), cancellation/recovery (`ledger.recover`, `maxAttempts`), evidence collection (`evidence.validateEvidence`).

## 2. OpenCode/Ollama dependencies requiring replacement

| File | Dependency | Replacement |
|---|---|---|
| `src/adapters/opencode-adapter.js` | `opencode run --format json` event stream | Keep as reference; add a sibling adapter |
| `scripts/iso/opencode-transport.js` | spawns `opencode`, parses events | New transport per backend |
| `scripts/iso/conductor-benchmark.js` | CLI flags, Ollama probe | Backend-neutral flags |
| `scripts/iso/permission-canary.js` | `opencode-cli.exe` | Kilo equivalent |
| `scripts/iso/agent-canary.js` | `opencode-cli.exe` | Kilo equivalent |
| `scripts/iso/native-qualify.js` | `opencode-cli.exe` | Kilo equivalent |
| `scripts/iso/native-tools-check.js` | `opencode-cli.exe` | Kilo equivalent |
| `scripts/iso/system-prompt-capture.js` | `opencode-cli.exe` | Kilo equivalent |
| `scripts/iso/restore-ollama-models.ps1`, `flatten-ollama-models.ps1` | Ollama store | Retire (historical) |
| `config/native-opencode/`, `config/ecc-control/` | OpenCode configs | Retain as reference |
| `test/opencode-adapter.test.js`, `test/helpers/fake-opencode.js` | OpenCode fixtures | Retain; add Kilo fixtures |

`src/adapters/fixture-transport.js` and `test/policy.test.js` mention OpenCode only in comments/fixtures.

## 3. Kilo integration feasibility - STRONG

Verified read-only on 2026-12-23:

- `bin/kilo.exe` version 7.11.2, extension `kilocode.kilo-code-7.11.2-win32-x64`.
- `kilo run [message] --format json --agent <name> --model <provider/model>` — same shape as the OpenCode surface Conductor already parses.
- `kilo serve --port --hostname` — headless server, default 127.0.0.1.
- `kilo acp` — Agent Client Protocol server.
- `kilo agent list` / `kilo agent create` — agent discovery and creation.
- `kilo session`, `kilo export`, `kilo stats`, `kilo models`, `kilo config check`.
- `kilo.jsonc` already restricts `enabled_providers` to `omniroute` and `openrouter`, with `disabled_providers: ["google-openai"]`.

Risks: `kilo agent list` emits a large permission dump (bounded output needed); no ECC reference in `kilo.jsonc`, so ECC skills (293 under `C:\Users\josho\ECC\skills`) are not yet wired; provider routes are remote, so the zero-cost gate must be re-pointed.

## 4. Abacus integration feasibility - WEAK for orchestration

- Extension `abacusai.abacusai-agent-1.90.0`, `main: ./dist/extension/index.js`, 33 contributed commands.
- No `bin` entry, no `abacus`/`abacusai` executable on PATH.
- No MCP server declaration and no documented local orchestration endpoint found in the packaged extension.

Conclusion: Abacus is usable as an interactive engineering surface (VS Code) but is not a demonstrated automated execution backend. Do not assume the extension exposes a supported orchestration API.

## 5. Proposed execution-adapter architecture

```
src/adapters/
  adapter-contract.js      # documented shape + validation helper
  mock-adapter.js          # unchanged
  fixture-transport.js     # unchanged
  opencode-adapter.js      # retained, historical
  kilo-adapter.js          # new: kilo run --format json
  kilo-transport.js        # new: spawn + event fold + env allowlist
```

Contract (already implemented by the runtime):

```
execute(req) -> {
  status: 'completed'|'failed'|'denied'|'budget_exceeded'|'interrupted',
  recoverable?: boolean,
  artifacts: [{ id, claimType, claimKey, kind, content, contentHash,
                producedByIdentityHash, candidateHash }],
  claims: [{ id, claimType, claimKey, evidenceIds }],
  consumption: { calls, tokens, durationMs, bytes },
  reviewVerdict?: 'accept'|'reject',
  error?: string
}
```

Adapter registry selects by `CONDUCTOR_BACKEND` with fail-closed default; no implicit fallback.

## 6. Migration effort and risks

| Item | Effort | Risk |
|---|---|---|
| `kilo-transport.js` + `kilo-adapter.js` | ~1 day | Event schema drift vs OpenCode |
| Re-point canaries/qualification scripts | ~0.5 day | Kilo permission semantics differ |
| Backend-neutral benchmark flags | ~0.5 day | Preserve 220 assertions |
| ECC skills wiring into `kilo.jsonc` | blocked | Requires config change approval |
| Zero-cost gate for remote routes | ~0.5 day | OmniRoute/OpenRouter are billable |

Principal risk: Kilo's default providers are remote and billable. The existing gate must reject them until a verified zero-cost route exists.

## 7. Required operator approvals

1. Create `kilo-adapter.js` / `kilo-transport.js` (additive, no config change).
2. Add ECC skills path to `kilo.jsonc` (protected config).
3. Approve any remote route for qualification (currently held).
4. Approve deletion of Ollama restore scripts (retained for now).

## 8. Revised operational qualification criteria

Unchanged thresholds, re-expressed per backend:

1. Native tool invocation: >=1 real `tool_use` event, not JSON text.
2. Structured results: artifacts carry `contentHash` and `producedByIdentityHash`.
3. Specialist delegation: named agent resolves with distinct system prompt.
4. Task completion: Builder change plus passing test command.
5. Financial: zero-cost gate passes before dispatch; non-zero cost fails closed.
6. Deadlines and loop bounds enforced (40-call budget, absolute deadline).
7. Evidence: claim-to-artifact binding validates under `evidence.validateEvidence`.

Holds unchanged: remote inference, A/B/C preflights, 27-trial benchmark, production release.
