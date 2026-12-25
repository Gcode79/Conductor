# Conductor Beta 0.1 — Benchmark Inventory

**Status:** Inventory only. Orchestration optimization is NOT begun (blocked until isolation + baseline readiness independently verified — see BETA-0.1-STATUS.md).
**Source:** Verified local inspection only. No external benchmarks purchased, downloaded, or activated. Zero spend.

## 1. Harness under test (local, installed)

| Component | Version / revision | Location | Notes |
|---|---|---|---|
| OpenCode CLI | v2.6.6 | `C:\Users\josho\AppData\Local\OpenCode-Desktop-CLI\opencode.cmd` | `opencode --version` |
| ECC (Everything Claude Code) | v2.2.3, commit c05b2d6 | `C:\Users\josho\ECC` | `VERSION`; pinned tag v2.2.3 |
| ECC install state | schema ecc.install.v1 | `C:\Users\josho\.config\opencode\ecc-install-state.json` | 674 tracked file ops, hookConsent=declined, installed 2026-12-20 |
| ecc-visibility adapter | v1.3.0 | `C:\Users\josho\.config\opencode\plugins\ecc-visibility\index.ts` | V2-native, observation-only, metadata-only audit |

## 2. Installed capability catalog (local discovery, not executed)

| Category | Count | Source | State |
|---|---|---|---|
| Skills (installed config catalog) | 221 dirs | `C:\Users\josho\.config\opencode\skills\` | 219 ECC + 2 pre-existing; loaded on demand |
| Skills (ECC repo) | 293 dirs | `C:\Users\josho\ECC\skills\` | Source-of-truth catalog (read-only for Conductor) |
| Commands (installed) | 105 files | `C:\Users\josho\.config\opencode\commands\` | 100 ECC + 5 local ecc-* diagnostics |
| Commands (ECC repo) | 94 files | `C:\Users\josho\ECC\commands\` | Read-only |
| ECC agents (installed) | 25 | `C:\Users\josho\.config\opencode\agents\` | V2 file-based agents |
| ECC agents (repo) | 68 | `C:\Users\josho\ECC\agents\` | Read-only |
| OpenCode built-in agents | build (primary) | `opencode.json` `agent` block | planner, architect, code-reviewer, security-reviewer, tdd-guide, build-error-resolver, e2e-runner, loop-operator, doc-updater, refactor-cleaner |

## 3. Orchestration-relevant capabilities available for future evaluation

These are inventoried as candidates only; none are activated for orchestration optimization in Beta 0.1.

- **Role structure (per mission):** Conductor, Scout, Architect, Builder, Verifier, Reviewer, Security — logical roles only, no permanent agents created.
- **Workflow shapes evaluable:** direct, sequential, parallel, fan-out/fan-in, adversarial, iterative, adaptive hybrid (per mission architecture).
- **OmniRoute provider metrics (read-only, allowlisted):** `get_health`, `list_combos`, `get_combo_metrics`, `check_quota`, `cost_report`, `list_models_catalog`, `get_provider_metrics`, `get_session_snapshot`, `cache_stats`, `explain_route`, `best_combo_for_task`, `pick_fastest_model`, `radar_catalog`, `skills_list`, `skills_executions`, `agent_skills_list`, `agent_skills_get`, `agent_skills_coverage`, `tool_search`. Local SSE at `127.0.0.1:20128`; HTTP inference healthy. MCP SSE transport has pre-existing restart-cycle errors (not a Conductor regression).
- **Models:** `openrouter/nvidia/nemotron-3.5-super-vl:free` (default, 1M context), `ollama-local/qwen3:4b` (local).
- **Runtime visibility:** `ecc-audit.jsonl` records `tool.before/after`, `session.*`, `permission.asked/replied` metadata only (no secrets/prompts/contents).

## 4. Benchmarks deliberately NOT activated (Beta 0.1 boundary)

- No orchestration optimization loops.
- No external competitive benchmark products purchased or run.
- No commercial services activated.
- No live customer data or production credentials used.

## 5. Evidence

- `baseline/integrity-manifest.json` — SHA-256 of all baseline files.
- `config/conductor-beta.restricted.opencode.json` — operational restrictions.
- `audit/` — (local audit trail, mirrors `C:\Users\josho\.local\share\opencode\ecc-audit\ecc-audit.jsonl`).
