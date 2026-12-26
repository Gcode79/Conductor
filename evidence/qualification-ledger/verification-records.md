# Qualification Verification Records (Phase 3)

Scope: `phase3-qualification`. This file receives verification records emitted by
`scripts/accountability/verify-integrity.ps1` when its ledger target is the frozen
historical accountability ledger at
`evidence/accountability/accountability-evidence-ledger.md`.

Rules:

- The historical ledger is frozen evidence. It is pinned by SHA-256 in
  `manifest.json` and is never written by a verification run.
- `qualification-evidence-ledger.md` stays header-only: it declares the scope and
  the acceptance rules, and carries no entries.
- Records land here instead, attributed to the tool that produced them rather
  than to `self`, so a self-verification alias never appears in qualification
  evidence.

## Records

### [20261223-125536] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: baseline/accountability/kilo.jsonc.sha256-manifest.json (1 files verified)
- Verified by: verify-integrity.ps1 (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-125542] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: rollbacks/kilo-jsonc-repair-20261223-123849/kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: verify-integrity.ps1 (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

## Verbatim originals

The two records above were re-attributed to the producing tool so that a `self`
alias never appears in qualification evidence. The exact bytes as originally
written to `qualification-evidence-ledger.md` are preserved below, unmodified,
so the removed entries remain recoverable byte-for-byte.

<!-- BEGIN VERBATIM ORIGINALS -->
### [20261223-125536] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: baseline/accountability/kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-125542] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: rollbacks/kilo-jsonc-repair-20261223-123849/kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected
<!-- END VERBATIM ORIGINALS -->

### [20261223-130148] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-130148] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-130230] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-130231] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-130309] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-130309] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-130803] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-130804] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-130846] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-130847] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-130929] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-130930] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-141311] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-141312] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-141409] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-141410] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-142331] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-142332] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-142913] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-142914] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-142957] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-142958] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-143057] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-143058] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-143145] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-143146] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-143244] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-143245] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-143339] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-143340] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-143435] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-143436] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-143546] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-143546] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-143842] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-143843] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-144156] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-144157] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-144319] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-144320] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-145132] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-145132] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-150449] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-150449] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-165854] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-165854] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-173408] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-173408] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-175405] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-175406] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-182400] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-182400] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-185632] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-185633] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-190703] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-190703] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-191328] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-191328] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-192832] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-192832] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-192936] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-192936] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-193637] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-193637] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-195404] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-195405] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-195454] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-195455] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-195554] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-195555] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-220042] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-220042] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-220157] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-220157] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-222519] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-222520] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-222811] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-222812] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-222853] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-222853] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-222949] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-222950] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-231129] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-231129] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-232242] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-232242] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-232339] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-232339] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-232531] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-232532] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-232832] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-232832] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-234444] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-234445] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261223-235557] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261223-235557] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-000009] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-000009] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-000205] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-000206] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-000336] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-000336] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-000543] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-000543] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-001450] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-001451] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-001719] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-001719] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-001822] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-001823] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-003227] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-003227] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-003427] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-003427] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-004558] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-004559] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-005202] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-005202] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-005904] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-005904] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-010102] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-010103] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-010226] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-010227] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-010322] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-010322] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-010412] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-010413] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-011022] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-011023] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-011336] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-011336] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-011836] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-011837] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-012339] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-012339] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-012447] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-012447] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-012549] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-012550] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-012912] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-012913] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-013036] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-013036] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-013201] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-013201] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-013701] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-013701] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-014620] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-014620] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-015614] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-015615] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-020244] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-020244] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-022818] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-022819] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-023316] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-023317] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-024025] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-024025] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-025620] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-025620] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-025736] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-025736] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-025916] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-025916] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-030027] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-030028] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-030248] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-030249] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-031040] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-031040] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-031152] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-031153] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-031644] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-031644] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-032308] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-032309] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-034116] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-034117] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-034835] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-034836] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-034948] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-034948] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-035132] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-035133] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-035738] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-035739] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-040355] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-040355] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-041753] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-041754] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-042035] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-042037] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-042246] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-042247] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-042419] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-042421] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-042559] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-042601] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-042746] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-042746] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-042901] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-042902] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-044023] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-044024] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-044143] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-044144] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-044926] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-044931] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-045901] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-045906] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-050625] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-050630] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-063759] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-063759] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-064013] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-064014] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-064736] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-064736] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-065051] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-065051] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-073455] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-073456] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-074240] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-074241] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-074825] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-074826] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-075214] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-075215] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-080731] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-080732] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-081143] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-081144] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-081754] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-081755] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-082117] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-082118] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-191826] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-191826] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-193232] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-193232] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-200752] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-200752] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-201703] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-201704] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-202806] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-202806] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-202918] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-202918] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-203606] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-203606] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-203753] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-203754] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-210259] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-210300] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-211447] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-211447] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-212756] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-212756] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-213845] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-213845] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-213943] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-213944] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-214046] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-214047] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-220402] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-220402] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-222445] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-222446] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-223751] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-223752] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-224847] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-224848] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-225559] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-225559] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-225704] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-225705] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-225758] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-225758] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-232133] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-232134] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-232226] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-232227] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261224-232535] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261224-232535] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-000215] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-000215] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-000325] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-000325] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-000427] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-000428] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-000523] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-000524] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-000614] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-000614] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-000745] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-000745] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-012324] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-012324] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-014658] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-014658] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-014755] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-014755] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-014918] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-014918] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-015910] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-015910] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-022028] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-022029] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-022119] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-022120] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-022220] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-022221] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-022355] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-022356] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-023557] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-023558] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-023645] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-023645] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-023804] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-023804] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-023847] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-023848] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-024028] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-024028] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-024111] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-024111] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-024232] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-024232] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-024315] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-024315] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-025442] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-025443] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-025531] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-025531] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-064719] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-064719] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-064807] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-064808] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-064922] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-064923] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-074011] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-074012] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-170255] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-170256] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-170345] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-170345] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-171701] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-171701] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-171818] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-171818] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-171900] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-171901] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-173327] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-173328] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-173426] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-173426] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-174028] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-174028] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-174104] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-174104] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-180300] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-180300] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-184937] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-184938] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-185049] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-185050] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-185145] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-185145] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-190154] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-190155] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-190244] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-190245] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-190343] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-190343] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-190804] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-190805] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-193711] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-193712] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-194124] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-194125] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-194146] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-194147] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-195035] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-195035] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-195200] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-195200] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-195249] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-195250] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-195401] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-195402] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-200449] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-200450] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-200552] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-200553] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-200701] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-200702] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-201121] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-201121] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-201214] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-201214] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-201313] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-201314] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-201457] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-201457] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-201633] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-201633] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-202007] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-202007] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-202101] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-202102] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-202535] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-202535] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-202540] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-202541] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203117] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203118] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203236] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203236] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203343] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203343] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203440] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203441] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203543] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203544] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203639] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203639] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203735] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203735] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-203831] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-203831] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-204045] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-204045] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-204157] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-204158] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-204301] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-204301] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-204429] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-204429] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-204533] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-204534] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-204648] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-204649] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-204903] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-204903] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-205013] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-205014] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-213458] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-213459] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-213459] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-213459] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-213636] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-213636] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214202] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214202] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214301] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214302] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214359] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214400] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214456] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214457] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214607] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214608] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214710] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214711] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214816] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214816] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-214922] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-214923] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215021] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215022] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215147] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215147] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215251] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215251] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215351] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215351] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215455] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215456] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215611] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215611] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215720] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215721] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215823] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215823] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-215925] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-215926] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220030] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220030] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220128] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220129] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220257] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220257] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220407] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220408] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220532] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220533] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220646] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220646] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220802] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220803] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-220918] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-220918] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-221034] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-221035] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-221529] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-221529] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-221534] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-221535] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-222107] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-222108] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-222909] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-222909] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-223930] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-223931] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-224416] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-224417] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-230824] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-230825] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-231110] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-231111] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

### [20261225-231211] SHA-256 integrity verification passed
- Classification: VERIFIED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json ( files verified)
- Verified by: self (SHA-256 integrity check)
- Notes: All files match baseline hashes

### [20261225-231212] SHA-256 manifest contains conflicting duplicate entries
- Classification: FAILED
- Traceability: C:\Users\josho\Conductor\Beta-0.2A\rollbacks\kilo-jsonc-repair-20261223-123849\kilo.jsonc.sha256-manifest.json.bak (1 ambiguous file(s))
- Verified by: self (SHA-256 integrity check)
- Notes: Conflicting duplicate manifest entries rejected; no hash was selected

