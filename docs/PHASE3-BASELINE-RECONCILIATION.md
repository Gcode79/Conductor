# Phase 3 item 9 — Baseline reconciliation for the three unaudited files

Date: 2026-12-23

Three files had no audited pre-change baseline in `audit-pre-change-hashes.xml`.
All three are recoverable byte-exactly from the v12 evidence archive. Current
on-disk versions differ because of intentional Phase 2/3 edits, not because the
baseline is lost.

## Reconstructed baselines (source: `evidence/package/conductor-beta-0.2a-evidence-v12.zip`)

| File | Baseline SHA-256 | Bytes | Current SHA-256 | Bytes | Reconstructable |
|---|---|---|---|---|---|
| `scripts/iso/conductor-benchmark.js` | `a3f63f5022493575c94d5ecd51538439545e60cf81c92a5f3d41b94f634af8ab` | 5199 | `e2f986087456dcc7b78fd371b493e2e05598992a501fd80b7e73ee67df4f5cfa` | 7744 | YES |
| `test/opencode-adapter.test.js` | `4c42147e5d13d9391762f7db30a12dd62d9761ca78f1ca3a4421df17936bd320` | 9888 | `34e161ed6ddbe6137592dd4f705acc51ab4558ff884cbe3271d1d67f325a43cf` | 10209 | YES |
| `package.json` | `639b980303a0d2e3f9dced5579068ab3b90b570de92fb1223c078152128fee17` | 925 | `d83078432e3a16731c3b57c193a5e0b123a735492a2e7e4436dd3bf777494ed9` | 993 | YES |

Independent corroboration: `rollbacks/gate-20261222-232555/` holds
`conductor-benchmark.js` at `a3f63f50…4af8ab`, matching the v12 archive, so the
baseline is confirmed by two independent copies.

## Why the current bytes differ (intentional, this phase)

- `conductor-benchmark.js`: added `resolveAuthorizationContext` gating, `testMode`
  parameter, and propagation of `auth.nowMs` / `auth.trustedSources` to the gate
  and adapter (Phase 3 item 2).
- `test/opencode-adapter.test.js`: injected `TRUSTED_PROVENANCE_SOURCES` into
  adapter construction so the provenance check is exercised with production
  trust rather than a widened list.
- `package.json`: test script gained `--allow-child-process` and the two
  `--allow-fs-read` roots so the PowerShell integration tests can run under the
  permission model.

## Not reliably reconstructable

- `~/.config/opencode` contents. The directory is empty (emptied externally
  2026-12-23 00:42). Only `opencode.json` is recoverable via the recorded diff;
  `agents/`, `plugins/` and `skills/` have no surviving copy and no backup was
  found (recycle bin empty). This is a permanent gap for that path, not a
  Conductor artifact.
- The origin of the `# SIMULTANEOUS_TAMPER` marker in
  `C:/Users/josho/.config/kilo/kilo.jsonc` line 857 is **not** attributable to
  the rollback-mode integrity test. That test appends the marker only to
  `FIXTURE_KILO_JSONC`, which resolves to a `mkdtemp` directory under
  `test/fixtures/isolated/` and can never equal the production path
  (`test/adversarial-accountability.test.js:137`, `:154`;
  `test/powershell-accountability.integration.test.js:75`). No script in the
  tree writes to the production config. The marker's author therefore remains
  unattributed. What is established is the ordering, from the baseline manifest
  itself: the file was pinned marker-free at `881A17AC…`, the marker was added
  (`28947B0D…`), and a later `create-baseline` run under the forward-slash path
  spelling added a second manifest key pinning the tampered hash
  (`baseline/accountability/kilo.jsonc.sha256-manifest.json`, mtime
  2026-12-23 09:52:11). The earlier statement that the origin was "known" is
  withdrawn.
