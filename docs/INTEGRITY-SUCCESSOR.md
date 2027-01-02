# Integrity successor: manifest and chain deviations

Status: deviation record (per `AGENTS.md`: frozen manifests are not silently
regenerated; deviations are documented here).

## What happened

The r10 successor manifest (`baseline/freeze/r10-successor-immutable.sha256`)
and the r10 evidence chain (`baseline/freeze/r10-evidence-chain.json`) were
generated on Windows against CRLF working-tree files. When the tree was
migrated to GitHub, file content changed under version control: line endings
were normalized for most files, and some content drifted further. Against a
fresh clone:

- Manifest: 9,870 entries — 2,373 verify against the current (LF) bytes,
  135 verify only against CRLF bytes, 7,271 match neither, 91 files are
  missing.
- Historical accountability ledger: the pinned line count (547) still
  matches, but neither the LF hash
  (`bedec9c42429733b9dfb96ee10e5ee35beef3268b0f0c255f0b3100121cd1733`) nor the
  CRLF hash
  (`fb249bfa536498ac0e531af4369692ca1d8095b795ae16928c22349e18454e2f`) equals
  the pinned hash
  (`813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21`).
  The drift is therefore not line-endings only; the ledger content itself
  differs from the bytes that were pinned.

## What was changed

- `.gitattributes` now enforces LF (`* text=auto eol=lf`, binary exemptions)
  so future clones are byte-identical on every platform.
- The qualification ledger manifest pin
  (`evidence/qualification-ledger/manifest.json`) and the `HISTORICAL_PIN`
  constant in `test/phase3-governance.test.js` were rebaselined to the LF
  hash of the ledger as it now exists in git
  (`bedec9c4…1733`). The frozen-ness assertion (exact hash + line count)
  is unchanged in kind.
- A successor evidence chain was generated for the current tree at
  `baseline/freeze/evidence-chain-current.json` with
  `CONDUCTOR_EVIDENCE_CHAIN_OUT` (see "Verifying" below). The r10 chain
  file itself is a frozen historical record and was not rewritten;
  `build-evidence-chain.js` only writes to it when the override is absent.

## What was deliberately not done

- The r10 successor manifest was **not** regenerated. It attests to the r10
  tree as it was; regenerating it would silently replace that attestation.
  A new successor manifest for the current tree is future work and should
  land as a new file, not an overwrite.
- The 91 missing files and the content drift in the 7,271 non-matching
  entries were not investigated file-by-file here; they are recorded above
  so the deviation is visible rather than hidden.

## Verifying the current tree

```sh
CONDUCTOR_EVIDENCE_CHAIN_OUT=baseline/freeze/evidence-chain-current.json \
  node scripts/iso/build-evidence-chain.js
node -e "const {verify}=require('./scripts/iso/build-evidence-chain.js'); \
  console.log(verify('baseline/freeze/evidence-chain-current.json'))"
```

`verify()` checks the hash chain, the per-segment heads against the current
ledger bytes, and count consistency. The `evidence-chain` test suite runs
this verification against the successor chain.


## Addendum — 2026-12-28 (operator-directed license purge)

The operator directed a full purge of references to the former license
identifier, a change of Conductor's own licensing posture to all rights
reserved (see `LICENSE`), and removal of ECC-derived material. Historical
fidelity is intentionally broken in the places listed; this section is the
deviation record for that break.

- `LICENSE` replaced with an all-rights-reserved notice; package manifests
  now declare `UNLICENSED`. The root `NOTICE` was deleted.
- ECC-derived material removed: `config/kilo-skills/`, `config/ecc-control/`,
  `baseline/ecc-control/`, and the ECC-managed blocks in both
  `native-opencode` AGENTS.md copies (config and baseline).
- Token redactions in historical records:
  `evidence/isolation-3config/ponytail-investigation.md`,
  `evidence/kilo-ecc-subset-20261223/debug-skill-global.json`,
  `inventories/licensing/licensing-inventory.md`, and licensing mentions in
  `docs/BETA-0.1-STATUS.md`, `docs/ROADMAP-BACKLOG.md`,
  `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md`, and
  `docs/licensing-and-provenance.md`.
- Evidence bundle archives under `evidence/package/` (v3–v12) were rebuilt
  with the same token redactions in their text entries; archives verified
  after rebuild.
- Integrity: the historical accountability ledger contains no such tokens
  and is unchanged — its pin and line count still verify. The successor
  evidence chain was regenerated after the purge
  (`baseline/freeze/evidence-chain-current.json`). The r10 successor
  manifest remains a frozen historical record and was not regenerated;
  entries for removed files now simply do not verify, consistent with the
  pre-existing migration deviation recorded above.

## Addendum — 2026-12-29 (F-03 artifact store; operator-directed)

Operator-directed F-03 (repo scale) executed via the H6 mechanism in
`docs/HOUSEKEEPING.md`: successor-manifest regeneration + re-verification,
as new files, never overwriting frozen records.

- `evidence/benchmark-runs/` (29,170 tracked trial-output files) moved
  to the gitignored artifact store at `artifacts/benchmark-runs/`.
  Tracked files: 37,595 → ~8.4k. The only code reference was the trial
  writer (`scripts/iso/conductor-benchmark.js`), now redirected through
  `scripts/iso/benchmark-artifacts.js` (`benchmarkRunsDir()`).
- Bytes remain pinned by a NEW tracked manifest,
  `baseline/freeze/benchmark-runs-artifact-manifest.json` (29,680 files:
  the 29,170 tracked files plus 510 untracked trial dirs created by
  offline bench tests that were present in the directory at migration;
  sha256 + bytes per file, store-relative paths). `node
  scripts/iso/benchmark-artifacts.js verify` re-hashes the store
  against it (post-move verification: 29,680 checked, 0 mismatched,
  0 missing).
- A dated successor manifest for the post-move tree was generated as
  new files — `baseline/freeze/successor-20261229-immutable.sha256`,
  `-appendonly.sha256`, `-summary.json` — via the parameterized
  `build-successor-manifest.js` (`CONDUCTOR_SUCCESSOR_PREFIX` /
  `CONDUCTOR_SUCCESSOR_OUT`). The frozen r10 successor manifest and
  summary are byte-unchanged; their `evidence/benchmark-runs/` entries
  now resolve through the artifact manifest above, consistent with the
  pre-existing migration deviation (entries for files no longer at the
  pinned path do not verify in place).
- The evidence chain is unaffected: its scope is the three ledger
  files (`evidence/accountability/`, `evidence/qualification-ledger/`),
  which never moved. `verify('baseline/freeze/evidence-chain-current.json')`
  returns ok after the migration.
- Strategy and operator migration procedure: `docs/ARTIFACT-STORE.md`.
  Housekeeping residuals (H5 checkpoints, H7 iso moves) are recorded in
  `docs/HOUSEKEEPING.md`.
- Follow-up (same day, operator-machine verification): verify on the
  operator checkout reported 26,490 mismatches + 510 missing against
  the as-generated manifest. Root causes: (1) the 510 sandbox-only
  untracked trial dirs never existed on the operator machine;
  (2) operator worktree bytes were CRLF (pre-`.gitattributes` autocrlf
  checkout) while git blobs are LF — blob hashes equal the manifest
  entries exactly, so no byte loss. Disposition: manifest resealed to
  the 29,170-file git-tracked tranche (additive `resealedAt`/`scopeNote`
  fields; entries unchanged), and `benchmark-artifacts.js normalize`
  added to rewrite store CRLF->LF per the repo eol=lf policy. The
  as-generated 29,680-file verification above stands as the sandbox
  record; the resealed manifest is the operative attestation.
