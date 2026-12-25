# Conductor Beta 0.2A — Licensing and Provenance Inventory

**Status:** Verified for Beta 0.2A scope. No third-party code copied.

## 1. Original Conductor implementation

| Item | Value |
|---|---|
| Code in this workspace | Original, written for Conductor Beta 0.2A |
| License | MIT (Conductor project license; see package.json `license`) |
| Third-party runtime dependencies | **None** (Node built-ins only: fs, path, crypto, test, assert) |

## 2. Upstream concepts referenced (not copied)

| Source | Concept | Use | Attribution |
|---|---|---|---|
| ECC v2.2.3 (MIT, Affaan Mustafa) | Session-adapter pattern; role/kanban orchestration concepts; TDD/verification workflow ideas | Architectural inspiration and development methodology only | ECC remains a development-time framework; Conductor is independent and does not embed or require ECC |

No ECC source files were copied into this workspace. Conductor's runtime has no ECC dependency.

## 3. Development environment (not part of the product)

| Component | License status |
|---|---|
| OpenCode v2.6.6 | Not verified from local files; not redistributed by Conductor |
| ECC v2.2.3 | MIT (verified: `C:\Users\josho\ECC\LICENSE`) |
| Node.js v26 | Not verified here; used as a runtime only |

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
