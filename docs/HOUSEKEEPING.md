# Repository Housekeeping — Spec of Record

**Status:** authored 2026-12-29. Housekeeping was approved in working
discussion earlier (2026-12-28) but no spec ever landed in the tree:
an exhaustive search this date (working tree, full git history,
GitHub issues/PRs) found no file, commit, or issue naming it. This
document is therefore the spec of record. Items marked DONE are
implemented; items marked GATED need an explicit operator decision
because they collide with preservation doctrine (below).

## Preservation constraints (non-negotiable inputs)

- `.gitignore` already records the doctrine: frozen integrity
  manifests, accepted checkpoints, freeze records and non-sensitive
  verification evidence are tracked *deliberately* (`docs/CHECKPOINT-*.md`,
  `baseline/freeze/*.sha256`, evidence bundles). Housekeeping must not
  delete or untrack evidence of record.
- `docs/INTEGRITY-SUCCESSOR.md` records that the v3–v12 evidence
  packages were rebuilt and redacted deliberately; any removal there
  requires a successor-manifest update, not a tidy-up.
- Paths under `scripts/iso/` and `evidence/` are referenced by tests,
  CI, docs and fingerprint records. Renaming/moving is a breaking
  change requiring a reference sweep, not a folder shuffle.

## Inventory (2026-12-29, `git ls-files`)

| Area | Tracked files | Notes |
|---|---|---|
| `evidence/` | 29,566 (~126M) | Evidence of record; see constraints |
| `test/` | 4,247 | Mostly fixtures |
| `fixtures/` | 3,436 | Fixture trees |
| `docs/` | 113 | Incl. 50 `CHECKPOINT-0.2B*.md` |
| `scripts/` | 87 | 73 under `scripts/iso/` |
| `benchmark-workspace/` | 11 | Tracked broker/evidence JSON (deliberate) |
| **Total** | **37,595** | |

## Items

### H1 — Docs index (`docs/INDEX.md`) — DONE 2026-12-29
Curated map of the living docs vs the archival series, so the 50-file
checkpoint run and one-off reports stop being undiscoverable.

### H2 — `scripts/iso/` catalog (`scripts/iso/README.md`) — DONE 2026-12-29
Grouped catalog of all 73 files. No moves/renames (see H7).

### H3 — Ignore test-scratch leakage — DONE 2026-12-29
`.gitignore` additions for reproducible scratch that tests regenerate:
`evidence/tier-transport-test/` (appeared untracked after suite runs)
and `probe-body.json` (operator direct-call probe bodies saved in the
repo root). Already-tracked files are unaffected by design.

### H4 — Test-run churn on tracked evidence — DONE 2026-12-29
Option (a) implemented: the eight affected suites
(`contracts-f-g`, `kilo-adapter`, `model-tier-registry`,
`opencode-adapter`, `regressions`, `runtime`,
`acceptance-corrections`, `contracts-resources`) now write their
ledger scratch to the gitignored `session-state/iso/` tree (the
containment-gate precedent; all already `rmSync`'d their dirs in
`beforeEach`, so no fixture semantics changed), and the 14 tracked
leftover files under `evidence/{adapter,contract,kilo,regression,
runtime,resource}-test/` were removed. Verified: full battery green
with zero `evidence/` churn in `git status` afterwards (no restore
step). `test/fixtures/tmp-*/` also ignored for crash residue.

### H5 — Checkpoint series consolidation — GATED (operator decision)
50 `docs/CHECKPOINT-0.2B*.md` files (r2–r49b). Consolidation or
archiving collides with the preservation doctrine above and with
external fingerprint references. Additive indexing (H1) is the safe
90%; any physical consolidation needs an explicit operator call.

### H6 — `evidence/` bulk reduction — GATED (operator decision)
29,566 files / ~126M, dominated by the v3–v12 evidence packages.
Deliberately rebuilt/redacted per `INTEGRITY-SUCCESSOR.md`. Any
reduction requires successor-manifest regeneration and re-verification
(`scripts/iso/build-successor-manifest.js`). Not a tidy-up.

### H7 — `scripts/iso/` reorganization — GATED (operator decision)
73 files referenced by path from tests, CI workflows, docs and run
records. Catalogued in H2; physical moves deferred until a reference
sweep is budgeted as its own change.

## Verification

- H1–H3 are additive (new docs/catalog, two ignore patterns); the
  contained battery must stay green and `git status` must show only
  the intended files. Recorded per-commit in git history.
