# OPERATIONAL ACCEPTANCE RECORD — Conductor Beta 0.2B

**Date:** 2026-12-24
**Record:** r46 final acceptance (additive)
**Supersedes:** nothing. `docs/CHECKPOINT-0.2B-r46.md` is preserved unchanged.
**Qualification run:** `cb7adea1-4c03-45b7-96db-81b59f06e025`
**Status:** qualified baseline frozen; final operational acceptance reserved for the operator

---

## 1. Scope of this record

This record is additive. It records the elevated cleanup that checkpoint r46 could
not complete, confirms zero qualification-process residue, and freezes the
qualified Beta 0.2B baseline. Checkpoint r46 remains byte-identical:

```
33d61b165c89092a43d9e1a849493cf0de4b7f0f10884100cd157ca2ff24aba9  docs/CHECKPOINT-0.2B-r46.md  (202 lines)
```

No inference was performed in this step. No test campaign was run. No
implementation file was changed. No production activation occurred. No
qualification attempt was repeated.

## 2. Identity reconfirmation before cleanup

Both targets were reconfirmed immediately before the elevated stop, and both were
the only sandbox processes remaining:

| PID | Name | Parent | Creation | Association |
|---|---|---|---|---|
| 5788 | `vmwp.exe` | 6292 | 2026-12-24 08:32:50 | r46 session |
| 12052 | `vmmemWindowsSandbox` | 8912 | 2026-12-24 08:32:50 | r46 session |

Creation times fall inside the r46 launch window (08:32:48–08:32:50), matching the
`WindowsSandboxRemoteSession.exe` 20844 and `WindowsSandboxServer.exe` 13020 that
were already stopped by exact PID in r46. Both are exclusively associated with the
r46 qualification session.

The cleanup script was verified to target only these two processes:

```
4:foreach ($id in 5788, 12052) {
6:    Stop-Process -Id $id -Force -ErrorAction Stop
```

No other `Stop-Process` call exists in the script.

## 3. Elevated cleanup result

```
r46 cleanup start 2026-12-24T08:38:02.4297247-10:00
stopped 5788
failed 12052 :: Cannot stop process "vmmemWindowsSandbox (12052)" because of the following error: Access is denied
residue_count=0
r46 cleanup end 2026-12-24T08:38:08.8736352-10:00
```

`vmwp.exe` 5788 stopped. `vmmemWindowsSandbox` 12052 refused the stop with Access
denied and then exited on its own once `vmwp` died, which is the behaviour observed
in earlier rounds. The script's own residue check reported 0.

## 4. Independent residue verification

Verified separately from the script's log:

```
residue_count=0
p5788=False
p12052=False
kilo12756=True
node25536=True
node25444=True
```

Zero qualification-process residue. Kilo PID 12756 and OmniRoute node PIDs 25536
and 25444 preserved and alive. No unrelated service or virtual machine was
touched.

## 5. Qualified run summary

| Item | Result |
|---|---|
| Supervisor | `{"ok":true,"code":"CORRELATED","entries":2}`, exit 0 |
| `proof.txt` | 2 bytes, `OK`, no newline |
| SHA-256 | `565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3` |
| Host copy match | True |
| Broker entries | 2 `ALLOW`, `PROVIDER_RESPONSE_CONFIRMED` |
| Provider contact | `providerContacted: true` on both, `transportBoundary: LIVE` |
| Calls used | 2 of 5 |
| Elapsed | 30730 ms and 40144 ms, deadline 120000 ms |
| Tokens | 463 and 430 total |
| Reported cost | $0.00, "no nonzero cost observed" |
| Auth mode | ANONYMOUS |
| Auxiliary purposes | title, summary, subagent, compaction all 403 denied |
| Sixth dispatch | 403 refused |
| Shim after stop | not alive |
| Completion marker | `done` |

## 6. Frozen qualified baseline

Preservation hashes, all unchanged from r45 and r46:

```
57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3  evidence/conductor-route-registry.json
0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a  src/harness/route-eligibility.js
7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5  evidence/kilo-anonymous-pricing.json
923a36f41fed7bb543ef6b12bf61530dd0bc20a47e29a02ca08c15f33bc3c686  evidence/kilo-anonymous-catalog-2026-12-24T123036809Z.json
19d8bfda50612b1a682235e18cded1cb5523dc8af15dc2f946430c744be84eeb  docs/CHECKPOINT-0.2B-r36.md
```

Qualified implementation files, frozen:

```
f0114bdc7245029d99afa5921d489268d12b70af7b6e52bb26e7b20335e5a8d5  sandbox/fixtures/shim-runid.js
6077ed93dba3808adc2aed680f79f3c53fdd52870f0b4ff1b2578c0c2cecbd6b  sandbox/fixtures/http-shim-r25.js
87f36399e28253a06e96803ef86a749f5201aadb4e291938c5b111fb7bc574ee  sandbox/fixtures/transport-fixture-r37.js
ab3f2899bc083a2f7281951f3336a28753c35d0f3292f93cea06f618e17af6ae  scripts/iso/file-broker.js
c5ca52a7bd67dd16a9e7e93638aad37d44fa1e7db1b9d1532d741baee25d93ac  scripts/iso/qualification-e2e-r38.js
e3cb7133ce7a64cd272d9f27a2947a646f6c179f2491da9da45e2daf32c7f247  test/qualification-envelope.test.js
6bc3c3c9f210df1e41a373c54fbee8ec5edd51b07bcc8ce519bd1a67d8c2a38c  test/qualification-transport-fixture.test.js
```

Suite at freeze: 624 tests, 623 pass, 0 fail, 1 skipped. Frozen manifest
`baseline/freeze/r10-successor-immutable.sha256` not regenerated: 9867 OK / 3
pre-existing FAILED (`scripts/iso/file-broker.js`, `test/benchmarks.test.js`,
`test/mechanical-limits.test.js`).

Consumption markers, 4 total: three historical (`0c7f289f…`, `4cfd1b57…`,
`d7638e30…`) plus this run's single consumption
`cb7adea1-4c03-45b7-96db-81b59f06e025.json`.

## 7. Carried disclosures

- **Test reconstruction.** The 21 original cases in
  `test/qualification-envelope.test.js` were reconstructed by name from the
  recorded s68 TAP log after the file was overwritten in r43. They are **not
  byte-identical** to the original: only names and pass/fail outcomes were ever
  recorded, never the assertion bodies. Recovered names alone do not prove
  identical historical assertions. The r44 checkpoint carries the 21-row
  comparison.
- **Mutation testing.** Not performed. The safety gate refused it, correctly,
  because it would have weakened the task-authorization check on a frozen
  safeguard. "The tests would catch this regression" is argued from reading, not
  demonstrated.
- **Billing.** Reported cost is $0.00 on a free route. Deployed provider billing
  behavior remains independently unverified, as the operator acknowledged.
- **Review findings, recorded not fixed.** `selectPayload` branches on
  `messages.length === 4` (fail-closed, but would consume a call on a different
  count; the live run confirmed 4). `isAuthorizedModel` accepts any prefix before
  `/` (not exploitable, since the forwarded payload always takes the canonical
  model).

## 8. Acceptance

The complete workflow — real supervisor, Windows Sandbox, Kilo 7.11.3, HTTP shim,
file exchange, broker, financial controls and live transport — passed end to end
against the real provider with no interception, produced the exact required
artifact, stayed inside every budget, and left zero residue. The qualified Beta
0.2B baseline is frozen at the hashes above.

Final operational acceptance remains reserved for the operator.

---

Intelligence is supplied by the model. Reliability is engineered into Conductor.
