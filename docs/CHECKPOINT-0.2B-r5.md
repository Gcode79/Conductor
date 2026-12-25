# Conductor 0.2B checkpoint r5 - 2026-12-23 (supersedes r4; r1-r4 preserved)

## Readiness

| Item | Status | Confidence |
|---|---|---|
| Kilo adapter + transport | PASS offline - 40 new tests, 260/260 total | 0.95 |
| Backend selection / no fallback | PASS | 0.95 |
| Financial gate before process | PASS | 0.95 |
| Live Kilo dispatch | BLOCKED - no approved zero-cost route | 0.95 |
| ECC skills in Kilo | BLOCKED - `kilo.jsonc` change not authorised | 0.9 |
| Operational acceptance | BLOCKED | 0.95 |

## Added

- `src/adapters/kilo-adapter.js` - policy, gate, evidence; no `child_process`.
- `scripts/iso/kilo-transport.js` - discovery, version window, env allowlist, deadline, tree kill.
- `test/kilo-adapter.test.js` - 40 tests.
- `fixtures/kilo-runs/` - 12 deterministic fixtures (11 mirrored + `no-completion`).
- `evidence/kilo-adapter-qualification.md`.

## Preserved

OpenCode adapter, its tests and fixtures, v12 archive, checkpoints r1-r4, rollback artifacts, all 220 original assertions. `kilo.jsonc` and the ECC install untouched. No OpenCode or Ollama restored.

## Holds

Remote inference, A/B/C preflights, 27-trial benchmark, production release. Do not invoke Graphify.
