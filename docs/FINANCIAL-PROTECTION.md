# Preventive Financial Protection Assessment (Conductor Beta 0.2A)

**Question:** can the existing routing mechanism prevent billable execution *before* dispatch?

## What exists (verified)

| Control | Where | Preventive? |
|---|---|---|
| Explicit model id (`:free` variants only, no `auto/*`) | benchmark entry, task configs | Partial - prevents *auto* routing, not provider-side pricing of a named model |
| Verified zero-cost allowlist | `evidence/zero-cost-models.json` | Partial - a snapshot of past behavior for named models |
| Fresh provenance requirement (max age) | `opencode-adapter.js` | Partial - refuses stale verification, still not a billing guarantee |
| Provider policy allowlist (`provider.use`) | OpenCode config | Declarative; OpenCode-level rule enforcement was shown unreliable (Beta 0.1 graphify finding) |
| Kill on observed charge / paid fallback refusal | transport + adapter | Detection, not prevention (charges before the kill) |
| Ledger reconciliation after runs | OmniRoute cost report | After the fact |

## Direct answer

**Preventive protection against provider-side billing is NOT established.** The billing decision happens at the remote provider, after dispatch. Nothing in the local stack can prove a remote provider will not bill: OmniRoute exposes no pre-dispatch cost reservation we can use, and modifying OmniRoute or global provider configuration is prohibited. The strongest available posture is: refuse unverified routes, never use `auto/*` or fallback, kill on any observed charge, and reconcile the ledger afterwards.

## Exact blocker

No local mechanism can bind a remote provider's billing outcome before the request; the only real prevention would be not dispatching (mock/fixture execution), or a provider-side guarantee we do not control.

## Zero-expenditure alternatives

1. **No inference at all** - deterministic mock/fixture execution (all offline evidence in this workspace).
2. **Local inference** - the `ollama-local` provider is configured (127.0.0.1:11434) but Ollama was not running during this work; truly local inference would remove provider billing entirely.
3. **Bounded live preflights** - `:free` model ids with no fallback, short prompts, kill on charge, ledger reconciliation; residual exposure is provider policy, not local configuration.
