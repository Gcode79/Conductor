# Artifact Store — Benchmark Trial Outputs (F-03 / H6)

**Status:** implemented 2026-12-29 (formal review F-03; housekeeping
H6). Developer/operator procedure; the deviation record lives in
[INTEGRITY-SUCCESSOR.md](INTEGRITY-SUCCESSOR.md).

## What moved and why

`evidence/benchmark-runs/` held 29,170 tracked per-trial output
directories (~12.9 MB of content; ~111 MB apparent on disk from block
rounding) — the bulk of the repo's 37,595 tracked files. These files
are *write-only* trial artifacts: the only code reference in the tree
was the trial writer itself (`scripts/iso/conductor-benchmark.js`).
No test, CI job, or runtime path reads them back.

They now live in the gitignored artifact store at
`artifacts/benchmark-runs/` (repo-local). Tracked files dropped from
37,595 to ~8.4k. Everything else under `evidence/` stays tracked
deliberately per the preservation doctrine: the v3–v12 evidence
package zips (`evidence/package/`, 2.9 MB), `benchmark-ledgers/`,
the qualification/accountability ledgers (evidence-chain scope), and
`benchmark-anchor/attestation.json` are evidence of record.

## Verifiability

Bytes did not get less accountable by leaving git:

- `baseline/freeze/benchmark-runs-artifact-manifest.json` (tracked)
  pins sha256 + byte count for every migrated file, store-relative
  (`benchmark-runs/<trial>/...`). It covers the 29,170 git-tracked
  files (resealed 2026-12-29; 510 untracked sandbox-only test-litter
  trial dirs present at generation were excluded — never tracked
  evidence of record). Verify anytime:

  ```sh
  node scripts/iso/benchmark-artifacts.js verify
  ```

  Verification is a floor attestation for the migrated tranche: new
  trials written after migration are not in the manifest and do not
  affect it.
- `baseline/freeze/successor-20261229-*.sha256` is a dated successor
  manifest for the post-move tree, generated as **new files** via
  `CONDUCTOR_SUCCESSOR_PREFIX` (the frozen r10 successor manifest was
  not overwritten — see INTEGRITY-SUCCESSOR.md). The evidence chain
  (`build-evidence-chain.js verify`) is unaffected: its scope is the
  three ledger files, which never moved.

## Writing new trials

`conductor-benchmark.js` resolves its output dir through
`benchmarkRunsDir()` (`scripts/iso/benchmark-artifacts.js`):

- default: `<repo>/artifacts/benchmark-runs/<trialId>`
- `CONDUCTOR_ARTIFACT_STORE`: alternate store root
- `CONDUCTOR_BENCHMARK_RUNS_DIR`: direct runs-dir override

## Operator migration (existing checkouts)

Do this **before** pulling the F-03 commit, so git sees the move as
your local untracked relocation rather than deleting the files:

```powershell
New-Item -ItemType Directory -Force artifacts
Move-Item evidence\benchmark-runs artifacts\benchmark-runs
```

After pulling, repair any CRLF worktree bytes (a store moved from a
pre-`.gitattributes` autocrlf checkout hashes differently while the
git blobs are LF-correct) and verify:

```powershell
node scripts/iso/benchmark-artifacts.js normalize   # CRLF -> LF, idempotent
node scripts/iso/benchmark-artifacts.js verify      # expect ok:true, checked: 29170
```

If you already pulled (update deleted the tracked files), recover
from history and then move:

```powershell
git checkout <pre-F03-commit> -- evidence/benchmark-runs
mkdir artifacts -Force
Move-Item evidence\benchmark-runs artifacts\benchmark-runs
git reset --hard HEAD   # drop the restored tracked copies from the index/worktree state left by checkout
node scripts/iso/benchmark-artifacts.js normalize
node scripts/iso/benchmark-artifacts.js verify
```

Fresh clones need nothing: the store is local-only by design, and no
test or CI path reads it.
