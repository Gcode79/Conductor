# Checkpoint 0.2B-r27 — provisioning conformance correction

Date: 2026-12-24. Predecessor: r26, whose script was rejected by independent
review. Status: corrected, demonstrated on disposable fixtures, stopped at the
final operator approval boundary. Nothing was elevated, deployed, provisioned,
refreshed or dispatched.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Defects reproduced before correction

Each was reproduced against the delivered r26 artifact, not inferred.

| # | Requirement | Reproduction on r26 |
| --- | --- | --- |
| C1 | four pinned trust files | `grep -c verifier-registry.anchor.json` = 0; only two directories were created |
| C2 | Administrators ownership | `$Owner = "$env:COMPUTERNAME\$env:USERNAME"` at line 93 |
| C3 | independent expected descriptors | `$sig = Get-DescriptorSignature $acl` at line 248, read back from the object under test |
| C4 | refuse pre-existing target | `grep -c PRODUCTION_TARGET_EXISTS` = 0 |
| C5 | dry run without authorization | documented dry run returned `PRODUCTION_NOT_AUTHORIZED`, exit 2 |
| C6 | real LOCAL SERVICE check | `grep -c ConductorAccessCheck` = 0; an operator-owned fixture task stood in |
| C7 | all results in success | `$ok = $reconcileOk` at line 309 |
| C8 | protected journal | `grep -c New-JournalSecurity` = 0 |

C5 was the operator-visible failure: the documented invocation refused instead of
printing the plan.

---

## 2. Corrections

| # | Implementation |
| --- | --- |
| C1 | `verifier-registry.anchor.json`, `r10-evidence-chain.head`, `r10-evidence-chain.json`, `r10-successor-immutable.sha256` copied from their pinned sources with the file descriptor applied at creation; source and destination SHA-256 computed independently and compared |
| C2 | production owner defaults to `BUILTIN\Administrators` (`S-1-5-32-544`); a fixture root uses the current user and records the substitution |
| C3 | expected descriptors built by `New-Expected` from constants (`0x001F01FF`, `0x001000A0`, `0x00120089`, inherit `3`); no ACL is read from the object being verified |
| C4 | `PRODUCTION_TARGET_EXISTS` refusal; rollback preserves `existedBefore` objects before any path test, refuses `PATH_OUTSIDE_TARGET` and `REPARSE_POINT_REFUSED` |
| C5 | dry-run branch precedes every production guard; runs unelevated on the production path |
| C6 | `AuthzInitializeContextFromSid` + `AuthzAccessCheck` against the real descriptor for `S-1-5-19` |
| C7 | `$ok = (@($results \| Where-Object { -not $_.ok }).Count -eq 0)`, with `failedSteps` reported |
| C8 | journal written through a `FileStream` with its own protected descriptor; rollback validates path, reparse state, file id and content hash |

Two further defects were found only by running the corrected script, and fixed:
the repo root was resolved one level too high, and the owner was compared as an
account name against a SID. A third, `ERROR_PRIVILEGE_NOT_HELD` (1314) from
`AuthzInitializeResourceManager`, was fixed with `AUTHZ_RM_FLAG_NO_AUDIT`.

---

## 3. Evidence

`scripts/iso/provision-anchor-store.ps1`, SHA-256
`197702ba390dc8a857aefc8f96a3791dce86520e9006cea2c7b39c48805595f8`, 583 lines.

| Check | Command | Result |
| --- | --- | --- |
| Dry run, production path, unelevated | `... provision-anchor-store.ps1 -EmitJson` | `DRY_RUN`, `mutated: false`, exit 0, owner `BUILTIN\Administrators` |
| Apply, disposable fixture | `... -Apply -TargetRoot <temp>/anchor -JournalPath <temp>/journal.json` | 19 steps, 19 pass, `PROVISIONED`, exit 0 |
| Pinned hashes | same run | all four source = destination |
| LOCAL SERVICE access | same run | traverse `0x20`, read-attributes `0x80`, read `0x1`, delete `0x0`, write-DAC `0x0` |
| Rollback | `... -Rollback` | removed 5, refused 0, exit 0, pre-existing parent preserved, anchor removed |
| Partial failure | `... -ProtectTrialObjects` | exit 1, `TRIAL_PROTECTION_INCOMPLETE`, never `PROVISIONED` |
| Production guard | `... -Apply -AuthorizeProduction` unelevated | exit 2, `PRODUCTION_REQUIRES_ELEVATION` |
| Suite | `npm test` | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Frozen manifest | `sha256sum -c` | exit 1, 9867 OK, 3 FAILED (pre-existing, unchanged) |

Pinned source hashes observed: `4e587d78…` anchor, `2fba73b6…` chain head,
`eb393538…` chain, `be6ae3f3…` successor manifest.

---

## 4. Trial-object protection

`-ProtectTrialObjects` protects only `evidence/qualification-authorization.key`,
`evidence/kilo-anonymous-qualification-authorization.json` and
`evidence/qualification-consumption/`. The `evidence` directory's own inheritance
is deliberately left intact, and step `P-evidence-untouched` asserts that. The r26
instruction to run `icacls evidence /inheritance:r` is withdrawn.

---

## 5. Not verified

- `PRODUCTION_TARGET_EXISTS` is unreachable here because creating
  `C:\ProgramData\Conductor` requires the elevation this revision does not
  authorize. The guard is present and ordered after the elevation check, which was
  exercised; the exists-branch itself is unexercised.
- Owner assignment to `BUILTIN\Administrators` cannot be performed unelevated, so
  fixtures record the current user instead. Production ownership is therefore
  asserted by configuration, not demonstrated.
- The scheduled-task overwrite refusal still cannot be exercised without
  elevation.

---

## 6. Preservation

| Artifact | SHA-256 |
| --- | --- |
| `baseline/freeze/r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` |
| `baseline/accountability/verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `src/harness/route-eligibility.js` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `src/harness/qualification-authorization.js` | `23f80c1c2726ef55312608cdc20533496f135eae4aa811f3c6e461e35e4c014d` |
| `src/harness/qualification-exception.js` | `976b29b7f5a484f563fdc810346f62c8a72d525f3eca543fd3db3894bcbf940c` |
| `scripts/iso/harden-anchor-acl.ps1` (not executed) | `1ea2d65ecc2887229f7a7142d56212d10ef223e673c8dd121072c84ae4d26a6a` |

Changed: `scripts/iso/provision-anchor-store.ps1` → `197702ba…`.
New: `docs/CHECKPOINT-0.2B-r27.md`.

Absent, as required: `evidence/qualification-authorization.key`,
`evidence/kilo-anonymous-pricing.json`,
`evidence/kilo-anonymous-qualification-authorization.json`,
`evidence/qualification-consumption/`, `C:\ProgramData\Conductor`,
`sandbox/generated/`.

---

## 7. Not authorized by this revision

Elevation; ACL application to `C:\ProgramData\Conductor`; key provisioning;
catalog refresh; route activation; live or paid inference; production release;
registry activation; frozen-manifest regeneration; any further development phase.
