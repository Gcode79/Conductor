# Checkpoint 0.2B-r33 — final correction and conditional live qualification (failed, no dispatch)

Date: 2026-12-24. Predecessor: r32, accepted. Status: **the authorized attempt was
consumed and failed at a third structural blocker without any provider contact.**
Stopped without retry. No safeguard weakened.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Outcome in one line

Preflight passed all nine checks, the trust store verified, the authorization
validated, the sandbox ran and the broker executed — but dispatch was withheld by
`src/harness/anonymous-qualification.js` `preflight()`, which is a permanent
fail-closed gate ending in `QUOTA_FALLBACK_AND_OPERATOR_APPROVAL_UNVERIFIED`. No
provider request was made, `proof.txt` was never created, and the authorization is
consumed.

---

## 2. Step 1 — mandatory preflight

`skipPreflight` now defaults to `false`. A bypass is permitted only when the caller
also declares `mockTransport: true`; any other bypass returns
`PREFLIGHT_BYPASS_REFUSED` before consumption.

| Check | Result |
| --- | --- |
| `runQualification({ skipPreflight: true })` | `PREFLIGHT_BYPASS_REFUSED`, 0 markers |
| `mockTransport` in `[undefined, false, 'true', 1, null]` | refused for every value |
| Live caller omitting the flag | preflight runs unasked |
| CLI `qualification-run-r23.js` | asserts `skipPreflight: false`, no `mockTransport: true` |

Ten mock-path call sites across `qualification-run.test.js` and
`qualification-integration.test.js` now declare `skipPreflight: true,
mockTransport: true`, which is the isolated path that cannot reach a provider.

---

## 3. Step 2 — trust store verified

Elevated, read-only, no ownership, ACL, file, directory or task change:

| File | Pin | Result |
| --- | --- | --- |
| `verifier-registry.anchor.json` | `4e587d78…` | PASS |
| `r10-evidence-chain.head` | `2fba73b6…` | PASS |
| `r10-evidence-chain.json` | `eb393538…` | PASS |
| `r10-successor-immutable.sha256` | `be6ae3f3…` | PASS |

`RESULT=ALL_PINS_MATCH`, verified `2026-12-24T13:12:40.800Z`, elevated `True`.
Ownership re-read: `C:\ProgramData\Conductor` and `…\anchor` both
`BUILTIN\Administrators`, `protected=True`.

---

## 4. Step 3 — authorization validated

| Field | Value |
| --- | --- |
| runId | `4cfd1b57-f814-430c-84a2-65a3d6606cb8` |
| approvedAt | `2026-12-24T13:12:53.552Z` (actual approval time) |
| expiresAt | `2026-12-24T14:12:53.552Z` |
| window | exactly `3600000` ms |
| marker before activation | absent |
| markers total | 1 (r31 only) |
| validation | `{"ok":true,"code":"AUTHORIZED","consumed":false}` |
| pricing | fresh, `retrievedAt 2026-12-24T12:30:36.809Z`, limits unchanged |

The r31 record and marker were preserved untouched throughout.

---

## 5. Step 4 — preflight and execution

Preflight: all nine checks pass, `PREFLIGHT_OK`, `EXEMPTION_GRANTED`, 0 markers
written.

| Step | Result |
| --- | --- |
| `.wsb` generated | `WSB_WRITTEN` |
| Sandbox launch | 2 processes |
| `sandbox-ready.txt` | present |
| `broker-ready.txt` | present |
| `live-anonymous-done.txt` | present |
| Supervisor | exit **9**, `PROOF_ABSENT`, cleanup `BROKER_SURVIVED` |

Broker audit, six entries:

```
1 FAIL DENIED_BEFORE_DISPATCH  primary  callsUsed=1  providerContacted=false
2 DENY PURPOSE_NOT_AUTHORIZED  title
3 DENY PURPOSE_NOT_AUTHORIZED  summary
4 DENY PURPOSE_NOT_AUTHORIZED  subagent
5 DENY PURPOSE_NOT_AUTHORIZED  compaction
6 FAIL DENIED_BEFORE_DISPATCH  primary  callsUsed=2  providerContacted=false
```

`providerContacted: true` appears **zero** times. Two of five calls were consumed by
the withheld primary attempts; the four auxiliary purposes were denied without
consuming budget.

---

## 6. Root cause

`src/harness/kilo-provider-transport.js:504-507`:

```js
if (anonymous && (typeof requestFn !== 'function' || process.permission?.has('net') !== false)) {
  const gate = require('./anonymous-qualification').preflight(req);
  return finish({ outcome: OUTCOME.DENIED, code: gate.code, detail: 'anonymous qualification withheld', providerContacted: false });
}
```

`anonymous-qualification.preflight()` reads the **production** registry, requires
production eligibility, pins the superseded catalog `20261224T100952Z`, and
unconditionally ends with:

```js
return deny('QUOTA_FALLBACK_AND_OPERATOR_APPROVAL_UNVERIFIED');
```

It has no success path. It is a deliberate permanent withhold, and it is a
financial safeguard: it refuses dispatch precisely because quota health and
paid-fallback state are unverified. Opening it would mean dispatching on unknown
financial conditions, which the instruction forbids and which r30 §3 already
recorded as `eligible: false`, `scope: INPUT_OUTPUT_ONLY`.

**This was not corrected, by design.** The instruction authorizes one live attempt
and forbids weakening existing safeguards. This gate is the safeguard. Correcting
it is a separate decision with its own authorization, not a defect fix.

---

## 7. What was and was not verified

| Claim | Status |
| --- | --- |
| Mandatory preflight, bypass refused | verified, 4 negative tests |
| Trust store pins | verified elevated, all four match |
| Authorization timestamps and window | verified, exact 3600000 ms |
| Single-use consumption | verified, marker written once |
| Sandbox boot and readiness handshake | verified |
| Broker budget accounting | verified, 2 of 5 consumed |
| Auxiliary purpose denial | verified, 4 denials |
| Provider contact | **none** |
| Genuine tool invocation | **not achieved** |
| `proof.txt` | **absent** |
| Artifact verification | **not performed**, no artifact |
| Usage and cost | **none observed**; no dispatch, so no usage field exists |
| Documented nonbilling | unchanged policy statement; nothing was sent, so nothing was billed |

No absent cost field is reported as observed zero cost.

---

## 8. Tests and preservation

| Check | Result |
| --- | --- |
| `npm test` | 564 tests, 563 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| New r33 tests | 4, all pass |
| Prior baseline | 546 preserved, 18 added across r32 and r33 |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED, same pre-existing set, not regenerated |
| Production route registry | `57a90d34…` unchanged |
| `route-eligibility.js` | `0bcbc9ad…` unchanged |
| Trust store | verified, unmodified |
| Kilo / OmniRoute | `kilo=1`, `omniroute=2`, untouched |
| Scheduled tasks | none |

Cleanup: r33 session terminated by identity — `CloseMainWindow()` on 16124 returned
`True`, did not exit in 15 s, `Stop-Process -Force` on that PID only; child 5132
terminated by PID. Final `sandbox_total=0`.

---

## 9. Required operator decision

Three attempts have now been consumed, each by a distinct structural blocker in
sequence: `ROUTE_NOT_REGISTERED` (r31), then this withhold gate (r33). A fourth
attempt needs, in order:

1. An explicit decision on `anonymous-qualification.preflight()`: authorize a
   qualification-scoped success path bound to the qualification registry and the
   fresh pricing evidence, or leave the withhold in place and accept that live
   dispatch is impossible. This is a financial safeguard decision, not a bug fix.
2. A fresh authorization with a new run id; `4cfd1b57-…` is consumed and its marker
   must not be removed.
3. Explicit permission for one further attempt.

---

## 10. Not authorized by this revision

Retry; authorization reuse; weakening `anonymous-qualification.preflight()`;
production activation; registry modification; configuration changes; further
development.
