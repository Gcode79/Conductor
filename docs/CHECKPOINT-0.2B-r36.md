# Checkpoint 0.2B-r36 — single live qualification attempt (FAILED, no provider contact)

Date: 2026-12-24. Predecessor: r35, accepted with its 28/28 offline results. Status:
**FAILED** — authorized execution occurred, the acceptance criteria were not
satisfied, and no provider contact happened. The single authorized attempt is
spent and was not retried.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Classification

**FAILED.** Execution was authorized and ran. The run reached the broker, the
broker denied the primary dispatch at the transport gate, no provider request was
made, `proof.txt` was never created, and the supervisor exited 9 with
`PROOF_ABSENT`.

This is not BLOCKED: every prerequisite was established before dispatch. It is not
PASS: no artifact exists.

---

## 2. Authorization

| Field | Value |
| --- | --- |
| runId | `d7638e30-0364-4836-a29b-999d823a3cb0` |
| approvedAt (actual operator approval) | `2026-12-24T13:55:03.442Z` |
| expiresAt | `2026-12-24T14:55:03.442Z` |
| routeId | `kilo/nvidia/nemotron-3.5-super-vl:free` |
| providerModelId | `nvidia/nemotron-3.5-super-vl:free` |
| endpoint | `https://ai-gateway.kilo.ai/api/v1` |
| maxCalls | 5 |
| deadlineMs | 120000 |
| authorizedExpenditure | `0.00` |

Pre-dispatch: `FINANCIAL_CONTROL_ESTABLISHED` (evidence age 3,783,601 ms against
`maxAgeMs` 86,400,000), `AUTHORIZED`, `consumed:false`. Consumption marker
`d7638e30-….json` now exists, so the authorization is spent.

---

## 3. Execution

| Step | Result |
| --- | --- |
| `.wsb` generation | `WSB_WRITTEN`, exit 0 |
| Sandbox launch | 2 `WindowsSandbox` processes |
| In-VM identity | `51A3828B-5F25-4\WDAGUtilityAccount` |
| Credential-like env vars in VM | 0 |
| Kilo binary SHA-256 | `4D30322FCF2146376233578208DCCFB4ECFECCDF986D4AAA5526CAFA9C07E906` |
| Shim | pid 6500, ready |
| `sandbox-ready.txt` / `broker-ready.txt` | both written |
| Model resolution | `conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` |
| Supervisor | exit **9**, `PROOF_ABSENT`, cleanup `BROKER_SURVIVED` |

---

## 4. Root cause

Broker audit, six entries, zero allowed:

```
DENIED_BEFORE_DISPATCH   primary, callConsumed=true, callsUsed=1, providerContacted=false
PURPOSE_NOT_AUTHORIZED   title
PURPOSE_NOT_AUTHORIZED   summary
PURPOSE_NOT_AUTHORIZED   subagent
PURPOSE_NOT_AUTHORIZED   compaction
DENIED_BEFORE_DISPATCH   primary, callConsumed=true, callsUsed=2, providerContacted=false
```

Kilo surfaced `Error: Forbidden: {"code":"DENIED_BEFORE_DISPATCH","detail":"anonymous qualification withheld"}`.

The denial is `PAYLOAD`, produced by the exact-payload check in
`anonymous-qualification.preflight()`:

```js
if (!isDeepStrictEqual(req, initialRequest())) return deny('PAYLOAD');
```

`sandbox/fixtures/shim-runid.js:34` forwards the body with the trusted run id
added:

```js
const forwarded = Object.assign({}, body, { id, runId: trustedRunId });
```

So the broker receives `{ ...initialRequest(), id, runId }`, which is not deep-equal
to `initialRequest()`, and the gate denies. Reproduced directly:

```
BASE=FINANCIAL_CONTROL_ESTABLISHED
WITH_RUNID=PAYLOAD
```

**This is an integration defect between two correct changes.** The shim's run-id
propagation was added in r25 to fix D2 (`RUN_ID_MISMATCH`); the exact-payload check
predates it and was written when the body carried no run id. Neither is wrong in
isolation; together they make every live dispatch impossible.

The offline rehearsal did not catch it because it calls `preflight()` with
`initialRequest()` directly and never exercises the shim's forwarding transform.
That is a gap in the rehearsal, recorded here rather than excused.

---

## 5. Acceptance criteria

| # | Criterion | Result |
| --- | --- | --- |
| 1 | Genuine Kilo-generated inference requests | **not achieved** — denied before dispatch |
| 2 | Genuine structured tool invocation | **not achieved** |
| 3 | Controlled file creation | **not achieved** |
| 4 | Tool-result correlation | **not achieved** |
| 5 | Normal completion without budget exhaustion | **not achieved** — 2 of 5 calls consumed, then denied |
| 6 | Independent host-side artifact verification | **not performed** — no artifact |
| 7 | SHA-256 `565339bc…` | **not matched** — no artifact |
| 8 | Authorization, dispatch, usage, financial reconciliation | **partial** — see §6 |
| 9 | Verified cleanup and preservation | **partial** — see §7 |

---

## 6. Usage and financial reconciliation

| Field | Value |
| --- | --- |
| Provider contact | **none** (`providerContacted: false` on both primary entries) |
| Provider confirmation | none |
| Usage available | **false** (`usageAvailable: false`, `usage: null`) |
| Prompt / completion / total tokens | **not reported** — no response existed |
| Reported cost | **no cost field** — no response existed |
| Calls consumed | 2 of 5 |
| Elapsed at denial | 28,000 ms and 56,075 ms against a 120,000 ms deadline |
| Expenditure | **$0.00** — nothing was dispatched, so nothing could be billed |

An absent cost field is **not** reported as observed zero cost. The $0.00 figure
here rests on the absence of any dispatch, not on a provider-reported zero.

---

## 7. Cleanup and preservation

| Check | Result |
| --- | --- |
| Broker | exited; `broker=0` |
| `BROKER_SURVIVED` | reported at cleanup time, process gone afterwards; recorded, not hidden |
| Shim | `shim alive after stop = False` |
| Sandbox processes | still running (`sandbox=2`, `vmwp=1`); not terminated, no by-name kill attempted |
| Kilo | 1 process, untouched |
| OmniRoute | 2 processes, untouched |
| Consumption markers | 3, all preserved, none removed |
| `npm test` | 564 tests, 563 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED, same pre-existing set, not regenerated |
| Production registry | `57a90d34…` unchanged |
| `route-eligibility.js` | `0bcbc9ad…` unchanged |
| Trust store | unmodified |

Auxiliary purposes were denied as designed (title, summary, subagent, compaction,
all 403) and the sixth dispatch was refused (403). Those safeguards worked.

---

## 8. Required correction, not applied

One minimal change would unblock a future attempt: compare the payload with the
transport-added identity fields excluded, for example by stripping `id` and `runId`
before the deep-equal check, since run id is authorization identity propagated from
trusted configuration and is not part of the model request. The rehearsal must also
be extended to pass the body through the shim's forwarding transform so this class
of defect is caught offline.

Neither change is applied here. The directive authorizes no further development and
no repeated live attempt, and the single attempt is spent.

---

## 9. Not authorized by this revision

Retry; authorization reuse; removal of the `d7638e30-….json` marker; the payload
comparison fix; production activation; safeguard modification; further development.
