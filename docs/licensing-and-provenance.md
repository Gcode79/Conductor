# Conductor Beta 0.2A — Licensing and Provenance Inventory

**Status:** Verified for Beta 0.2A scope; license cleanup 2026-12-28. Original Conductor code is MIT (`LICENSE`); ECC-derived configuration under `config/` is MIT under its upstream notice (`NOTICE`). No third-party code is embedded in the runtime (`src/`).

## 1. Original Conductor implementation

| Item | Value |
|---|---|
| Code in this workspace | Original, written for Conductor Beta 0.2A |
| License | MIT for original Conductor code (see `LICENSE`; package.json `license`). Third-party material under `config/` retains its upstream MIT notice (see `NOTICE`) |
| Third-party runtime dependencies | **None** (Node built-ins only: fs, path, crypto, test, assert) |

## 2. Upstream concepts referenced (not copied)

| Source | Concept | Use | Attribution |
|---|---|---|---|
| ECC v2.2.3 (MIT, Affaan Mustafa) | Session-adapter pattern; role/kanban orchestration concepts; TDD/verification workflow ideas | Architectural inspiration and development methodology only | ECC remains a development-time framework; Conductor is independent and does not embed or require ECC |

No ECC source code is embedded in Conductor's runtime (`src/`) and the runtime has no ECC dependency. ECC-derived agent configuration and skills are, however, tracked under `config/` (e.g. `config/kilo-skills/`, `config/ecc-control/`) as development-environment material under ECC's MIT license; see `NOTICE` at the repository root.

## 3. Development environment (not part of the product)

| Component | License status |
|---|---|
| OpenCode | MIT (verified upstream: github.com/anomalyco/opencode LICENSE, checked 2026-12-28); not redistributed by Conductor; local runtime only |
| ECC v2.2.3 | MIT (verified upstream: github.com/affaan-m/ECC LICENSE, Copyright (c) 2026 Affaan Mustafa, checked 2026-12-28; see `NOTICE`) |
| Node.js v26 | MIT (upstream LICENSE, github.com/nodejs/node, checked 2026-12-28); used as a runtime only; not redistributed |

## 4. Synthetic fixtures

All benchmark and creative-intelligence fixtures are synthetic metadata authored for this
workspace (`src/harness/external-metadata.js` declares licenses like CC0-1.0 / MIT / OFL-1.1 as
*fixture data* for the commercial-use gate demonstration). No real assets were acquired.

## 5. Commercial-use gate (implemented)

`selectForCommercialUse()` rejects assets whose license is unverified or which disallow
commercial use, and records the rejection reason. This demonstrates the policy mechanism; it is
not legal advice and no real asset was licensed.

## 6. Prohibitions observed

- No third-party creative assets acquired.
- No commercial services activated.
- No credentials handled (no `.env` read; no provider contacted).
- No redistribution or republication.
