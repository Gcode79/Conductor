# Conductor — Candidate Availability Registry (2026-12-22)

Classifications per directive: UNTESTED · UNREACHABLE · TEMPORARILY UNAVAILABLE · REACHABLE · FUNCTIONALLY QUALIFIED · BENCHMARK QUALIFIED.
A reachable model is not automatically a qualified model. Catalog presence, advertised capability or historical use alone does not qualify.

## Registry

| Model ID | Provider / route | Financial protection | Last success | Last failure | Classification | Tool capability | Effective context | Qualification | Evidence |
|---|---|---|---|---|---|---|---|---|---|
| `llama3.2:3b` | ollama-local, `127.0.0.1:11434` | **Preventive (local, no provider)** | 2026-12-22 (this session: shell tool executed, exit 0) | none recorded | **REACHABLE** | demonstrated (1 actual tool call at 32k) | 131k model / 32k configured | NOT FUNCTIONALLY QUALIFIED - coding task failed (tests 2 pass / 1 fail, workspace unchanged); multi-step weak | `evidence/local-qualification/qualification-summary.json` |
| `qwen2.5-coder:7b` | ollama-local | Preventive (local) | 2026-12-22 (served by Ollama) | 0 tool calls in the agentic probe | **REACHABLE** | not demonstrated | 32k | UNTESTED for benchmark use - coding probe failed (tests 2 pass / 1 fail) | same |
| `qwen3:4b` | ollama-local | Preventive (local) | 2026-12-22 (served) | reasoning-text leakage in probe | **REACHABLE** | not demonstrated | 262k model / 16k configured | UNTESTED - instruction compliance failed | same |
| `openrouter/nvidia/nemotron-3.5-super-vl:free` | OmniRoute → OpenRouter | **None enforceable (declarative free label only)** | 2026-12-22T11:21Z (ledger) | 429 model-cooldown episodes (2 reproduced runs) | **REACHABLE** (best availability: 84.66% of 1584 requests) | not verified in this harness | 1M declared | UNTESTED | OmniRoute cost report |
| `openrouter/nvidia/nemotron-3.5-lightning:free` | same | None enforceable | 10:24Z | frequent | TEMPORARILY UNAVAILABLE (25.74%) | not verified | large | UNTESTED | cost report |
| `openrouter/z-ai/glm-5.3:free` | same | None enforceable | 08:46Z | frequent | TEMPORARILY UNAVAILABLE (13.41%) | not verified | large | UNTESTED | cost report |
| `openrouter/prime-intellect/intellect-4:free` | same | None enforceable | 08:46Z | near-total failure | UNREACHABLE in practice (0.59%) | not verified | - | UNTESTED | cost report |
| `openrouter/scaledown/toolcall:free` | same | None enforceable | 08:46Z | moderate | REACHABLE (65.43%) | tool-oriented by name | - | UNTESTED | cost report |
| `gemini/gemini-3.1-flash-lite` | Gemini direct | **None - BILLABLE ($1.409 observed)** | 11:22Z | occasional | REACHABLE but EXCLUDED financially | not verified | - | NOT ELIGIBLE | cost report |

## Diagnosed failure pattern

Joshua's reachability failures are consistent with **provider-side rate limits and model cooldowns** (reproduced twice: HTTP 429 `model_cooldown` with retry-after), plus **low per-model success rates** across free OpenRouter models (0-25% for most; only nemotron-3.5-super-vl at ~85%). These are upstream availability constraints, not credential or client defects: the same credentials served successful requests minutes earlier, and the local OmniRoute service is healthy. Invalid model identifiers and expired credentials were not indicated (auth status valid); context-limit mismatches are possible for large-model runs but not evidenced for these.

## Viable candidates and minimum authorization

- **Remote (capability-best):** `nemotron-3.5-super-vl:free` - reachable but rate-limited and lacking enforceable zero-cost protection. A bounded probe requires the owner to confirm one provider-side preventive control (OpenRouter key $0 cap with no paid fallback, or Groq Free tier with no payment method).
- **Local (protection-best):** all three local models are reachable and financially preventive, but none is FUNCTIONALLY QUALIFIED for the benchmark (demonstrated). No further work is authorized on them.

## Isolation correction

The isolated C context discrepancy is corrected: A, B and C now declare identical `ollama-local` limits (`qwen3:4b` 16384; `llama3.2:3b` 32768; `qwen2.5-coder:7b` 32768). B's ECC instruction/plugin/skills presence and A/C's absence were re-verified by structured JSON parsing (`evidence/isolation-3config/config-equivalence-verified.json`).
