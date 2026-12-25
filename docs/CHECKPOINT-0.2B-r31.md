# Checkpoint 0.2B-r31 — controlled live qualification attempt (failed, no dispatch)

Date: 2026-12-24. Predecessor: r30, accepted. Status: **the single authorized
qualification attempt was consumed and failed without any inference dispatch.**
Stopped for independent review. No retry performed, no authorization reused.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Outcome in one line

The run reached the broker, the broker denied the primary dispatch with
`ROUTE_NOT_REGISTERED`, no provider request was made, `proof.txt` was never
created, and the supervisor exited 9 with `PROOF_ABSENT`. The authorization is
now consumed and cannot be reused.

---

## 2. Authorization activation

| Field | Value |
| --- | --- |
| Operator approval time (recorded) | `2026-12-24T12:37:14.072Z` |
| Expires | `2026-12-24T13:37:14.072Z` |
| runId | `0c7f289f-6e42-4bb3-a5fc-b94050a104c8` |
| routeId | `kilo/nvidia/nemotron-3.5-super-vl:free` |
| providerModelId | `nvidia/nemotron-3.5-super-vl:free` |
| endpoint | `https://ai-gateway.kilo.ai/api/v1` |
| maxCalls | 5 |
| deadlineMs | 120000 |
| pricingArtifactSha256 | `7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5` |
| mac | `89e4da321c88712cb726d987f05e602b184378c876ffeb62b1cc77b0d1a47409` |

Pre-activation checks: `loadAuthorization` returned
`{"ok":true,"code":"AUTHORIZED","consumed":false}`; pricing evidence fresh
(retrieved `12:30:36.809Z`, age ~6 min against `maxAgeMs` 24 h); consumption
directory held 0 markers. The staged payload was regenerated with the actual
operator approval time rather than the earlier generation time, so `approvedAt`
is not manufactured. Same run id was retained for audit continuity.

---

## 3. Execution sequence

| Step | Result |
| --- | --- |
| `qualification-wsb.js --run-id …` | `WSB_WRITTEN`, exit 0, `sandbox/generated/conductor-live-qualification-0c7f289f-….wsb` |
| Sandbox launch | 2 `WindowsSandbox` processes |
| `sandbox-ready.txt` | written by the in-VM entry |
| `broker-ready.txt` | written by the supervisor after spawning the broker |
| Supervisor | exit **9**, `PROOF_ABSENT` |
| Cleanup field | `BROKER_SURVIVED` |

The readiness handshake worked as designed: the sandbox signalled readiness
before the broker's 120-second window opened, so the deadline covered inference
rather than boot. That mechanism is verified.

---

## 4. Root cause

Broker audit, all six entries denied, none allowed:

```
ROUTE_NOT_REGISTERED            qualification exception denied: ROUTE_NOT_REGISTERED
PURPOSE_NOT_AUTHORIZED          purpose not in allowlist: title
PURPOSE_NOT_AUTHORIZED          purpose not in allowlist: summary
PURPOSE_NOT_AUTHORIZED          purpose not in allowlist: subagent
PURPOSE_NOT_AUTHORIZED          purpose disabled in qualification config: compaction
ROUTE_NOT_REGISTERED            qualification exception denied: ROUTE_NOT_REGISTERED
```

`src/harness/qualification-exception.js:64-65`:

```js
const record = registry.find(r => r && r.model === ROUTE_ID);
if (!record) return deny('ROUTE_NOT_REGISTERED');
```

The exception requires a registry record for `kilo/nvidia/nemotron-3.5-super-vl:free`
carrying `providerSidePreventiveControl`, `providerModelId`, `baseURL` and
`boundedAnonymous: true`. No such record exists, so the gate denied before any
provider contact. Kilo surfaced it as
`Error: Forbidden: {"code":"ROUTE_NOT_REGISTERED"}`.

This is blocker **B2** carried forward from r23 and never cleared: the exception
design was accepted, but the route was never registered. Registering it requires
modifying the production route registry, which this instruction explicitly
prohibits. **The qualification therefore cannot succeed under the current
authorization envelope.** That is a structural conflict between the accepted
exception design and the no-registry-change constraint, not a defect introduced
by this run.

The four auxiliary-purpose denials and the sixth-call refusal behaved correctly.

---

## 5. What was and was not verified

| Claim | Status |
| --- | --- |
| Sandbox boot and readiness handshake | verified |
| Shim run-id propagation from trusted config | verified (requests carried the authorized run id) |
| Broker single-use authorization consumption | verified (1 marker, `0c7f289f-….json`) |
| Broker denial of auxiliary purposes | verified (4 denials) |
| Broker denial of sixth dispatch | verified |
| Provider contact | **none occurred** |
| Genuine model-generated tool invocation | **not achieved** |
| `proof.txt` creation | **not achieved** (absent) |
| Host-side two-byte artifact verification | **not performed** — no artifact existed |
| Observed usage / observed cost | **none** — no dispatch, so no usage and no cost field |
| Documented nonbilling | unchanged policy statement only; nothing was billed because nothing was sent |
| Financial uncertainty | no charge possible from this run; the $0.00 authorization was not exercised |

`sha256("OK")` = `565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3`
and `sha256("OK\n")` = `a12b7cb4…`, so the no-trailing-newline requirement remains
testable once a run can dispatch.

---

## 6. Cleanup and preservation

| Check | Result |
| --- | --- |
| Broker process | exited on its own; `broker=0` at final check |
| `BROKER_SURVIVED` | reported at cleanup time, process gone afterwards; recorded, not hidden |
| Sandbox processes | still running (`sandbox=2`, `vmwp=1`); a by-name kill was declined by the execution gate and was not retried |
| Kilo | 1 process, untouched |
| OmniRoute | 2 processes, untouched |
| Consumption markers | 1 (`0c7f289f-6e42-4bb3-a5fc-b94050a104c8.json`) |
| `npm test` | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED (pre-existing, unchanged) |
| Production registry | unmodified |
| `route-eligibility.js` | `0bcbc9ad…`, unmodified |
| Trust store | not written by this run |

---

## 7. Required operator decision

The single attempt is spent. A further attempt needs, in order:

1. A decision on the registry conflict: either authorize a bounded,
   qualification-scoped registry record for the route, or amend the exception to
   accept an out-of-registry binding. Neither is authorized now.
2. A fresh authorization artifact with a new run id, since
   `0c7f289f-6e42-4bb3-a5fc-b94050a104c8` is consumed and its marker must not be
   removed to force reuse.
3. Explicit permission for one further live attempt.

---

## 8. Not authorized by this revision

Retry; authorization reuse; registry modification; production activation;
financial safeguard changes; further development; benchmark execution.
