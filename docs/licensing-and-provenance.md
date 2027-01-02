# Conductor Beta 0.2A — Licensing and Provenance Inventory

**Status:** Verified for Beta 0.2A scope; operator-directed license purge 2026-12-28. Original Conductor code is copyrighted by Gcode79, all rights reserved (`LICENSE`). Conductor is independent and unaffiliated with any third-party license or framework. No third-party code is embedded in the runtime (`src/`).

## 1. Original Conductor implementation

| Item | Value |
|---|---|
| Code in this workspace | Original, written for Conductor Beta 0.2A |
| License | All rights reserved for original Conductor code (Copyright (c) 2026 Gcode79; see `LICENSE`; package.json `license` is `UNLICENSED`). No third-party material is tracked under `config/` after the 2026-12-28 purge (see `docs/INTEGRITY-SUCCESSOR.md`) |
| Third-party runtime dependencies | **None** (Node built-ins only: fs, path, crypto, test, assert) |

## 2. Upstream concepts referenced (not copied)

| Source | Concept | Use | Attribution |
|---|---|---|---|
| ECC v2.2.3 (upstream author: Affaan Mustafa) | Session-adapter pattern; role/kanban orchestration concepts; TDD/verification workflow ideas | Architectural inspiration and development methodology only | Historical reference only; ECC-derived configuration formerly tracked under `config/` was removed 2026-12-28 per operator directive (see `docs/INTEGRITY-SUCCESSOR.md`) |

No ECC source code is embedded in Conductor's runtime (`src/`) and the runtime has no ECC dependency. ECC-derived agent configuration and skills formerly tracked under `config/` were removed on 2026-12-28 under the operator's full-purge directive; see `docs/INTEGRITY-SUCCESSOR.md`.

## 3. Development environment (not part of the product)

| Component | License status |
|---|---|
| OpenCode | Upstream-licensed by its own authors (verified upstream 2026-12-28); not redistributed by Conductor; local runtime only |
| ECC v2.2.3 | Removed from this repository 2026-12-28 per operator directive; no ECC material is tracked or required |
| Node.js v26 | Upstream-licensed by its own authors (verified upstream 2026-12-28); used as a runtime only; not redistributed |

## 4. Synthetic fixtures

All benchmark and creative-intelligence fixtures are synthetic metadata authored for this
workspace (`src/harness/external-metadata.js` declares licenses like CC0-1.0 / CC-BY-4.0 / OFL-1.1 as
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
