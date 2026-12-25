# Checkpoint 0.2B-r23 — four-blocker correction

Date: 2026-12-24. Predecessor: r22, accepted offline milestone, 504-test baseline.
Status: correction complete, stopped at independent review. No live inference, no
elevation, no ACL application, no catalog request, no route activation, no
production release, no frozen-manifest regeneration.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Verification results

| Check | Command | Result |
| --- | --- | --- |
| Full suite, run 1 | `npm test` | 535 tests, 535 pass, 0 fail, 56 suites, exit 0 |
| Full suite, run 2 | `npm test` | 535 tests, 535 pass, 0 fail, 56 suites, exit 0 |
| ACL fixture | `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/iso/anchor-acl-fixture-r23.ps1` | 16 checks, 16 pass, 0 fail, exit 0 |
| Frozen manifest | `sha256sum -c baseline/freeze/r10-successor-immutable.sha256` | exit 1, 9867 OK, 3 FAILED (pre-existing, unchanged set) |

Baseline 504 + 31 new tests = 535. New tests: 20 in
`test/qualification-authorization.test.js`, 11 in `test/qualification-run.test.js`.

Manifest deviations, identical to the r22 set and not regenerated:

```
scripts/iso/file-broker.js
test/benchmarks.test.js
test/mechanical-limits.test.js
```

`test/kilo-transport.test.js` is not covered by the frozen manifest, so this
revision's edits to it add no new deviation.

---

## 2. Blocker corrections

### B1 — Financial authorization

`src/harness/qualification-exception.js` (new). Exact route, exact provider model,
exact endpoint, `boundedAnonymous` registry record, consumed authorization, fresh
pricing evidence bound by artifact hash. Limits may only be lowered.

Production `src/harness/route-eligibility.js` is not imported and not modified;
its hash is unchanged at `0bcbc9ad…`. A test asserts the production module
contains neither the anonymous control string nor the exception allowance.

Assurance reported with every grant:

```
providerDocumentedNonbilling : DOCUMENTED
runtimeEnforcement          : UNVERIFIED
quotaHealth                 : UNKNOWN
paidFallbackGuarantee       : UNKNOWN
```

### B2 — Operator authorization

`src/harness/qualification-authorization.js` (new). Fixed artifact, key and
consumption paths; strict key set; strict UTC dates; exact route, model, endpoint
and limit bindings; v4 UUID run id; HMAC-SHA256 over a canonical serialization
compared with `timingSafeEqual`; atomic single-use consumption via `O_EXCL`.

Replay, malformed dates, caller-controlled paths and unauthorized modification are
each covered by a dedicated test.

### B3 — Protected trust store

`scripts/iso/anchor-acl-fixture-r23.ps1` (new). Runs on the installed Windows
PowerShell 5.1.26100.10248 without elevation and without touching
`C:\ProgramData`. Uses only APIs present on 5.1; `FileSystemAclExtensions` is
absent there and is not used. `File.Replace` is given a real backup path, with
`File.Move` when the journal does not yet exist.

Demonstrated: inheritance removal, LOCAL SERVICE traverse and read-attributes
only, file rights `0x00120089` excluding delete, write-DAC, write-owner,
write-data, append, write-EA, write-attributes and delete-child while including
read-data, `CreateNew` collision refusal, six-object durable journal with target
pre-existence, stable creation-tick file identity, non-recursive rollback,
idempotent second rollback, hash-detected content change, and refusal of an
owner change to Administrators without elevation.

### B4 — Qualification execution

`scripts/iso/qualification-run.js` and `scripts/iso/qualification-run-r23.js`
(new). Fresh `sandbox/results/run-<runId>/` per authorized run with absence
preconditions on proof file, completion marker and queue contents; sanitized
broker environment with an allow-list and a secret-name denylist; `try/finally`
broker stop on success, timeout, launch failure and correlation failure;
correlation of audit entries, proof and completion to one run id.

`scripts/iso/file-broker.js` now consumes the authorization once at startup
(exit 7 on refusal), refuses a foreign run id (`RUN_ID_MISMATCH`), applies the
exact-route exception to anonymous dispatch only, and stamps `runId` on every
audit entry. Negative controls are read from the audit trail; no extra live
dispatch is made.

---

## 3. Preservation

| Artifact | SHA-256 |
| --- | --- |
| `baseline/accountability/verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `baseline/freeze/r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` |
| `src/harness/route-eligibility.js` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `evidence/conductor-route-registry.json` | `57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3` |
| `evidence/zero-cost-models.json` | `60ddf7268b7157d79748ce2190042da6e4c18a110de07c27d1da810728fa8169` |
| `evidence/accountability/accountability-evidence-ledger.md` | `813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21` |
| `evidence/qualification-ledger/qualification-evidence-ledger.md` | `8e22c78bf58cc43db9363c41dabe4cde831f8f072d23e47876d9f25869577809` |
| `docs/OPTION-B-OPERATOR-PROCEDURE.md` | `46d7e566c1ccad8afe8ba03ae65eb247367c847cf71b497998c53a665c197932` |
| `docs/OPTION-B-OPERATOR-PROCEDURE-r21.md` | `bdfd0c544481117de2af4db5a1f0d74daf977d4e78cdc08212d7c8ba4db905a6` |
| `docs/CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP.md` | `57aaf65c987e97793def25fd46309e393815c11ea8303939818a7e876934346f` |
| `docs/CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP-v2.md` | `cb7597fd0786249326833e41fb426b17f04179ef0f673da3fb6cf978eb186c93` |
| `sandbox/conductor-live-qualification.wsb` | `3a2305fafe7a287b9c0d0036e56ba9486c40941d3243cc35fa8128610e35cd1c` |
| `sandbox/fixtures/live-entry.ps1` | `916a68a1f53f3236ce833a954778b7bdd41f4da54589d989d034668a09a18980` |
| `sandbox/fixtures/http-shim.js` | `b8bceda3f4abcd67dfc951ebac262c651fefa39b0739acc6a62c5b936fd78db5` |
| `scripts/iso/harden-anchor-acl.ps1` | `1ea2d65ecc2887229f7a7142d56212d10ef223e673c8dd121072c84ae4d26a6a` |

Absent, as required: `evidence/kilo-anonymous-pricing.json`,
`evidence/kilo-anonymous-qualification-authorization.json`,
`evidence/qualification-authorization.key`, `C:\ProgramData\Conductor`.

`harden-anchor-acl.ps1` was not executed.

---

## 4. New and changed files

New:

| File | SHA-256 |
| --- | --- |
| `src/harness/qualification-authorization.js` | `23f80c1c2726ef55312608cdc20533496f135eae4aa811f3c6e461e35e4c014d` |
| `src/harness/qualification-exception.js` | `976b29b7f5a484f563fdc810346f62c8a72d525f3eca543fd3db3894bcbf940c` |
| `scripts/iso/qualification-run.js` | `4c9049e942477158b5d97dfe04090babd786326fef3ca0c74ad8d24ea2e3cb24` |
| `scripts/iso/qualification-run-r23.js` | `42849f115aeede30cc43f7ff607831c3cdda0a299292d575a6aa6dfc2e52b386` |
| `scripts/iso/anchor-acl-fixture-r23.ps1` | `d5a6a10803d0619d3ff34f0671ebe528c5655e945927428eea526d0251dd3e21` |
| `test/qualification-authorization.test.js` | `6b1bb9bbb4d70f00e1937e22b269c1864756ccc0d237050b532592b1bfd2d8ff` |
| `test/qualification-run.test.js` | `6e60365182303e36f55c60a953ac57bec4874350c9c30ebe5bad7a6206b920f0` |
| `docs/OPTION-B-OPERATOR-PROCEDURE-r23.md` | new |

Changed: `scripts/iso/file-broker.js` (authorization consumption, run-id binding,
exception gate, audit run id), `test/kilo-transport.test.js` (anonymous fixtures
pointed at the exception record; hook intercepts the authorization module and
injects the run id).

Minimal differential in the broker: two requires, one startup authorization block,
one run-id check in `authorize()`, one exception gate replacing the anonymous
pricing gate, the production gate narrowed to credential dispatch, and `runId` on
audit entries.

---

## 5. Defects found and fixed during this revision

1. `[System.IO.FileSystemAclExtensions]` is absent on PowerShell 5.1 — the r21
   procedure would have failed at its first ACL call. Replaced with
   `Directory.CreateDirectory(path, DirectorySecurity)` and a `FileStream`
   constructor overload, both verified present by reflection.
2. `File.Replace` rejects a null backup path on .NET Framework — journal updates
   now supply `$journal.bak`, with `File.Move` when the journal is new.
3. Owner `BUILTIN\Administrators` cannot be assigned without elevation — fixtures
   use the current user; production treats the owner change as elevated-only.
4. `fs.fsyncSync` is disabled under Node's permission model — the consumption
   marker's `O_EXCL` existence is the guarantee and the flush is best effort.
5. A doubled-backslash regex in the test hook made the hook file unparseable, so
   the broker silently ran without interception. Replaced with a substring test.

---

## 6. Blocker matrix

| Id | Blocker | State |
| --- | --- | --- |
| B1 | Trust anchor protection | Procedure prepared and demonstrated on fixtures; production application not approved |
| B2 | Financial authorization | Exact-route exception implemented and tested; not registered, not activated |
| B3 | Pricing evidence | File absent by design; anonymous dispatch fails closed |
| B4 | Credential mode | Deferred; auxiliary purposes deliberately denied and not qualified |
| B5 | Data-use consent | Reserved for the operator |
| B6 | Live qualification | Not executed; no provider contact this revision |
| B7 | Sandbox configuration | Unchanged; `.wsb` still runs the mock entry by default |

---

## 7. Operator decisions required

1. Approve or reject the exact-route temporary exception, and authorize or refuse
   provisioning of the HMAC key at `evidence/qualification-authorization.key`.
2. Approve the elevated Option B application separately, if it is wanted at all.
3. Provision `evidence/kilo-anonymous-pricing.json` and the signed authorization
   artifact.
4. Record data-use consent.
5. Authorize exactly one live run, with the phrase "yes, run that command".

Until items 1, 3 and 5 are settled, the qualification path is complete but
unexecutable, and that is the intended state.
