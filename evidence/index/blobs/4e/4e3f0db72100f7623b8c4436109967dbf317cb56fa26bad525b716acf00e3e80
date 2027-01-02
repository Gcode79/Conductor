# Conductor Beta 0.2A — Runtime Investigation Results

**Date:** 2026-12-22  
**Investigator:** Conductor Beta 0.2A team  
**Status:** COMPLETE — All findings verified through direct PowerShell inspection

---

## 1. OpenCode CLI Discovery

| Property | Value | Evidence |
|---|---|---|
| CLI executable | `C:\Users\josho\AppData\Local\OpenCode-Desktop-CLI\opencode.cmd` | `Get-Command opencode` |
| CLI version | **v2.6.7** | `opencode --version` |
| Desktop app | `C:\Users\josho\AppData\Local\Programs\ai.opencode.desktop\opencode-desktop.exe` | Directory listing |
| Desktop CLI | `rune-opencode.stable` 2.6.6-x64 (PID 8168) | Prior install report |
| Shared service port | `127.0.0.1:20128` | `netstat -ano`, PID 20376 |

## 2. Configuration Precedence — CRITICAL FINDING

**The OpenCode config root is FIXED at `C:\Users\josho\.config\opencode`.**

| Configuration Source | Precedence | Path | Notes |
|---|---|---|---|
| Built-in defaults | 1 (lowest) | Built into OpenCode binary | Default model: `openrouter/nvidia/nemotron-3.5-super-vl:free` |
| User config | 2 | `C:\Users\josho\.config\opencode\opencode.json` | Main user config |
| User local config | 3 | `C:\Users\josho\.opencode\opencode.json` | Contains ponytail plugin config only |

**No `--config` flag exists.** The `opencode --help` output shows no `--config` flag. The `OPENCODE_CONFIG_DIR` environment variable was tested and had **no effect** on config resolution.

**Conclusion:** OpenCode V2.6.7 does NOT support per-directory or per-project configuration. The config root is fixed at `C:\Users\josho\.config\opencode`. There is **no supported mechanism** to launch a genuinely separate Beta runtime with its own isolated `opencode.json` without modifying the stable config file.

## 3. Storage Locations (All Fixed Under `C:\Users\josho`)

| Layer | Path |
|---|---|
| Config | `C:\Users\josho\.config\opencode\` |
| Data | `C:\Users\josho\.local\share\opencode\` |
| Cache | `C:\Users\josho\.cache\opencode\` |
| State | `C:\Users\josho\.local\state\opencode\` |
| Temp | `C:\Users\josho\AppData\Local\Temp\opencode\` |
| Bin | `C:\Users\josho\.cache\opencode\bin\` |
| Log | `C:\Users\josho\.local\share\opencode\log\` |
| Repos | `C:\Users\josho\.local\share\opencode\repos\` |
| DB | `C:\Users\josho\.local\share\opencode\opencode.db` |

## 4. Installed Components

| Component | Version/Revision | Location | Status |
|---|---|---|---|
| OpenCode CLI | v2.6.7 | `C:\Users\josho\AppData\Local\OpenCode-Desktop-CLI\opencode.cmd` | Active |
| OpenCode Desktop | v2.6.6 | `C:\Users\josho\AppData\Local\Programs\ai.opencode.desktop\` | Running (PID 4848) |
| ECC | v2.2.3, commit c05b2d6 | `C:\Users\josho\ECC` | Installed at `C:\Users\josho\.config\opencode\` |
| ECC install state | schema ecc.install.v1 | `C:\Users\josho\.config\opencode\ecc-install-state.json` | 674 tracked file ops, hookConsent=declined |
| ecc-visibility adapter | v1.3.0 | `C:\Users\josho\.config\opencode\plugins\ecc-visibility\index.ts` | V2-native, observation-only |
| OmniRoute | v3.8.55 (inferred) | `http://127.0.0.1:20128` | HTTP healthy, MCP SSE pre-existing errors |
| Ollama | Not installed/running | Port 11434 refused | Not available |

## 5. Permission Rules (37 Total)

| Action | Resource | Effect | Notes |
|---|---|---|---|
| `tool.use` | `bash:git push *` | `ask` | Requires confirmation |
| `tool.use` | `bash:git reset --hard *` | `ask` | Requires confirmation |
| `tool.use` | `bash:rm -rf *` | `ask` | Requires confirmation |
| `tool.use` | `bash:graphify` | **deny** | **CRITICAL: graphify denied** |
| `tool.use` | `bash:graphify *` | **deny** | **CRITICAL: graphify with args denied** |
| `omniroute_*` | `*` | **deny** | Wildcard deny — blocks all omniroute MCP |
| `omniroute_omniroute_get_health` | `*` | allow | Exception for health check |
| `omniroute_omniroute_list_combos` | `*` | allow | |
| `omniroute_omniroute_get_combo_metrics` | `*` | allow | |
| `omniroute_omniroute_check_quota` | `*` | allow | |
| `omniroute_omniroute_cost_report` | `*` | allow | |
| `omniroute_omniroute_list_models_catalog` | `*` | allow | |
| `omniroute_omniroute_get_provider_metrics` | `*` | allow | |
| `omniroute_omniroute_get_session_snapshot` | `*` | allow | |
| `omniroute_omniroute_cache_stats` | `*` | allow | |
| `omniroute_omniroute_explain_route` | `*` | allow | |
| `omniroute_omniroute_best_combo_for_task` | `*` | allow | |
| `omniroute_omniroute_pick_fastest_model` | `*` | allow | |
| `omniroute_omniroute_radar_catalog` | `*` | allow | |
| `omniroute_omniroute_skills_list` | `*` | allow | |
| `omniroute_omniroute_skills_executions` | `*` | allow | |
| `omniroute_omniroute_agent_skills_list` | `*` | allow | |
| `omniroute_omniroute_agent_skills_get` | `*` | allow | |
| `omniroute_omniroute_agent_skills_coverage` | `*` | allow | |
| `omniroute_omniroute_tool_search` | `*` | allow | |
| `browsermcp_*` | `*` | deny | |
| `GitKraken_*` | `*` | deny | |
| `cloudflare-docs_*` | `*` | deny | |
| `cloudflare-bindings_*` | `*` | deny | |
| `cloudflare-builds_*` | `*` | deny | |
| `cloudflare-observability_*` | `*` | deny | |
| `stripe_*` | `*` | deny | |
| `resend_*` | `*` | deny | |
| `zapier_*` | `*` | deny | |
| `calendly_*` | `*` | deny | |
| `openrouter_*` | `*` | deny | |
| `gooseworks_*` | `*` | deny | |

**Provider Policies:**
| Action | Resource | Effect |
|---|---|---|
| `provider.use` | `*` | deny |
| `provider.use` | `nvidia` | allow |
| `provider.use` | `ollama-local` | allow |
| `provider.use` | `omniroute` | allow |

## 6. Credential Boundary

- `C:\Users\josho\.omniroute\.env` — **EXISTS, NEVER READ, NEVER MODIFIED, NEVER COPIED**
- OmniRoute config uses `{env:OMNIROUTE_API_KEY}` placeholder — no secrets in config files
- OpenCode `service.json` contains a password hash but is not part of Conductor scope

## 7. Key Finding: No Per-Directory Config Override

**OpenCode v2.6.7 does NOT support per-directory configuration.** The config root is fixed at `C:\Users\josho\.config\opencode`. There is:
- No `--config` CLI flag
- No `OPENCODE_CONFIG_DIR` environment variable support (tested: no effect)
- No `.opencode.json` in project directories that overrides config
- No `--config-dir`, `--config-dir`, or similar flag

**To launch a genuinely separate Beta runtime with its own config, one would need to temporarily replace `C:\Users\josho\.config\opencode\opencode.json` — which requires owner authorization.**

## 8. Capability Verification Against Installed Version

| Capability | Installed Version | Verified | Notes |
|---|---|---|---|
| OpenCode CLI | v2.6.7 | YES | `opencode --version` |
| ECC framework | v2.2.3 | Yes | `C:\Users\josho\ECC\VERSION` |
| ECC install state | ecc.install.v1 | Yes | `ecc-install-state.json` |
| ecc-visibility adapter | v1.3.0 | Yes | `plugins/ecc-visibility/index.ts` |
| OmniRoute MCP | v3.8.55 (inferred) | PARTIAL | HTTP health OK; MCP SSE transport errors pre-existing |
| Ollama | Not running | NO | Port 11434 refused |
