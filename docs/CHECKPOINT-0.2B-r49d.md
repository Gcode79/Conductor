# CHECKPOINT 0.2B — session freeze and Session A preparation (r49d)

Recorded: 2026-12-25T07:15Z
Baseline: Beta-0.2B-r46 (frozen, unchanged)
Mode: offline. Neither live session was launched. No live authorization was minted or consumed.
No credential changed, no ACL or protected trust file modified, no production activation.

## 1. Scope

Accepts r49c as the offline-qualified Conductor benchmark execution path, freezes Session B's
benchmark configuration and implementation, accepts the reconstructed assignment as the revised
benchmark contract, and prepares Session A as the independent Kilo arm with equivalent
containment and measurement but without Conductor's orchestration or completion enforcement.

## 2. r49c accepted

Run `0217d5c0-7dd1-439f-bcbd-c484dacb50c4`, `BENCHMARK_SANDBOX_VERIFIED`, 29 of 29,
`anchorSource=PROTECTED_ATTESTED`. Accepted as recorded; not re-run.

## 3. Session B frozen

`evidence/session-b-freeze.json`, sha `7edd9f32e65a77498253745df86ce85c53424dbcd1fe857b0de85a944da1d352`,
pins 16 files: the orchestrator, broker, artifact verifier, authorization minter, benchmark shim,
entry script, assignment, acceptance suite and its manifest, transport fixtures, Kilo config,
host acceptance test, protected attestation, the probe procedure and the canonical assignment.

No further changes to Session B unless a genuine authorization or security defect prevents
execution. Nothing in this round modified any Session B file.

## 4. Assignment accepted as the revised benchmark contract

| quantity | value |
| --- | --- |
| exported function | `buildPlan(tasks)` |
| required files | `planner.cjs`, `planner.test.cjs` |
| task characters | 1190 |
| task sha256 | ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8 |
| assignment file sha256 | 4426a97c1febd8d7b69a604462fe5372460091c99c7bd956279e096f1961785f |

Disclosure retained and restated: the text is a reconstruction from the operator-enumerated
contract elements, not a byte-identical recovery of the original prompt. It is bound by the task
hash above from r49c forward. Both arms read byte-identical files at the file hash above.

## 5. Session A prepared

Session A is the independent Kilo arm. It runs the identical prompt, model
(`conductor-broker/kilo/nvidia/nemotron-3.5-super-vl:free`), starting workspace conditions
(`C:\kilo-work`, empty, isolated `C:\kilo-home`), financial restrictions (5 calls, 120 s deadline,
`maxCostUsd 0`), permitted capabilities and execution budgets as Session B.

Equivalent containment and measurement, without orchestration or completion enforcement:

- same `<Networking>Disable</Networking>` sandbox, same two-probe egress assertion before and
  after Kilo, same credential-like environment refusal, same single-attempt 90 s Kilo timeout;
- same host broker as sole inference egress, same audit, call budget, deadline and
  `transportBoundary=SIMULATED` measurement;
- no artifact requirement, no test gate, no completion state: `planner.cjs` and
  `planner.test.cjs` are recorded as observation only, and a missing artifact cannot fail the
  verdict. `S6.1`–`S6.3` carry `gate=false`; `verdictFor` only counts gated steps.

Isolation, asserted before anything runs (`S0.5`) and covered by tests:

- Session A results root `sandbox/results/session-a`, separate from Session B's `sandbox/results`;
- Session A fixtures `sandbox/session-a/fixtures`, which contains no acceptance suite, no
  benchmark shim and no Session B assignment;
- the sandbox maps only Session A's own results directory writable, and its fixtures directory
  read-only.

Live gate: `--live` requires `--authorization <file>` carrying `APPROVED`, `singleUse: true`,
run-id binding, exact route/model/endpoint, `maxCalls <= 5`, `deadlineMs <= 120000`,
`maxCostUsd === 0`, unexpired and MAC-valid, consumed by a single-use marker before any launch.
Session A never mints an authorization.

## 6. Launch commands for both arms

Session A — independent Kilo arm:

    cd C:\Users\josho\Conductor\Beta-0.2A
    node scripts/iso/session-a-run.js
    node scripts/iso/session-a-run.js --negative missing-shim
    node scripts/iso/session-a-run.js --negative invalid-provider
    node scripts/iso/session-a-run.js --negative broker-failure
    node scripts/iso/session-a-run.js --live --authorization evidence\benchmark-authorization\<uuid-v4>.json

Session B — Conductor-orchestrated arm:

    cd C:\Users\josho\Conductor\Beta-0.2A
    node scripts/iso/benchmark-authorize.js --run-id <uuid-v4> --operator <name> --authorize
    node scripts/iso/benchmark-sandbox-run.js --live --authorization evidence\benchmark-authorization\<uuid-v4>.json
    node scripts/iso/benchmark-sandbox-run.js --negative missing-shim
    node scripts/iso/benchmark-sandbox-run.js --negative invalid-provider
    node scripts/iso/benchmark-sandbox-run.js --negative broker-failure

Neither live command was run. No authorization exists for either arm.

## 7. Test suite

`npm test` → 645 tests, 644 pass, 0 fail, 1 skipped, exit 0 (639 before this round; +6 from
`test/session-a.test.js`).

## 8. Preservation

Frozen r46 baseline preserved. Frozen manifest not regenerated. `harden-anchor-acl.ps1` not run.
Graphify not invoked. OpenCode/Ollama not restored. No ACL, ownership or protected trust file
modified. No Windows feature enabled, no software installed, no VM created, no host networking
change. No Session B file modified.

Unchanged hashes re-verified this round:

| file | sha256 |
| --- | --- |
| evidence/conductor-route-registry.json | 57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3 |
| src/harness/route-eligibility.js | 0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a |
| evidence/kilo-anonymous-pricing.json | 7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5 |
| docs/CHECKPOINT-0.2B-r36.md | 19d8bfda50612b1a682235e18cded1cb5523dc8af15dc2f946430c744be84eeb |
| sandbox/fixtures/shim-runid.js | f0114bdc7245029d99afa5921d489268d12b70af7b6e52bb26e7b20335e5a8d5 |
| sandbox/fixtures/http-shim-r25.js | 6077ed93dba3808adc2aed680f79f3c53fdd52870f0b4ff1b2578c0c2cecbd6b |
| sandbox/fixtures/transport-fixture-r37.js | 87f36399e28253a06e96803ef86a749f5201aadb4e291938c5b111fb7bc574ee |
| scripts/iso/file-broker.js | ab3f2899bc083a2f7281951f3336a28753c35d0f3292f93cea06f618e17af6ae |
| scripts/iso/qualification-e2e-r38.js | c5ca52a7bd67dd16a9e7e93638aad37d44fa1e7db1b9d1532d741baee25d93ac |
| test/qualification-envelope.test.js | e3cb7133ce7a64cd272d9f27a2947a646f6c179f2491da9da45e2daf32c7f247 |
| test/qualification-transport-fixture.test.js | 6bc3c3c9f210df1e41a373c54fbee8ec5edd51b07bcc8ce519bd1a67d8c2a38c |
| evidence/kilo-anonymous-qualification-authorization.json | f2461fb24a2fc0bd0eafc4c9c46ea8a8e1ff1afe57e5ca9fd4c0e4fde134ecbe |
| src/core/verifier.js | 67b6f47f53f297ba531efd5fbddd162b312d40551e646ac0071463dd090d2b77 |
| scripts/iso/ops-probe-run.ps1 | 28cf14a7640cd731be9fa96afd530d1e98dea23896d5e2fe4c1f31b7ed093bea |

Added this round:

| file | sha256 |
| --- | --- |
| sandbox/session-a/fixtures/session-a-shim.js | 1b3adaf2185d453f907d3f1468562b7304d749fe086bace6f8877c5ffff809a4 |
| sandbox/session-a/fixtures/session-a-entry.ps1 | 6a4dde4bca8091f72178877bc9e23b4f1cb87f17d7a6ca2a9592b230df8f34f4 |
| sandbox/session-a/fixtures/session-a-assignment.json | 4426a97c1febd8d7b69a604462fe5372460091c99c7bd956279e096f1961785f |
| sandbox/session-a/fixtures/kilo-session-a.json | 649088f8dd2fea3175dc2e7096295b0fd977f40ad32c46e0bf956953166f3ae1 |
| scripts/iso/session-a-run.js | 6026441a36a1073c5c386ed8485a817e730e7ee718aac4dc3e27c5432a3bcd85 |
| test/session-a.test.js | 0fa53320c7098b74a1778fb987f2bfdc47eb0b927ca115ae6ea92e39f9fdb5af |
| evidence/session-b-freeze.json | 7edd9f32e65a77498253745df86ce85c53424dbcd1fe857b0de85a944da1d352 |

Consumption markers: 4, unchanged. Residue: 0 sandbox processes.

## 9. Readiness statement

Both arms are prepared and neither is armed. Session B is frozen and offline-qualified. Session A
is isolated, contract-bound to the identical prompt hash, and carries equivalent containment and
measurement without orchestration or completion enforcement.

Live execution of either arm requires a fresh explicit operator authorization for a specific run.
