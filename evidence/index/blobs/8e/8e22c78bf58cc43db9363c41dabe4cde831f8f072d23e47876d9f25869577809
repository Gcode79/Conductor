# Qualification Evidence Ledger (Phase 3)

Scope: `phase3-qualification`. This ledger is independently scoped from the
historical accountability ledger at
`evidence/accountability/accountability-evidence-ledger.md`.

Rules:

- The historical ledger is append-only and is never written by qualification
  tasks. Its bytes are pinned in `manifest.json` and re-checked on every run.
- Entries here are written only by qualification tasks. An entry is accepted
  only when `Classification: VERIFIED`, a non-placeholder `Traceability` value,
  an ISO-8601 `Timestamp`, and a `Verified by` identity that is neither a self
  alias nor the producer of the evidence.
- An empty ledger fails closed (`EMPTY_LEDGER`). Absence of entries is never
  treated as absence of blockers.

No entries have been recorded yet. This file intentionally contains no
`### [` entry headings, so `completion-gate.ps1` reports `EMPTY_LEDGER` and
exits 1 rather than passing vacuously.
