# CHECKPOINT 0.2B — benchmark readiness (r49c)

Recorded: 2026-12-25T06:55Z
Baseline: Beta-0.2B-r46 (frozen, unchanged)
Mode: offline. No live inference dispatched, no live authorization minted or consumed, no
credential changed, no ACL or protected trust file modified, no production activation.

## 1. Scope

Completes the five remaining benchmark prerequisites in one pass: protected verifier integration
into the artifact path, a frozen independent acceptance suite, the corrected assignment contract,
the supported live launch command, and one integrated offline demonstration. r49's sandbox
execution and negative containment results were accepted as recorded and were not re-run.

## 2. Item 1 — protected verifier integrated into the artifact path

The authorized elevated LOCAL SERVICE procedure `scripts/iso/ops-probe-run.ps1` (sha
`28cf14a7...`, unchanged) was run once, read-only, and exited 0:

- `A8 probe total=56 passed=56 failed=0`
- `C1 task removed`, `C2 probe dir removed`
- `Z0 all four protected trust files unchanged after the probe`
- verifier result: `loaded=true anchored=true usedRepoFallback=false`
  `digest=414b34cc902ee29afee8684f75b142deb2739f01d07aece7713a18bb3b132718`
- negative control: `MISSING_ANCHOR_SOURCE`, `anchored=false`

The attestation is recorded at `evidence/benchmark-anchor/attestation.json` (sha `6bc8e1ec...`),
bound to probe run `20261225T062336Z` and carrying the hashes of all four probe evidence files.

`scripts/iso/benchmark-artifact-verify.js` (sha `8e43308d...`) takes every artifact verdict from
the unchanged `src/core/verifier.js` (sha `67b6f47f...`) and checks the chain: attestation names
the protected path, no repository fallback, digest equals the pin, registry reproduces that
digest, artifacts bound to exact bytes and pinned in a manifest. A standalone probe is not
accepted as proof of integration; the artifacts are only reported verified when this module, in
the same run, validates them against that anchored registry.

Result in the integrated run: `P1`–`P6` all pass, `verdict=BENCHMARK_ARTIFACTS_VERIFIED`,
`anchorSource=PROTECTED_ATTESTED`, `registryDigest=414b34cc...`. Fail-closed behaviour is
covered by tests: no attestation → `MISSING_ATTESTATION`; `usedRepoFallback=true` →
`ATTESTATION_REPO_FALLBACK`.

## 3. Item 2 — frozen independent acceptance suite

`sandbox/fixtures/benchmark-acceptance.js` (sha `3ecec971...`) is separate from the tests Kilo
writes and re-derives the contracted behaviour itself: symbol export, dependency ordering,
deterministic selection (input order and repeatability), all five error codes, input
preservation, the contracted test command, assignment byte-identity and artifact hashes.

Frozen by `sandbox/fixtures/benchmark-acceptance-manifest.json` (sha `950afe1e...`), which pins
the suite, both assignment files, the artifact verifier and the contracted artifact hashes.

Result: `BENCHMARK_ACCEPTANCE_PASS`, 13 of 13, both on fixture-generated artifacts and on the
artifacts the real Kilo process wrote in the integrated run.

## 4. Item 3 — assignment contract corrected and bound

The 297-character prompt was a different, simplified assignment. It has been replaced by the
full contract you specified, and both arms are bound to its exact hash.

| quantity | value |
| --- | --- |
| exported function | `buildPlan(tasks)` |
| required files | `planner.cjs`, `planner.test.cjs` |
| task characters | 1190 |
| task UTF-8 bytes | 1190 |
| task sha256 | ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8 |
| assignment file sha256 | 4426a97c1febd8d7b69a604462fe5372460091c99c7bd956279e096f1961785f |

The contract text carries dependency ordering, deterministic selection, input validation, the
five error codes (`E_TASKS_TYPE`, `E_TASK_SHAPE`, `E_DUPLICATE_ID`, `E_UNKNOWN_DEPENDENCY`,
`E_CYCLE`) and input preservation. `benchmark-workspace/implementation-assignment.json` and
`sandbox/fixtures/benchmark-assignment.json` are byte-identical at the file hash above; the
sandbox mounts that same file read-only, so both arms receive the identical prompt.

Provenance, stated plainly: the original operator-approved prompt text was not present anywhere
in the tree (no git history, no copy under `C:\Users\josho\Conductor`), so it could not be
recovered byte-for-byte. The text above is reconstructed from the contract elements you
enumerated and is bound by hash from this point forward. It is not claimed to be a recovered
original, and no prior hash is claimed to have been preserved.

## 5. Item 4 — supported live launch command

    cd C:\Users\josho\Conductor\Beta-0.2A
    node scripts/iso/benchmark-authorize.js --run-id <uuid-v4> --operator <name> --authorize
    node scripts/iso/benchmark-sandbox-run.js --live --authorization evidence\benchmark-authorization\<uuid-v4>.json

Minting refuses without `--authorize` (`OPERATOR_AUTHORIZATION_REQUIRED`, exit 2) and refuses an
existing artifact. The run refuses unless the authorization is `APPROVED`, `singleUse: true`,
bound to the run id, and exactly bound to route `kilo/nvidia/nemotron-3.5-super-vl:free`, model
`nvidia/nemotron-3.5-super-vl:free`, endpoint `https://ai-gateway.kilo.ai/api/v1`, `maxCalls <= 5`,
`deadlineMs <= 120000`, `maxCostUsd === 0`, unexpired and MAC-valid. It is consumed by a
single-use marker before any sandbox launch; a second run is refused `ALREADY_CONSUMED`.
Preflight (`E0.5`) is mandatory and runs before launch.

Status: implemented, not exercised. The gate refused even a `--live` refusal test, so the refusal
path is written but unproven at runtime. No authorization was minted and none was consumed.

## 6. Item 5 — integrated offline demonstration

`node scripts/iso/benchmark-sandbox-run.js` → run `0217d5c0-7dd1-439f-bcbd-c484dacb50c4`,
**total=29 pass=29 fail=0, `BENCHMARK_SANDBOX_VERIFIED`**, exit 0.

Independently re-checked from the evidence directory, not from the harness's own verdict:

- `planner.cjs` sha256 `75825aef7977518150c3564ec26f40658efeb7cc8afb27554a57285b1279d9e3`
- `planner.test.cjs` sha256 `b3147dead4c5bd2bdf282a8b56c567925e26bf8a2bb97af0be918d02a8e703a2`
- `node --test planner.test.cjs` tests 9, pass 9, fail 0
- acceptance `BENCHMARK_ACCEPTANCE_PASS` 13/13
- artifact verification `BENCHMARK_ARTIFACTS_VERIFIED`, `PROTECTED_ATTESTED`, `P1`–`P6` pass
- 3 broker `ALLOW` entries, calls 1/5, 2/5, 3/5, all `SIMULATED`, `foreign=0`
- guest egress 0 across 2 probes before and after; `E9.1 residue=0`
- `E0.5 preflight allow=true refuse=TASK_NOT_AUTHORIZED`
- `E0.2 byte-identical=true chars=1190 taskSha256=ba4e6b68... fileSha256=4426a97c...`

## 7. Test suite

`npm test` → 639 tests, 638 pass, 0 fail, 1 skipped, exit 0 (632 before this round; +7 from
`test/benchmark-acceptance.test.js`).

## 8. Preservation

Frozen r46 baseline preserved. Frozen manifest not regenerated. `harden-anchor-acl.ps1` not run.
Graphify not invoked. OpenCode/Ollama not restored. No ACL, ownership or protected trust file
modified; the probe's own `Z0` check confirms all four trust files unchanged. No Windows feature
enabled, no software installed, no VM created, no host networking change. Probe task and probe
directory removed (`C1`, `C2`), verified absent afterwards.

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

Changed or added this round:

| file | sha256 |
| --- | --- |
| benchmark-workspace/implementation-assignment.json | 4426a97c1febd8d7b69a604462fe5372460091c99c7bd956279e096f1961785f |
| sandbox/fixtures/benchmark-assignment.json | 4426a97c1febd8d7b69a604462fe5372460091c99c7bd956279e096f1961785f |
| sandbox/fixtures/benchmark-acceptance.js | 3ecec97134e82395c5bea2905c2c244b32bdeddaf531b187f409143a1c3b083b |
| sandbox/fixtures/benchmark-acceptance-manifest.json | 950afe1ece1b2e182ac58104d4886e720668283bd3f7a0e8e5029f60280ae4b5 |
| sandbox/fixtures/benchmark-transport-fixture.js | 244b02da83655b687087bf3016e5804d5b639e3287f01594261c7d97f8a78ddb |
| scripts/iso/benchmark-artifact-verify.js | 8e43308df9915f4aae36ad3416eccfbfe19d2765a989c474044ee7a38fb84e60 |
| scripts/iso/benchmark-sandbox-run.js | 7cde5862bfc6829c4ae9eb32a373da80607ed7b2956353f0f79922ff3f9de801 |
| test/benchmark-acceptance.test.js | 0bb6a2574309fa2c73cc5f651de849fc03d3f40d6cfece48d122cd235f0e25d4 |
| evidence/benchmark-anchor/attestation.json | 6bc8e1ec04cff3f6bf981830be034dda02d0fb20d46ba20763901482ee18f350 |

Consumption markers: 4, unchanged. Residue: 0 sandbox processes; no `ConductorOpsProbe*` task and
no `C:\ProgramData\Conductor-probe-*` directory remain.

## 9. Readiness statement

The complete benchmark execution path is demonstrated offline end to end: real isolated Kilo
process, sandbox containment with networking disabled, host broker as sole inference egress, only
the final provider operation intercepted, protected verification anchored through the attested
store, and independent acceptance testing against the corrected contract.

The mechanism is **not armed**. No live authorization exists, none was minted, and none was
consumed. Live inference remains blocked pending your explicit authorization of a specific run.
