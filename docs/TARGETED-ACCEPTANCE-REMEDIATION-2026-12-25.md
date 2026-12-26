# Targeted acceptance remediation — 2026-12-25

Status: **F-01 and F-02 remediated and verified offline; F-03 remediated with one unresolved operator authorization; live benchmark still NOT READY.** No live inference, no authorization minted or consumed, no pricing fetch, no elevation, no Sandbox launch, no commit, no push, no merge, no index removal.

Tested candidate: HEAD `81ab51ee97b1b8f65d4eaf0684ab56d19655183b`, branch `review/independent-github-findings`, successor-12 proposal `ba9c0bdb20697d2d80dc4fd66629850f6ccc1a5aca3179c4462857d2d6e712ae` (39 entries, `PROPOSED_NOT_ACCEPTED`).

## 1. Files changed

| File | Change |
| --- | --- |
| `src/harness/observation-provenance.js` | Rewritten. Label classification removed. Adds mechanism registry, snapshot digest, digest-bound observation records, record verification, record-sourced dimension gating, review attestation. |
| `src/harness/engineering-run.js` | Gates on verified records bound to a recomputed snapshot digest; requires a verified review attestation; no `provenance` label path remains. |
| `src/harness/engineering-executor.js` | Rewritten authorization: verified verdict checked against run, route, model, objective, expiry, cost, consumption and aggregate ceiling. Adds `governedAuthorizationVerifier`. |
| `src/harness/qualification-authorization.js` | `consume` accepts an optional objective binding; adds read-only `readConsumption`. No schema change, no new credential. |
| `src/harness/browser-probe.js` | `--no-sandbox` removed from the default argv; native sandbox stays on; host resolver rules block non-loopback; trust levels and external-boundary requirement; profile cleanup. |
| `test/observation-provenance.test.js` | Rewritten: F-01 bypass plus tamper, cross-run, cross-snapshot, stale, unbuilt-app and review-identity cases. |
| `test/engineering-executor.test.js` | Rewritten: F-02 bypass plus every binding refusal. |
| `test/engineering-run.test.js`, `test/engineering-negative-controls.test.js`, `test/model-adaptation.test.js` | Supply real snapshot and mechanism records; self-review expectation moved to the attestation gate. |
| `test/browser-probe.test.js` | Native-sandbox, resolver-rule, trust-level and boundary assertions. |
| `test/helpers/observation-fixture.js` | New. Builds records by running the real design and backend mechanisms over the real snapshot. |
| `sandbox/fixtures/engineering-snapshot/` | New. Four real files the snapshot digest is computed from. |
| `evidence/session-b-successor12-freeze.proposed.json` | New proposal, 39 entries. |
| `baseline/freeze/freeze-pins.json` | successor-11 `proposed` → `superseded`; successor-12 added as `proposed`; successor-current re-pinned. |
| `evidence/session-b-successor-current-freeze.json` | One digest updated, note discloses the change. |

## 2. F-01 before and after

Before (recorded pre-remediation, same fixture, caller labels only):

```
code=ENGINEERING_ACCEPTED  ok=true  score=100  accepted=true
```

After (executed this turn):

```
code=SNAPSHOT_REQUIRED  ok=false  score=n/a
```

With a real snapshot but no records: `ENGINEERING_OBSERVATIONS_UNVERIFIED`. With records whose observations were altered and the old digest kept: `OBSERVATION_DIGEST_MISMATCH`. With an empty snapshot: `SNAPSHOT_EMPTY`. With another run's records: `OBSERVATION_RUN_MISMATCH`. With a producer-signed review: `REVIEW_SELF_ATTESTED`.

A label, a caller digest, a self-reported count and a declared role are each refused. Credit comes from the verified record, not from the caller's dimension object.

## 3. F-02 before and after

Before (recorded pre-remediation):

```
authorize: () => ({ granted: true, maxCalls: 5 })
→ {"ok":true,"code":"EXECUTOR_DELIVERED","adapterCalls":1}
```

After (executed this turn, same callback):

```
code=EXECUTOR_AUTHORIZATION_REQUIRED  ok=false  adapterCalls=0  invocations=0
```

The callback is no longer a parameter. A verdict must satisfy run identity, route, model, objective digest, expiry, zero cost, consumption state and the 10-call aggregate ceiling. A synthetic verdict is refused against a non-synthetic adapter, so a fixture cannot initiate live dispatch. `governedAuthorizationVerifier` against the real fixed path returns `AUTHORIZATION_EXPIRED` — the historical artifact is expired, and nothing was minted to replace it.

## 4. F-03 browser containment

Native sandbox retained: Chrome headless renders with `--no-sandbox` absent (exit 0, 4,046-byte screenshot, 3 landmarks). The flag is now an explicit `allowNoSandbox` opt-in for trusted content only, and is refused for untrusted content. Non-loopback resolution is blocked by `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1`. The profile is disposable and removed after every render.

Untrusted generated content requires `containment.boundary` in `windows-sandbox` or `job-object-restricted-token` with `verified: true`; otherwise `BROWSER_CONTAINMENT_REQUIRED`. A disposable profile is explicitly not accepted as a boundary.

**Unresolved operator authorization:** producing that `verified: true` attestation requires launching Windows Sandbox, which this assignment forbids. Until an operator authorizes that bounded launch, untrusted-content rendering stays refused by design.

## 5. Revised equal-budget benchmark procedure

| Parameter | Value |
| --- | --- |
| Arms | A model only · B model + ECC · C model + ECC + Conductor |
| Calls per arm | 3 · 3 · 3 |
| Aggregate | 9 of a 10-call ceiling, 1 unused |
| Headroom | not distributed; no arm gets a fourth call |
| Workspaces | three independent, identical starting snapshots; no shared state |
| Task | identical requirements, tools, model identity, 120 s per arm, same evaluation |
| Model | `nvidia/nemotron-3.5-super-vl:free`, route `kilo/nvidia/nemotron-3.5-super-vl:free` |
| Cost | $0.00, no paid fallback |
| Artifacts | generated application per arm, screenshots at 375/812/1280, acceptance record |

A JSON observation fixture is not a benchmark: each arm must produce a real application whose snapshot digest is recomputed. Three calls per arm may be insufficient for a sophisticated full-stack application; this is a pilot and is recorded as one.

## 6. Offline regression

`npm test` → **1,179 tests, 1,178 pass, 0 fail, 1 skipped, exit 0**. Targeted suites: 112 tests, 112 pass. Freeze: successor-11 `superseded` byte-identical; successor-12 `PROPOSED_NOT_ACCEPTED`, 39/39 checked. Benchmark CLI unchanged: `runs=58 duplicates=0`, `NEGATIVE_CONTROL_UNVERIFIED`, `ACCEPTANCE=FAIL`, `AUTHORIZATION=NOT_GRANTED`.

## 7. Remaining operator decisions

1. Accept or reject successor-12 (`PROPOSED_NOT_ACCEPTED`).
2. Authorize the bounded Windows Sandbox launch that would let untrusted-content rendering proceed.
3. Authorize the pricing metadata refresh (separate, $0.00, not performed).
4. Authorize the live 3/3/3 pilot after F-01 and F-02 remediation.
5. Decide the tracked raw-artifact index removal.

## 8. Honest limits

The gate proves observations are bound to a real, non-empty snapshot and produced by a named mechanism with a recomputed digest. It does not prove the application is good — that is what the mechanisms' criteria measure. Within a synchronous module with no new credential, a caller who actually builds an artifact and runs the mechanisms can still obtain records; that is the intended boundary, not a bypass.

Intelligence is supplied by the model. Reliability is engineered into Conductor.
