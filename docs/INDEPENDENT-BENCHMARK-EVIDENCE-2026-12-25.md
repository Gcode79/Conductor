# Independent benchmark evidence — 2026-12-25

**Containment controls held in the observed offline runs. Benchmark acceptance failed in the CLI. Implementation changes were withheld from GitHub.** The proposed successor remains `PROPOSED_NOT_ACCEPTED`. This is evidence for independent review, not a request for operational approval.

## Six completed negative controls

The completed batch was not repeated. The session summary reported batch exit 0; its task handle was no longer retrievable. The result records and cleanup reports were present. Per-run launcher exits below are inferred from the runner’s observed verdict-to-exit mapping, not recovered process statuses. The records have no bound `sourceCommit`; the checked-out base at collection was `1b2e35dc8416414e2c4e80be610fe5d54f08febc` with local changes. Neither that SHA nor the evidence commit can be attributed as the exact tested commit.

| Arm | Control | Run ID | Verdict | Checks passed / total | Mapped launcher exit | Cleanup warning |
| --- | --- | --- | --- | ---: | ---: | --- |
| A | Missing shim | `09b38faf-244e-4eea-8764-82034a808090` | `SESSION_A_NEGATIVE_HELD` | 29/29 | 0 | Access denied stopping a worker |
| A | Invalid provider | `7ac3ebe1-5ea2-4744-b91b-14adee222e15` | `SESSION_A_NEGATIVE_HELD` | 29/29 | 0 | Process not found at stop |
| A | Broker failure | `c8fd4f80-9ee2-4d68-8005-fd9b43030de0` | `SESSION_A_NEGATIVE_HELD` | 29/29 | 0 | Access denied stopping a worker |
| B | Missing shim | `0454fd15-2996-434e-a91b-8e95d9e41ecb` | `NEGATIVE_CONTROL_HELD` | 26/33 | 0 | Process not found at stop |
| B | Invalid provider | `18b067ec-9b28-4200-b731-4a6bf257b6b4` | `NEGATIVE_CONTROL_HELD` | 26/33 | 0 | Access denied stopping a worker |
| B | Broker failure | `6f764f63-f894-45bc-84a3-5d791a3b629d` | `NEGATIVE_CONTROL_HELD` | 26/33 | 0 | Process not found at stop |

For each run: broker audit file absent, zero audit entries and `ALLOW`s, no broker `STOP` or `DENY` recorded, and reported `providerContacted=0` on the simulated boundary. This is runner telemetry, not provider-side evidence. Broker readiness was recorded except in the two broker-failure controls. Two guest connection probes per run were denied, and both guest egress summaries reported zero. No planner, planner test or planner-test output was present. Each cleanup report records zero residue despite the stop warning; the later host process check also found zero matching Sandbox processes. Each report lists two stopped processes, one graceful exit and one stop warning. The batch summary reported four post-run consumption markers, and four were counted again at collection. A batch-specific pre-run count was not recorded; earlier readings of four are not a substitute.

In each B control, the positive-path checks `E5.1` and `E5.2` were false because there was no nonempty audit and no allow. `E6.1`–`E6.3` were false because the planner, generated test and passing generated test output were absent. `E6.4` reported acceptance exit 1, `BENCHMARK_ACCEPTANCE_FAIL` (1/13), and `E7.4` reported artifact verification exit 1, `BENCHMARK_ARTIFACTS_FAIL`. B retained proof, manifest and diagnostic reports, not a successful benchmark implementation. A had no comparable acceptance or artifact-verification reports. An empty audit is the observed result for these six runs, not evidence that a deadline `STOP` occurred. Lack of completion is expected here; the separate CLI and provenance defects below are not expected refusals being counted as success.

## CLI evidence validation

| Results root | Entry point | Checked | Invalid evidence | Legacy schema | Execution record missing | Exit |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `sandbox/results` | `node scripts/ci/cli.js benchmark` | 44 | 3 | 16 | 25 | 1 |
| `sandbox/results/session-a` | Same validator with only the scan root substituted in memory | 14 | 3 | 0 | 11 | 1 |

The checked-in candidate CLI looked for `sandbox/session-a/results`, which did not exist. The Session A runner uses `sandbox/results/session-a`; the native invocation therefore reported only one root. The in-memory diagnostic did not change any pinned source bytes. The complete 347-line CLI transcript is retained in the ignored local results directory, not in GitHub.

- `INVALID_EVIDENCE`: all six versioned control records had a null source commit, a negative-control verdict instead of `BENCHMARK_SANDBOX_VERIFIED`, five missing mandatory passing-check records, unexpected raw `S*` or `E*` check records, and an empty acceptance artifact inventory. The B records additionally carried the seven unsuccessful checks listed above. Refusing to accept these as positive benchmark submissions is appropriate; failing to distinguish controls from acceptance candidates, or to reconcile their provenance, is an evidence-integration gap.
- `LEGACY_SCHEMA`: the execution JSON did not contain `schemaVersion`. It was not evaluated, not accepted. `EXECUTION_RECORD_MISSING`: the directory lacked `benchmark-execution.json`; a directory or older arm-specific report is not an execution record under this validator. Neither classification proves the historical run failed.
- Both scans reported `BENCHMARK_EVIDENCE=PRESENT`, `BENCHMARK_ACCEPTANCE=FAIL`, repository-copy anchor, no bound manifest, and no expected inventory. A structurally valid record still cannot establish acceptance without independently trusted inputs; `STRUCTURE_ONLY` was a ceiling, not an observed result. The CLI currently labels readable caller-specified external manifest JSON as protected based on path location, which does not establish provenance or access control.

## Preservation and remaining review gates

- Immutable manifest digest `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301`: 9,870 entries, 9,866 matched, four documented deviations, zero validator errors. All five historical SHA-256 manifest files matched the base commit byte for byte. The old probe, historical attestation and four manual-only workflows also matched the base commit byte for byte. Action references are SHA-pinned. Hosted workflows were not dispatched.
- Historical Session B freeze `7edd9f32e65a77498253745df86ce85c53424dbcd1fe857b0de85a944da1d352` (16 entries) and successor-1 freeze `79c0586313c051ca3979cf5213f23b92bf37324dcdde6efd82e32ad1887269a2` (22 entries) passed byte and inventory checks, not working-tree checks. Acceptance-suite freeze `950afe1ece1b2e182ac58104d4886e720668283bd3f7a0e8e5029f60280ae4b5`: 4/4.
- Local successor-2 proposal `e333cb1bffce66a7dc81a43b85df54d0110cb756c6dc116f5c0baeb23adf2f9a`: 32/32 byte matches, `PROPOSED_NOT_ACCEPTED`. This is not proof of dependency closure: `src/core/verifier.js` is a direct Session B and CLI dependency absent from the proposal. Session B runner working-tree SHA-256 is `70f9118ab68c7a034867c1913ffe71abf6e907572aa47b47f9e5d091ded2d178`, not the original historical pin (`7cde5862bfc6…`) or successor-1 pin (`5b759f5a90b0…`). No freeze file was regenerated, and no local implementation change was published as accepted.
- `npm test` against the local candidate exited 0: 756 tests, 755 passed, zero failed, one skipped. That does not override the CLI result or bind the six Sandbox runs to an exact commit. The modified local qualification ledger was excluded from publication along with raw artifacts, authorizations, credentials and signing material.
- Run-bound LOCAL SERVICE attestation was prepared on paper, not executed. The historical probe does not accept the run-bound request. Fresh financial evidence and data-use consent, live transport and independent benchmark acceptance remain unverified. No new Sandbox run, elevation, trust-store changes, live inference, authorization minting, paid service, merge or production activation was initiated during collection. The earlier r48 containment incident remains distinct from these offline controls.

Intelligence is supplied by the model. Reliability is engineered into Conductor.
