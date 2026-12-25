# Release Management Procedure

A release in Conductor is a verified commit plus a versioned acceptance record. Nothing is
released because it was merged; it is released because its evidence was independently checked.

## Milestone classification

| Milestone | Classification | Meaning |
| --- | --- | --- |
| Beta 0.2B r46 | Accepted bounded operational baseline | Live qualification `cb7adea1-4c03-45b7-96db-81b59f06e025`, CORRELATED, proof verified, 2 of 5 calls, `$0.00` reported |
| r49c | Verified governed benchmark workflow | Offline run `0217d5c0-7dd1-439f-bcbd-c484dacb50c4`, `BENCHMARK_SANDBOX_VERIFIED`, 29/29, `PROTECTED_ATTESTED` |
| r49d | Prepared benchmark arms | Session B frozen; Session A prepared and isolated. **Not** an executed live comparative benchmark |
| Commercial roadmap | Proposed future development | Not implemented, not committed to a date |

These classifications are not interchangeable. r49d must never be described as a completed live
comparative benchmark, and r49c is an offline result.

## Preconditions for any release

1. `main` is green: `npm test` reports 645 tests, 644 pass, 0 fail, 1 skipped at the r49d baseline.
   A different count requires an explained delta.
2. Frozen manifest check shows only the three documented deviations
   (`scripts/iso/file-broker.js`, `test/benchmarks.test.js`, `test/mechanical-limits.test.js`).
   The manifest is never regenerated to make this pass.
3. Session B freeze manifest verifies (`evidence/session-b-freeze.json`).
4. No secret, key or authorization artifact is tracked.
5. An acceptance record exists that states what was verified, by what command, and what remains
   unverified.

## Procedure

1. Open a release pull request against `main` containing the acceptance record under `docs/`.
2. Independent review: a party that did not author the change confirms the evidence supports every
   claim. Self-acceptance is not permitted.
3. Confirm the record distinguishes verified from unverified state, and that no unexecuted test is
   marked passed.
4. Merge to `main`.
5. Tag the merge commit: `v<major>.<minor>.<patch>-<milestone>`, for example
   `v0.2.0-r49d`. Annotated tag, message naming the checkpoint document.
6. Publish release notes that reproduce the milestone classification table above verbatim in
   meaning, including the "not executed live" qualifier where it applies.

## Prohibitions

- No force-push, mirror-push or history rewrite on `main`.
- No fabricated commit, no backdated commit, no reconstructed history presented as real.
- No production release. Conductor is pre-release software; there is no production deployment
  path and none is authorized.
- No release that depends on a metered service being enabled.
- No tag on a commit whose evidence was not independently checked.

## Rollback

Releases are reverted by a new commit that restores the previous verified state, never by
rewriting `main`. If a release is found to have weakened a safeguard, the revert is immediate and
the finding is recorded as a security issue, not a routine defect.

## Current status

No release has been tagged. The repository has no commit history yet; see
`docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` for the migration state.
