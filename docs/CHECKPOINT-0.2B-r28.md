# Checkpoint 0.2B-r28 — minimal production provisioning entry point

Date: 2026-12-24. Predecessor: r27, accepted as the reported offline improvement.
Status: minimal production-only entry point delivered and demonstrated on
disposable fixtures; stopped at operator approval. No production mutation,
elevation, credential provisioning, catalog refresh or live inference.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Scope

One new file, `scripts/iso/provision-anchor-store-prod.ps1`, SHA-256
`ddf183b4d6f7b6596ec64ff926bd48b8e8197a6cdbd932abfa475addc4054c89`, 426 lines.
No existing file was modified. No new test file was added. The r27 script is
preserved unchanged and keeps rollback, trial-object protection and
scheduled-task management, which this entry point deliberately does not have.

---

## 2. Requirements

| # | Requirement | Implementation |
| --- | --- | --- |
| R1 | hard-bound paths and ownership; pins verified before creation | `$PROD_PARENT`, `$PROD_TARGET`, `$PROD_JOURNAL`, `$PROD_OWNER` are constants with no parameter able to move them. All four sources are hashed and compared to `$PINS` before the first object exists; a mismatch is `SOURCE_PIN_MISMATCH` and nothing is created. Destinations are re-hashed against the same pins afterwards. |
| R2 | refuse if parent, target or journal exists | `PRODUCTION_OBJECT_EXISTS` for each of the three, checked before any mutation. No adopt, re-describe, replace or modify path exists in this script. |
| R3 | dry-run and authorized creation only; checks precede mutation | The dry-run branch returns before any authorization or existence test. In apply mode the authorization and elevation refusals, then the existence refusals, then the pin refusals all precede the first `CreateDirectory`. Rollback, trial objects and task registration are absent. |
| R4 | Authz classified as simulation | Steps are `SIM1`–`SIM4`, each labelled "descriptor-access simulation ... (not operational verification)". Step `OPS` records that the operational LOCAL SERVICE gate is not verified here, and the JSON carries `operationalGateVerified: false`. |

---

## 3. Evidence

| Check | Command | Result |
| --- | --- | --- |
| Dry run | `... provision-anchor-store-prod.ps1` | `D1`–`D6`, exit 0, `mutated: false`, unelevated |
| Fixture apply | `... -Apply -FixtureRoot <temp>` | 23 steps, 23 pass, `PROVISIONED`, exit 0 |
| Source pins | same run | all four match before creation |
| Destination pins | same run | all four match after creation |
| Descriptor reconciliation | same run | six objects reconciled |
| Simulation | same run | traverse `0x20`, read `0x1`, delete `0x0`, write-DAC `0x0` |
| Existence refusal | repeat with same root | exit 2, `FIXTURE_TARGET_EXISTS` |
| Overlap refusal | `-FixtureRoot C:\ProgramData\Conductor\x` | exit 2, `FIXTURE_OVERLAPS_PRODUCTION` |
| Authorization refusal | `-Apply` unelevated | exit 2, `PRODUCTION_NOT_AUTHORIZED` |
| Suite | `npm test` | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Frozen manifest | `sha256sum -c` | exit 1, 9867 OK, 3 FAILED (pre-existing, unchanged) |

Pins observed: `4e587d78…` anchor, `2fba73b6…` chain head, `eb393538…` chain,
`be6ae3f3…` successor manifest.

---

## 4. Exact proposed invocation

Dry run, unelevated, mutates nothing:

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\Users\josho\Conductor\Beta-0.2A\scripts\iso\provision-anchor-store-prod.ps1"
```

Production creation, elevated, once, after separate approval:

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\Users\josho\Conductor\Beta-0.2A\scripts\iso\provision-anchor-store-prod.ps1" -Apply -AuthorizeProduction -EmitJson
```

Exit codes: 0 ok, 1 verification failure, 2 refused.

---

## 5. Not verified

- Production creation was not executed. `PRODUCTION_OBJECT_EXISTS` and
  `PRODUCTION_REQUIRES_ELEVATION` are present and ordered before mutation; the
  elevation branch was exercised unelevated, the exists branch was exercised only
  in fixture mode.
- `BUILTIN\Administrators` ownership cannot be assigned without elevation, so the
  fixture records the current user. Production ownership is asserted by
  configuration, not demonstrated.
- The operational LOCAL SERVICE gate is not verified, by design. Only the
  descriptor-access simulation ran.

---

## 6. Preservation

| Artifact | SHA-256 |
| --- | --- |
| `baseline/freeze/r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` |
| `baseline/accountability/verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `src/harness/route-eligibility.js` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `scripts/iso/provision-anchor-store.ps1` (r27, unchanged) | `197702ba390dc8a857aefc8f96a3791dce86520e9006cea2c7b39c48805595f8` |
| `scripts/iso/harden-anchor-acl.ps1` (not executed) | `1ea2d65ecc2887229f7a7142d56212d10ef223e673c8dd121072c84ae4d26a6a` |

New: `scripts/iso/provision-anchor-store-prod.ps1` → `ddf183b4…`,
`docs/CHECKPOINT-0.2B-r28.md`.

Absent, as required: `C:\ProgramData\Conductor`,
`C:\ProgramData\provision-journal.json`, `evidence/qualification-authorization.key`,
`evidence/qualification-consumption/`, `sandbox/generated/`.

---

## 7. Not authorized by this revision

Elevation; production ACL application; key provisioning; catalog refresh; route
activation; live or paid inference; production release; registry activation;
frozen-manifest regeneration; any further development phase.
