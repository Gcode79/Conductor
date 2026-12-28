# Conductor Beta 0.1 — Licensing Inventory

> **Historical record (Beta 0.1) — superseded 2026-12-28.** Current authority is `LICENSE` (all rights reserved) and `docs/licensing-and-provenance.md`. Entries marked unverified below were unverified at inventory time. Former license tokens were redacted 2026-12-28 per operator directive; see `docs/INTEGRITY-SUCCESSOR.md`. Retained as the Beta 0.1 record with redactions.

**Status:** Inventory only. Verified from local files where possible; unverified items marked explicitly. No licenses purchased, no redistribution rights claimed, no branding reuse authorized.
**Constraint:** Zero spend; no commercial service activation; no redistribution of third-party assets.

## 1. Verified licenses (from local files)

| Component | License | Evidence | Redistribution / commercial-use notes |
|---|---|---|---|
| ECC (`ecc-universal`) | [REDACTED] | `C:\Users\josho\ECC\package.json` `"license": "[REDACTED]"`; `C:\Users\josho\ECC\LICENSE` | [REDACTED] permits reuse; attribution required. ECC contains sponsor/affiliate links (Itô compute) — passive only, not activated. |
| ECC source repo | [REDACTED] | `C:\Users\josho\ECC\LICENSE` (1071 bytes) | Read-only for Conductor; not modified, not republished. |

## 2. License NOT verified from local files (do not assume)

| Component | Status | Note |
|---|---|---|
| OpenCode (Desktop + CLI) | Not verified | Local files do not carry an openly readable license in inspected locations. Do not assume OSS; do not redistribute. |
| OmniRoute (local provider) | Not verified | Local commercial service; config references `{env:OMNIROUTE_API_KEY}`. Not modified, not reconfigured. |
| Node.js dependencies (ECC `node_modules`) | Not enumerated | `package.json` deps: `@iarna/toml`, `ajv`, `js-yaml`, `sql.js`; devDeps include eslint, typescript, c8, markdownlint. Individual dependency licenses not audited in Beta 0.1. |
| aihorde / other model endpoints listed in `opencode.json` | Not verified | Listed as model-name entries only; no endpoint activated. |

## 3. Attribution & branding restrictions observed

| Item | Observation |
|---|---|
| ECC author | Affaan Mustafa (https://x.com/affaan); repository github.com/affaan-m/ECC. [REDACTED] attribution preserved in inventory; ECC not rebranded as Conductor. |
| ECC sponsor links | Repo contains sponsor links (Itô compute etc.); nothing enabled by this installation invokes them. |
| Conductor Beta 0.1 branding | Does NOT adopt ECC's branding, icons, hero assets, or sponsor links as its own. |

## 4. Compliance statement (Beta 0.1)

- No live customer data or production credentials used.
- `C:\Users\josho\.omniroute\.env` (credential boundary) never read, never modified, never copied.
- No redistribution, republication, or commercial activation of any component.
- Stable repos (OpenCode, ECC, OmniRoute) not modified — read-only inspection only.
