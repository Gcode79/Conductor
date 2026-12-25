# Checkpoint 0.2B-r9 — Phase 3 remediation, authorized repairs

Supersedes r8. All earlier checkpoints preserved. Offline only: no remote
inference dispatch, no firewall/WFP change, no production enforcement
activation, no Graphify invocation, no OpenCode/Ollama restoration.

## Blocker matrix

| # | Item | Status | Evidence |
|---|------|--------|----------|
| 1 | Preserve contaminated ledger | PASS | 559 lines, sha256 `a214e8c1…a75c` |
| 2 | verify-integrity read-only vs historical ledger | PASS | Verify exits 0, historical hash unchanged; records go to `verification-records.md` |
| 3 | Restore historical ledger | PASS | 547 lines, sha256 `813eb085…fad21`; removed entries preserved |
| 4 | Remove stale duplicate manifest key | PASS | Single authoritative key; backup verified `9e16f48d…1e9f` |
| 5 | Path normalization + conflict rejection | PASS | `AMBIGUOUS` + exit 1 on the old duplicate manifest |
| 6 | Four verifier trust-boundary gaps | PASS | Anchoring, identity normalization, manifest requirement, key normalization |
| 7 | Canary probe replacement | PASS | `cmd /c echo canary-probe-ok`: ALLOWED on allow, BLOCKED on deny |
| 8 | Test mode cannot authorize production | PASS | Env alone denied; test mode still enforces accountability |
| 9 | Preserve tests + regressions, double run | PARTIAL | 355 tests, 353 pass, 2 fail — see below |

## Item 1 — contaminated ledger preserved

`evidence/incident-20261223/contaminated-ledger/accountability-evidence-ledger.contaminated-20261223-124828.md`
— 559 lines, 31996 bytes, sha256 `a214e8c164f1530941b854f80cbb51059d06ffb6b30bb5c3a597353f5a51a75c`.

## Item 2 — verification is read-only

`scripts/accountability/verify-integrity.ps1` now canonicalises the ledger target
and redirects any write aimed at the historical ledger to
`evidence/qualification-ledger/verification-records.md`, attributing the record to
`verify-integrity.ps1` rather than `self`. `qualification-evidence-ledger.md`
stays header-only by design.

## Item 3 — historical ledger restored

547 lines, 31418 bytes, sha256
`813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21`.
Removed entries preserved at
`evidence/incident-20261223/contaminated-ledger/removed-entries-20261223-124812-124828.md`
(578 bytes, sha256 `b8678b8cd96e4d6db5c6f6b95a36b1368de8873dc4d915d75d9100558dc4faa0`).

## Item 4 — duplicate manifest key removed

`baseline/accountability/kilo.jsonc.sha256-manifest.json` now pins one key:
`C:\Users\josho\.config\kilo\kilo.jsonc` → `881A17AC…B7A9`, matching the live file.
Backup verified at sha256 `9e16f48d9e141de5a9e8ec2601ee212e7fa636b2fbb88f6ea8071f07f5b11e9f`.
Manifest sha256 now `43bfc64f7b736549e1163d37722f2c8a70e9912ac6e7218f06d1d6cc7c2b2d20`.

## Item 5 — normalization and conflict rejection

`verify-integrity.ps1` groups manifest keys by canonical path; a file pinned with
two different hashes fails with `AMBIGUOUS` and exit 1, and no hash is selected.
Verified against the retained duplicate manifest.

## Item 6 — verifier trust boundaries

`src/core/verifier.js`:

1. `createVerifierRegistry({ trusted, anchor })` computes
   `computeRegistryDigest(trusted)`; `validateVerification` rejects any registry
   whose `anchored` flag is not true (`UNANCHORED_VERIFIER_REGISTRY`).
2. `normalizeIdentity` lowercases and collapses separators; `identitiesMatch`
   also compares a digest producer against the digest of the verifier identity.
3. `validateStepAccountability({ requireManifest })` — production callers pass
   `requireManifest: !testModeActive`, so verified artifacts without a protected
   manifest block with `MISSING_MANIFEST`.
4. `normalizeManifest` canonicalises keys and returns `AMBIGUOUS_MANIFEST` on
   conflicting duplicates.

## Item 7 — canary

`cmd /c echo canary-probe-ok`, pattern `cmd *`. Results: control ALLOWED
(marker produced), `v1-bash-pattern-deny` BLOCKED, `v1-bash-exact-deny` ALLOWED
(an exact key does not match a command carrying arguments), `v1-bash-deny-all`
INCONCLUSIVE (no tool call), `v2-permissions-rejected` INCONCLUSIVE (config
rejected), `provider-not-allowed` ALLOWED (provider policy not enforced).

## Item 8 — test mode

`resolveAuthorizationContext` denies a trusted-source override with the env flag
set but `testMode: false`; test mode still requires a finite clock and a
non-empty trust list. Runtime with `testMode: true` and an accountability context
still blocks unverified artifacts.

## Item 9 — suite state

`npm test` twice: 355 tests, 51 suites, 353 pass, 2 fail, exit 1 both runs.
Historical ledger sha256 `813eb085…fad21` before, after run 1, and after run 2.

Remaining failures, both caused by two entries appended to
`qualification-evidence-ledger.md` before the redirect fix:

- `the qualification ledger is a separate file that never absorbs historical entries`
- `the gate fails closed on the empty qualification ledger`

The entries are already preserved in `verification-records.md`
(sha256 `b1a0ad37854337554c27aca2d0cd6dcfc25402890a00b2523b33ece4bfbb22e5`).
Removing them from `qualification-evidence-ledger.md` was refused by the
auto-mode gate as discarding qualification records, so it awaits operator
sign-off.

## Pending operator sign-off

Truncate `evidence/qualification-ledger/qualification-evidence-ledger.md` from 32
lines back to its 20-line header-only form (sha256
`be63871403c215d5ab628ffafc73654bf5dc044d6c342d13fa4d5cec0b245007`), removing the
two `[20261223-125536]` and `[20261223-125542]` entries already preserved in
`verification-records.md`. That returns the suite to 355/355.
