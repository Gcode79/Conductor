# Conductor 0.2B checkpoint r6 - 2026-12-23 (supersedes r5; r1-r5 preserved)

## Readiness

| Item | Status | Confidence |
|---|---|---|
| Kilo adapter + transport (offline) | PASS - 260/260 tests | 0.95 |
| Kilo permission shape acceptance | PASS - V1 `permission` accepted, V2 `permissions` and `policies` rejected | 0.95 |
| Kilo permission enforcement | **BLOCKED** - mock provider will not register; 6 attempts | 0.9 |
| ECC skills diff | VERIFIED, NOT APPLIED - dry-run delta is exactly `skills` | 0.95 |
| Skill-catalog injection | MEASURED - 90,118 chars for 293 skills; 1,520 for a 6-skill subset | 0.9 |
| Zero-cost route | BLOCKED - no route passes the gate | 0.95 |
| Operational acceptance | BLOCKED | 0.95 |

## Key finding: Kilo 7.11.2 is OpenCode V1

`kilo config check` on 7.11.2:

- `permissions` (V2 array) -> `V2 permissions are not supported by OpenCode V1`
- `policies` (`tool.use`) -> `Unrecognized key: policies`
- `permission` map / scalar / exact / ask -> `No config warnings.`

Consequence: a Graphify hard-deny cannot be a policy in Kilo. Only a V1 `permission` deny rule is available, and it is order-sensitive and overridable by a later broad allow.

## Added this round

- `scripts/iso/kilo-permission-canary.js` - mock-provider canary (blocked).
- `scripts/iso/kilo-config-check.js` - shape acceptance (decisive).
- `scripts/iso/measure-skill-catalog.js` - catalog cost.
- `scripts/iso/verify-kilo-skills-diff.js`, `scripts/iso/apply-kilo-skills.js` (dry-run default).
- `rollbacks/kilo-ecc-skills-20261223/proposed.diff`.
- `evidence/kilo-permission-canary-20261223/RESULTS.md`.

## Preserved

`kilo.jsonc` sha256 `867b97ce…` unchanged. ECC install 54 entries intact. 260/260 tests. Checkpoints r1-r5, v12 archive, OpenCode adapter and fixtures intact. No OpenCode or Ollama restored. Graphify never invoked.

## Holds

Live inference, A/B/C preflights, 27-trial benchmark, production release.
