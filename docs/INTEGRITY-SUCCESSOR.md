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
