# GitHub Engineering Infrastructure

Recorded: 2026-12-25T08:05Z
Repository: https://github.com/Gcode79/Conductor (private, empty)
Local project: `C:\Users\josho\Conductor\Beta-0.2A`
Scope: zero-spend. No paid service activated, no live inference, no deployment, no benchmark
execution, no production activation.

**Addendum — 2026-12-31 (supersedes §0 and the gap list below where they conflict):**
the workflows HAVE executed since 2026-12-28 (regression suite green on
ubuntu-latest + windows-latest under the portable contained runner,
validate-definitions enforced in CI); actions are SHA-pinned;
`regression.yml` is zero-spend by construction (read-only token, no
installs/secrets). The account's $0 spending limit is a hard operator
constraint: when free Actions minutes exhaust, jobs refuse to start
rather than bill — that annotation means quota, not code failure.
Minute conservation + the $0 self-hosted pivot are codified in
`docs/HOUSEKEEPING.md` H11/H12. The dated sections below are the
2026-12-25 migration record, retained as history.

**Capability record — secret scanning / push protection (probed 2027-01-01; superseded by operator visibility change): PLAN_RESTRICTED → public-repo defaults.**
While this was a private, free-plan repository, secret scanning and push
protection were unavailable: `GET /repos/Gcode79/Conductor/secret-scanning/alerts`
returned 403 `Resource not accessible by integration` (dependabot alerts
likewise), and `security_and_analysis` was absent from the repo API
response — recorded at the time as `PLAN_RESTRICTED` under the $0
constraint (`docs/HOUSEKEEPING.md` H12), with no paid plan proposed. The
operator then made the repository **public**, which dissolves both halves
of that constraint: GitHub-hosted runners are free in standard minutes
(Windows included; the `conductor-win` self-hosted runner is no longer
needed), and GitHub enables secret scanning and push protection by
default for public repositories. (Read-back of `security_and_analysis`
through the integration token still returns nothing — the integration
lacks repo-admin scope — so enablement rests on GitHub's documented
public-repository defaults, not on a probe.) Defence in depth is retained
regardless: `.github/workflows/security.yml` (manual dispatch) scans
tracked files for high-confidence secret patterns, rejects tracked
key/env files and authorization artifacts, and asserts the
zero-dependency surface. Guarded by `test/claims-register.test.js`.

---

## 0. Status update — 2026-12-25T07:45Z

The migration is complete. Conductor is committed and pushed to `Gcode79/Conductor` at
`70adb9b7245309bfe48a4e26fe76b1c98ffc33fe`, branch `main`, 37,568 files, verified by an independent
fetch of the remote. Full detail in `docs/GITHUB-MIGRATION-REPORT.md` (that report file was later removed in the 2026-12-31 consolidation; the migration record now lives in this document's dated sections and git history — see also line ~140's contemporary note that it was never produced in the form §0 describes).

Authentication resolved into two separate mechanisms, which is why the earlier block cleared
without the connector:

| Mechanism | State |
| --- | --- |
| Abacus.AI GitHub App (connector) | authenticated as `Gcode79`, still **no repository access** (`404` on every repo-scoped call) |
| Local Git transport (Windows Credential Manager) | authenticated, **read and write**; `git push` exit 0 |
| GitHub CLI | not authenticated |

Consequence for this document: the capability matrix below remains accurate for every
connector-mediated capability. Items needing the connector API — Projects, issues, milestones,
labels, rulesets, branch protection, Dependabot, code scanning, secret scanning — stay `UNVERIFIED`
and were not created. Commit, branch and push moved to `AVAILABLE` through the Git transport.

Completed and verified this round:

| Item | Result |
| --- | --- |
| Initial commit | `70adb9b7...`, 37,568 files |
| Push to `origin/main` | exit 0, remote `HEAD` and `refs/heads/main` both `70adb9b7...` |
| Remote content verification | independent fetch: same SHA, same file count, 0 sensitive files |
| README test count | corrected to 645 tests / 644 pass / 0 fail / 1 skipped |
| Workflow dependencies | SHA-pinned (`checkout@11d5960a...`, `setup-node@49933ea5...`), no tag pins remain |
| Automatic execution | disabled — all four workflows `workflow_dispatch` only |
| Regression | 645 tests, 644 pass, 0 fail, 1 skipped, exit 0 |
| Session B freeze | `checked=16 changed=0` |
| Consumption markers | 4, unchanged |
| Sandbox residue | 0 |

Still outstanding, unchanged by the migration: no branch protection or ruleset enforcement exists,
so every control here is procedural; the four workflows have never executed; CI runs the suite
without the containment wrapper; and the key-material scan inside staged blobs was refused by the
safety gate and remains incomplete.

---

## 0.1 Historical status — 2026-12-25T07:2xZ

The Abacus.AI GitHub integration is now connected and authenticates as `Gcode79` (`get_my_info`
succeeded, user id 75772214). Access to the target repository is still blocked, so the migration
remains incomplete.

Verified this round:

| Check | Result |
| --- | --- |
| `get_my_info` | success, `login=Gcode79` |
| `get_repo Gcode79/Conductor` | `404 Not Found` |
| `list_my_repos(query="Conductor")` | `matched_count=0`, `total_searched=2` |
| `list_my_repos` (all) | only `Gcode79/Gcode79` and `Gcode79/umami`, both public |

The integration is installed but has not been granted access to `Gcode79/Conductor`. It can see two
public repositories and nothing else, so the private target is outside its installation scope. This
is a repository-access grant, not a credential problem: no token, helper or login is missing on the
Abacus side.

Blocked by this: items 3 (commit and push), 6 (Projects, issues, milestones, governance), 8 (remote
verification) and the remote half of item 9.

Completed this round despite the block:

- **Item 7a — README test count corrected.** `172 tests across 16 files` → `645 tests across 56
  suites: 644 pass, 0 fail, 1 skipped`, matching the measured suite.
- **Item 7b — workflow dependencies SHA-pinned.** `actions/checkout@v4` →
  `11d5960a326750d5838078e36cf38b85af677262`, `actions/setup-node@v4` →
  `49933ea5288caeca8642d1e84afbd3f7d6820020`, both resolved from the live tag refs and annotated
  with `# v4`. No tag-pinned `uses:` remains.
- **Item 5 — automatic execution disabled.** All four workflows now trigger on `workflow_dispatch`
  only; the `push`, `pull_request` and branch triggers were removed and replaced with a comment
  recording why. Verified by parsing each file: `triggers=['workflow_dispatch']` for all four, with
  `permissions={'contents': 'read'}` and every job bounded by `timeout-minutes`.

Regression after these changes: `npm test` → 645 tests, 644 pass, 0 fail, 1 skipped, exit 0.

Preservation after these changes: frozen manifest `OK=9866 FAILED=4` — the three pre-existing
deviations plus `README.md`, which is the authorized item 7a edit. Recorded, not rebaselined.
Session B freeze `checked=16 changed=0`. Consumption markers 4.

---

## 0.1 Blocking finding: the migration did not complete

This assignment was issued on the premise that secure migration into
`https://github.com/Gcode79/Conductor` had succeeded. It had not. Verified state at the start of
this turn:

| Check | Command | Result |
| --- | --- | --- |
| Git metadata in project | `ls -d .git` | absent |
| Inside a work tree | `git rev-parse --is-inside-work-tree` | `fatal: not a git repository` |
| Remotes | `git remote -v` | `fatal: not a git repository` |
| GitHub CLI auth | `gh auth status` | `You are not logged into any GitHub hosts` |
| Token in environment | name-only check for `GITHUB_TOKEN`/`GH_TOKEN` | none set |
| Credential helper | `git config --global --get credential.helper` | none |
| Remote reachable | `git ls-remote` (no prompt) | exit 0, **0 refs** |
| Remote visibility | unauthenticated `api.github.com/repos/Gcode79/Conductor` | `404` |

Interpretation: the repository exists, is private and is empty. No commit was ever created and
nothing was pushed. `docs/GITHUB-MIGRATION-REPORT.md` was therefore never produced.

Consequence for this assignment: every capability that requires an authenticated GitHub API call
could not be verified or configured. Those items are recorded as `UNVERIFIED` rather than assumed,
and no GitHub-side object (project, issue, milestone, label, ruleset, workflow run, release) was
created. Everything that can exist as a reviewed file in the working tree has been prepared.

The single unblocking action is operator authentication:

```bash
gh auth login --hostname github.com --git-protocol https --web
```

That is the only intervention requested. It is required because it is an interactive credential
flow that cannot be performed from this environment, and because no credential may be extracted,
invented or stored by the agent.

---

## 1. Capability and entitlement matrix

Classification: `AVAILABLE` (verified usable), `PLAN_RESTRICTED` (verified unavailable on plan),
`UNVERIFIED` (could not be checked without authentication), `REQUIRES_AUTHORIZATION` (usable but
gated on an operator decision).

| Capability | Classification | Basis |
| --- | --- | --- |
| Repository (private) | AVAILABLE | `ls-remote` exit 0 with 0 refs; unauthenticated API `404` |
| Git push / pull | UNVERIFIED | no authentication available |
| GitHub Actions | UNVERIFIED | cannot read plan entitlements or run history |
| GitHub Projects | UNVERIFIED | cannot create or list projects |
| Issues | UNVERIFIED | cannot create; templates prepared locally |
| Milestones | UNVERIFIED | cannot create; backlog prepared locally |
| Labels | UNVERIFIED | cannot create; label names referenced by templates |
| Pull requests | UNVERIFIED | cannot open; template prepared locally |
| Review requirements | UNVERIFIED | cannot read or set |
| Branch protection | UNVERIFIED | cannot read or set |
| Repository rulesets | UNVERIFIED | cannot read or set |
| Releases and tags | UNVERIFIED | cannot create; procedure prepared locally |
| Dependabot | UNVERIFIED | cannot read alerts configuration |
| CodeQL / code scanning | UNVERIFIED | cannot read; may be plan-restricted for private repos |
| Secret scanning | UNVERIFIED | cannot read; local pattern scan retained as defence in depth |
| Push protection | UNVERIFIED | cannot read |
| GitHub Copilot | UNVERIFIED | account-level, not observable here |
| Discussions | UNVERIFIED | cannot read or enable |
| GitHub Packages | UNVERIFIED | not needed; zero dependencies |
| Security advisories | UNVERIFIED | cannot read; referenced by `SECURITY.md` |
| Artifact attestations | UNVERIFIED | cannot read |
| Repository analytics | UNVERIFIED | cannot read |
| Any metered service | REQUIRES_AUTHORIZATION | not activated; no spend authorized |

No account upgrade was attempted and no paid service was activated. Because no metered service was
enabled, no financial restriction needed to be evaluated beyond the standing zero-spend rule.

---

## 2. Repository governance — prepared, not enforced

Prepared in the working tree:

| Artifact | Path | Purpose |
| --- | --- | --- |
| Ignore rules | `.gitignore` | excludes keys, authorization artifacts, env files, runtime state, ACL captures |
| Contribution standard | `CONTRIBUTING.md` | branch model, change requirements, verification, review separation |
| Security policy | `SECURITY.md` | private disclosure, scope, secret handling, containment stated precisely |
| Agent instructions | `AGENTS.md` | binding rules for any AI contributor, including reporting honesty |
| PR template | `.github/PULL_REQUEST_TEMPLATE.md` | mandatory evidence, acceptance criteria, safeguard impact, unverified claims |
| Issue templates | `.github/ISSUE_TEMPLATE/{defect,feature,security,provider-compatibility}.md` | risk classification and required evidence per type |
| Issue chooser | `.github/ISSUE_TEMPLATE/config.yml` | disables blank issues, routes security privately |
| ADRs | `docs/adr/0001`–`0004` | provider independence, single-use authorization, mechanical containment, independent acceptance |
| Release procedure | `docs/RELEASE-PROCESS.md` | milestone classification, preconditions, tagging, rollback |
| Roadmap backlog | `docs/ROADMAP-BACKLOG.md` | 11 milestones, 18 issues with acceptance criteria and risk |

Branch model defined: `main` (accepted state only), `feature/<slug>`, `fix/<slug>`,
`experiment/<slug>`.

**Enforcement status: none.** Branch protection, rulesets, force-push prevention, deletion
prevention and required reviews are all `UNVERIFIED` and therefore **not enforced**. The controls
in `CONTRIBUTING.md` and `docs/RELEASE-PROCESS.md` are procedural only. They are not represented
as enforced protection, and this document does not claim otherwise.

---

## 3. Continuous integration — prepared, not activated

Four workflows prepared under `.github/workflows/`:

| Workflow | Jobs | What it does |
| --- | --- | --- |
| `regression.yml` | `test` (ubuntu + windows, node 26), `syntax` | runs `node scripts/run-tests.js`; `node --check` over `src scripts test sandbox`; JSON parse validation |
| `integrity.yml` | `frozen-manifest`, `session-b-freeze` | verifies `baseline/freeze/r10-successor-immutable.sha256` allowing only the three documented deviations; verifies all 16 Session B freeze hashes |
| `security.yml` | `secret-patterns`, `dependency-surface` | nine high-confidence secret patterns over tracked files; rejects tracked key/env files and authorization artifacts; asserts zero dependencies |
| `acceptance.yml` | `acceptance-suite`, `benchmark-evidence` | verifies the acceptance suite freeze, runs it against fixture artifacts, validates recorded benchmark evidence and rejects a `VERIFIED` verdict that carries failures |

Least-privilege and bounds applied to all four: `permissions: contents: read` only, no secrets
referenced, no provider credentials, `timeout-minutes` 10–15, `concurrency` groups with
`cancel-in-progress`, `persist-credentials: false` on checkout, no artifact upload so retention is
not a factor.

**Activation status: not activated.** No workflow has run. Activation requires a push, which
requires authentication. The directive's condition — activate only after preventive zero-spend
containment is verified — is satisfied in design (no secrets, read-only token, no metered calls)
but cannot be demonstrated by a run until the repository has a commit.

**Action pinning: not SHA-pinned.** Actions are referenced by major version tag
(`actions/checkout@v4`, `actions/setup-node@v4`). Full-length commit SHA pinning is the stronger
control and is required before activation; it is recorded as an outstanding decision because
inventing SHAs would be fabrication. This is a real gap, not a stylistic one.

**Honest limitation on containment.** `package.json` pins absolute host paths
(`C:/Users/josho/Conductor/Beta-0.2A/*`) for the Node `--permission` wrapper, which do not exist on
a hosted runner. CI therefore invokes `node scripts/run-tests.js` directly, which means **CI
exercises the suite without the containment wrapper**. CI is a regression signal, not a containment
proof. Windows Sandbox containment and the elevated LOCAL SERVICE verification path cannot run on a
hosted runner, and no workflow claims they pass.

### 3.1 Workflow validation performed

The workflows were not merely written; their YAML and their job logic were exercised locally.

YAML parse and structural check (`python -c` with `yaml.safe_load` over all four workflows plus the
issue chooser): all parse; every job declares `timeout-minutes`; every workflow declares
`permissions: {contents: read}`. Tag-pinned actions were enumerated and are recorded above as a
gap.

Job logic dry runs:

| Job | Dry run | Result |
| --- | --- | --- |
| `acceptance-suite` | generated fixture artifacts, ran the frozen suite | `BENCHMARK_ACCEPTANCE_PASS`, `failed=0`, exit 0 |
| `benchmark-evidence` | validated all recorded `benchmark-execution.json` | `checked=12 bad=0` |
| `dependency-surface` | asserted zero dependencies | `dependencies=0 devDependencies=0`, exit 0 |
| `syntax` | `node --check` over a 40-file sample of `src scripts test sandbox` | `checked=40 fail=0` |
| `secret-patterns` | four high-confidence patterns over source, docs and governance files | 0 matches each |

What this does and does not establish: the job logic is correct against the current tree. It does
not establish that the workflows run on a hosted runner, because no workflow has been executed.


---

## 4. Project management — prepared, not created

The GitHub Project `Conductor Development` was **not** created; project creation requires
authentication. The full backlog it would contain is prepared in `docs/ROADMAP-BACKLOG.md`:
11 milestones, 18 issues, each with measurable acceptance criteria, dependencies, risk
classification (L/M/H) and required verification evidence.

Milestones: operational baseline preservation; comparative execution benchmarking; token and
resource optimization; duplicate tool-call prevention; context deduplication; automatic skill and
resource invocation; bounded recovery; universal provider compatibility; independent verification;
security qualification; commercial readiness.

No roadmap feature was implemented. `docs/ROADMAP-BACKLOG.md` is a backlog, not a delivery record.

---

## 5. Release management

Procedure established in `docs/RELEASE-PROCESS.md`. Milestone classification preserved and kept
distinct:

| Milestone | Classification |
| --- | --- |
| Beta 0.2B r46 | Accepted bounded operational baseline |
| r49c | Verified offline governed benchmark workflow |
| r49d | Prepared benchmark arms — **not** an executed live comparative benchmark |
| Commercial roadmap | Proposed future development |

No release was tagged and no production release was published. The repository has no commit
history, so there is nothing to tag. No historical commit was fabricated and no date was
backdated.

---

## 6. AI collaboration

`AGENTS.md` binds any agent or assistant to the same standards as a human contributor: no live
inference without a specific authorization, no secret handling, no safeguard relaxation, no
fabricated evidence, no self-approval, no self-certified acceptance. The workflow is
model-independent by construction — the rules live in repository files, not in a vendor's
configuration, so Abacus, Kilo, ChatGPT, Codex, Copilot and future platforms contribute under
identical constraints.

No new agent was enabled, no elevated access was granted and no metered inference was initiated.

---

## 7. Regression and preservation evidence

Regression suite, run this turn:

```
npm test
ℹ tests 645
ℹ pass 644
ℹ fail 0
ℹ skipped 1
exit 0
```

Frozen manifest:

```
sha256sum -c baseline/freeze/r10-successor-immutable.sha256
OK=9867 FAILED=3
```

The three failures are the documented deviations, verified individually against the manifest:

| File | Manifest | Actual |
| --- | --- | --- |
| `scripts/iso/file-broker.js` | `588cb921…` | `ab3f2899…` |
| `test/benchmarks.test.js` | `6298bfa8…` | `9a8958e0…` |
| `test/mechanical-limits.test.js` | `1198f7e0…` | `fef720eb…` |

The manifest was **not** regenerated. The deviations are recorded, not concealed.

Session B freeze: `checked=16 changed=0`.

Consumption markers: 4, unchanged. No authorization was consumed.

Protected local hashes unchanged, including `src/core/verifier.js` (`67b6f47f…`) and
`scripts/iso/ops-probe-run.ps1` (`28cf14a7…`).

---

## 8. Known limitations and unresolved findings

1. **Migration incomplete.** No commit, no push, no `docs/GITHUB-MIGRATION-REPORT.md`. Blocked on
   operator authentication.
2. **No GitHub-side object exists.** Project, issues, milestones, labels, rulesets, releases: none
   created. Everything is prepared as files.
3. **No enforcement.** Branch protection and rulesets are unverified, so all controls are
   procedural. Not represented as enforced.
4. **Workflows unactivated and not SHA-pinned.** Both are real gaps before activation.
5. **CI runs without the containment wrapper**, because `package.json` pins host-absolute paths.
6. **Sandbox process residue: 4.** `WindowsSandboxRemoteSession.exe` (5700),
   `WindowsSandboxServer.exe` (17068), `vmwp.exe` (17164), `vmmemWindowsSandbox` (6044) remain from
   the benchmark control run that was stopped when this assignment began. A force-kill by name was
   refused by the safety gate because it could terminate unrelated sandbox or VM work, and the
   refusal was respected rather than worked around. These are idle processes, not an active
   benchmark; no inference is running. Cleaning them requires an explicit operator instruction
   naming the action.
7. **`README.md` documentation drift.** It states "172 tests across 16 files"; the suite is 645
   tests. Recorded rather than silently edited, because changing it is outside this assignment's
   scope.
8. **Provider billing unverified.** A reported `$0.00` remains a reported figure.
9. **Secret-scanning coverage is local only.** Nine high-confidence patterns plus tracked-file
   checks. This does not replace GitHub secret scanning or push protection, whose availability is
   unverified.
10. **Large tree.** 45,202 files outside `session-state`, dominated by `evidence/benchmark-runs/`
    (28,864) and `fixtures/isolated/` (10,616, including 3,550 `auth.key` files of 32 bytes each).
    Staging strategy is an operator decision; `.gitignore` excludes key material by pattern, but
    the fixture tree itself is not excluded.

---

## 9. Files created this turn

| Path | Purpose |
| --- | --- |
| `.gitignore` | secret and runtime exclusion rules |
| `CONTRIBUTING.md` | contribution standard |
| `SECURITY.md` | security policy |
| `AGENTS.md` | agent operating instructions |
| `.github/PULL_REQUEST_TEMPLATE.md` | PR evidence template |
| `.github/ISSUE_TEMPLATE/defect.md` | defect template |
| `.github/ISSUE_TEMPLATE/feature.md` | feature template |
| `.github/ISSUE_TEMPLATE/security.md` | security finding template |
| `.github/ISSUE_TEMPLATE/provider-compatibility.md` | provider compatibility template |
| `.github/ISSUE_TEMPLATE/config.yml` | issue chooser configuration |
| `.github/workflows/regression.yml` | regression and syntax CI |
| `.github/workflows/integrity.yml` | frozen manifest and Session B freeze CI |
| `.github/workflows/security.yml` | secret pattern and dependency surface CI |
| `.github/workflows/acceptance.yml` | acceptance suite and benchmark evidence CI |
| `docs/adr/0001-provider-independent-execution-governance.md` | ADR |
| `docs/adr/0002-deny-by-default-single-use-authorization.md` | ADR |
| `docs/adr/0003-mechanical-containment-host-broker-egress.md` | ADR |
| `docs/adr/0004-independent-acceptance-separate-from-implementation-tests.md` | ADR |
| `docs/RELEASE-PROCESS.md` | release procedure |
| `docs/ROADMAP-BACKLOG.md` | project backlog |
| `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` | this record |

No existing file was modified. No frozen manifest, protected artifact, configuration or
authorization was touched.

---

## 10. Outstanding decisions for the operator

1. Authenticate `gh` so migration can complete and GitHub-side objects can be created.
2. Decide whether the 3,550 fixture `auth.key` files and the 28,864-file benchmark evidence tree
   are tracked, partially tracked, or excluded.
3. Authorize SHA pinning of the four workflows' actions before activation.
4. Decide whether to clean the 4 residual sandbox processes.
5. Confirm licensing remains all-rights-reserved for original Conductor code (no new license introduced).


---

## Addendum — 2026-12-28 (license cleanup + regression activation)

- Licensing: root `LICENSE` added for original Conductor code (Copyright (c) 2026 Gcode79); `docs/licensing-and-provenance.md` corrected (ECC-derived config acknowledged; OpenCode and Node.js verified upstream). Superseded the same day by the operator-directed full purge to all-rights-reserved — see `docs/INTEGRITY-SUCCESSOR.md` addendum. `inventories/licensing/licensing-inventory.md` retained as the historical Beta 0.1 record, marked superseded.
- Regression workflow: `push`/`pull_request` triggers enabled and the suite now runs through `scripts/run-contained.js` (portable Node --permission containment; windows-latest runs the direct in-process runner pending investigation of an instant contained-child exit (exit 7) there). Zero-spend properties unchanged (no secrets, read-only token, no installs, offline). `acceptance`, `integrity`, and `security` remain `workflow_dispatch` only pending separate review.
- The r10 successor manifest remains a frozen historical record (see `docs/INTEGRITY-SUCCESSOR.md`); it was not regenerated.
