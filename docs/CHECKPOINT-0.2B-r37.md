# CHECKPOINT 0.2B — r37

**Date:** 2026-12-24
**Scope:** r36 integration-defect recovery and offline Windows Sandbox rehearsal
**Outcome:** **FAILED** — code defects fixed and suite green; the offline rehearsal did not complete (blocked on sandbox VM residue). No live inference, no provider contact, no production authorization consumed.
**Final operational acceptance:** reserved for the operator.

---

## 1. Outcome summary

| Item | Result |
|---|---|
| r36 envelope/payload defect | **FIXED** — 21 envelope tests pass |
| Shim authorization-before-substitution | **FIXED** — model/purpose/task refused before substitution |
| Full regression suite | **PASS** — 585 tests, 584 pass, 0 fail, 1 skipped, exit 0 |
| Frozen manifest | **9867 OK / 3 pre-existing FAILED**, not regenerated |
| Production artifacts preserved | **PASS** — all hashes unchanged |
| Production consumption markers | **PASS** — 3 present, unchanged |
| Offline sandbox rehearsal | **FAILED** — `SANDBOX_NOT_READY`, zero broker entries |
| Provider contact | **ZERO** — no entry reports `providerContacted: true` |
| Sandbox residue | **NOT ZERO** — 5 processes from run `9a0fc73a` remain |

The rehearsal is **not** qualified. No live authorization may be prepared or activated on the strength of this checkpoint.

---

## 2. r36 defect: root cause and fix

**Root cause.** `sandbox/fixtures/shim-runid.js` forwarded the caller body with `id` and `runId` added, while `anonymous-qualification.preflight()` compared the whole body to `initialRequest()` with `isDeepStrictEqual`. Every forwarded request was therefore denied `PAYLOAD`, and the authorized 4-message tool-result continuation — a different payload by construction — was blocked by the same check.

**Fix.** Trusted transport metadata is separated from the inference payload:

- `splitEnvelope(req)` removes `id` and `runId`, validates the correlation id shape (`CORRELATION_ID`) and the run id shape (`RUN_ID_MISMATCH`), and returns the remaining payload.
- `preflight(req, { expectedRunId })` validates the envelope run id against the trusted run id, then validates the canonical payload with `isAuthorizedPayload`.
- `isAuthorizedPayload` still requires exact equality with `initialRequest()` or with the authorized continuation built by `continuationRequest`, including the exact proof digest `565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3`.

Exact-payload validation was **not** relaxed: an unexpected field, a modified payload, a foreign run id, a malformed correlation id, a mismatched tool call id, a forged proof digest and an extra message are all still refused.

**Gate scope.** `src/harness/kilo-provider-transport.js` runs the anonymous preflight when `anonymous && (typeof requestFn !== 'function' || qualification === true)`. The flag can only add the gate, never remove it. `scripts/iso/file-broker.js` passes `qualification: true` on its anonymous dispatch path.

---

## 3. Shim authorization before substitution

Substitution is not a conversion of arbitrary traffic into an approved request. `decide()` now refuses, before any payload is replaced:

| Condition | Code |
|---|---|
| Model is not the authorized route (a provider prefix such as `conductor-broker/` is tolerated) | `MODEL_NOT_AUTHORIZED` |
| Purpose is present and not `primary` | `PURPOSE_NOT_AUTHORIZED` |
| No single user message carrying the authorized task text | `TASK_NOT_AUTHORIZED` |
| Caller-supplied run id differs from the trusted value | `RUN_ID_MISMATCH` |
| No trusted run id available | `RUN_ID_UNAVAILABLE` |

Only after those checks does the shim substitute `CANONICAL_INITIAL` for an initial request, or forward a 4-message continuation unchanged so the broker's exact continuation check still decides it. `http-shim-r25.js` now delegates to `decide()` instead of forwarding verbatim, and appends every decision to `shim-decisions.jsonl` in the run's broker folder.

A drift test asserts `shim.CANONICAL_INITIAL` deep-equals `qualification.initialRequest()`, so the fixture literal and the contract cannot diverge silently.

---

## 4. Changed files (SHA-256)

| File | SHA-256 |
|---|---|
| `src/harness/kilo-provider-transport.js` | `940fc093d7ab7793f00df3e3e71b3dc05b3e7a2318082675b028de1c7b8fd23e` |
| `scripts/iso/file-broker.js` | `58b0ee13952ef2a56bb0c07d11db95cb91b0d34925062da942b3adaab6016fd5` |
| `sandbox/fixtures/shim-runid.js` | `e3a0efb375546cc65b747a76d87f79d1c0795767191af42c486efeee47ba78e3` |
| `sandbox/fixtures/http-shim-r25.js` | `cbc438fc23e6447965c41dcc861950e2777bac61a488c7d968872b4ee873868f` |
| `sandbox/fixtures/live-entry-anonymous.ps1` | `ca3cb79d2a457e58c1244ec9f8c6ad5f7c1cfe89333decc1f945dc091bfcdf5a` |
| `src/harness/anonymous-qualification.js` | `df3ede26ef5817cfa9bbac9b22ddb85a19fe1e0383c66d30398ec63582825db7` |
| `test/kilo-transport.test.js` | `17606bad976e11a5f0f10e5a703e999b73e604c6bc381d56c0fd18b1aad1d2b7` |
| `test/qualification-envelope.test.js` | `dcd19c0dcb5c032d54410ee07877d95c9752b1494260e56a6e6bcb7d3bff151f` |
| `test/qualification-integration.test.js` | `514aee4df92ea153d6fad51422ee0d0241480d6982d5c0223ed8177a10e8eba1` |
| `test/mechanical-limits.test.js` | `dc8c4b92897e6dedd6a42a8d8767b6644c53ce41bf0c67a0b41dc75e0aba171c` |
| `test/qualification-route-registry.test.js` | `0b2aa52685702966e84bdb64c118fd4d9d379c422f59ff48509d9734ce8d3c9d` |
| `scripts/iso/qualification-e2e-r37.js` | `394e92b0912608ecbface274968f5318f1fe54787d70d4c3056080c3d4f81e88` |
| `sandbox/fixtures/transport-fixture-r37.js` | `9806430821285fce4e86d56aa645c9fe63829e1d16b76ce8f882fd670a8251fc` |
| `scripts/iso/qualification-run.js` | `dab61b0d5c6b80a0c85c816f4282696ea68998611d96a35f8bdabc0b8dbcf118` |

`scripts/iso/file-broker.js` is one of the three pre-existing manifest deviations; this change is authorized and recorded here.

---

## 5. Test results

| Run | Command | Tests | Pass | Fail | Skip | Exit |
|---|---|---|---|---|---|---|
| s49 (baseline) | `npm test` | 564 | 563 | 0 | 1 | 0 |
| s50 | `node --test test/` | 576 | 508 | 68 | 0 | 1 |
| s51 | `node --test test/` | 576 | 513 | 63 | 0 | 1 |
| s52 | `node --test test/` | 576 | 508 | 64 | 0 | 1 |
| s53 | `node --test test/` | 576 | 512 | 64 | 0 | 1 |
| s54 | `npm test` | 576 | 574 | 1 | 1 | 1 |
| s55 | `npm test` | 576 | 575 | 0 | 1 | 0 |
| s56 | `npm test` | 580 | 578 | 1 | 1 | 1 |
| s57 | `npm test` | 580 | 579 | 0 | 1 | 0 |
| s58 | `npm test` | 585 | 582 | 2 | 1 | 1 |
| s59 | `npm test` | 585 | 583 | 1 | 1 | 1 |
| **s60** | **`npm test`** | **585** | **584** | **0** | **1** | **0** |

**s50–s53 were an invocation artifact, not a regression.** They ran `node --test test/`, which bypasses `scripts/run-tests.js` and therefore never sets `CONDUCTOR_TEST_MODE=1`. `src/core/runtime.js:108` requires that opt-in, so 63–68 workflow tests blocked with `ACCOUNTABILITY_CONTEXT_REQUIRED`. The real entry point is `npm test`.

**Three genuine test defects were found and fixed, none of them r37 regressions:**

1. `test/kilo-transport.test.js:1198` asserted the exact broker→transport key set, which now legitimately includes `qualification`. Updated to the exact new set.
2. `test/mechanical-limits.test.js:98` and `:183` asserted `out.code === 'DEADLINE_EXCEEDED'`, but `drain()` returns before processing when the deadline has already expired, so no output file is written. Measured directly, `elapsedMs` is already 5 ms when `drain()` runs, so the assertions could only pass if the process reached `drain()` inside the same millisecond. The `--once` path now records a `STOP`/`DEADLINE_EXCEEDED` audit entry when the deadline has already expired, and both tests assert that recorded refusal plus zero `ALLOW` entries and no response written. Nothing is dispatched or answered late; queued files stay queued. 17/17 across three consecutive runs.
3. `test/qualification-route-registry.test.js:128` loaded the shipped r36 authorization artifact and asserted `loaded.ok === true`. That artifact expired at 2026-12-24T14:55:03Z, so preflight correctly returned `AUTHORIZATION_EXPIRED`. The test now builds a disposable authorization in its own temp dir and injects `artifactPath`/`keyPath`. 18/18.

---

## 6. Preservation verification

| Artifact | Expected | Observed |
|---|---|---|
| `evidence/conductor-route-registry.json` | `57a90d34…` | `57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3` |
| `src/harness/route-eligibility.js` | `0bcbc9ad…` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `evidence/kilo-anonymous-pricing.json` | `7243211c…` | `7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5` |
| `evidence/kilo-anonymous-catalog-…123036809Z.json` | `923a36f4…` | `923a36f41fed7bb543ef6b12bf61530dd0bc20a47e29a02ca08c15f33bc3c686` |
| `docs/CHECKPOINT-0.2B-r36.md` | `19d8bfda…` | `19d8bfda50612b1a682235e18cded1cb5523dc8af15dc2f946430c744be84eeb` |
| `evidence/qualification-authorization.key` | 32 bytes | 32 bytes |
| `evidence/qualification-consumption/` | 3 markers | 3 markers, unchanged |

Frozen manifest `baseline/freeze/r10-successor-immutable.sha256`: **9867 OK / 3 FAILED** — `scripts/iso/file-broker.js`, `test/benchmarks.test.js`, `test/mechanical-limits.test.js`. All three are pre-existing deviations. The manifest was **not** regenerated.

---

## 7. Rehearsal execution trace

Four rehearsal attempts were made. None completed.

| Run id | Result | Cause |
|---|---|---|
| `53d0dd9a-aa35-4758-92ec-0427340bd2b0` | `SANDBOX_NOT_READY` | logon command did not execute; no `sandbox-ready.txt`, no shim log |
| `210e0693-006b-4445-9125-1d52a3bd720a` | readiness reached | `sandbox-ready.txt` and shim log both present |
| `0a244e77-1d5d-417d-8bae-d2ac07e942e4` | `PROOF_ABSENT` | broker reached transport; `preflight` denied `DENIED_BEFORE_DISPATCH` because Kilo's own body can never equal the authorized contract |
| `7312f8d8-cd7a-42fe-90c8-2044207e8a53` | `SANDBOX_NOT_READY` | VM residue from `0a244e77` still alive |
| `9a0fc73a-0f71-46a5-ae76-a2a5b785e453` | `CORRELATION_NO_AUDIT` | Kilo `Start-Process` failed; script died before writing the completion marker |
| `d0b651c7-956d-4b51-a3ac-a3b131971eaa` | `SANDBOX_NOT_READY` | VM residue from `9a0fc73a` still alive |

**Run `0a244e77` detail** — the only attempt that reached the transport gate:

- Sandbox user `51A3828B-5F25-4\WDAGUtilityAccount`, zero credential-like environment variables.
- Kilo present, SHA-256 `4D30322FCF2146376233578208DCCFB4ECFECCDF986D4AAA5526CAFA9C07E906`.
- `conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free` resolved.
- Broker audit: 6 entries, 0 `ALLOW`. Two `DENIED_BEFORE_DISPATCH` (`callConsumed: true`, `providerContacted: false`) and four `PURPOSE_NOT_AUTHORIZED` for `title`, `summary`, `subagent`, `compaction`.
- Auxiliary capabilities all denied 403; sixth dispatch refused 403; shim not alive after stop.
- `proof.txt` absent.

**Run `d0b651c7` detail** — the final attempt:

- `E0.1` disposable authorization created, `E1.1`/`E1.2` `.wsb` generated, `E2.1` launch exit 0.
- `E3.1` supervisor `ok=false code=SANDBOX_NOT_READY`; run dir contains only `broker/` and `run-id.txt`.
- `E5.1` zero broker entries; `E5.2` no entry reports provider contact.
- `E6.1` production markers unchanged 3 → 3; `E6.2` one disposable consumption marker.

Across every attempt: **zero provider contact**, **zero production authorization consumption**, **zero production marker changes**.

---

## 8. Cleanup results

Authorized elevated cleanup of PIDs 11064, 28504, 4756, 13464, 25248 (log `r37-cleanup6.log`):

- Identity reconfirmed before termination: 11064 `WindowsSandboxRemoteSession` (04:30:04, cmdline names run `0a244e77`), 4756 `vmwp.exe` (04:30:06, parent `vmcompute.exe`), 13464 `vmmemWindowsSandbox` (04:30:06, parent `vmmemCmZygote`), 25248 `WindowsSandboxRemoteSession` (04:33:08, cmdline names run `7312f8d8`).
- 28504 `WindowsSandboxServer` could not be tied to the session by its own identity and was **not** terminated.
- Graceful first: `CloseMainWindow` to 11064 and 25248; 25248 exited on its own. Survivors 11064 and 4756 force-stopped. 13464 returned Access denied and exited once `vmwp` died.
- Residue after that cleanup: `remaining none`.
- Preserved throughout: `kilo.exe` 12756, OmniRoute node 25536 and 25444.

**Current residue is not zero.** A fresh CIM query after run `d0b651c7` returns five processes from run `9a0fc73a`:

| PID | Name | Created |
|---|---|---|
| 15520 | `WindowsSandboxRemoteSession.exe` | 05:09:40 |
| 3508 | `WindowsSandboxServer.exe` | 05:09:45 |
| 21892 | `vmwp.exe` | 05:09:53 |
| 14808 | `vmmemWindowsSandbox` | 05:09:54 |
| 6500 | `WindowsSandboxRemoteSession.exe` | 05:17:30 |

These PIDs are outside the set the operator authorized, so they were not terminated.

---

## 9. Blocker

The rehearsal cannot proceed while a previous sandbox VM holds the hypervisor. Each new sandbox launch fails `SANDBOX_NOT_READY` because the residue is still alive.

**Required to continue:** operator authorization for an elevated exact-PID stop of 15520, 3508, 21892, 14808 and 6500, with the same conditions as the previous cleanup — identity reconfirmed first, graceful closure attempted first, unrelated processes preserved, zero residue confirmed afterwards.

---

## 10. Standing constraints honoured

- No live inference, no paid inference, no provider contact.
- No production authorization consumed; the three historical markers are untouched.
- No safeguard relaxed: exact-payload validation, financial containment, the five-call cap, the 120-second deadline, primary-only dispatch and the no-paid-fallback rule are all unchanged.
- No production registry, eligibility, pricing or trust-anchor modification.
- Frozen manifest not regenerated.
- Graphify not invoked; OpenCode and Ollama not restored; `harden-anchor-acl.ps1` not executed.
- No Windows feature enabled, no software installed, no VM created, no host networking change.
- Final operational acceptance reserved for the operator.

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**
