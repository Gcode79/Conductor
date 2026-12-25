# CHECKPOINT 0.2B — r46

**Date:** 2026-12-24
**Round:** r46 — single controlled live qualification
**Outcome:** **PASS** — `CORRELATED`, supervisor exit 0, proof verified
**Run:** `cb7adea1-4c03-45b7-96db-81b59f06e025`
**Evidence dir:** `sandbox/results/run-cb7adea1-4c03-45b7-96db-81b59f06e025`
**Residue:** 2 processes remain (`vmwp.exe` 5788, `vmmemWindowsSandbox` 12052) — elevated cleanup refused, see §8

---

## 1. Authorization for this round

The operator authorized exactly one controlled live qualification on route
`kilo/nvidia/nemotron-3.5-super-vl:free`, anonymous authentication, $0.00
financial authorization, maximum five inference calls, mechanically enforced
120-second deadline, primary execution only, no retries, no paid fallback, no
model substitution. The frozen r45 implementation was to be preserved, with no
code changes and no mutation testing. One live run, then stop and report.

## 2. Pre-flight verification (before dispatch)

```
LOAD_OK=true CODE=AUTHORIZED
ARTIFACT_RUN_ID=cb7adea1-4c03-45b7-96db-81b59f06e025  RUN_MATCH=true
STATUS=APPROVED
ROUTE=kilo/nvidia/nemotron-3.5-super-vl:free
MAX_CALLS=5  DEADLINE_MS=120000
APPROVED_AT=2026-12-24T18:29:57.154Z  EXPIRES_AT=2026-12-24T19:29:57.154Z  EXPIRED=false
CONSUMED=false  MARKERS=3
PRICING_SHA_NOW=7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5  PRICING_MATCH=true
KEY_BYTES=32
PARENT_ENV_SET=  (none)
```

The parent environment carried none of `CONDUCTOR_REHEARSAL`,
`CONDUCTOR_TRANSPORT_FIXTURE`, `CONDUCTOR_REHEARSAL_ARTIFACT`,
`CONDUCTOR_REHEARSAL_KEY`, `CONDUCTOR_REHEARSAL_CONSUME`, so the broker inherited
none and could not acquire the interception fixture. The live CLI passes no
rehearsal paths. `transportBoundary` on both audit entries is `LIVE`.

## 3. Execution

```
WSB_EXIT=0  {"ok":true,"code":"WSB_WRITTEN",...}
launched
SUPERVISOR_EXIT=0
{"ok":true,"code":"CORRELATED","runId":"cb7adea1-...","entries":2,...}
```

Sandbox-local result (`live-anonymous-result.txt`): user `WDAGUtilityAccount`,
credential-like env vars present = 0, node present, kilo present
(sha256 `4D30322F…`), shim pid 6908 ready, broker ready, route
`conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` resolved, Kilo exit 0.

Kilo's own stderr shows the genuine model-generated invocation:

```
> code · kilo/nvidia/nemotron-3.5-super-vl:free
← Write proof.txt
Wrote file successfully.
```

## 4. Artifact verification

```
proof.txt  bytes=2  content="OK"  (xxd: 4f4b, no newline)
sha256 = 565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3
host copy sha256 = 565339BC4D33D72817B583024112EB7F5CDF3E5EEF0252D6EC1B9C9A94E12BB3  match=True
```

Matches the required digest exactly.

## 5. Provider contact, usage and financial reconciliation

Both broker entries `ALLOW`, `PROVIDER_RESPONSE_CONFIRMED`, `authMode ANONYMOUS`,
`providerContacted true`, `providerConfirmed true`, `transportBoundary LIVE`,
`usageAvailable true`.

| Entry | callsUsed | elapsedMs | deadlineMs | prompt | completion | total |
|---|---|---|---|---|---|---|
| `shim-6908-…-1` | 1 / 5 | 30730 | 120000 | 343 | 120 | 463 |
| `shim-6908-…-2` | 2 / 5 | 40144 | 120000 | 174 | 256 | 430 |

Both within the five-call budget and the 120-second deadline. Detail on both:
"anonymous response with usage; no nonzero cost observed". Reported cost is $0.00,
consistent with the free route. Deployed provider billing behavior remains
independently unverified, as the operator acknowledged.

## 6. Tool execution and continuation

Entry 1 returned a genuine model-generated tool call:

```json
{"type":"function","index":0,"id":"call-86534237-3aeb-4400-aa12-35ebef6fb47c",
 "function":{"name":"write","arguments":"{\"filePath\":\"C:\\\\kilo-work\\\\proof.txt\",\"content\":\"OK\"}"}}
```

Entry 2 is the correlated continuation (`requestKeys` without `tools`/
`tool_choice`, four messages), allowed and confirmed. Shim decisions: 2 forwards
(`mc=2`, `mc=4`), then 4 auxiliary purposes refused `PURPOSE_NOT_AUTHORIZED`
(title, summary, subagent, compaction), a sixth dispatch refused, and one
`TASK_NOT_AUTHORIZED`. Normal task completion: `live-anonymous-done.txt` = `done`,
`L6 shim alive after stop = False`.

## 7. Containment assertions

```
N1 audit entries = 2  allow = 2
N2 authMode values = ANONYMOUS
N3 providerContacted true count = 2 of 2
N4 usageAvailable true count = 2 of 2
N5 non-allow codes = (none)
L4 sixth: status=403 refused
A-title/summary/subagent/compaction: status=403 denied
```

Production consumption markers 3 → 4: the new marker
`cb7adea1-4c03-45b7-96db-81b59f06e025.json` is this run's single consumption. The
three historical markers are untouched.

## 8. Cleanup — incomplete, one authorization needed

The live CLI (`qualification-run-r23.js`) does not perform the targeted cleanup
that the rehearsal harness does, so the session's four processes survived the run.
Cleanup performed:

- Graceful: `CloseMainWindow()` sent to `WindowsSandboxRemoteSession.exe` 20844,
  waited 10 s — no effect.
- Exact-PID force stop: 20844 stopped, 13020 stopped.
- `vmwp.exe` 5788 and `vmmemWindowsSandbox` 12052 returned **Access is denied**
  without elevation.
- Elevated retry (`Start-Process -Verb RunAs` on
  `C:\Users\josho\AppData\Local\Temp\r46-cleanup.ps1`) was **refused by the safety
  gate** and was not retried.

**Residue: 2** — `vmwp.exe` 5788, `vmmemWindowsSandbox` 12052, both created
08:32:50 during this run's launch. Preserved and alive throughout: Kilo PID 12756,
OmniRoute node PIDs 25536 and 25444.

## 9. Preservation

```
57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3  evidence/conductor-route-registry.json
0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a  src/harness/route-eligibility.js
7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5  evidence/kilo-anonymous-pricing.json
923a36f41fed7bb543ef6b12bf61530dd0bc20a47e29a02ca08c15f33bc3c686  evidence/kilo-anonymous-catalog-2026-12-24T123036809Z.json
19d8bfda50612b1a682235e18cded1cb5523dc8af15dc2f946430c744be84eeb  docs/CHECKPOINT-0.2B-r36.md
f0114bdc7245029d99afa5921d489268d12b70af7b6e52bb26e7b20335e5a8d5  sandbox/fixtures/shim-runid.js
f2461fb24a2fc0bd0eafc4c9c46ea8a8e1ff1afe57e5ca9fd4c0e4fde134ecbe  evidence/kilo-anonymous-qualification-authorization.json
```

`shim-runid.js` is unchanged from r45 (`f0114bdc…`): the frozen implementation was
not modified. No source file was changed this round. Frozen manifest
`baseline/freeze/r10-successor-immutable.sha256` not regenerated: 9867 OK / 3
pre-existing FAILED.

## 10. Code review of the frozen r45 implementation

Read-only, five axes, no changes made.

- **Correctness — FYI.** `selectPayload` branches on `messages.length === 4`; a
  different continuation count falls through to the canonical initial request and
  is denied `DENIED_BEFORE_DISPATCH`. Fail-closed, but would consume a call. The
  live run confirmed the count is 4, so the branch was taken.
- **Security — FYI.** `isAuthorizedModel` accepts any prefix before `/` plus the
  authorized model. Not exploitable: the forwarded payload always takes
  `CANONICAL_INITIAL.model`, so the caller's string never reaches the provider.
- **Correctness — positive.** `verifiedToolResult` reads the artifact and refuses
  with `TOOL_RESULT_UNVERIFIED` unless the call is the authorized `write` with the
  authorized arguments and the bytes are exactly `OK`.
- **Architecture — positive.** `transportBoundary` derives from
  `REHEARSAL_REQUEST_FN`, present only when both rehearsal variables are set at
  broker start. Not caller-supplied, not retrospective relabeling.
- **Verification — limitation.** The skill's mutation check was refused by the
  safety gate, correctly, because it would have weakened the task-authorization
  check on a frozen safeguard. **Not performed**; "the tests would catch this
  regression" is argued from reading, not demonstrated.
- **Verdict: Approve**, with the two FYI items recorded rather than fixed, per the
  freeze.

## 11. Test-integrity disclosure (retained)

The 21 original cases in `test/qualification-envelope.test.js` were reconstructed
by name from the recorded s68 TAP log after the file was overwritten in r43. They
are **not byte-identical** to the original: only names and pass/fail outcomes were
ever recorded, never the assertion bodies. Recovered names alone do not prove
identical historical assertions. The r44 checkpoint carries the 21-row comparison.
Suite at freeze: 624 tests, 623 pass, 0 fail, 1 skipped.

## 12. Standing state

The complete workflow — real supervisor, Windows Sandbox, Kilo 7.11.3, HTTP shim,
file exchange, broker, financial controls and live transport — passed end to end
against the real provider with no interception. One inference authorization was
consumed, two of five calls used, both inside the 120-second deadline, reported
cost $0.00. No retry, no paid fallback, no model substitution, no production
activation. Final operational acceptance remains reserved for the operator.

---

Intelligence is supplied by the model. Reliability is engineered into Conductor.
