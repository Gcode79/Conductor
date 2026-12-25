# Operational Findings - Hedging, B Routing, Runtime Isolation, Groq Prep (2026-12-22)

## 1. Hedged-request financial exposure (read-only inspection)
- The installed OmniRoute contains a model-fusion/hedging implementation: parallel expert requests via Promise.all with loser aborts, found in ~\.omniroute\patch-guard\patched\chunk-22791.js (bounded grep, 1 file).
- Gemini 'hedge-cancelled' streams are present in the logs, so hedging has involved the Gemini route.
- NOT established: conditions that initiate hedging; whether free primaries can hedge to billable models; whether fixed-model requests trigger it; cancellation timing relative to upstream inference; independent accounting of hedges. No claim that the incremental charge was caused by hedging.
- Smallest preventive controls (options, owner-authorized only): zero-cost global default model; OmniRoute-side hedge disabling (would modify routing - prohibited without authorization); explicit -m on every client session.

## 2. Isolated B routing failure
- Diagnosed partially: under iso B the local provider did not resolve ('provider.no-route'), while A served the same model earlier. The copied config's provider declarations require further bounded diagnosis; not corrected in this round.
- Runtime agent discovery (deterministic, not model statements): B registers 40 agents; A registers 7. This is actual runtime behavior confirming ECC agent presence in B and absence in A.
- Skill enumeration has no native CLI diagnostic; ECC skills evidence remains structural (path present in B's parsed config only).

## 3. Groq qualification preparation (documented, not executed)
- Groq docs: tool use, structured outputs, 131k context on flagship models (openai/gpt-oss-120b: 131072 ctx, 65536 max completion, ~500 t/s; qwen/qwen3.8-27b: 131072 ctx).
- Compatible OpenCode execution route: openai-compatible endpoint https://api.groq.com/openai/v1 with the stored Groq key.
- Preventive protection hinges on the account being Free tier with no payment method - owner-side confirmation required.
- Qualification probes prepared but NOT executed (no remote inference authorized).

## 4. Remaining genuine blockers
1. Owner confirmation of Groq Free tier (no payment method) or an OpenRouter key cap with no paid fallback.
2. Authorization for a zero-cost global default model (stops unattributed Gemini billing).
3. B local-provider routing correction (isolated environment only).
4. Capability qualification of the chosen remote model (requires 1).
