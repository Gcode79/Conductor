# Formal Code Review — 2026-12-29

**Baseline:** `fd413414` · **Battery:** 792 tests / 93 suites, 784 pass,
0 fail, 8 skipped (contained, Node 26) · **Method:** static audit of
`src/` (6,883 lines), top-level `scripts/`, CI workflows, and
repository-scale measurements. No live runs; zero quota spent.
Findings are evidence-based (file/line/measurement); severities are
calibrated to this codebase's risk profile (offline-first orchestration
core with containment/evidence invariants).

## Executive summary

This is a disciplined, security-conscious codebase with **no critical
findings**. The core is dependency-free, cleanly layered at the
core/adapter seam, and free of TODO rot, stray logging, and shell-exec
smells. The dominant risks are structural, not functional: two
oversized modules (`runtime.js`, `kilo-provider-transport.js`),
cross-adapter coupling in one place, helper duplication outside
`src/core`, and repository scale (37,595 tracked files) that taxes
every clone, checkout, and review. One optimization already tracked
(context dedup, backlog C-040) matters more than usual because prompt
mass is a measured per-call cost on constrained tiers.

## Area grades

| Area | Grade | Basis |
|---|---|---|
| Architecture & layering | B+ | Core purity excellent; two god modules; one cross-adapter import |
| Security & containment | A− | Zero deps, no `shell:true`/`eval`, credential isolation, SHA-pinned CI |
| Code quality | B | No TODO/console/exit smells; hash duplication; descriptor dual-source |
| Performance | B− | Durable-first ledger by design; context dedup (C-040) still open |
| Testing | A− | 792 contained tests; reasoned platform-gated skips only |
| CI / operations | B+ | Manual-only spend workflows by design; one observed flake |
| Repository scale | D+ | 37.6k tracked files; gated by preservation doctrine (HOUSEKEEPING H5/H6) |
| Docs / process | B+ | Generated surface map; some hand-synced status headers |

## Strengths (keep)

- **Zero runtime dependencies** (`package.json` has none; Node ≥26
  only). Supply-chain surface is essentially the interpreter + CI actions.
- **Core layering holds:** `src/core` imports only siblings and
  `node:` builtins — no adapter/script back-references.
- **No hygiene smells in `src/`:** 0 TODO/FIXME, 0 `console.*`, 0
  `process.exit()` calls (the 3 grep hits are `process_exit` error-type
  literals in adapters).
- **Shell-exec posture:** no `shell: true`, no `eval`/`new Function`
  anywhere in `src/` or top-level scripts; the single `execSync` is
  `scripts/verify-containment.js`'s deliberate negative test.
- **Fail-closed conventions** recur (unknown domain/context, paid tier
  without cap, credential leak refusal in `kilo-transport`).
- **`wire-kilo.js` factoring** is the model to copy: pure `build*`
  renderers separated from `applyWiring`, dry-run by default.

## Findings

### F-01 — Medium — `runtime.js` god module / ~750-line `runWorkflow`
`src/core/runtime.js` is 1,032 lines; `runWorkflow` alone spans
276–1031 (~750 lines) and owns planning waves, lane validation
consumption, budget accounting, dispatch, ledger writes, and
verifier/reviewer gating. Planner logic (`planSteps`, `validateLanes`,
`scopesOverlap`, lines 59–175) is already separable.
**Recommendation:** extract `planner.js` (planning + lanes + scopes)
and keep `runWorkflow` as the execution loop; the 792-test battery
(incl. `runtime-parallel.test.js`) is the safety net. Effort L, risk M.

### F-02 — Medium — `kilo-provider-transport.js` mixes five concerns
677 lines in `src/harness/`: mode/auth resolution, anonymous pricing
evidence evaluation, credential loading, secret redaction, body
building, and dispatch — with `performDispatch` (386–622, ~236 lines)
doing most of it. **Recommendation:** extract pricing-evidence and
credential/redaction modules; leave a thin dispatch composer.
Effort M, risk M (auth paths are security-sensitive; test first).

### F-03 — Medium — Repository scale / clone & CI cost
37,595 tracked files: `evidence/` 29,566 (of which
`evidence/benchmark-runs/` is 29,170 files / 113M), `test/` 4,247
(4,191 fixture files, 17M), `fixtures/` 3,436. Every checkout, CI
run, and `git grep` pays for this. Preservation doctrine
(`HOUSEKEEPING.md` H5/H6, `INTEGRITY-SUCCESSOR.md`) correctly forbids
casual deletion. **Recommendation:** decide an artifact strategy —
Git LFS for benchmark-run payloads, external artifact store with
manifests in-repo, or sparse-checkout CI profiles — as an operator
decision; do not untrack evidence of record ad hoc. Effort L (decision) + M.

### F-04 — Low-Medium — Cross-adapter coupling, duplicated task assembly
`kilo-adapter.js:24` imports `ROLE_INSTRUCTIONS` from
`opencode-adapter.js` (defined line 28), and both adapters contain the
identical task-string assembly (`kilo-adapter.js:141`,
`opencode-adapter.js:96`). Adapters should depend on core, not on each
other. **Recommendation:** move `ROLE_INSTRUCTIONS` to
`src/core/roles.js` (its natural home) and share one task-assembly
helper. Effort S, risk L.

### F-05 — Low-Medium — sha256/canonical duplication (~29 files)
`src/core/canonical.js` exports `{ canonical, sha256 }` and adapters
use it, but ~29 files define their own hash helper (incl.
`src/harness/qualification-exception.js:34`, most of `scripts/iso/`,
most tests). Some `scripts/iso` scripts are copied into sandboxes and
must stay standalone — that subset is legitimate. **Recommendation:**
dedupe where the script provably runs in-repo (start with
`src/harness`), document the standalone-copy rule for the rest.
Effort S–M, risk L (byte-identical hashes make this mechanically safe).

### F-06 — Low — Undocumented layering around `src/harness`
Only 1 of 16 harness files (`benchmark.js`) imports `core`, while
adapters import harness policy modules (`budget-enforcement`,
`model-tier-registry`, `route-eligibility`). The de facto layering is
core ← harness ← adapters, but harness mostly re-implements rather
than consumes core utilities, and nothing states the intended
direction. **Recommendation:** record the layering rule (one paragraph
in `docs/architecture.md`) and align imports per F-05. Effort S (doc).

### F-07 — Low — Descriptor dual source of truth
`domain.js` (658 lines) and `capability.js` (330) hand-write the
descriptors that `schemas/domain-leadership.schema.json` /
`capability.schema.json` also describe, with hand-rolled validators
(`validateDomainLeaderships`) paralleling the schemas. Two sources
will drift. **Recommendation:** single-source the descriptors (JSON
validated by schema at load/test time, JS generated or loaded
directly), keeping the frozen-registry semantics. Effort M, risk M.

### F-08 — Low — CI flake observed (contained suite, ubuntu)
Run `52430332182` attempt 1 failed the ubuntu contained suite at a
docs-only commit; identical battery green locally (772/0 at the time)
and on rerun. One data point, not a pattern. **Recommendation:**
allow one automatic rerun for the ubuntu suite job; track any repeat
as a flake bug with the contained runner's permission surface as
prime suspect. Effort S.

### F-09 — Low — Test-output churn on tracked evidence (HOUSEKEEPING H4)
Each suite run rewrites 10 tracked `evidence/*.jsonl(.head)` files.
Redirect to ignored scratch in a dedicated change (see
`docs/HOUSEKEEPING.md` H4). Effort M, risk L with battery proof.

### F-10 — Low (optimization) — Context dedup still open (backlog C-040)
Progressive disclosure exists, but repeated context blocks are still
re-sent per step. Prompt mass is a *measured* budget cost (protocol-5
quota findings: combined prompts tripped per-minute budgets), so this
is the highest-value optimization on the books. Acceptance already
specced in `ROADMAP-BACKLOG.md` C-040 (reference-don't-resend + token
accounting). Effort M–L.

### F-11 — Observation — Skipped tests are healthy
8 skips, all reasoned and platform/permission-gated (Windows,
PowerShell, `--permission` without `--allow-net`). No action beyond
keeping the reason-required convention.

### F-12 — Observation — Hand-synced status headers
Spec status lines (e.g. `LEADERSHIP-INHERITANCE-SPEC.md` header) are
hand-updated, while `SURFACE-MAP.md` shows the generated alternative
works. Consider a generated status block for slice/registry state.
Effort S, optional.

## Prioritized roadmap

| Order | Item | Effort | Risk | Type |
|---|---|---|---|---|
| 1 | F-04 move `ROLE_INSTRUCTIONS` to core | S | L | Quick win |
| 2 | F-08 CI rerun-once for ubuntu suite | S | L | Quick win |
| 3 | F-06 document layering + F-05 harness dedupe | S–M | L | Quick win |
| 4 | F-09 test-output redirection (H4) | M | L | Hygiene |
| 5 | F-01 split `runtime.js` planner from execution loop | L | M | Structural |
| 6 | F-02 split `kilo-provider-transport` concerns | M | M | Structural |
| 7 | F-10 context dedup (C-040) | M–L | M | Optimization |
| 8 | F-07 descriptor single-source | M | M | Structural |
| 9 | F-03 artifact-store/LFS decision (H5/H6) | L | M | Decision-gated |

## Appendix — measurements (2026-12-29)

- `src/` 6,883 lines; largest: `runtime.js` 1,032,
  `harness/kilo-provider-transport.js` 677, `core/domain.js` 658.
- Tests: 55 files, 11,719 lines, 792 tests / 93 suites (784 pass,
  8 skipped, 0 fail) under the contained runner.
- Tracked files 37,595: `evidence/` 29,566 (~126M; `benchmark-runs/`
  29,170 files / 113M), `test/` 4,247, `fixtures/` 3,436, `docs/` 113,
  `scripts/iso/` 73.
- `package.json`: zero dependencies; `engines.node >= 26`.
- CI: 5 workflows (505 lines); actions SHA-pinned; regression runs on
  push/PR, acceptance/integrity/security are manual-only by design
  (zero-spend containment gating), `windows-diagnose` manual.
