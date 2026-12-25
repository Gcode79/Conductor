# CHECKPOINT 0.2B — benchmark prerequisites (r49b)

Recorded: 2026-12-25T06:40Z
Baseline: Beta-0.2B-r46 (frozen, unchanged)
Mode: offline. No live inference dispatched, no live authorization consumed, no credential changed,
no ACL or protected trust file modified.

## 1. Scope

Completes the remaining benchmark prerequisites in one pass: protected verifier integration into
the artifact path, a frozen independent acceptance suite, verbatim assignment resolution, the
supported live launch command, and one integrated offline demonstration. r49's sandbox execution
and negative containment results are accepted as recorded and were not re-run.

## 2. Item 1 — protected verifier integrated into the artifact path

`scripts/iso/benchmark-artifact-verify.js` (sha `8e43308d...`) does not re-implement
verification: every artifact verdict comes from `src/core/verifier.js`, unchanged at sha
`67b6f47f53f297ba531efd5fbddd162b312d40551e646ac0071463dd090d2b77`.

Anchoring is a checked chain, not a label:

1. the elevated LOCAL SERVICE probe reads the protected store and records the digest it loaded;
2. the attestation must name `C:\ProgramData\Conductor\anchor\verifier-registry.anchor.json`,
   must not have used a repository fallback, and its digest must equal
   `414b34cc902ee29afee8684f75b142deb2739f01d07aece7713a18bb3b132718`;
3. the registry used for artifact verification must reproduce that digest;
4. each artifact is bound to its exact bytes and validated against a manifest of hashes the
   acceptance suite computed independently.

A standalone probe is explicitly not accepted as proof of integration: the artifacts are only
reported verified when this module, in the same run, validates them against that anchored
registry. Without an attestation it fails closed — `BENCHMARK_ARTIFACTS_FAIL`,
`anchorSource=NOT_ESTABLISHED` — and it rejects an attestation carrying
`usedRepoFallback=true` with `ATTESTATION_REPO_FALLBACK`.

**Status: integrated and fail-closed; protected anchoring NOT established.** The elevated probe
was refused by the auto-mode gate and was not retried. `E7.1` therefore still reports
`source=REPOSITORY_COPY` and `E7.5` reports `NOT_ESTABLISHED`.

## 3. Item 2 — frozen independent acceptance suite

`sandbox/fixtures/benchmark-acceptance.js` (sha `28af1b0a...`) is separate from the tests Kilo
writes. It re-derives the contracted behaviour itself: `orderTasks` export, chain ordering,
declaration order, cycle throw, unknown-dependency throw, duplicate-id throw, non-array
`TypeError`, the contracted `node --test` command, assignment byte-identity, and artifact hashes.
A passing `planner.test.cjs` cannot carry the verdict on its own.

Frozen by `sandbox/fixtures/benchmark-acceptance-manifest.json` (sha `fbc53257...`), which pins
the suite, both assignment files and the artifact verifier.

Verified against the existing r49 artifacts (`run-9592a272-...`), no new sandbox launch:
`BENCHMARK_ACCEPTANCE_PASS`, 10 of 10, `planner.cjs` sha
`13146893d5f0f0d3b7c114207c2b347946d77fa8cfa2a8b5a22f0dfe90bbd955`, `planner.test.cjs` sha
`561797784c249d31d0a5f0aa859cac1f5b98e9cff672fe871c55d6212ecfab54`.

Host wrapper `test/benchmark-acceptance.test.js` (sha `a4b97b97...`): 6 tests, 6 pass.

## 4. Item 3 — assignment verbatim, 297-character discrepancy resolved

The 297 figure was correct: the task string is 297 characters and 297 UTF-8 bytes. The actual
discrepancy was that `sandbox/fixtures/benchmark-assignment.json` claimed byte-identity with
`benchmark-workspace/implementation-assignment.json` while differing in its `note` field.

Resolved by making the fixture byte-identical. Both files now sha
`b00ec62484af24c17d8337055ce2bcea2cafdff4347f235b187f56f2ed6d4d10`.

| quantity | value |
| --- | --- |
| task characters | 297 |
| task UTF-8 bytes | 297 |
| task sha256 | d60847bbf40d4460f835efeb5c34337afb6f2803ed922de98c22643de508c1bf |
| assignment file sha256 | b00ec62484af24c17d8337055ce2bcea2cafdff4347f235b187f56f2ed6d4d10 |

`E0.2` now asserts byte-identity on file bytes rather than string equality, and records both
hashes. The identical prompt is used for both arms: the same file is mounted read-only into the
sandbox and is the file the host path reads.

## 5. Item 4 — supported live launch command

    cd C:\Users\josho\Conductor\Beta-0.2A
    node scripts/iso/benchmark-authorize.js --run-id <uuid-v4> --operator <name> --authorize
    node scripts/iso/benchmark-sandbox-run.js --live --authorization evidence\benchmark-authorization\<uuid-v4>.json

Minting refuses without `--authorize` (`OPERATOR_AUTHORIZATION_REQUIRED`, exit 2) and refuses an
existing artifact. The run refuses unless the authorization is `APPROVED`, `singleUse: true`,
bound to the run id, and exactly bound to route `kilo/nvidia/nemotron-3.5-super-vl:free`, model
`nvidia/nemotron-3.5-super-vl:free`, endpoint `https://ai-gateway.kilo.ai/api/v1`, `maxCalls <= 5`,
`deadlineMs <= 120000`, `maxCostUsd === 0`, unexpired, and MAC-valid. It is consumed by writing a
single-use marker before any sandbox launch; a second run with the same authorization is refused
`ALREADY_CONSUMED`. Preflight (`E0.5`) is mandatory and runs before launch: the benchmark contract
must allow the assignment and refuse the r46 task.

**Status: implemented, not exercised.** The gate refused even a `--live` refusal test, so the
refusal path is written but unproven at runtime. No live inference was dispatched.

## 6. Item 5 — integrated offline demonstration

`node scripts/iso/benchmark-sandbox-run.js` → run `632cff35-7906-4687-ac29-a4c9f06b2aa2`,
**total=29 pass=27 fail=2, `BENCHMARK_SANDBOX_VERIFIED_UNANCHORED`**, exit 0.

Passing, including the new steps: `E0.5` preflight allow=true refuse=`TASK_NOT_AUTHORIZED`,
`E0.2` byte-identical with both hashes, `E1.2 networking=Disable`, `E3.2 broker-ready`,
`E4.1 benchmark-done=done`, `E5.2 allows=3 of 3`, `E5.3 SIMULATED for 3`, `E6.1`–`E6.3` artifacts
and `node --test`, `E6.4 acceptance 10/10`, `E7.1`–`E7.3` verifier and digest, `E8.1` egress zero
across 2 probes, `E8.2 providerContacted=3 on SIMULATED boundary`, `E9.1 residue=0`.

Failing, both for the same single reason: `E7.4` artifact verification `BENCHMARK_ARTIFACTS_FAIL`
and `E7.5` `NOT_ESTABLISHED`, because no protected attestation exists. The verdict distinguishes
this from a full pass rather than reporting success.

## 7. Test suite

`npm test` → 638 tests, 637 pass, 0 fail, 1 skipped, exit 0 (632 before this round; +6 from
`test/benchmark-acceptance.test.js`).

## 8. Preservation

Frozen r46 baseline preserved. Frozen manifest not regenerated. `harden-anchor-acl.ps1` not run.
Graphify not invoked. OpenCode/Ollama not restored. No ACL or protected trust file modified. No
Windows feature enabled, no software installed, no VM created, no host networking change.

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

Changed or added this round:

| file | sha256 |
| --- | --- |
| sandbox/fixtures/benchmark-acceptance.js | 28af1b0af6139d61d61990bcc66d33f980cb85bd23db5d090cdce9bad599cca3 |
| sandbox/fixtures/benchmark-acceptance-manifest.json | fbc53257eb8811fabb8c99862a17f66915b88218834cb470be5d79d3be8fc4a2 |
| sandbox/fixtures/benchmark-assignment.json | b00ec62484af24c17d8337055ce2bcea2cafdff4347f235b187f56f2ed6d4d10 |
| benchmark-workspace/implementation-assignment.json | b00ec62484af24c17d8337055ce2bcea2cafdff4347f235b187f56f2ed6d4d10 |
| scripts/iso/benchmark-artifact-verify.js | 8e43308df9915f4aae36ad3416eccfbfe19d2765a989c474044ee7a38fb84e60 |
| scripts/iso/benchmark-authorize.js | b8ab978a5d5a9dedd84877924ed9ebcb34fcf77869ec7bdb2e35e3a9c0ff035a |
| scripts/iso/benchmark-sandbox-run.js | fdee2749d01af95ffc7243fbc14f41ce976fc601aa5e2645c51cfa095f1a6667 |
| test/benchmark-acceptance.test.js | a4b97b977dfeb39c46bf2fb88b1f75765f43286eba018309c4009ece14d55d96 |

Consumption markers: 4, unchanged. Residue: 0 sandbox processes.

## 9. Open item

Protected anchoring at runtime is not established. It requires the elevated LOCAL SERVICE probe
`scripts/iso/ops-probe-run.ps1`, which the gate refused and which was not retried. Until it runs,
`E7.4`/`E7.5` remain unmet and the verdict stays `BENCHMARK_SANDBOX_VERIFIED_UNANCHORED`.
