# Checkpoint 0.2B-r25 — final integration corrections

Date: 2026-12-24. Predecessor: r24, accepted as the offline preparation
milestone. Status: integration corrections complete and verified offline, stopped
at the final operator approval boundary. No elevation, no production ACL
application, no key provisioning, no catalog refresh, no route activation, no live
inference, no production release, no frozen-manifest regeneration.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Verification

| Check | Command | Result |
| --- | --- | --- |
| Full suite | `npm test` | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Integration tests, unconfined | `node --test test/qualification-integration.test.js` | 11 tests, 11 pass, 0 fail, 0 skipped |
| Store fixture (new) | `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/iso/anchor-store-fixture-r25.ps1` | 26 checks, 26 pass, 0 fail, exit 0 |
| Protection fixture (r24) | `... anchor-protection-fixture-r24.ps1` | 17 checks, 17 pass, exit 0 |
| ACL fixture (r23) | `... anchor-acl-fixture-r23.ps1` | 16 checks, 16 pass, exit 0 |
| Frozen manifest | `sha256sum -c baseline/freeze/r10-successor-immutable.sha256` | exit 1, 9867 OK, 3 FAILED (pre-existing set, unchanged) |

The 535-test baseline is preserved: all 535 still pass. The suite grew to 546 by
11 new integration tests. The one skipped test is the shim's HTTP end-to-end case,
skipped only because the suite runs under `--permission` without `--allow-net`;
it passes unconfined (11/11 above), so the HTTP path is exercised, just not inside
the contained run.

Manifest deviations, identical to r22, r23 and r24 and not regenerated:

```
scripts/iso/file-broker.js
test/benchmarks.test.js
test/mechanical-limits.test.js
```

`file-broker.js` was already deviating, so this revision adds no new deviation.
`sandbox/fixtures/http-shim.js`, `sandbox/fixtures/live-entry.ps1` and
`sandbox/conductor-live-qualification.wsb` are frozen artifacts and were **not
modified**; their hashes are unchanged in §8.

---

## 2. D1 — results mapping corrected

`scripts/iso/qualification-wsb.js` (`dfe90e1e...`) generates a disposable,
run-specific configuration at
`sandbox/generated/conductor-live-qualification-<runId>.wsb` whose results mapping
is the exact authorized directory `sandbox\results\run-<runId>`.

- `<Networking>Disable</Networking>` is preserved, as are clipboard, printer,
  audio, video and protected-client settings.
- The reviewed configuration at `sandbox/conductor-live-qualification.wsb` is
  preserved unchanged (`3a2305fa...`) and is never written by the generator; a
  write that would resolve to that path is refused.
- The logon command runs `live-entry-anonymous.ps1`, not the mock entry.
- A non-UUID run id is refused (`RUN_ID_INVALID`), so the directory name cannot be
  caller-shaped.

Demonstrated: the rendered XML contains the run directory, does not contain the
shared `live-1` mapping, and keeps networking disabled.

---

## 3. D2 — run correlation corrected

`sandbox/fixtures/http-shim-r25.js` (`1085aaa9...`) takes the run id from trusted
run-specific configuration — `run-id.txt`, written by the supervisor into the
run's results directory before the broker starts — and stamps it on every
forwarded request. The decision table lives in
`sandbox/fixtures/shim-runid.js` (`77c49b46...`) so it is testable without a
socket:

| Caller body | Result |
| --- | --- |
| `runId` absent | forwarded with the trusted run id stamped |
| `runId` equals the trusted id | forwarded with the trusted id (caller value replaced) |
| `runId` differs | refused locally, 403 `RUN_ID_MISMATCH`, never queued |
| trusted id unavailable or not a v4 UUID | shim refuses to start, exit 1 |

The caller body is never the source of authorization identity, and every other
caller field is still forwarded untouched so the broker can refuse
caller-supplied authorization claims itself. Broker-side `RUN_ID_MISMATCH`
rejection is unchanged.

Demonstrated end to end, unconfined: a mismatched claim returns 403 and queues
nothing; a normal request reaches the queue carrying the trusted run id; the
allowed reply returns 200 with `conductor.runId` equal to the authorized id.

---

## 4. D3 — a third defect found and corrected

Not in the r24 report, and it would have blocked any run:

**The supervisor consumed the authorization, then the broker consumed it again and
exited 7 on replay.** `runQualification` called `authorizeOnce()` (which creates
the single-use marker) and then spawned the broker, whose startup block also
called `authorizeOnce()`; the second call found the marker and refused with
`AUTHORIZATION_REPLAY`. No run could ever have started.

Correction: a single-use handoff. The supervisor still consumes the operator
authorization exactly once, then writes `broker/handoff.json` with `O_EXCL`
carrying `{runId, token}` and passes the token in `CONDUCTOR_HANDOFF_TOKEN`. The
broker consumes the handoff by unlinking it, so single use is still enforced by
the process that dispatches:

| Broker condition | Result |
| --- | --- |
| handoff absent | exit 7 `HANDOFF_ABSENT` |
| token mismatch | exit 7 `HANDOFF_TOKEN` |
| handoff run id differs from the authorized run id | exit 7 `RUN_ID_MISMATCH` |
| environment run id differs | exit 7 `RUN_ID_MISMATCH` |
| artifact invalid or expired | exit 7 with the authorization code |
| unlink fails because it is already gone | exit 7 `HANDOFF_CONSUMED` |
| otherwise | consumed, run id fixed for the process lifetime |

A second broker start finds no handoff and exits 7. A pre-existing handoff is
refused, never overwritten (`HANDOFF_EXISTS`).

---

## 5. Startup timing resolved

The 120-second deadline is measured from the broker's own spawn and is neither
extended nor weakened; the five-call limit and authorization expiration are
unchanged.

Order now:

1. supervisor consumes the authorization and gets the run id;
2. supervisor prepares the results directory and writes `run-id.txt`;
3. supervisor waits for `sandbox-ready.txt`, written by the in-VM entry after the
   shim is listening — this wait is **outside** the broker's window;
4. supervisor re-validates the artifact with the clock advanced by the time
   actually spent waiting, so an authorization that expires during boot is refused
   before anything is dispatched;
5. supervisor writes the handoff and spawns the broker;
6. supervisor writes `broker-ready.txt`; the entry proceeds to the Kilo run;
7. supervisor waits for the completion marker inside the 120-second window.

Demonstrated: no readiness means `SANDBOX_NOT_READY` and the broker is never
spawned; readiness means the run proceeds; an authorization expiring during the
wait yields `AUTHORIZATION_EXPIRED` with no spawn.

Residual risk, unchanged and stated: a cold sandbox boot still consumes wall-clock
time before the window opens, and the Kilo run must complete inside 120 seconds
once it does.

---

## 6. Option B deployment prepared

`scripts/iso/provision-anchor-store.ps1` (`b3a9c6f6...`) is the executable
production script r24 said did not exist. It is **not executed against the
production target**.

Safety properties, each exercised on disposable fixtures:

- **dry run by default** — without `-Apply` it prints the plan, mutates nothing,
  and reports `mutated=false`;
- **production guard** — `C:\ProgramData\Conductor\anchor` requires both
  `-AuthorizeProduction` and an elevated shell, otherwise exit 2
  (`PRODUCTION_NOT_AUTHORIZED` / `PRODUCTION_REQUIRES_ELEVATION`);
- **descriptor at creation** — `Directory.CreateDirectory(path, DirectorySecurity)`,
  so there is no writable interval; inheritance removed, SYSTEM and owner full
  control, LOCAL SERVICE `0x001000A0` on the anchor only;
- **durable journal** — created before the first object, rewritten atomically
  after each one with `File.Replace(tmp, journal, journal.bak)` once it exists and
  `File.Move` when it does not; the journal must live outside the tree it rolls
  back (`JOURNAL_INSIDE_TARGET` otherwise);
- **file identity** — volume serial plus 128-bit file id recorded per object and
  re-verified before deletion; `IDENTITY_MISMATCH` and `IDENTITY_UNESTABLISHED`
  both refuse;
- **non-recursive rollback** — a non-empty directory is refused (`NOT_EMPTY`), a
  changed file is refused (`CONTENT_CHANGED`), and a second rollback is a no-op;
- **SDDL reconciliation** — the applied descriptor is compared against the one
  recorded at creation, failing on owner, inheritance, deny-ACE or ACE-set
  difference rather than reporting success;
- **collision-safe task registration** — an existing task is updated with
  `-Force`, never duplicated; a denial is reported as a step and is not fatal.

Fixture results (`anchor-store-fixture-r25.ps1`, `3a17ed17...`): 26/26, exit 0.
`C:\ProgramData\Conductor` was verified absent before and after the production
refusal.

Two limits stated plainly:

1. **Task registration was not demonstrated.** `Register-ScheduledTask` requires
   elevation and returned access denied, so the fixture asserts that the denial is
   reported as a step, that the run still exits 0, and that no duplicate task is
   created. Actual task creation remains unverified.
2. **The production path itself was not exercised.** Only disposable roots were
   provisioned. The production run is the operator's, after approval.

---

## 7. Trust boundary recorded

Two different protections, and they must not be conflated:

**Sandbox workload isolation — holds.** The in-VM workload runs as
`WDAGUtilityAccount` (`S-1-5-21-1217730253-1453791920-2689643377-504`).
`evidence\` is not a mapped folder in either sandbox configuration, so the
workload cannot reach the key, the approval artifact or the consumption markers by
path at all. If it could, the descriptor grants it `0x00000000` on every object
(r24 P2.1–P2.5), including no `FILE_DELETE_CHILD` on the containing directory.

**Host-side operator and agent identity sharing — does not hold, and is not
claimed.** The authorization identity, the broker identity and the host agent are
one account, `ASUSTUFLAPTOP\josho` (`...-1001`). Any process of that account can
read, replace or delete the key, the artifact and the markers, and no ACE this
procedure writes changes that. The broker must read the key to verify the MAC, so
the key is readable by that identity by construction. Single use is enforced
against duplication and concurrency (`O_EXCL` marker, unlinked handoff), not
against an actor that deletes the marker and replays the artifact.

Therefore: **the key is protected from the sandboxed workload, not from the host
agent.** Independent host-agent authorization protection would require a distinct
low-privilege identity for the broker and the workload on the host. That is a host
identity change, is not authorized, and is not proposed here.

---

## 8. Preservation

| Artifact | SHA-256 |
| --- | --- |
| `baseline/accountability/verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `baseline/freeze/r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` |
| `src/harness/route-eligibility.js` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `src/harness/qualification-authorization.js` | `23f80c1c2726ef55312608cdc20533496f135eae4aa811f3c6e461e35e4c014d` |
| `src/harness/qualification-exception.js` | `976b29b7f5a484f563fdc810346f62c8a72d525f3eca543fd3db3894bcbf940c` |
| `sandbox/fixtures/http-shim.js` (frozen, unmodified) | `b8bceda3f4abcd67dfc951ebac262c651fefa39b0739acc6a62c5b936fd78db5` |
| `sandbox/fixtures/live-entry.ps1` (frozen, unmodified) | `916a68a1f53f3236ce833a954778b7bdd41f4da54589d989d034668a09a18980` |
| `sandbox/conductor-live-qualification.wsb` (unmodified) | `3a2305fafe7a287b9c0d0036e56ba9486c40941d3243cc35fa8128610e35cd1c` |
| `scripts/iso/anchor-acl-fixture-r23.ps1` | `d5a6a10803d0619d3ff34f0671ebe528c5655e945927428eea526d0251dd3e21` |
| `scripts/iso/anchor-protection-fixture-r24.ps1` | `95c68b7f20ec1ff83bd91c6940f64cee1900e18ea92301d64a0802cb9780ee59` |
| `scripts/iso/harden-anchor-acl.ps1` (not executed) | `1ea2d65ecc2887229f7a7142d56212d10ef223e673c8dd121072c84ae4d26a6a` |

Changed in this revision:

| File | SHA-256 |
| --- | --- |
| `scripts/iso/qualification-run.js` | `eeb4ccf7237ea2f97974e8a2a09d6a2af1e228d506599343ee36cc024cbe53b3` |
| `scripts/iso/file-broker.js` | `2fa016b5ba5eb1c2ec08bb62c349b7c31090d1de1fd7b5b7813a93c6e8839711` |
| `scripts/iso/qualification-run-r23.js` | `f8e046a9e449a59c20cc2f6fb5fd101bf1c36208393d187df472ea3b25d32a19` |
| `sandbox/fixtures/live-entry-anonymous.ps1` | `3acf74630e453681f3745922fcc9d993cf3836eba2dbb8d203a34656dff25efa` |

New in this revision:

| File | SHA-256 |
| --- | --- |
| `scripts/iso/qualification-wsb.js` | `dfe90e1e986860abf54b9da0f35192243e8f9df3823c40b16f1138ae0740ab1e` |
| `scripts/iso/provision-anchor-store.ps1` | `b3a9c6f671e66d51f3616a86be65edff6d9a879c765408727762aa6129576f75` |
| `scripts/iso/anchor-store-fixture-r25.ps1` | `3a17ed179e4a935d05e3f1a08797a18b76a79e2f60119cfae8f5313822c5dd8a` |
| `sandbox/fixtures/http-shim-r25.js` | `1085aaa99de258a7b8e47c4ae30014b8f837270c5d27503e3841e017fbe76b0a` |
| `sandbox/fixtures/shim-runid.js` | `77c49b46174a8ed787637213184ae47a3a5e7cd8854f4453802558bbcefcb5c1` |
| `test/qualification-integration.test.js` | `99cd84a8d9f73637fad90a205df0b97c4b62184ee2e4377dcd4812cec2a2539d` |
| `docs/CHECKPOINT-0.2B-r25.md` | this document |

Absent, as required: `evidence/kilo-anonymous-pricing.json`,
`evidence/kilo-anonymous-qualification-authorization.json`,
`evidence/qualification-authorization.key`,
`evidence/qualification-consumption/`, `C:\ProgramData\Conductor`,
`sandbox/generated/`.

---

## 9. Operator decisions required

1. Approve or reject the exact-route temporary exception, and authorize or refuse
   provisioning of the HMAC key at `evidence/qualification-authorization.key`.
   **Withheld pending the operator's explicit trust-model decision**, as
   instructed, and §7 is the input to that decision.
2. Approve the elevated Option B application separately, running
   `scripts/iso/provision-anchor-store.ps1 -Apply -AuthorizeProduction` from an
   elevated shell.
3. Authorize the catalog refresh that produces fresh pricing evidence, then
   provision the pricing file and the signed artifact.
4. Record data-use consent (NVIDIA trial terms; `mayTrainOnYourPrompts: true`).
5. Authorize exactly one live run, with the phrase "yes, run that command".

Until 1, 3 and 5 are settled the qualification path is complete but unexecutable,
and that is the intended state.

---

## 10. Not authorized by this revision

Elevation; ACL application to `C:\ProgramData\Conductor`; key provisioning;
catalog refresh; route activation; live or paid inference; production release;
registry activation; frozen-manifest regeneration; the 27-trial benchmark; any
further feature development.
