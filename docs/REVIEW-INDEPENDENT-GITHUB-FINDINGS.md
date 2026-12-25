# Independent GitHub Review — Findings and Corrections

Recorded: 2026-12-24
Review branch: `review/independent-github-findings`
Base: `main` at `30f19e7886feed44ab7f7cef12f04c4f0d7e59c1`
Scope: zero-spend. No history rewrite, no force-push, no credential rotation, no frozen benchmark
file altered, no manifest regenerated, no benchmark session launched, no development phase started.

This report answers the seven findings raised in the independent review. Each section states what was
checked, the method, the result, and what remains unverified.

---

## 1. Tracked authorization artifacts

### 1.1 What they are

Both files are 763-byte JSON records with an identical 15-field schema:

| Field | Type | Note |
| --- | --- | --- |
| `artifact`, `schemaVersion`, `runId`, `status` | string / number | identity and lifecycle |
| `routeId`, `providerModelId`, `endpoint` | string | provider route identifiers |
| `maxCalls`, `deadlineMs` | number | 5 calls, 120000 ms |
| `approvedAt`, `expiresAt` | string | ISO-8601 validity window |
| `pricingArtifact`, `pricingArtifactSha256` | string | pricing record reference and digest |
| `nonce` | string, 64 hex | anti-replay value |
| `mac` | string, 64 hex | HMAC-SHA256 over the canonical record |

No field holds key material, a bearer token, a password or a provider credential. The `mac` is a keyed
digest: it proves the record was minted by a holder of the signing key, and it cannot be reversed into
that key. The `nonce` is a random anti-replay value, not a secret.

### 1.2 Sensitivity

Low, and bounded. The records disclose which provider route was authorized
(`kilo/nvidia/nemotron-3.5-super-vl:free`), the gateway endpoint, a call budget, and two timestamps.
They disclose no credential and no customer data. They are not reusable: each is single-use, bound to
one `runId`, time-boxed, and consumed by a marker file.

### 1.3 Historical validity

Verified by recomputing each MAC with the repository's own canonicalisation
(`src/harness/qualification-authorization.js`, `canonical()` + HMAC-SHA256) against the local signing
key, compared in constant time. Values were never printed.

| Artifact | `status` | Validity window | Expired | MAC verifies | Consumed |
| --- | --- | --- | --- | --- | --- |
| `kilo-anonymous-qualification-authorization.json` | `APPROVED` | 2026-12-24T18:29:57Z → 19:29:57Z | yes | yes | yes, marker `cb7adea1…` at 18:32:50Z |
| `kilo-anonymous-qualification-authorization.PENDING.json` | `APPROVED` | 2026-12-24T13:12:53Z → 14:12:53Z | yes | yes | yes, marker `4cfd1b57…` at 13:13:14Z |

Both are authentic, both are expired, and both were consumed. Neither can authorize anything now: the
MAC is valid but the window is closed and the consumption marker blocks reuse. The `.PENDING` suffix
is a filename convention only; the record's own `status` is `APPROVED`, and its consumption marker
proves it was used.

### 1.4 Reconciliation of the migration report's exclusion claims

The migration report was accurate about the patterns it named and imprecise in one summary row. Both
statements are now reconciled:

| Report claim | Actual | Verdict |
| --- | --- | --- |
| §4: `evidence/benchmark-authorization/`, `evidence/qualification-consumption/`, `**/consumption/*.json` → 0 staged | 0 staged | accurate |
| §5: `evidence/benchmark-authorization/` excluded as "MAC-signed live authorizations" | excluded | accurate |
| §6: "Authorization artifacts in remote tree → 0" | 2 MAC-signed qualification authorizations are tracked and present remotely | **over-broad wording, corrected** |

The two tracked records are not in `evidence/benchmark-authorization/`; they sit directly in
`evidence/`. They were committed deliberately, because they are the audit trail of authorizations that
were actually consumed and they contain no secret. The §6 row conflated "the excluded authorization
directory" with "all authorization artifacts". The row has been corrected in
`docs/GITHUB-MIGRATION-REPORT.md` to name the directory and to state the two tracked records
explicitly. No file was removed and no history was rewritten.

The `security.yml` "Reject authorization artifacts" step is consistent with this: it rejects
`benchmark-authorization/` and `qualification-consumption/` and does not reject the two audit records.

---

## 2. Credential exposure in committed files and history

Method: read-only, no key value materialised, transmitted or printed. All scans run against the Git
object database and index, not against a copy of any secret.

| Scan | Method | Coverage | Result |
| --- | --- | --- | --- |
| High-confidence token patterns | `git grep --cached -lIE`, nine patterns | **all** tracked files, no path exclusions | 0 matches, `rc=1` (no match) for every pattern |
| Key material in blobs | `git grep --cached -l -F -f evidence/qualification-authorization.key` | all tracked blobs | 0 matches, `rc=1` |
| Per-commit history | `git grep -lIE` at each `git rev-list --all` commit | 2 commits, 5 patterns | 0 matches in both commits |
| Tracked key/env files | `git ls-files` + pattern | all tracked paths | 0 |
| Tracked authorization dirs | `git ls-files` + pattern | all tracked paths | 0 |

The key-material scan closes the residual risk recorded in the migration report §4. The earlier
attempt was refused because it wrote hex and base64 encodings of the key to a temporary file. The
replacement passes the key file directly as grep's pattern file (`-f <keyfile>`), so the key is never
copied, encoded, or written anywhere. The key is 32 raw bytes with no newline, so it forms exactly one
fixed-string pattern. Result: the key's bytes appear in no committed blob.

Patterns scanned: `BEGIN [A-Z ]*PRIVATE KEY`, `ghp_`, `gho_`, `github_pat_`, `sk-`, `AKIA`, `xox[baprs]-`,
`AIza`, `nvapi-`.

Residual, stated plainly: this is a pattern scan, not entropy analysis. A credential in an
unrecognised format would not be caught. GitHub secret scanning and push protection remain
`UNVERIFIED` on this plan and are not claimed as active.

---

## 3. Integrity workflow: documented-deviation handling

### 3.1 Defect

`integrity.yml` hard-coded three deviation paths in the workflow body. The repository has four
deviations, because `README.md` was legitimately changed by the authorized test-count correction. The
job would therefore have failed with `undocumented deviation: README.md` on its first run. The
hard-coded list was also the only control: any hash change to a listed path would have passed, because
the check compared paths and never hashes.

### 3.2 Correction

Deviations now come from `baseline/freeze/documented-deviations.json`, which pins, per path:

- `recordedSha256` — the hash in the frozen manifest
- `acceptedSha256` — the single accepted current hash
- `rationale` and `authorization` — why the deviation exists and what permitted it

The job tolerates a deviation only when the path is listed **and** the current file hash equals
`acceptedSha256`. An unlisted path fails. A listed path whose content changes again fails. The frozen
manifest is read, never regenerated, and no hash is accepted by default.

`sha256sum` exit codes are now distinguished: `0` fully matched, `1` at least one entry failed,
anything else is reported as a scanner error and fails the job rather than being read as clean.

### 3.3 Verification

Executed locally against the real tree and against synthetic failure inputs:

| Case | Expected | Observed |
| --- | --- | --- |
| Real tree, 9870 entries, 4 deviations | pass, 4 accepted | `accepted=4 unexpected=0`, `rc=0` |
| Listed path with a wrong `acceptedSha256` | fail | `::error::deviation hash not accepted for README.md`, `rc=1` |
| Unlisted deviating path | fail | `::error::undocumented deviation: src/core/verifier.js`, `rc=1` |

---

## 4. Security workflow: coverage, scanner errors, and history

### 4.1 Defects

1. The scan excluded `*.md` and `.github/*`, so documentation, configuration and workflow scripts were
   never scanned.
2. Every scanner invocation ended in `2>/dev/null || true`, so a scanner failure was indistinguishable
   from a clean result. A broken `git grep` would have produced a green job.
3. The job was described as covering "the working tree and the commit range" but only ever scanned the
   working tree. No historical scan existed.

### 4.2 Correction

- **Coverage.** No path exclusions. `git grep -lIE "$p" -- .` runs over every tracked file, including
  documentation, configuration and scripts. Exceptions, if ever needed, must be added to
  `baseline/security/secret-scan-allowlist.json` as an explicit `pattern` + `path` pair with a reason.
  The list is currently empty.
- **Scanner errors.** Exit codes are handled explicitly: `0` = match, `1` = clean, anything else =
  scanner error. Scanner errors are counted, reported with `::error::`, and fail the job. The
  `git ls-files | grep` steps use the same three-way handling instead of `|| true`.
- **History.** A separate job, `secret-patterns-history`, checks out at `fetch-depth: 0` and scans every
  commit from `git rev-list --all`. It is named and reported separately, and it states that its
  coverage is limited to the refs fetched. A working-tree result is never presented as a historical
  result.

### 4.3 Verification

| Case | Expected | Observed |
| --- | --- | --- |
| Working-tree scan, all tracked files | clean | 9 patterns `clean`, `matches=0 unexpected=0`, `rc=0` |
| Tracked key/env file check | clean | `clean: no tracked key or environment file`, `rc=0` |
| Tracked authorization dir check | clean | `clean: no tracked authorization artifact`, `rc=0` |
| Invalid regex (scanner error) | non-clean, distinct code | `git grep` returns `128`, routed to the scanner-error branch |

---

## 5. Benchmark evidence: unavailable, not verified

`acceptance.yml`'s `benchmark-evidence` job read `sandbox/results`, which is generated output and
gitignored. In a clean checkout the directory is absent, and the job printed
`no results directory; nothing to validate` and exited `0`. A green check therefore implied that
benchmark evidence had been validated when nothing had been read.

Corrected: the job now emits an explicit machine-readable status and never claims a verdict.

| Condition | Emitted status |
| --- | --- |
| `sandbox/results` absent | `BENCHMARK_EVIDENCE=UNAVAILABLE` + `::warning::` |
| Directory present, no `benchmark-execution.json` | `BENCHMARK_EVIDENCE=UNAVAILABLE` + `::warning::` |
| Artifacts present | `BENCHMARK_EVIDENCE=PRESENT checked=N bad=M` |

Both branches were executed. With no results directory the job prints
`BENCHMARK_EVIDENCE=UNAVAILABLE` and exits `0` without claiming verification. Against the local
working tree it prints `BENCHMARK_EVIDENCE=PRESENT checked=12 bad=0`.

**In the committed repository, benchmark evidence is unavailable.** No `benchmark-execution.json`
artifact is tracked: `git ls-files | grep -c benchmark-execution.json` → `0`. The 3,843 tracked JSON
files under `evidence/benchmark-runs/` are all `result.json`, a different artifact. No benchmark
verdict is claimed by this review, and none should be inferred from a green acceptance job.

---

## 6. Read-only repository inventory

Method: `git ls-files` over the index at `HEAD`, plus blob-hash grouping via `git ls-files -s`. Nothing
was deleted, moved or rewritten.

Total tracked files: **37,572** (`git ls-tree -r HEAD --name-only | wc -l`).

| Category | Files | Share |
| --- | --- | --- |
| `evidence/` (benchmark runs, ledgers, traces, probes) | 29,566 | 78.7% |
| `test/` (suites and test fixtures) | 4,234 | 11.3% |
| `fixtures/` (isolated fixture trees) | 3,436 | 9.1% |
| `docs/` | 109 | 0.3% |
| `scripts/` | 79 | 0.2% |
| root and other | 50 | 0.1% |
| `sandbox/` (fixtures and manifests) | 35 | 0.1% |
| `src/` (source code) | 30 | 0.1% |
| `baseline/` (freeze manifests) | 23 | 0.1% |
| `.github/` (workflows, templates) | 10 | 0.03% |

Source code is 30 files. Evidence is 29,566. The repository is an evidence archive with a small
implementation inside it, and any size or clone-time concern is an evidence concern.

### 6.1 Duplication

8,600 unique blobs back 37,572 files, so **28,972 paths are redundant copies** of content already
present elsewhere in the tree. That is **77.1% of paths** (28,972 / 37,572). It is a path-share
figure, not a disk-storage saving: Git stores one object per unique blob, so the repeated copies cost
tree entries, not object bytes.

| Copies | Content | Where |
| --- | --- | --- |
| 3,849 | `workspace/src/clamp.js` | one per `evidence/benchmark-runs/*` run directory |
| 3,849 | `workspace/test/clamp.test.js` | same |
| 3,849 | `workspace/README.md` | same |
| 2,494 | `workspace/PROMPT.md` | same |
| 1,848 | `dispatch-1.jsonl` | same |
| 1,242 | `dispatch-3.jsonl` | same |
| 954 | `dispatch-1.jsonl` | same |
| 935 | `raw.jsonl` (empty blob) | same |
| 582 | `fixtures/isolated/authz-*/consumed/*.json` | fixture consumption markers |

Cause: each benchmark run directory embeds a full copy of the fixture workspace it ran against. The
copies are byte-identical, so Git stores one blob per unique content and the cost is tree entries, not
object storage. This is duplication of paths, not of objects.

Recommendation, not applied: a future run layout could reference a single fixture tree by digest
instead of copying it per run. That is a change to benchmark output structure and is out of scope here;
it would touch frozen benchmark configuration and needs separate authorization. No file was deleted.

Independent sample corroboration: the review found 3,844 `evidence/benchmark-runs` child directories
and, across six sampled runs, 41 blob paths backed by 23 unique blobs, including identical copies of
`workspace/README.md`, `workspace/src/clamp.js` and `workspace/test/clamp.test.js` in all six, with
`result.json` hashes differing. The local count of `workspace/src/clamp.js` copies is also 3,844,
which agrees. The sample is a sample, not a full independent inventory; the local `git ls-files -s`
grouping remains the full count.

### 6.2 Additive content-addressed evidence architecture — proposal only

Not implemented. Nothing was deleted, relocated or rewritten.

Proposal: keep every existing run directory and path exactly as it is, and add a content-addressed
index beside it.

1. `evidence/index/blobs/<sha256>` — one file per unique blob, written once, never rewritten.
2. `evidence/index/runs/<runId>.json` — per-run manifest mapping each historical path to its blob
   digest, so a run is reconstructible without the copies.
3. `evidence/index/roots.json` — a Merkle root over the run manifests, pinned in the freeze allowlist
   so the index itself is verifiable.

Properties: purely additive (historical paths keep resolving), verifiable (every entry is a digest),
and reversible (the index can be discarded without touching evidence). It changes benchmark output
structure, so it needs separate authorization and must not land before the frozen benchmark is
qualified. No deletion or history rewrite is proposed at any point.

---

## 7. Branch protection and CI inactivity

| Item | State | Evidence |
| --- | --- | --- |
| Branch protection | `UNAVAILABLE`, not enforced | `GET /branches/main/protection` → `403`, needs `administration=read`, which the App does not hold |
| Repository rulesets | `UNAVAILABLE`, not enforced | `GET /rulesets` → `403`, "Upgrade to GitHub Pro or make this repository public" |
| Required reviews | `UNAVAILABLE`, not enforced | same as branch protection |
| Force-push protection | not enforced | nothing prevents a force-push to `main` |
| Labels | `AVAILABLE`, 3 created | `POST /labels` → `201` for `risk:high`, `risk:medium`, `risk:low` |
| Milestones | `AVAILABLE`, 11 created | `POST /milestones` → `201` for M1–M11 |
| Issues | `UNAVAILABLE` | `GET /issues` → `403`, needs `issues=read`, which the App does not hold |
| Projects (classic) | `UNAVAILABLE` | `GET /projects` → `404` |
| CI triggers | `workflow_dispatch` only, all four workflows | parsed from each workflow's `on:` block |
| CI permissions | `contents: read` on all four | parsed from each workflow |
| CI executions | none, ever | no run has been dispatched |

All four workflows (`acceptance`, `integrity`, `regression`, `security`) remain manual-dispatch only.
Automatic execution stays disabled until preventive zero-spend containment is established and
verified. Re-enabling `push` or `pull_request` triggers is a separate, reviewed change and was not made
here.

Branch protection and rulesets cannot be reconciled further: the connector now holds a repository
grant, but the App's permission set excludes `administration`, and rulesets are unavailable on a free
private repository. Both are recorded as unavailable rather than assumed either way. Every control in
`CONTRIBUTING.md` therefore remains procedural.

---

## 8. Corrections applied on this branch

| File | Change |
| --- | --- |
| `baseline/freeze/documented-deviations.json` | new: hash-pinned deviation allowlist, 4 entries |
| `baseline/security/secret-scan-allowlist.json` | new: explicit exception list, empty |
| `.github/workflows/integrity.yml` | deviations read from the allowlist; hash equality enforced; `sha256sum` exit codes distinguished |
| `.github/workflows/security.yml` | full tracked-file coverage; scanner errors separated from clean; separate history job |
| `.github/workflows/acceptance.yml` | benchmark evidence reported as `UNAVAILABLE` instead of a silent pass |
| `docs/GITHUB-MIGRATION-REPORT.md` | §6 authorization row corrected; §5.1 added |
| `docs/REVIEW-INDEPENDENT-GITHUB-FINDINGS.md` | this report |
| `baseline/freeze/documented-deviations.json` | schema 2: manifest digest and entry count pinned |
| `baseline/security/authorization-artifacts.json` | new: scoped authorization inventory, 2 pinned records |
| `.github/workflows/integrity.yml` | manifest digest, format and count pinned; every outcome accounted for |
| `.github/workflows/security.yml` | history enumeration fail-closed; authorization scope explicit |
| `.github/workflows/acceptance.yml` | `BENCHMARK_ACCEPTANCE` marker; `PASS` only on independent validation |
| `docs/ROADMAP-BACKLOG.md` | materialization status recorded |
| `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` | verified connector permission matrix |

Not changed: the frozen manifest, `evidence/session-b-freeze.json`, any file under `baseline/freeze/`
other than the new allowlist, any benchmark configuration, any historical authorization record.

## 9. Verification performed

| Check | Result |
| --- | --- |
| Workflow YAML parses | 3/3 files, expected job sets |
| Embedded shell blocks pass `bash -n` | 10/10 blocks |
| Integrity step, real tree | `accepted=4 unexpected=0`, `rc=0` |
| Integrity step, wrong accepted hash | `rc=1` |
| Integrity step, unlisted path | `rc=1` |
| Security working-tree scan | `matches=0 unexpected=0`, `rc=0` |
| Security key/env and authorization checks | clean, `rc=0` |
| Acceptance evidence, absent directory | `BENCHMARK_EVIDENCE=UNAVAILABLE`, `rc=0` |
| Acceptance evidence, present directory | `BENCHMARK_EVIDENCE=PRESENT checked=12 bad=0` |
| Frozen manifest | `OK=9866 FAILED=4`, unchanged, not rebaselined |
| Session B freeze | `checked=16 changed=0` |
| Regression suite | 645 tests, 644 pass, 0 fail, 1 skipped |
| Integrity negative controls | 11/11 as expected (9 rejected, 2 accepted) |
| History guard negative controls | 3/3 rejected |
| Authorization inventory controls | 5/5 as expected |
| Evidence classification controls | 5/5 as expected |

## 10. Unverified and out of scope

1. Branch protection, rulesets and required reviews: `403` — the App lacks `administration`, and
   rulesets need GitHub Pro or a public repository.
2. GitHub secret scanning, push protection, CodeQL, Dependabot: plan entitlements unreadable.
3. Issues and Projects: `403` and `404` — the App lacks `issues`, and classic Projects are not exposed.
4. Entropy-based secret detection: not performed; pattern scan only.
5. Benchmark evidence: unavailable in the committed tree, and no benchmark session was launched.
6. Content-addressed evidence index: proposed in §6.2, not implemented.

---

## 11. Second review round — PR #1 findings and resolutions

The independent review posted on pull request #1
(https://github.com/Gcode79/Conductor/pull/1#pullrequestreview-6505652651) raised four findings
against commit `3e3d37ea24631e4d08188349ed0920b663017c87`. All four are resolved on this branch.
No merge, no workflow dispatch, no history rewrite and no file deletion was performed.

### 11.1 Integrity fail-closed (high) — resolved

Previously `sha256sum -c` exit `1` was accepted whenever no line contained `FAILED`, so an empty or
malformed manifest, or an unparsed diagnostic, could pass. The step now pins the manifest's own digest
and entry count in `baseline/freeze/documented-deviations.json` (`manifestSha256`, `manifestEntries`),
validates every manifest line against `^[0-9a-f]{64}  .+$`, rejects duplicate paths, requires each
deviation's `recordedSha256` to equal the manifest record, parses every verifier line as `OK` or
`FAILED`, reconciles `ok + failed` to the entry count, reconciles the verifier's own summary warning to
the parsed failure count, and requires every `FAILED` path to be a documented deviation whose current
hash equals `acceptedSha256`.

Negative controls, all rejected: empty manifest, malformed manifest line, substituted manifest (digest
pin), accepted-hash mismatch, unparsed diagnostic, warning-count mismatch, `rc=1` with no parsed
failure, `rc=0` with a parsed failure, undocumented deviation. Positive controls pass: real tree
`ok=9866 failed=4 accepted=4 errors=0 rc=0`; matching accepted hash `rc=0`; clean `rc=0`.

### 11.2 History enumeration fail-closed (high) — resolved

`git rev-list --all` had no checked exit status. The step now checks the exit code, rejects an empty
enumeration, rejects any line that is not a 40-hex commit id, and reconciles the number of scans
performed to `commits × patterns`. Negative controls rejected: empty enumeration, enumeration error
(`rc=128`), malformed commit id. Positive: `commits enumerated: 3`, `scans performed: 27 expected: 27`,
clean.

### 11.3 Authorization inventory (medium) — resolved

The previous expression matched only two directory names. The scope is now stated explicitly in
`baseline/security/authorization-artifacts.json`: `benchmark-authorization/`, `qualification-consumption/`
and `evidence/*authorization*.json`. The two historical records are accepted by exact path and pinned
digest; any other in-scope artifact, a changed digest, or a missing allowlisted record fails.

| Artifact | Pinned SHA-256 | Status | Consumed |
| --- | --- | --- | --- |
| `evidence/kilo-anonymous-qualification-authorization.json` | `f2461fb2...` | `APPROVED`, expired | yes |
| `evidence/kilo-anonymous-qualification-authorization.PENDING.json` | `714a2a8b...` | `APPROVED`, expired | yes |

Negative controls rejected: unexpected in-scope artifact, new consumption marker, missing allowlisted
record, changed allowlisted hash. Positive: `accepted=2 unexpected=0 rc=0`.

Scope limit, stated plainly: this is a path-and-digest inventory. It is not proof that every raw or
encoded key representation is absent, and no key material is handled in CI.

### 11.4 Evidence classification (medium) — resolved

`BENCHMARK_EVIDENCE=UNAVAILABLE` previously exited `0` with no distinct acceptance marker. The job now
emits `BENCHMARK_ACCEPTANCE=NOT_EVALUATED` as an informational notice when evidence is absent, and
`BENCHMARK_ACCEPTANCE=STRUCTURE_ONLY` when evidence is present but carries no independent validation.
Only an artifact declaring `independentValidation` with a verifier and a 64-hex digest yields
`BENCHMARK_ACCEPTANCE=PASS`. Malformed artifacts and a verified verdict containing a failed step yield
`BENCHMARK_ACCEPTANCE=FAIL` and `rc=1`.

Controls: absent → `NOT_EVALUATED` `rc=0`; present without validation → `STRUCTURE_ONLY` `rc=0`;
independently validated → `PASS` `rc=0`; verified verdict with a failed step → `FAIL` `rc=1`;
malformed → `FAIL` `rc=1`.

### 11.5 Inventory correction — accepted

The review is right that 28,972 repeated paths is a path share, not a storage saving. §6.1 now states
77.1% of paths explicitly and separates path duplication from object storage. The reviewer's sample
(3,844 `evidence/benchmark-runs` child directories; 41 blob paths and 23 unique blobs across six
sampled runs) is consistent with the local count of 3,844 `workspace/src/clamp.js` copies. The sample
is a sample, not a full independent inventory; the local `git ls-files -s` grouping remains the full
count.

### 11.6 Additive content-addressed evidence architecture — proposal only

Not implemented. Nothing was deleted, relocated or rewritten. See §6.2 for the proposal and its
authorization boundary.
6. Content-addressed evidence index: proposed in §6.2, not implemented.
6. Duplication reduction: identified only; no file deleted.
