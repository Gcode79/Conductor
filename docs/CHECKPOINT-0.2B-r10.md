# Checkpoint 0.2B-r10 — qualification ledger restored, anchor hardened

Supersedes r9. All earlier checkpoints preserved. Offline only: no remote
inference dispatch, no firewall/WFP change, no production enforcement
activation, no Graphify invocation, no OpenCode/Ollama restoration.

## Final test results

`npm test` run twice, both exit 0:

| Run | Tests | Pass | Fail | Suites |
|---|---|---|---|---|
| 1 | 358 | 358 | 0 | 51 |
| 2 | 358 | 358 | 0 | 51 |

Ledger hashes before run 1, after run 1, and after run 2 — all identical:

- historical `813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21`
- qualification `8e22c78bf58cc43db9363c41dabe4cde831f8f072d23e47876d9f25869577809`

## Item 1 — current ledger preserved

`evidence/incident-20261223/qualification-ledger/qualification-evidence-ledger.pre-restore-20261223.md`
— 32 lines, 1570 bytes, sha256 `be63871403c215d5ab628ffafc73654bf5dc044d6c342d13fa4d5cec0b245007`.

## Item 2 — both entries preserved byte-for-byte

`evidence/qualification-ledger/verification-records.md` now carries the two
records twice: once re-attributed to `verify-integrity.ps1`, and once verbatim
under `<!-- BEGIN VERBATIM ORIGINALS -->`. Byte-exact containment of both
removed blocks is asserted true.

Note: the original first entry reads `( files verified)` with an empty count —
PowerShell's `$($manifest.Count)` resolved empty for a `PSCustomObject` from
`ConvertFrom-Json`. The verbatim copy reproduces that exactly rather than
"fixing" it.

## Item 3 — restored ledger hash

`evidence/qualification-ledger/qualification-evidence-ledger.md` — 20 lines, 956
bytes, sha256 `8e22c78bf58cc43db9363c41dabe4cde831f8f072d23e47876d9f25869577809`,
no `### [` entries, no `Verified by: self`.

## Item 4 — empty-ledger test uses an isolated fixture

`the gate fails closed on an empty ledger (isolated fixture)` writes
`evidence/phase3-test/empty-ledger-fixture/empty-ledger.md` and runs the gate
against it, asserting `EMPTY_LEDGER` and exit 1 while also asserting the
operational qualification ledger hash is unchanged. The operational ledger is no
longer required to stay permanently empty.

## Item 5 — double run, no unintended ledger writes

See the table above. Both ledgers byte-identical across both runs.

## Item 6 — anchor from an independently protected source

`createVerifierRegistry({ trusted, anchorPath })` now loads
`baseline/accountability/verifier-registry.anchor.json` through
`loadProtectedAnchor`, which requires the file's declared `digest` to match its
own `trusted` list (`ANCHOR_SELF_INCONSISTENT` otherwise). `anchored` is true
only when that protected digest matches the supplied list.

- protected anchor, matching list → `anchored: true`, `anchorSource` = the file
- protected anchor, mismatched list → `anchored: false`, reason recorded
- caller-supplied digest → `anchored: false`, `anchorSource: 'caller-supplied'`

A caller that supplies both the registry and the digest can no longer self-anchor.

## Kilo permission findings (recorded)

| Behaviour | Verdict | Evidence |
|---|---|---|
| Command-pattern denial (`cmd *`) | **VERIFIED** | `BLOCKED`, rule echoed with `action":"deny","source":"global"` |
| Exact-command denial (`cmd`) | **LIMITED** | `ALLOWED` — an exact key does not match a command carrying arguments |
| Provider restriction | **FAILED** | `provider-not-allowed` variant still `ALLOWED`; provider policy not enforced |

Consequence: Conductor must enforce provider and route authorization itself and
must not rely on Kilo permission rules for either. The route-eligibility gate and
the authorization context remain the authoritative controls.

## Remaining operational blockers

1. Provider/route authorization is Conductor-enforced only — Kilo does not
   enforce it (recorded above).
2. Exact-command deny is not a usable control in Kilo; only pattern denies work.
3. No eligible zero-cost route: 0 of 11 (3 `EXPIRED`, 8 `FALLBACK_FORBIDDEN`).
4. Global `kilo.jsonc` is repaired but the marker's author remains unattributed.
5. Network containment is design-only; firewall/WFP change not authorized.
6. Production activation, live inference, A/B/C preflights, 27-trial benchmark
   and release all remain on hold.
