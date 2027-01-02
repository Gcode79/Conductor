# scripts/iso index — live entry points vs frozen provenance

Recorded: 2027-01-01 (defect-free pass, review finding 9). `scripts/iso/`
holds operator-run qualification/benchmark tooling for the Windows PC.
Historical one-off scripts accumulated beside the live entry points; this
index separates them so a destructive or obsolete script is never picked
up by accident.

Classification method: a script is **live** if it is referenced from
tests, current docs, `src/`, `package.json`, or a live script
(transitively). Everything else is **frozen**: retained for provenance,
not part of any current procedure — do not run frozen scripts against
live routes without re-qualifying them first. New `scripts/iso/` files
must be indexed in this document in the same commit
(`test/doc-links.test.js` enforces completeness).

## Live entry points and their support modules

| Script | Purpose (from file header) |
|---|---|
| `analyze-benchmark-ledgers.js` | analyze-benchmark-ledgers.js — Phase 6 learning prep (offline, no quota). Reads the two operator ledgers and e… |
| `apply-kilo-skills.js` | Applies the authorised ECC skills integration to kilo.jsonc. Refuses unless the change is exactly the single `… |
| `benchmark-artifact-verify.js` | Benchmark artifact verification (r49). Integrates the existing protected verifier into the benchmark artifact … |
| `benchmark-artifacts.js` | Benchmark artifact store (F-03 / HOUSEKEEPING H6). Historical benchmark trial outputs (`evidence/benchmark-run… |
| `benchmark-authorize.js` | Benchmark live authorization minting (r49). Mints ONE single-use authorization for ONE benchmark run. It is an… |
| `benchmark-broker-lib.js` | Shared benchmark-broker helpers (deadline clock, transport-boundary gate); leaf module with no shim/transport requires — runners load this, never the broker script (shim load-order trap). |
| `benchmark-broker.js` | Benchmark-specific inference broker. The frozen r46 broker (scripts/iso/file-broker.js, sha ab3f2899…) gates e… |
| `benchmark-execute.js` | Benchmark execution entry point for the governed Kilo session. This is the entry point the session configurati… |
| `benchmark-sandbox-run.js` | Benchmark sandbox orchestrator (r49). Runs the benchmark assignment through the qualified r46 Windows Sandbox … |
| `build-evidence-chain.js` | Hash-chains the append-only evidence records. Line and byte counts prove nothing about content: a record can b… |
| `build-successor-manifest.js` | Generates the r10 successor manifest. The original r10 manifest pinned every file, including files that grow b… |
| `conductor-benchmark.js` | Conductor-driven benchmark entry (configuration C path) and the guarded entry for A/B. GATED: refuses to run w… |
| `conductor-only-run.js` | Conductor-only live run + ECC comparison mode (ablation arms). Why: ECC assets are in Kilo's line of sight by … |
| `domain-benchmark-run.js` | domain-benchmark-run.js — live/dry runner for Slice 4 domain benchmark tasks (scripts/iso/domain-benchmark-tas… |
| `domain-benchmark-tasks.js` | domain-benchmark-tasks.js — Slice 4 (Track B) per-domain benchmark task definitions: pinned, harness-verified … |
| `e2e-child.js` | Child process for the end-to-end mock execution. This runs as a REAL spawned process. It has no provider crede… |
| `e2e-mock-execution.js` | End-to-end mock execution: real spawn, real stdio, real broker, mock provider. Nothing here is injected. The l… |
| `evidence-index.js` | C-082 P1 prototype: content-addressed evidence index (generate/verify/materialize) over isolated fixture roots; refuses real evidence roots by default (P2 gated); `--tracked-only` scopes scans to git-tracked files (reproducible publication/CI). Design: docs/EVIDENCE-INDEX-DESIGN.md. |
| `file-broker.js` | Host-side file-based inference broker for Windows Sandbox qualification. The sandbox has Networking disabled, … |
| `kilo-config-check.js` | Kilo permission-shape acceptance check. Runs `kilo config check` against each candidate permission shape in an… |
| `kilo-permission-canary.js` | Kilo permission canary. Drives the real Kilo 7.11.2 permission engine with a loopback mock provider instead of… |
| `kilo-transport.js` | Kilo execution transport. Spawns the Kilo CLI in headless JSON mode and returns the raw event stream. This mod… |
| `opencode-transport.js` | LIVE OpenCode transport - the integration boundary (NOT part of the core). Spawns `opencode --standalone run` … |
| `permission-canary.js` | Permission canary: the real OpenCode permission engine, driven by a loopback mock provider instead of a model.… |
| `premium-qualification-run.js` | premium-qualification-run.js — H10 Premium Qualification runner. node scripts/iso/premium-qualification-run.js… |
| `premium-qualification-tasks.js` | premium-qualification-tasks.js — frozen Premium Qualification mission definitions (H10), the post-benchmark su… |
| `qualification-authorize.js` | Anonymous live qualification authorization minting (activation Step 4). Mints ONE single-use authorization for ONE supervised qual… |
| `qualification-pricing-refresh.js` | Anonymous qualification pricing-evidence refresh (activation Step 4). Re-fetches the pinned Kilo catalog, derives the bound zero… |
| `qualification-live-run.js` | Single-session orchestrator for one authorized anonymous qualification run (activation Step 4): spawns the r23 supervisor, launches Window… |
| `qualification-run-r23.js` | CLI for one authorized anonymous qualification run. Usage: node scripts/iso/qualification-run-r23.js There are… |
| `qualification-run.js` | Supervisor for one authorized anonymous qualification run. Responsibilities, in the order they must happen: 1.… |
| `qualification-wsb.js` | Disposable, run-specific Windows Sandbox configuration (r25). D1 correction: sandbox/conductor-live-qualificat… |
| `replay-qualification.js` | — (no header comment) |
| `resolve-opencode.js` | Resolve the `opencode` binary WITHOUT shell:true (2026-12-31 audit). shell:true on Windows searches the curren… |
| `route-preflight.js` | Route preflight for live benchmark runs (codifies the F-10 gate from docs/PREMIUM-QUALIFICATION.md, 2026-12-31… |
| `session-a-run.js` | Session A orchestrator (r49c). Session A is the INDEPENDENT Kilo arm. It runs the identical prompt, model, sta… |

## Frozen provenance (retained, not procedures)

| Script | Purpose (from file header) |
|---|---|
| `agent-canary.js` | ECC agent canary: does the runtime resolve an ECC specialist agent, and does its instruction set reach the pro… |
| `appcontainer-exec-canary.js` | BOUNDED, REVERSIBLE, NON-ELEVATED AppContainer EXECUTION canary. NOT YET RUN. Requires explicit operator appro… |
| `appcontainer-probe.js` | BOUNDED, REVERSIBLE, NON-ELEVATED AppContainer feasibility probe. NOT YET RUN. Requires explicit operator appr… |
| `b-policy-fix.js` | Additive, isolated corrective implementation for the Config B `provider.no-route` defect. Writes ONLY to sessi… |
| `b-routing-differential.js` | Additive, offline, read-only differential diagnostic for the Config B `provider.no-route` report. Generates st… |
| `benchmark-evaluate.js` | Independent benchmark evaluator (r49d). Scores ONE arm's implementation against the frozen acceptance suite an… |
| `inspect-outbound-payload.js` | Offline outbound-payload inspector (r21 preflight). Purpose: show EXACTLY what bytes would leave the host for … |
| `job-object-canary.js` | Harmless canary for the Job Object runner. Writes its verdict to a file so the result survives a detached cons… |
| `kilo-provider-resolution.js` | Isolates WHY a loopback mock provider fails to register. Separates two layers that earlier attempts conflated:… |
| `measure-skill-catalog.js` | Measures the skill-catalog injection cost for the ECC skills path, so the integration can bound context growth… |
| `native-qualify.js` | Native-tool qualification: isolated profile with Code Mode disabled and a minimal tool surface. Runs a real lo… |
| `native-tools-check.js` | Confound check: does the native profile actually offer tools to the provider? Points the same profile at a loo… |
| `ops-probe-verifier-check.js` | Conductor — verifier component consumption check (r30). Runs as NT AUTHORITY\LOCAL SERVICE via node, using the… |
| `qualification-canary-r39.js` | r39 — Kilo startup canary inside the real Windows Sandbox logon context. Non-inference: Kilo is asked only for… |
| `qualification-e2e-r37.js` | r37 — end-to-end offline qualification rehearsal inside Windows Sandbox. Exercises the real supervisor, sandbo… |
| `qualification-e2e-r38.js` | r38 — end-to-end offline qualification rehearsal inside Windows Sandbox. Same rehearsal as r37, with two addit… |
| `qualification-rehearsal-r34.js` | r34 — full-path offline rehearsal of the qualification authorization chain. This exercises the REAL architectu… |
| `system-prompt-capture.js` | Measures the system prompt actually sent for the native qualification profile, to explain the 149k-character p… |
| `verify-kilo-skills-diff.js` | Read-only verification of the proposed ECC skills diff. Applies the insertion in memory, validates the result,… |
| `verify-kilo-subset.js` | Verifies the isolated Conductor Kilo profile: the curated six-skill subset is the only discovered catalog, the… |

Notes: the `b-*` pair are B-series differential experiment tools retained
after the 2026-12-31 `shell:true` removal rewired them; `benchmark-evaluate.js`
was superseded by `analyze-benchmark-ledgers.js`; canary/probe scripts
record one-off containment experiments (see `docs/PHASE3-CONTAINMENT-DESIGN.md`).
