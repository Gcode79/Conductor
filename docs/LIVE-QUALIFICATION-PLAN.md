# First Controlled Live Qualification — prepared, NOT executed

Date: 2026-12-23. Checkpoint r14 frozen. This plan is prepared only; nothing here
has been run and no live inference has been dispatched.

## Scope of the single run

| Parameter | Value |
|---|---|
| Sandbox | `sandbox/conductor-live-qualification.wsb`, `Networking` Disable |
| Inference path | in-VM shim `127.0.0.1:18081` → host file broker (sole authority) |
| Approved model | `kilo/nvidia/nemotron-3.5-super-vl:free` only |
| Inference call budget | **5** |
| Deadline | **120 s** |
| Task content | synthetic, non-confidential |
| Paid fallback | prohibited; broker returns `FALLBACK_FORBIDDEN` |
| Artifact verification | independent host-side hash comparison |
| Termination | automatic, graceful session close, no force |

## Blocking gap: the broker's call budget is hardcoded to 8

`scripts/iso/file-broker.js:37` reads `const MAX_CALLS_PER_RUN = 8;`. There is no
environment override. A 5-call budget therefore cannot be enforced without a code
change, and the run cannot honestly claim a 5-call cap until that change is
authorized. Options for the operator:

1. Authorize a one-line change to read the budget from
   `CONDUCTOR_MAX_CALLS_PER_RUN` with a default of 8, so the live run sets 5
   without altering mock behaviour.
2. Accept 8 as the enforced budget for the first live run and record the
   deviation explicitly.

Option 1 is recommended because it keeps the stated 5-call bound truthful.

## Blocking gap: no deadline enforcement in the broker

The broker has no wall-clock deadline. The 120 s bound would currently be
enforced only by the entry script's own timeout, not by the authority. A run that
overran would still be brokered. This needs the same authorization decision as
the budget: either add a deadline check to the broker, or record that the
deadline is advisory for the first run.

## Entry script

`sandbox/fixtures/live-entry.ps1` does not yet exist. It must be written after the
two gaps above are decided, because its assertions depend on whether the budget is
5 or 8 and whether the deadline is enforced or advisory.

## What the run must demonstrate

1. One genuine Kilo-generated primary request traversing shim → broker → mock.
2. A structured tool call returned and one harmless tool executed in the sandbox.
3. Normal task completion, not budget exhaustion.
4. Every auxiliary request broker-mediated, with compaction refused.
5. `proof.txt` present on the host with matching SHA-256.
6. No provider contact, no credential exposure, no external network.
7. Graceful cleanup: sandbox=0, vmwp=0, vmmem=0.

## What this run cannot demonstrate

- Real provider inference. The mock remains deterministic; a live run against
  `kilo/nvidia/nemotron-3.5-super-vl:free` requires the entitlement evidence in
  the operator checklist, which is not yet supplied.
- Genuine Kilo-generated auxiliary requests. Run 5 showed Kilo issuing only
  primary requests; the title/summary/subagent traffic was synthetic PowerShell
  probes. This run must either provoke real Kilo auxiliary traffic or record the
  same limitation.
