# Checkpoint 0.2B r7 — 2026-12-23

Supersedes r6. r1–r6 preserved.

## State

| Item | Status |
|---|---|
| Kilo adapter + transport (offline) | PASS — 260/260 |
| Curated six-skill ECC subset (isolated profile) | PASS — verified, 6 skills, 1,873 catalog chars |
| Global `skills` insertion | REJECTED — additive key, ECC path already declared globally |
| Kilo permission shape acceptance (V1) | PASS — accepted by `config check` |
| Kilo permission enforcement at runtime | BLOCKED — unproven |
| Mock provider registration | ROOT CAUSE — provider npm package absent from cache |
| Preventive execution isolation (Job Object) | PASS — spawn/memory/timeout canaries |
| Network egress containment | NOT IMPLEMENTED — needs authorized firewall/WFP change |
| Zero-cost route | BLOCKED — no route passes the gate |
| Operational acceptance | BLOCKED |
| Production `kilo.jsonc` | UNCHANGED — sha256 `867b97ce…` |
| ECC installation | INTACT — 293 skills |

## Artifacts added this checkpoint

- `config/kilo-skills/` — six copied skills (agent-eval, agent-harness-construction,
  agent-introspection-debugging, security-review, tdd-workflow, e2e-testing).
- `config/kilo/conductor.kilo.jsonc` — isolated Conductor profile.
- `scripts/iso/verify-kilo-subset.js` — subset/profile verifier.
- `scripts/iso/kilo-provider-resolution.js` — provider-layer probes.
- `scripts/iso/job-object-runner.ps1` — kernel-enforced containment runner.
- `scripts/iso/job-object-canary.js` — containment canaries.
- `evidence/kilo-ecc-subset-20261223/` — RESULTS.md, debug dumps, canary JSON.

## Superseded

`rollbacks/kilo-ecc-skills-20261223/proposed.diff` — do not apply. The `skills` key is additive
and the ECC path is already discovered globally; applying it would duplicate 293 skills.

## Next

1. Founder decision on installing a provider package (network dependency install).
2. Zero-cost route with live provenance.
3. Bounded dispatch authorization (agent `build`, 120 s, budget 5, named provider/model).
