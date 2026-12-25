# ADR-0001 — Provider-independent execution governance

- Status: Accepted
- Date: 2026-12-24
- Deciders: Operator (Gcode79)
- Supersedes: none

## Context

Conductor orchestrates work that is ultimately executed by a model provider. Providers differ in
payload shape, streaming behaviour, tool-call encoding, usage reporting and billing. Coupling the
orchestration core to any one provider's configuration syntax makes the core a client of that
provider and makes reliability claims provider-specific.

## Decision

The orchestration core depends only on an adapter interface. Provider-specific behaviour lives in
adapters and transport shims, never in `src/core/`. The core enforces authorization, budget,
deadline, evidence and acceptance independently of which provider executes the step.

## Consequences

- A new provider is added by implementing the adapter interface, not by editing the core.
- Reliability properties (bounded retries, deadlines, evidence validation, independent
  acceptance) hold regardless of provider.
- The core cannot assume provider-specific features; capabilities are declared, not inferred.
- Benchmark comparisons must bind the exact model identifier, because "the model" is not a
  constant across arms.

## Evidence

`src/core/` has no provider import. `src/adapters/mock-adapter.js` implements the interface with a
deterministic simulator. Provider-specific payload handling is confined to
`src/harness/kilo-provider-transport.js` and the sandbox shims.
