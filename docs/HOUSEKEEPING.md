# Repository Housekeeping — Spec of Record

**Status:** authored 2026-12-29. Housekeeping was approved in working
discussion earlier (2026-12-28) but no spec ever landed in the tree:
an exhaustive search this date (working tree, full git history,
GitHub issues/PRs) found no file, commit, or issue naming it. This
document is therefore the spec of record. Items marked DONE are
implemented; items marked GATED need an explicit operator decision
because they collide with preservation doctrine (below).

## Preservation constraints (non-negotiable inputs)

- `.gitignore` already records the doctrine: frozen integrity
  manifests, accepted checkpoints, freeze records and non-sensitive
  verification evidence are tracked *deliberately* (`docs/CHECKPOINT-*.md`,
  `baseline/freeze/*.sha256`, evidence bundles). Housekeeping must not
  delete or untrack evidence of record.
- `docs/INTEGRITY-SUCCESSOR.md` records that the v3–v12 evidence
  packages were rebuilt and redacted deliberately; any removal there
  requires a successor-manifest update, not a tidy-up.
- Paths under `scripts/iso/` and `evidence/` are referenced by tests,
  CI, docs and fingerprint records. Renaming/moving is a breaking
  change requiring a reference sweep, not a folder shuffle.

## Inventory (2026-12-31 post-consolidation, `git ls-files`)

| Area | Tracked files | Notes |
|---|---|---|
| `evidence/` | 374 | Evidence of record; see constraints. Trial-output bulk moved to the artifact store (H6) |
| `test/` | 4,262 | Mostly fixtures (`test/fixtures/` seeds; scratch roots gitignored) |
| `fixtures/` | 34 | Seed fixtures only — 3,405 committed mkdtemp scratch files removed 2026-12-31 (H11) |
| `docs/` | 37 (29 `.md`) | Living doctrine/specs only; 85 stale docs removed 2026-12-31 (H11) |
| `scripts/` | 103 | incl. `scripts/iso/` legacy benchmarking tooling |
| `benchmark-workspace/` | 11 | Tracked broker/evidence JSON (deliberate) |
| `artifacts/` | 0 (gitignored) | F-03 store: `benchmark-runs/` trial outputs, pinned by `baseline/freeze/benchmark-runs-artifact-manifest.json` |
| **Total** | **4,964** | Pre-F-03 total was 37,595; 2026-12-29 inventory was 8,432 (see git history) |

## Items

### H1 — Docs index (`docs/INDEX.md`) — DONE 2026-12-29
Curated map of the living docs vs the archival series, so the 50-file
checkpoint run and one-off reports stop being undiscoverable.

### H2 — `scripts/iso/` catalog (`scripts/iso/README.md`) — DONE 2026-12-29
Grouped catalog of `scripts/iso/` (75 files at F-03). No moves/renames (see H7).

### H3 — Ignore test-scratch leakage — DONE 2026-12-29
`.gitignore` additions for reproducible scratch that tests regenerate:
`evidence/tier-transport-test/` (appeared untracked after suite runs)
and `probe-body.json` (operator direct-call probe bodies saved in the
repo root). Already-tracked files are unaffected by design.

### H4 — Test-run churn on tracked evidence — DONE 2026-12-29
Option (a) implemented: the eight affected suites
(`contracts-f-g`, `kilo-adapter`, `model-tier-registry`,
`opencode-adapter`, `regressions`, `runtime`,
`acceptance-corrections`, `contracts-resources`) now write their
ledger scratch to the gitignored `session-state/iso/` tree (the
containment-gate precedent; all already `rmSync`'d their dirs in
`beforeEach`, so no fixture semantics changed), and the 14 tracked
leftover files under `evidence/{adapter,contract,kilo,regression,
runtime,resource}-test/` were removed. Verified: full battery green
with zero `evidence/` churn in `git status` afterwards (no restore
step). `test/fixtures/tmp-*/` also ignored for crash residue.
Correction (2026-12-31 audit): one churn source survived H4 —
`test/prerequisites.test.js` kept writing ledgers to tracked
`evidence/prereq-test/` on every run. Redirected to the gitignored
`fixtures/isolated/prereq-test` scratch root and the tracked churn
files removed; battery now leaves `git status` clean (verified).

### H5 — Checkpoint series consolidation — INDEXED; physical step declined
50 `docs/CHECKPOINT-0.2B*.md` files (r2–r49b). Additive indexing (H1)
groups them in `docs/INDEX.md`. Physical consolidation was **not**
executed under F-03: accepted checkpoints are tracked deliberately
(preservation constraint 1), carry external fingerprint references,
and total 50 small files — consolidating them buys no measurable repo
scale. Revisit only on an explicit operator override naming the
checkpoint series.

### H6 — `evidence/` bulk reduction via artifact store — DONE 2026-12-29 (F-03)
The bulk was `evidence/benchmark-runs/` (29,170 tracked trial-output
files, ~12.9 MB content), not the v3–v12 zips (13 files / 2.9 MB,
still tracked as evidence of record). Executed per doctrine:
successor-manifest regeneration and re-verification as **new dated
files** (`baseline/freeze/successor-20261229-*` via parameterized
`build-successor-manifest.js`; frozen r10 attestation untouched), the
migrated tranche pinned by
`baseline/freeze/benchmark-runs-artifact-manifest.json` (resealed to
the 29,170 tracked files; re-hashed clean post-move via
`benchmark-artifacts.js verify`; `normalize` repairs CRLF worktree
bytes), writer
redirected to the gitignored `artifacts/` store. Tracked total:
37,595 → 8,432. Deviation record: `INTEGRITY-SUCCESSOR.md` addendum
2026-12-29 (F-03). Procedure: `docs/ARTIFACT-STORE.md`.

### H7 — `scripts/iso/` reorganization — CATALOGUED; moves deferred
75 files referenced by path from tests, CI workflows, docs and run
records. Catalogued in H2. Physical moves deferred: they save zero
files (repo-scale unaffected) and require a reference sweep budgeted
as its own change. Revisit if the directory becomes unwieldy.

### H8 — Onboarding install levels — both kept; framing deferred to finish line
Operator decision 2026-12-30: keep both install levels. `--skills-only`
writes the knowledge layer only (`skills/` + `instructions/`; advisory —
no dispatch, no acceptance enforcement). Full `--apply` adds the
`conductor` primary agent + `conductor-*` subagents on top of the same
skills/instructions. Skills-only is a subset of full, and upgrading is
an additive, idempotent re-apply. Accurate description: Conductor is an
agent/orchestration system whose knowledge layer ships as skills.
Deferred specifics (finish line):
- Reframe `docs/QUICKSTART.md` + README from "Path 1 vs Path 2" to
  "one install, two levels" (skills-only first, add agents anytime);
  lead with the agent-accurate description and label skills-only
  advisory.
- Document `--agents-only` semantics explicitly (skip config merge,
  print snippet; does not filter assets).
- Optional `--uninstall` for a clean try/remove story (currently
  manual restore from the timestamped backup dir under
  `<configDir>/backups/`).

### H9 — Product direction: full-stack engineering lead — RECORDED 2026-12-30
Operator direction: "My main concern is lead full stack
engineering, basically every language coding.. This is where I
want Conductor to thrive.. Every area of coding has to be
advanced and at a premium standard.." Conductor's primary
arena is leading full-stack engineering work across languages
— the conductor-primary + specialist-roster dispatch shape
under deterministic checker accountability. "Advanced and at
a premium standard" is an outcome bar for the engineering
work itself in every coding area, complementing SOP-04 §7's
premium evidentiary standard: correctness, executable tests,
security, maintainability, and artifact hygiene must clear
the same bar regardless of language, task area, or model
price tier; no area gets a relaxed checker or a narrative
pass. Evidence note (same date): the nemotron-era conductor
chain went 10/10 first-try
checker PASS incl. code-bearing tasks (frontend build,
security review); the one unconquered coding artifact is the
protocol-5 backend byte-pin (both arms tests 6/6, pin FAIL —
byte-exactness vs a hidden pin is benchmark-specific, not a
coding-competence signal). Registry gap: the 12 domain tasks
are artifact/content-heavy and JS-centric; multilingual
codegen/fix tasks are not yet measured. Deferred specifics:
- Finish the current queue first (verification ecc retry,
  generalist pair); do not thaw the registry mid-cohort.
- Design a multilingual coding-task suite (codegen +
  failing-test fixes across majors, e.g. Python/Go/TS/SQL)
  as its own protocol addition, both arms, same checker
  discipline.
- Docs positioning leads with the full-stack engineering
  lead (coordinate with the H8 finish-line reframe).

### H10 — Post-benchmark route: Premium Qualification — RECORDED 2026-12-30
Operator direction: "I think we are ready to move past
benchmarks, there should be an alternative route to
benchmarking that ensures we achieve the premium standards
we are expecting." The comparative conductor-vs-ECC benchmark
cohort is therefore historical/diagnostic evidence, not the
primary acceptance route and not a roadmap gate. This
supersedes H9's "finish the current queue first" sequencing:
the pending verification-ecc retry and generalist pair may be
closed for ledger completeness if useful, but they do not gate
product direction and should not be chased.

Replacement route — **Premium Qualification**:
- Absolute, mission-based acceptance per coding area and
  language, not relative victory over another arm. A
  qualification in one language/area never inherits to another.
- Realistic frozen missions (feature build, failing-test fix,
  API/database change, security remediation, performance
  diagnosis, refactor, release/docs work) starting from a
  clean, pinned repo state.
- Independent harness grading only: clean-room build/typecheck/
  lint/test execution, held-out tests and negative controls,
  security checks, requirements-to-evidence traceability, and
  diff/artifact hygiene (encoding, formatting, secrets,
  generated files). Agent self-report is never acceptance.
- Fail-closed premium taxonomy: any critical defect — hidden-test
  failure, false ACCEPT, test/checker tampering, secret leakage,
  unsafe code, or corrupted artifacts — fails the mission
  outright. Fixes go to the system/prompt/roster/checker as
  appropriate, followed by fresh requalification; best-of-N
  cherry-picking is not qualification.
- Hash-bound evidence envelope per mission: plan, dispatch
  ledger, raw tool/test outputs, final diff, artifact hashes,
  review verdict, residual risks, and exact version pins
  (commit, prompt, roster, model route, checker protocol).
- Repeatability and regression discipline: one lucky pass is
  not premium qualification. Material runtime, prompt, roster,
  or checker changes invalidate affected qualifications until
  targeted requalification passes.
Deferred specifics:
- Define the first capability matrix (core languages/areas,
  supported tiers, and mission archetypes per cell).
- Draft the qualification protocol and evidence-envelope
  schema; rehearse offline with mock agents before live spends.
- Pilot one end-to-end mission per initial cell, conductor-only,
  under absolute gates; publish a per-area qualification ledger
  rather than a single cross-system score.

First slice landed 2026-12-30: `docs/PREMIUM-QUALIFICATION.md`
plus `scripts/iso/premium-qualification-tasks.js` /
`premium-qualification-run.js` implement four pilot cells
(JavaScript backend money rounding, Python ledger normalization,
SQL net revenue, JavaScript auth/token safety) tasked through
Kilo's conductor-only home and verified by the harness with
held-out tests injected only into a post-session verification
copy. A decisive pass records `MISSION_PASS` /
`repeatability-pending`, not cell qualification.

### H11 — Lean tree (standing rule) — DONE 2026-12-31 (supersedes H5's declined physical step)
Operator directive: keep the repo lean permanently — tracked-file
count and bulk directly tax clone/index/scan time for every model.
The 2026-12-31 consolidation (commit `c6fe0475`) took tracked files
8,462 → 4,960: committed `mkdtemp` test scratch under the
already-gitignored `fixtures/isolated` / `test/fixtures/isolated`
roots deleted (real seeds kept: `anchors/`, `chain-*.md`), 85 stale
docs deleted (CHECKPOINT series except hash-pinned r20, dated
snapshots, superseded versions), zero-reference evidence junk and
byte-identical manifest duplicates deleted; integrity anchors kept.
Standing rules from here on:
- Test scratch NEVER enters git: scratch roots stay gitignored, and
  `test/lean-tree.test.js` fails the battery if tracked scratch/dup
  patterns reappear (exceptions are deliberate, named, and pinned).
- New docs enter only as living doctrine or specs of record; dated
  one-off reports are summarized into the living doc (or git history)
  instead of new files.
- Evidence of record and hash-pinned artifacts are exempt BY NAME
  (see Preservation constraints) — leanness never deletes the anchor.
- Battery runs may rewrite tracked `evidence/*.jsonl` (H4 churn):
  restore them (`git checkout -- evidence/`) before committing, or
  the commit sweeps churn in with real changes.

### H12 — GitHub Actions $0 budget (free tier, hard constraint) — DONE 2026-12-31
Operator constraint: **$0 spend, always.** The account runs GitHub's
free tier with a $0 spending limit — by design, when free Actions
minutes run out, jobs refuse to start ("recent account payments have
failed or your spending limit needs to be increased") rather than
bill. That annotation is quota exhaustion, never a code failure
(2026-12-31: all three regression jobs failed with zero steps started
while the identical tree was locally green 1024/1015/0/9).
Free minutes are a shared, scarce, monthly-reset budget (Windows
jobs weight 2×). Conservation rules, in force from 2026-12-31:
- Batch commits per step; do not push per micro-edit.
- Docs/infra-only pushes carry `[skip ci]` in the commit message.
- No rerun loops: a billing-refused run stays refused until reset;
  diagnose from annotations/step conclusions, not retries.
- Local battery is the primary gate (free); CI confirms. Never push
  a tree whose local battery is red to "see what CI says".
- Workflow design stays zero-spend: read-only token, no installs,
  no secrets, concurrency cancel-in-progress, job timeouts.
Quota resets on the 1st of the month; after reset, dispatch
`regression.yml` on the branch (`gh workflow run regression.yml
--ref <branch>`) rather than pushing noise commits to retrigger.
- **$0 pivot (2026-12-31):** verification gravity moves off hosted
  minutes. (1) Local battery is the primary gate — agent sandbox and
  operator Windows both run the identical contained suite for $0;
  local-green is required before push. (2) Hosted CI becomes
  milestone confirmation only (batched, manual dispatch; default
  pushes carry `[skip ci]`). (3) `regression-selfhosted.yml`
  (manual dispatch, label `conductor-win`) runs the same contained
  suite on the operator's own Windows PC via a registered
  self-hosted runner — zero hosted minutes; setup steps are in the
  workflow header. Whether GitHub serves self-hosted jobs while
  hosted quota is exhausted is unverified until first dispatch;
  post-reset it preserves hosted minutes indefinitely either way.
  Everything else was already $0: zero npm dependencies, no secrets,
  read-only tokens, free-tier model route for benchmark/Kilo work.

## Verification

- H1–H3 are additive (new docs/catalog, two ignore patterns); the
  contained battery must stay green and `git status` must show only
  the intended files. Recorded per-commit in git history.
- F-03/H6: contained battery green post-move (proves no executable
  consumer read the moved tranche from its old path); artifact
  manifest verify 29,680/29,680; evidence-chain verify ok; frozen r10
  successor manifest byte-unchanged (hash compared before/after the
  dated generation, asserted in `test/benchmark-artifacts.test.js`).
