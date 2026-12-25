# Checkpoint 0.2B-r8 — Phase 3 remediation

Supersedes r7. All earlier checkpoints preserved. Offline only: no inference
dispatch, no network probe, no firewall/WFP change, no production enforcement
activation, no Graphify invocation, no OpenCode/Ollama restoration.

## Blocker matrix

| # | Item | Status | Evidence | Confidence |
|---|------|--------|----------|------------|
| 1 | Global `kilo.jsonc` repair | PASS | Marker removed; 855 lines; JSON parses; 25 keys; CRLF preserved; `kilo models` exit 0 (~1026 model lines); credentials `auth.json` sha prefix `e5d301ef` unchanged | High |
| 2 | Marker origin + prior claim reconciliation | PARTIAL | Origin **unattributed**; test cannot write prod (fixture is `mkdtemp` under `test/fixtures/isolated/`); ordering proven from manifest; two prior claims withdrawn | High on facts, open on author |
| 3 | Accountability cannot be bypassed | PASS | Gate blocks with `ACCOUNTABILITY_CONTEXT_REQUIRED`; 5 negative tests; production blocked with and without the flag | High |
| 4 | Verifier registry + manifest trust boundaries | PARTIAL | Three gaps confirmed empirically (below); manifest duplicate-key defect confirmed | High |
| 5 | Loopback provider registration reassessment | PARTIAL | Registration now resolves (0 `Model not found`, tool calls issued); canary positive control invalid | Medium |
| 6 | PowerShell child-process containment | PASS (gap documented) | `--permission` alone denies; `--allow-child-process` lets PowerShell read outside the fs allowlist | High |
| 7 | Preserve 334 tests + negative tests | PARTIAL | 343 tests, 342 pass, 1 fail — ledger pin broken by `verify-integrity.ps1` | High |

## Item 1 — repair record

- Backup: `rollbacks/kilo-jsonc-repair-20261223-123849/kilo.jsonc.bak`,
  sha256 `28947b0d280943d7f3c1c3b9d7cf8e270da8dd50004b4e2629697ca70012e584`.
- Differential: `repair.diff` in the same directory — removes one blank line and
  the marker only; 23 bytes (23302 → 23279).
- Post-repair sha256 `881a17aca2516d96893c6fa10bf8e488a958c365cd45f6c5d31c9c948468b7a9`.

## Item 2 — reconciliation

Withdrawn claims:

1. `docs/PHASE3-BASELINE-RECONCILIATION.md` stated the marker origin was "known
   (a rollback-mode integrity test wrote it)". Corrected in place: the test
   appends only to `FIXTURE_KILO_JSONC`, a `mkdtemp` path under
   `test/fixtures/isolated/`, which cannot equal the production path. No script
   in the tree writes the production config.
2. `docs/CHECKPOINT-0.2B-r5.md` and the memory file stated
   `~/.kilo/kilo.jsonc` was unchanged at `867b97ce…`. That hash belongs to
   `kilo.jsonc.pre-catalog-restore-20261223-082022.bak` (528 bytes). The live
   file is `aefc1da3…` (460 bytes, mtime 08:31:26, `enabled_providers` absent).

Established ordering, from the baseline manifest itself:

- `881A17AC…` — marker-free pin, backslash path spelling.
- `28947B0D…` — marker-bearing hash.
- `baseline/accountability/kilo.jsonc.sha256-manifest.json` (mtime 09:52:11)
  carries **both** keys for the same file, so a `create-baseline` run under the
  forward-slash spelling re-pinned the tampered artifact alongside the original
  pin. `verify-integrity.ps1` now reports `TAMPERED` on the forward-slash key
  and exit 1.

## Item 3 — accountability gate

`src/core/runtime.js`: execution mode resolves once as
`process.env.CONDUCTOR_TEST_MODE === '1' && testMode !== false`. A missing
accountability context blocks the step with `ACCOUNTABILITY_CONTEXT_REQUIRED`
unless test mode is active. `scripts/run-tests.js` declares the opt-in once for
the in-process suite; production entry points never set it.

Negative tests added (`test/phase3-governance.test.js`): production blocks with
no context; production blocks with the flag alone; the environment alone does
not override an explicit opt-out; the block is persisted as `step_blocked`; the
opt-in still accepts.

## Item 4 — trust boundaries

Confirmed by direct probe:

1. The verifier registry is caller-supplied and unvalidated — an arbitrary id
   yields `VERIFIED`. There is no integrity anchor on the registry itself.
2. Independence-by-identity cannot fire when the producer identity is a hash and
   the verifier id is a plain string: `VERIFIED`.
3. The protected manifest is optional — omitting it skips pinning entirely.
4. Manifest keys are not path-normalised, so one file can be pinned twice with
   different hashes (the item 2 defect).

## Item 5 — provider registration

Re-run under the repaired config: `kilo 7.11.2`, exit 0, zero `Model not found`,
tool calls issued across variants. The prior "provider never registers"
conclusion is superseded. The canary's positive control is invalid: its only
probe is the nonexistent `conductor-canary --probe`, so an allow-path is
indistinguishable from a missing command. Fix requires a real probe command
before allow-path enforcement can be claimed.

## Item 6 — containment

- `node --permission` without `--allow-child-process`: `ERR_ACCESS_DENIED`,
  no output.
- With `--allow-child-process`: PowerShell runs and reads
  `C:/Windows/win.ini` while the Node fs allowlist still denies the same path
  in-process.
- `package.json` test script grants `--allow-child-process`, so Node provides no
  containment for external executables in the suite. OS-level containment
  (AppLocker or a Job Object) is required; no firewall/WFP change proposed.

## Item 7 — suite state

`npm test`: 343 tests, 49 suites, 342 pass, 1 fail, exit 1.

The failure is `the historical ledger is preserved byte-for-byte against its pin`.
Cause: `verify-integrity.ps1 -Mode verify` appends a ledger entry on every run,
so verifying the ledger mutates it. Two runs appended 12 lines (547 → 559) and
moved the hash from `813eb085…fad21` to `a214e8c1…a75c`. Restoration to the
pinned state was refused by the auto-mode gate and awaits operator sign-off.

## Pending operator sign-off

1. Restore `evidence/accountability/accountability-evidence-ledger.md` to its
   pinned state by removing the two appended `[20261223-124812]` and
   `[20261223-124828]` entries (12 lines), returning it to 547 lines and
   `813eb085…fad21`.
2. Remove the stale forward-slash duplicate key from
   `baseline/accountability/kilo.jsonc.sha256-manifest.json`, which currently
   pins the tampered hash and forces `verify-integrity` to exit 1.

Backups for both are under `rollbacks/kilo-jsonc-repair-20261223-123849/`
(manifest backup sha256 `9e16f48d9e141de5a9e8ec2601ee212e7fa636b2fbb88f6ea8071f07f5b11e9f`).
