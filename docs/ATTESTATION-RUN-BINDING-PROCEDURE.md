# Run-Bound Protected-Anchor Attestation Procedure

- Date: 2026-12-24
- Status: **PREPARED, NOT EXECUTED.** No elevation was requested or performed, no task was
  registered, no probe directory was created and no protected file was read or written.
- Scope: read-only protected-anchor verification bound to one benchmark run identity.
- Vocabulary: VERIFIED, PARTIAL, FAILED, BLOCKED, NOT EXECUTED, NOT APPLICABLE.

## 1. Why the existing probe cannot establish run binding

| Component | Current behaviour | Gap |
| --- | --- | --- |
| `scripts/iso/ops-probe-run.ps1` (frozen, pinned) | Accepts `AnchorDir`, `ParentDir`, `TimeoutSeconds` only; derives a timestamp probe run id | The probe identity is a timestamp, not a benchmark run identity, so the result cannot be bound to arm A or arm B |
| `scripts/iso/ops-probe-verifier-check.js` (pinned) | Emits the anchor digest | Emits no benchmark arm id, PR commit, successor digest, assignment hash or challenge |
| `evidence/benchmark-anchor/attestation.json` (pinned) | Records `anchored=true`, `usedRepoFallback=false`, digest `414b34cc...` | Historical record; it is not linked to any run identity |

Running the existing probe as-is therefore cannot satisfy the review's run-binding requirement. The
historical script, the historical attestation and the protected trust store are preserved unchanged.
The binding is added **additively**: a new request payload, a new wrapper, and a new evidence location.

## 2. Additive components

| Item | Path | Status |
| --- | --- | --- |
| Run-bound request payload builder and validator | `scripts/iso/ops-probe-runbound-payload.js` | VERIFIED (offline controls, `test/ops-probe-runbound.test.js`) |
| Offline controls | `test/ops-probe-runbound.test.js` | VERIFIED (8 controls, no elevation, no protected read) |
| Historical probe script | `scripts/iso/ops-probe-run.ps1` | Preserved byte-identical; not modified |
| Historical attestation | `evidence/benchmark-anchor/attestation.json` | Preserved byte-identical; not overwritten |
| Protected trust store | `C:\ProgramData\Conductor\anchor` | Unmodified; not read this turn |

The payload binds, and refuses to validate without, all of the following:

1. `sourceCommit` — the exact reviewed 40-hex commit.
2. `successorDigest` — the freeze manifest digest the run is authorized under.
3. `assignmentSha256` — `ba4e6b68...`, fixed in the module, not caller-selectable.
4. `acceptanceSuiteSha256` — `950afe1e...`, fixed in the module, not caller-selectable.
5. `anchorDigest` — the expected protected anchor digest.
6. `arms.A` and `arms.B` — two distinct prospective UUID v4 identities; one identity bound to both
   arms is refused as `REQUEST_ARM_REPLAY`.
7. `challenge` — a fresh 32-byte hex challenge, recorded inside the probe output rather than appended
   afterwards.
8. `scope` — fixed to `READ_ONLY_PROTECTED_ANCHOR`; a widened scope is refused as `REQUEST_SCOPE`.
9. `deadlineSeconds` — a positive integer no greater than 300.

## 3. Procedure (to be executed only after explicit operator approval)

### 3.1 Before elevation

1. Reserve two distinct prospective arm UUIDs and one fresh challenge. Do not mint inference
   authorization; the payload is not an authorization and cannot dispatch inference.
2. Build the request with `buildRequest` and validate it with `validateRequest`. A payload that does
   not return `REQUEST_BOUND` is not submitted.
3. Verify the source hashes and the dependency closure of both probe helpers, the canonicaliser and
   the verifier check against the proposed successor-2 scope.
4. Verify there is no reparse point on the destination path, no existing task and no existing probe
   directory, and that no trust path is mapped into the probe directory.
5. Confirm the exact protected destination and the restricted result directory.

### 3.2 The single elevated invocation

1. One explicitly approved elevated invocation, one temporary `LIMITED` `LOCAL SERVICE` task
   (`S-1-5-19`), one read-only probe directory and one restricted result directory.
2. Only bounded read and hash operations, and requested-right opens. Never an actual protected write,
   delete or DACL change.
3. Validate the running identity, the four pins, real reads and traverse, and the exact denial code
   `5` for write, delete, ownership and DACL change, including parent delete-child.
4. Confirm no repository fallback was used. A negative anchor path must fail `MISSING_ANCHOR_SOURCE`.
5. The challenge and the run context are recorded inside the actual probe output, not appended after
   the fact.

### 3.3 On timeout or exception

Stop only the identified task, wait for it, unregister it, and remove only the disposable probe
directory. Independently verify residue zero. Rehash all four protected files and their ACLs, and
preserve the historical attestation.

### 3.4 After the probe

Save the run-bound evidence in a separate approved restricted location, authenticated by the trusted
operator or the protected service rather than by a caller-supplied JSON document or a bare digest.
Both runners and the evidence validator must verify the binding, the freshness and the authenticity
before consumption or launch.

## 4. What one elevation does not authorize

One elevation is for this probe only. It is not financial consent, not live-run permission, not
authorization minting and not production activation. No new signing key, no ACL change, no payment and
no inference authorization follows from it without a separate explicit decision.

## 5. Current status

| Item | Status |
| --- | --- |
| Payload builder and validator | VERIFIED (offline) |
| Offline controls | VERIFIED (8 controls) |
| Elevated probe execution | NOT EXECUTED |
| Run-bound attestation evidence | NOT EXECUTED |
| Historical attestation preserved | VERIFIED (unmodified) |
| Protected trust store | VERIFIED (unmodified, not read this turn) |

If the current frozen script cannot bind both arms, it is not executed. The reviewed successor must
meet the requirement first.
