# ADR-0003 — Mechanical containment with the host broker as sole inference egress

- Status: Accepted
- Date: 2026-12-24
- Deciders: Operator (Gcode79)
- Supersedes: none
- Related incident: r48 containment incident

## Context

An earlier benchmark spike let a real `kilo.exe` reach a real provider because the built-in
provider took precedence over a shim override while no shim was listening. The reported cost was
zero and no Conductor authorization was consumed, and neither fact changed the classification:
the containment boundary did not hold. A boundary that depends on configuration precedence is not
a boundary.

## Decision

Containment is mechanical, not configurational:

- the sandbox runs with `<Networking>Disable</Networking>`, so the guest has no network route to
  any provider;
- guest egress is asserted at runtime by TCP probes before and after the workload, and the run
  aborts if any probe connects;
- the host broker is the sole authorized inference egress, and the guest reaches it only through a
  sandbox-local HTTP-to-file shim;
- a missing shim, an invalid provider configuration or a dead broker therefore cannot fall through
  to direct provider inference, because there is no path to fall through to.

## Consequences

- The negative controls are meaningful: removing one component must yield zero broker allows,
  zero provider contact, zero egress and no artifacts.
- Only the final provider network operation is intercepted in offline runs; every layer above it
  runs for real.
- A hosted CI runner cannot reproduce this containment, so CI does not claim it passes.
- Provider billing remains independently unverified; a reported `$0.00` is a reported figure.

## Evidence

`docs/CHECKPOINT-0.2B-r49.md` (three negative controls held),
`docs/CHECKPOINT-0.2B-benchmark-r48.md` section 11 (incident recorded regardless of cost),
`scripts/iso/benchmark-sandbox-run.js`, `scripts/iso/benchmark-broker.js`.
