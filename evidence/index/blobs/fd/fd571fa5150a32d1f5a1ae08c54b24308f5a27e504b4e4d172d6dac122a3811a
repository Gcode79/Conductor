# Local model qualification - 2026-12-23

Runtime: portable Ollama 0.40.25, 127.0.0.1:11434, OLLAMA_NO_CLOUD=1, cloud disabled (verified via /api/status).
All runs: env B/C through `scripts/iso/conductor-benchmark.js`, provider `ollama-local`, zero-cost gate passed, no credentials in child env.

| Model | Trial | Result | Evidence |
|---|---|---|---|
| llama3.2:3b | B trial2 | PASS routing | exit 0, 14.8s, real `execute` tool_use, 2076 tokens |
| llama3.2:3b | C trial2 | FAIL orchestration | 9 dispatches, 3 Builder/Verifier rounds, every dispatch `Unknown identifier` in Code Mode, reviewer rejected 3/3 |
| qwen2.5-coder:7b | B trial3 | PARTIAL | exit 0, 14.5s, but the tool call arrived as JSON text (`{"name":"execute",...}`), 0 tool_use events - no execution |
| qwen3:4b | B trial3 | FAIL | 41 `read` calls, loop, killed at the 40-call budget after 596s |

Conclusion: no local model is functionally qualified for Conductor specialist roles. Availability is not qualification.
llama3.2:3b can emit a Code Mode call but cannot recover from its own errors; qwen2.5-coder:7b emits calls as text; qwen3:4b loops.

Gate check against the live registry: both local routes ELIGIBLE (loopback probe true); `omniroute/gemini/gemini-3.1-flash-lite` and `omniroute/openrouter/nvidia/nemotron-3.5-super-vl:free` REFUSED (FALLBACK_FORBIDDEN).

ECC agent canary (`scripts/iso/agent-canary.js`, `evidence/ecc-agent-canary-20261222/`): `code-reviewer` and `planner` resolve with distinct system prompts (149264 / 149384 chars) and 10 tools; `build` 12 tools; a nonexistent agent is refused with 0 requests. Agent resolution and instruction injection verified; skill and command execution not yet verified.
