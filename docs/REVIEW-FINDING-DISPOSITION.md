# Independent Review Finding Disposition Matrix

- Date: 2026-12-24
- Pull request: https://github.com/Gcode79/Conductor/pull/1 (draft, unmerged)
- Reviews: `6505652651` (on `3e3d37e`), `6505815825` (on `95f7f43`)
- Status vocabulary: VERIFIED, PARTIAL, FAILED, BLOCKED, NOT EXECUTED, NOT APPLICABLE.

"Resolved" below means the defect is corrected in code and covered by a test that fails before the
correction and passes after it, executed locally. It does not mean a hosted workflow ran: GitHub
Actions shows zero runs, so every hosted assertion remains NOT EXECUTED.

## 1. Review 6505652651

| # | Finding | Severity | Disposition | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Integrity accepted `sha256sum` rc=1 with no `FAILED` line; parsed failures skipped | high | VERIFIED | `scripts/ci/manifest-integrity.js`; controls for rc=1 with no parsed failure, rc=0 with a parsed failure, unparsed diagnostics |
| 2 | History enumeration had no checked exit status; empty enumeration could pass | high | VERIFIED | Independently retested in review 6505815825 within declared scan coverage; pattern scan is not secret detection |
| 3 | Authorization inventory checked directory names, not the two historical records | medium | VERIFIED | Independently retested in review 6505815825 within declared path scope |
| 4 | `BENCHMARK_EVIDENCE=UNAVAILABLE` still exited 0 and could read as acceptance | medium | VERIFIED | `BENCHMARK_ACCEPTANCE=NOT_EVALUATED`; only independently validated evidence can yield PASS |

## 2. Review 6505815825

| # | Finding | Severity | Disposition | Evidence |
| --- | --- | --- | --- | --- |
| 1 | History enumeration resolved within declared coverage | — | VERIFIED | Retained; fetched-ref limitation and pattern-scan distinction retained in the report |
| 2 | Authorization inventory resolved within declared path scope | — | VERIFIED | Retained; not claimed as proof of absent key representations |
| 3 | One-entry manifest for `a.txt` passed with verifier output `not-in-manifest.txt: OK` | high | VERIFIED | Exact set equality; `refuses verifier output naming a different file than the manifest` |
| 4 | Duplicate verifier lines, same path in both sets, unknown and missing paths | high | VERIFIED | `refuses a duplicate verifier record`, `refuses the same path reported both OK and FAILED`, `refuses a manifest path with no verifier record` |
| 5 | Duplicate deviation entries not rejected | high | VERIFIED | `refuses a duplicate deviation entry` |
| 6 | Session B freeze loop accepted an empty `files` object | high | VERIFIED | `scripts/ci/freeze-integrity.js`; `refuses an empty files object`; pinned digest, entry count and 16-path inventory in `baseline/freeze/freeze-pins.json` |
| 7 | Acceptance freeze had no expected inventory | high | VERIFIED | `acceptance-suite freeze is complete and unchanged` (4 entries, digest `950afe1e…`) |
| 8 | `verdict: FAILED` with a failed step returned PASS | high | VERIFIED | `refuses a FAILED verdict containing a failed step` |
| 9 | Arbitrary verifier string with 64 zeroes returned PASS | high | VERIFIED | `refuses an arbitrary verifier identity with an invented digest` → `UNTRUSTED_VERIFIER` |
| 10 | Empty steps plus an arbitrary marker returned PASS | high | VERIFIED | `refuses zero execution steps with an arbitrary marker` |
| 11 | Artifact digests not recomputed from bytes | high | VERIFIED | `refuses an artifact digest that does not match the bytes`; `NOT_EVALUATED` when bytes are unavailable |
| 12 | Producer could verify its own work | high | VERIFIED | `refuses a producer verifying its own work` → `SELF_VERIFICATION`; producerId must equal executionIdentity |
| 13 | Aggregate acceptance from one marker among many | high | VERIFIED | `refuses aggregate acceptance when any run fails`; PASS only when every run qualifies |
| 14 | Backlog document held 19 C-IDs against a reported 20 | medium | VERIFIED | C-082 added to `docs/ROADMAP-BACKLOG.md`; document now holds 20 |
| 15 | C-001 stated three deviations, not four | medium | VERIFIED | C-001 criteria corrected; four deviations remain distinguishable by rationale and authorization; manifest not rebaselined |
| 16 | Zero GitHub Actions runs; hosted assertions unverified | high | NOT EXECUTED | No dispatch performed; workflows remain `workflow_dispatch` only |

## 3. Preservation

| Item | Status | Evidence |
| --- | --- | --- |
| Frozen manifest `be6ae3f3…` | VERIFIED | `entries=9870 ok=9866 failed=4 accepted=4 documented=4 errors=0`; not regenerated |
| Session B freeze `7edd9f32…` | VERIFIED | `entries=16 checked=16` |
| Acceptance-suite freeze `950afe1e…` | VERIFIED | `entries=4 checked=4` |
| Consumption markers | VERIFIED | 4 records in `evidence/qualification-consumption/` |
| Protected trust store | VERIFIED | Unmodified; attestation digest `414b34cc…` |
| Historical evidence | VERIFIED | No file deleted, relocated or rewritten |

## 4. Remaining limitations

- Hosted workflow execution: NOT EXECUTED.
- Secret scanning, push protection, CodeQL, Dependabot and plan entitlements: unreadable.
- Entropy-based secret detection: not performed; pattern scanning only.
- Branch protection and rulesets: BLOCKED by App permissions and plan.
- Benchmark evidence in the committed tree: unavailable; historical records are legacy-schema and
  reported `NOT_EVALUATED`, not accepted.
- Session A negative controls: incomplete.
