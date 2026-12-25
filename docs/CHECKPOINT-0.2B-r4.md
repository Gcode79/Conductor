# Conductor 0.2B checkpoint r4 - 2026-12-23 01:10 HST (supersedes r3; r1-r3 preserved)

## Readiness

| Item | Status | Confidence |
|---|---|---|
| Native-tool requalification (option A) | FAILED - 0 native tool calls for all 3 models in every configuration | 0.95 |
| Code Mode vs native comparison | COMPLETE - evidence below | 0.9 |
| 41-vs-40 call discrepancy | RESOLVED - no off-by-one; 40 permitted, 41st observed then killed | 0.95 |
| Instruction payload | EXPLAINED - 149k for ECC agents, 22.7k for native profile, skills catalog is the bulk | 0.9 |
| Groq free-tier assessment | PARTIAL - 11 models listed read-only; tier and rate limits unverified (gate refused header probe) | 0.7 |
| Production config preservation | **FAILED - `~/.config/opencode` emptied at 00:42 by an external process; not restored** | 0.95 |
| Operational acceptance | BLOCKED | 0.95 |

## Native vs Code Mode (evidence/native-qualification-20261223/)

| Model | Code Mode | Native tools | Failure mode |
|---|---|---|---|
| qwen2.5-coder:7b | call emitted as JSON text, 0 executions | 0 tool calls | emits `{"name":"shell",...}` as prose |
| qwen3:4b | 41 `read` calls, loop, killed at budget | 0 tool calls | emits `<function-call>` XML as prose |
| llama3.2:3b | `execute` call, `Unknown identifier` | 0 tool calls | narrates a "conversation checkpoint" |

Confound eliminated: a loopback mock proved tools ARE offered (12 tools incl. `shell`) once the catch-all `*` deny rule is removed. A catch-all deny strips every tool from the request.

## Instruction payload

- ECC agent profile: 149,264 chars (code-reviewer), 149,384 (planner).
- Native profile: 22,761 chars; contains the injected skills catalog (24 "Stripe" mentions) inherited from `~/.agents/skills`.
- `skills: { paths: [] }` removes the catalog; models still failed, so the payload was not the cause.

## Production config loss (unresolved)

- `~/.config/opencode` is empty, mtime 2026-12-23 00:42. `opencode.json`, `agents/`, `plugins/`, `skills/` gone. Recycle bin empty.
- Recoverable: `rollbacks/perm-fix-20261222-233820/opencode.json.bak` + `permission-fix.diff` reconstruct the config semantically (not byte-identical: 1fd843a8... vs 19d347c0...).
- Not recoverable from backup: `agents/` (20+ files), `plugins/ecc-visibility/index.ts`, `skills/`.
- The CLI also moved: `Programs/ai.opencode.desktop` is gone; the same binary (sha256 28499b3e...) now runs from `%APPDATA%\rune-opencode.stable\cli\2.6.7-x64-28499b3e75ea`.
- Scripts now resolve the CLI dynamically.

## Groq (read-only)

11 models listed, including `openai/gpt-oss-120b` (previously 404). Free-tier status, rate limits and zero-spend control unverified.

## Holds

Remote inference, A/B/C preflights, 27-trial benchmark, production release. Do not invoke Graphify. `npm test` 220/220.
