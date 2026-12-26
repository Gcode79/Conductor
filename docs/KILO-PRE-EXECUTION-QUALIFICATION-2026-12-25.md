# Kilo pre-execution qualification — 2026-12-25

Status: **candidate verified; three genuine defects found; live benchmark NOT ready.** No production implementation was modified, no inference dispatched, no authorization minted or consumed, no elevation, no publication, no merge.

## 1. Candidate verification

| Check | Result |
| --- | --- |
| Suite reproduced | 1,150 tests, 1,149 passed, 0 failed, 1 skipped, exit 0 |
| successor-11 digest | `02691e09725c5743b9e7b9199d2aa0eec721a24e7fa6cbf47a6d95958af9d8ac` — matches |
| successor-11 entries | 39 — matches |
| successor-11 mode | `proposed` / `PROPOSED_NOT_ACCEPTED` — correct |
| HEAD | `81ab51ee97b1b8f65d4eaf0684ab56d19655183b` |
| Staged | 10 files, 0 raw artifacts |
| Consumption markers | 4 |

The reported figures reproduce exactly. No regression found in any previously resolved finding.

## 2. Engineering evidence integrity — DEFECT CONFIRMED

**F-01 (High): observation provenance is a caller-controlled string.**

A caller supplying `provenance: { design: 'tool', backend: 'tool', functional: 'tool', browser: 'browser' }` on a manifest describing an application that was never built reaches:

```
ENGINEERING_ACCEPTED  score=100  accepted=true
```

`observation-provenance.js` classifies a string. It does not verify that a tool ran, that a browser rendered, or that any observation exists. The label is the entire evidence. This is precisely the failure the module was introduced to close, moved one level up: the previous defect accepted a caller manifest, this one accepts a caller label.

**Required remediation:** provenance must be a signed or digest-bound record produced by the executing mechanism — a test-runner result file, a browser render artifact with its own hash — and the gate must recompute or verify that record rather than read a string. Until then, no acceptance score from `engineering-run` is trustworthy.

**F-02 (High): executor authorization is a caller-supplied callback.**

```
authorize: () => ({ granted: true, maxCalls: 5 })
→ EXECUTOR_DELIVERED  calls=1
```

`engineering-executor.execute` trusts whatever the callback returns. It is not bound to the governed single-use authorization artifact, its HMAC, its run id, its consumption marker or its expiry. A hardcoded `granted: true` satisfies it. The call budget is enforced, but the grant itself is not authenticated.

**Required remediation:** the executor must accept a validated authorization artifact and verify MAC, run-id binding, expiry and consumption state through the existing qualification path, not a boolean from the caller.

## 3. Real engineering capabilities

| Capability | Verified | Evidence |
| --- | --- | --- |
| Local context retrieval | Yes | 15 tests; ranking, budget, mandatory protection, determinism |
| Checkpoint recovery | Yes | round-trip and corruption refusal |
| Model adaptation | Yes | 10 tests; scope, decomposition, budget 3 vs 1, identical target |
| Browser rendering | Yes | real render: DOM landmarks 3, screenshot non-empty |
| Browser observations | Yes | `toAccessibilitySection` from rendered DOM |
| Call-budget enforcement | Yes | `maxCalls: 2` stops at exactly 2 |
| Failure routing and correction | Yes | bounded remediation then escalation |
| Identical acceptance across models | Yes | `acceptanceTarget` equal for strong and weak |

**F-03 (Medium): browser containment rests on `--no-sandbox` alone.**

`browser-probe.js:106` passes `--no-sandbox` with only a disposable `--user-data-dir`. There is no process-level isolation, no filesystem restriction and no network restriction beyond loopback. For rendering an untrusted generated application this is insufficient, and it is the single mechanism the directive says not to rely on.

**Required remediation:** render inside the existing Windows Sandbox containment, or add an explicit restricted profile with network disabled and a read-only filesystem view.

## 4. Pricing refresh — prepared, not executed

| Field | Value |
| --- | --- |
| Endpoint | `https://ai-gateway.kilo.ai/api/v1/models` |
| Method | `GET`, anonymous, no body |
| Cost | $0.00 — catalog metadata, no inference |
| Exposure | public model catalog only; no credential, no prompt, no user data |
| Current age | 146,294 s against an 86,400 s ceiling — **stale** |
| Current catalog digest | `923a36f41fed7bb543ef6b12bf61530dd0bc20a47e29a02ca08c15f33bc3c686` |

The refreshed artifact must carry a new `retrievedAt` and a recomputed `catalogSha256`. Reusing the old digest for changed evidence would be a binding defect; the authorization must bind the new digest.

## 5. Comparative benchmark — prepared, not executed

**Budget conflict resolved.** Five calls per arm across three arms is 15, exceeding the 10-call aggregate ceiling. Resolution without raising the ceiling: **3 calls per arm, 9 aggregate**, leaving 1 call of headroom. This is a pilot, not conclusive proof of premium application development, and is documented as such.

| Parameter | Value |
| --- | --- |
| Arms | A model only · B model + ECC · C model + ECC + Conductor |
| Model | `nvidia/nemotron-3.5-super-vl:free` |
| Route | `kilo/nvidia/nemotron-3.5-super-vl:free` |
| Calls per arm | 3 (9 aggregate, ceiling 10) |
| Deadline per arm | 120 s |
| Cost | $0.00, no paid fallback |
| Workspace | fresh per arm, no shared state |
| Stop conditions | budget exhausted, adapter failure, unverified dimension, remediation bound |
| Evidence | per-arm artifacts, screenshots at 375/812/1280, acceptance record |

Measured per arm: completeness, design and responsiveness, backend function, persistence, browser-verified workflows, security, acceptance result, call count, correction iterations, operator interventions, actual cost.

**Arm C cannot run until F-01 and F-02 are remediated** — its acceptance score would be caller-asserted and its authorization unauthenticated.

## 6. Authorization recommendations

| Item | Verdict |
| --- | --- |
| Successor-11 source baseline | **APPROVE** — digest, entries and suite reproduce exactly |
| Engineering evidence integrity | **REJECT** — F-01, caller-controlled provenance |
| Executor authorization integrity | **REJECT** — F-02, unauthenticated callback |
| Browser containment | **CONDITIONAL** — F-03, `--no-sandbox` alone insufficient |
| Free-model eligibility | **APPROVE** — `:free` route, $0.00, anonymous |
| Pricing refresh readiness | **APPROVE** — bounded GET, $0.00, public metadata |
| Live benchmark readiness | **NOT READY** — blocked on F-01 and F-02 |

## 7. Confidence

| Claim | Confidence |
| --- | ---: |
| Suite and successor-11 reproduce | 0.99 |
| F-01 forged provenance accepted | 0.98 |
| F-02 hardcoded grant delivers | 0.98 |
| F-03 containment insufficient | 0.90 |
| Pricing refresh is zero-cost metadata | 0.95 |
| Benchmark ready to run | 0.05 — blocked |

Intelligence is supplied by the model. Reliability is engineered into Conductor.
