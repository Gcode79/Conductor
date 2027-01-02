# Shared Plugin Investigation — @dietrichgebert/ponytail

**Date:** 2026-12-22 · **Scope:** determine actual influence and whether it can be excluded from isolated A/C sessions without modifying the real profile.

## Facts (from the actual implementation)

| Item | Value |
|---|---|
| Package | `@dietrichgebert/ponytail` v5.4.0, REDACTED (Dietrich Gebert) |
| Resolved location | `C:\Users\josho\.cache\opencode\npm\@dietrichgebert\ponytail@latest\<rev>\node_modules\@dietrichgebert\ponytail` (OpenCode npm plugin cache) |
| Entry point | `.opencode/plugins/ponytail.mjs` |
| OpenCode hooks registered | `setup`, `command.transform`, `system.push`, `session.hook`, `experimental.chat` |

## Actual influence (not merely presence)

- `event.system.push({ type: 'text', text: getPonytailInstructions(mode) })` injects a "PONYTAIL MODE ACTIVE" instruction block into **every** session system prompt (also observed in this session).
- It can transform commands and run session hooks (mode tracker, subagent matcher).
- Influence is therefore prompt-level and command-level, not just cosmetic.

## Could it be excluded from A/C without modifying the real profile?

| Approach | Tested | Result |
|---|---|---|
| Override with `"plugin": []` in the isolated config | Yes (env C, `--standalone debug config`) | **No effect** — the inherited entry survives config merge |
| Unset/relocate the secondary source `~/.opencode` | Yes | The secondary source stays bound to the real home regardless of `USERPROFILE`/`HOME` |
| Environment switch | Inspected source | `PONYTAIL_DEFAULT_MODE` accepts `off` (valid modes: off, lite, full, ultra, review) |

**Conclusion:** exclusion without modifying the real profile is **not possible**. Neutralization is: `PONYTAIL_DEFAULT_MODE=off`, applied **equally to A, B and C** by `scripts/iso/run-environment.ps1`.

## Benchmark classification

Ponytail is a **shared environmental constant**: present in all three configurations, neutralized identically where possible. It does not differentiate A/B/C, but it means A is not a pristine native runtime. Residual influence of a neutralized plugin cannot be assumed zero and is an accepted, documented limitation of this benchmark design. Removing it entirely would require owner authorization to modify `C:\Users\josho\.opencode\opencode.json` (not requested here).
