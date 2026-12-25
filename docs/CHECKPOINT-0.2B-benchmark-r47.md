# CHECKPOINT 0.2B — benchmark execution path (r47)

Recorded: 2026-12-25T05:18Z
Baseline: Beta-0.2B-r46 (frozen, unchanged)
Mode: offline rehearsal only. No live inference dispatched. No live authorization consumed.

## 1. Scope and authority

The operator's direction for this round permits routine preparation and offline work only.
This checkpoint records the activation of a governed benchmark execution path: an entry point
that consumes the prepared session manifests, executes the assignment through the real runtime,
and verifies the resulting artifacts through the existing protected trust anchor.

Nothing in this round changed a safeguard, a trust anchor, or the frozen baseline. No
production activation was performed.

## 2. Entry point identified

The session configuration declared an entry point that did not exist. `scripts/conductor-cli.js`
is a mock-adapter demonstration CLI: it reads none of `benchmark-workspace/*.json`, and no file in
`scripts/`, `src/` or `test/` referenced `benchmark-workspace`, `session-config`,
`execution-contract` or the other manifests. The ten manifests were inert — the session was
launch-ready only in the sense that the files were on disk.

The supported entry point for executing the benchmark assignment is now:

    scripts/iso/benchmark-execute.js

It consumes the manifests, binds them to `src/core/runtime.js`, and refuses to run when they
disagree with each other or with the protected anchor.

## 3. Consumption evidence (C1–C3)

- C1.1 five manifests consumed: `session-config.json`, `execution-contract.json`,
  `execution-authorization.json`, `independent-verification.json`, `governance-manifest.json`.
- C2.1–C2.5 cross-manifest consistency: sessionId `kilo-benchmark-session-20261225-001` and runId
  `c1a2d3e4-f5a6-4b78-9c0d-ef1234567890` agree across manifests; route
  `kilo/nvidia/nemotron-3.5-super-vl:free` is pinned identically in session, authorization,
  governance and contract; calls=5 and deadlineMs=120000 agree; purposes are `["primary"]` only.
- C3.1 offline posture: `liveInference=false`, `dispatchInference=false`, `liveDispatch=false`,
  `offlinePreflight=true`, `consumed=false`.

## 4. Independent verification through the existing trust infrastructure (C4)

No replacement verifier registry was created. The entry point loads the provisioned baseline
anchor `baseline/accountability/verifier-registry.anchor.json` and builds the registry with
`verifier.createVerifierRegistry({ trusted, anchorPath })`.

- C4.1 registry `anchored=true`, source is the baseline anchor path.
- C4.2 registry digest `414b34cc902ee29afee8684f75b142deb2739f01d07aece7713a18bb3b132718`
  reproduces the anchor's declared digest.
- C4.3 anchor file sha256 `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a`
  matches the digest pinned in `scripts/iso/provision-anchor-store-prod.ps1`.
- C4.4 trusted verifier `verifier-independent-01` present, registry size 1.

Discrepancy disclosed, not silently resolved: `session-config.json` declares
`verifierRegistry.anchored=false` with `trustedVerifiers: []` and the note "must be populated and
anchored by the operator". The registry actually used is the operator-provisioned baseline anchor
above, which is anchored and reproduces its digest. The session manifest's own field was not
edited. Operator confirmation that the baseline anchor is the intended registry for this session
remains outstanding.

## 5. Broker and containment (C5)

- C5.1 the broker denies every auxiliary purpose (`title`, `summarize`, `subagent`, `compaction`,
  `memory`).
- C5.2 primary on the pinned route is allowed; C5.3 an unpinned model is denied.
- C5.4–C5.6 the runtime's execute request carries no model field, so the containment boundary
  resolves the model from the session's single declared binding. The broker still validates the
  resolved model against its allowlist: a caller-supplied unpinned model is denied and an
  auxiliary purpose is denied. This binds the session; it does not relax the broker.

## 6. Assignment validation (C6)

- C6.1 assignment `dependency-aware-task-planner`; C6.2 contracted role order
  `Scout>Architect>Security>Builder>Verifier>Reviewer`.
- C6.3 policy is deny-by-default, immutable, and grants every contracted role.
- C6.4 workspace scope `beta-0.2a/synthetic/**`; C6.9 negative control confirms the policy
  refuses `beta-0.2a/production/planner`. The runtime derives the resource as
  `beta-0.2a/synthetic/<stepId>` and never takes it from the caller.
- C6.5 adapter bound to the pinned route with calls=5, deadlineMs=120000.
- C6.6 every artifact is bound to `verifier-independent-01` and pinned in the manifest.
- C6.7 capability selection from the intent is exactly `[implementation]`.
- C6.8 required claim types `[artifact_produced, test_executed]` are within the adapter's declared
  claim vocabulary `[artifact_produced, test_executed, tool_executed]`.
- C6.10 an interrupted dispatch returns `status=interrupted`, `recoverable=true` — never success.
- C6.11 maxAttempts=2/3 and maxCorrections=2/3, within the contracted clamp.

Finding recorded, not patched around: the runtime selects capabilities by tag overlap on the
intent text, and every selected capability's evidence contract then applies in full. The
assignment name `dependency-aware-task-planner` contains the token `dependency`, which selects the
`dependency-audit` capability, whose contract requires `license_identified` and
`attribution_recorded`. The frozen Kilo adapter (`src/adapters/kilo-adapter.js`, sha
`2b5f7197…`, unchanged) derives claim types only as `artifact_produced`, `test_executed` and
`tool_executed`, so that contract can never be satisfied through it. The first rehearsal failed
exactly there (C7.1 rejected, "insufficient evidence for required claim type
license_identified: 0 < 1"). The licensing-audit capability is not applicable to this assignment:
it permits no implementation operation, requires no Builder, and its claims are licensing claims.
The intent is therefore expressed in implementation vocabulary and the selection is asserted
(C6.7, C6.8) rather than assumed. No check was weakened and no frozen file was edited.

## 7. Offline rehearsal through the real Kilo process path and broker (C7)

The runtime, containment gate, inference broker, Kilo adapter, financial gate, deadline and call
budget all run unmodified. Only the final provider network operation is replaced, by
`sandbox/fixtures/benchmark-transport-offline.js`, which emits the same event shape as
`scripts/iso/kilo-transport.js` and reports `INTERCEPTED: true`.

- C7.1 runtime outcome `accepted`, steps `Builder>Verifier>Reviewer`.
- C7.2 calls=3 within budget 5.
- C7.3 provider network operations = 0.

Disclosed: the executed team is a subset of the contracted role order. Team composition is driven
by classification plus the selected capability's required roles, so Scout, Architect and Security
did not execute in this run. C9.2 verifies the executed roles follow the contracted order; it does
not claim every contracted role ran.

## 8. Independent verification of the produced artifacts (C8)

- C8.1 five artifacts produced.
- C8.2 five of five independently verified through the anchored registry.
- C8.3 self-verification rejected with `SELF_VERIFICATION`.
- C8.4 an unanchored registry rejected with `UNANCHORED_VERIFIER_REGISTRY`.

## 9. Completion criteria (C9)

- C9.1 outcome `accepted` is in `acceptedOutcomes`, every step carries artifacts.
- C9.2 executed roles `Builder>Verifier>Reviewer` follow the contracted role order.

Rehearsal result: total=37 pass=37 fail=0, `VERDICT=BENCHMARK_EXECUTION_VERIFIED`, exit 0.
Evidence: `evidence/benchmark-execution-c1a2d3e4-f5a6-4b78-9c0d-ef1234567890.json`.

## 10. Preservation

Frozen baseline r46 preserved. `baseline/freeze/r10-successor-immutable.sha256` was not
regenerated: 9870 entries, sha256 `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301`,
unchanged (9867 OK / 3 pre-existing FAILED as recorded at r46). `harden-anchor-acl.ps1` was not
run. Graphify was not invoked. OpenCode/Ollama were not restored.

Unchanged file hashes verified this round:

| file | sha256 |
| --- | --- |
| sandbox/fixtures/shim-runid.js | f0114bdc7245029d99afa5921d489268d12b70af7b6e52bb26e7b20335e5a8d5 |
| sandbox/fixtures/http-shim-r25.js | 6077ed93dba3808adc2aed680f79f3c53fdd52870f0b4ff1b2578c0c2cecbd6b |
| sandbox/fixtures/transport-fixture-r37.js | 87f36399e28253a06e96803ef86a749f5201aadb4e291938c5b111fb7bc574ee |
| scripts/iso/file-broker.js | ab3f2899bc083a2f7281951f3336a28753c35d0f3292f93cea06f618e17af6ae |
| scripts/iso/qualification-e2e-r38.js | c5ca52a7bd67dd16a9e7e93638aad37d44fa1e7db1b9d1532d741baee25d93ac |
| test/qualification-envelope.test.js | e3cb7133ce7a64cd272d9f27a2947a646f6c179f2491da9da45e2daf32c7f247 |
| test/qualification-transport-fixture.test.js | 6bc3c3c9f210df1e41a373c54fbee8ec5edd51b07bcc8ce519bd1a67d8c2a38c |
| src/adapters/kilo-adapter.js | 2b5f7197b8c7733662a90148e47e914edf8de8128ebec5b0d756320d08f5e60c |
| src/core/evidence.js | d27ae0e3edb1cbc39ff85303a26e5c30304164178c1a17f368c3eaa100f0dcbd |
| baseline/accountability/verifier-registry.anchor.json | 4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a |

Files added this round:

| file | sha256 |
| --- | --- |
| scripts/iso/benchmark-execute.js | 995e89bec2cc7c5f14388704f031b143afbf3b29b531777fa147eb0b031be64d |
| sandbox/fixtures/benchmark-transport-offline.js | 86579a04b04feff2c448aa4bc7f8a5fd12c7393823e5b5bcbe2e981f05555e0e |
| test/benchmark-execute.test.js | cd5db4d426be46f5ab37614123ceb0709bb9e4112bd1412900d1ce629e90bb4f |

Consumption markers `evidence/qualification-consumption/`: 4 files, unchanged. The r46 live-run
marker `cb7adea1-4c03-45b7-96db-81b59f06e025.json` was not touched.

Test suite: `npm test` → 632 tests, 631 pass, 0 fail, 1 skipped, exit 0. The r46 baseline was
624 tests / 623 pass / 0 fail / 1 skipped; the eight new tests in `test/benchmark-execute.test.js`
all pass and no existing test changed.

## 11. Launch command

    cd C:\Users\josho\Conductor\Beta-0.2A; node scripts/iso/benchmark-execute.js

This is the verified offline execution and verification path. It dispatches no inference and
consumes no authorization. A live dispatch is a different path and remains unauthorized.

## 12. Not done in this round

- No live inference dispatched; no live authorization consumed; no production activation.
- No safeguard, trust anchor or frozen-baseline change.
- No mutation testing.
- The `session-config.json` `verifierRegistry.anchored=false` discrepancy is disclosed, not
  edited.
- Two review findings recorded at r46 remain unfixed: the `messages.length === 4` continuation
  branch and the permissive model prefix check.
