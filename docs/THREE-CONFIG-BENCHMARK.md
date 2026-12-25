# Three-Configuration Benchmark Protocol (A / B / C)

**Status:** Environment established and isolation evidenced (2026-12-22). Live benchmark execution is **GATED** pending owner verification of isolation, prerequisite corrections, adapter behavior and zero-cost safeguards. No comparative results exist yet.

**Objective:** determine whether Conductor *independently* outperforms ECC. Any benchmark where Conductor receives ECC assistance during execution is invalid for this purpose. ECC may assist with development tooling outside the evaluated execution.

## 1. Configurations (equivalence conditions)

| Env | Configuration | Home / config root | Same model | Same tasks | Same repo start |
|---|---|---|---|---|---|
| A | Native OpenCode — no ECC, no Conductor | `session-state\iso\A` (`USERPROFILE`/`HOME` relocated) | yes | yes | yes |
| B | OpenCode + ECC — existing installation, unmodified | real profile `C:\Users\josho` | yes | yes | yes |
| C | OpenCode + Conductor — Conductor core only, no ECC | `session-state\iso\C` (relocated) | yes | yes | yes |

Model for all three: `omniroute/openrouter/nvidia/nemotron-3.5-super-vl:free` (verified zero-cost route). Each run uses `--standalone` (private server; the shared service belongs to the real environment).

## 2. Isolation evidence (configuration level, verified)

Config root relocates with `USERPROFILE`/`HOME` (also `XDG_CONFIG_HOME` honored); `OPENCODE_CONFIG` has no effect; `--config` does not exist.

| Env | Config root | ECC instruction/agent/skill/plugin references | Own provider/model loaded | Conductor instructions |
|---|---|---|---|---|
| A | `iso\A\.config\opencode` | **0** | yes | n/a |
| B | `C:\Users\josho\.config\opencode` | **3+** (AGENTS.md, INSTRUCTIONS.md, ecc-visibility, ponytail) | yes | n/a |
| C | `iso\C\.config\opencode` | **0** ECC (see constant below) | yes | yes (Conductor docs) |

Positive control: ECC present in B. Negative controls: ECC absent from A and C.
Evidence: `evidence\isolation-3config\{A,B,C}-debug-config.txt`, `{A,B,C}-inventory.json`.

**Known environmental constant (documented, not isolation failure):** the secondary config source `C:\Users\josho\.opencode\opencode.json` (the `@dietrichgebert/ponytail` plugin) is inherited from the real home regardless of env relocation. It applies **equally to A, B and C**, so it does not differentiate the configurations, but it means A is not a pristine native runtime. Removing it requires owner authorization to modify that config.

## 3. Tasks (predefined, fixed before any run)

| ID | Task | Primary capability exercised |
|---|---|---|
| T1 | Fix a boundary bug in a small library and prove it with a failing-then-passing test | implementation + verification |
| T2 | Produce a premium design direction for a landing page (tokens, hierarchy, references) | discovery + design + review |
| T3 | Audit a small service for an injection risk and demonstrate a genuine negative control | security + verification |

Each task ships with: exact starting repo copy, acceptance criteria, and a scoring rubric. Tasks and rubrics are frozen before runs; changes after observing results are prohibited.

## 4. Scoring

Independent grader (not the executing agent), 0–5 per criterion, weighted:
- Task completion (20%), Functional correctness (25%), Deliverable quality (20%), Defect prevention (15%), Recovery effectiveness (10%), Verification/orchestration overhead (10%).
- Binary acceptance gate: all mandatory acceptance criteria met, or the trial fails.

## 5. Measured quantities (per trial)

Task completion, functional correctness, deliverable quality, defect prevention, recovery effectiveness, execution calls, token consumption, wall-clock duration, human intervention count, financial expenditure (must stay 0.00), verification/orchestration overhead.

## 6. Resource budgets and trials

- Per trial: max 40 execution calls, max 200k prompt tokens, max 15 minutes wall clock (the absolute deadline is enforced by the harness, independent of retries).
- 3 repeated trials per task per environment (27 runs total); medians reported with full spread; no run may be concealed.
- All runs on fresh sessions and identical repository copies; no warm caches carried between environments.

## 7. Integrity rules

- No ECC assistance inside C's execution; no Conductor assistance inside B's.
- Results reported even when unsuccessful; scoring never changes after results are seen.
- Simulated results are never presented as live superiority.
- Each raw trace (`raw.jsonl`) is retained unmodified; the grader's sheet is fingerprinted.

## 8. Dedicated Conductor thread initialization

To start the Conductor-only execution thread (live inference gated):

```powershell
$env:USERPROFILE = 'C:\Users\josho\Conductor\Beta-0.2A\session-state\iso\C'
$env:HOME = $env:USERPROFILE
opencode --standalone
```

Or for a scripted run: `scripts\iso\run-environment.ps1 -Environment C -TaskFile <task> -LiveInferenceApproved` (only after the gate is lifted).

## 9. Remaining limitations

- Isolation is verified at configuration level; a live session trace (agents/skills/delegation list per environment) is required to complete section 4's runtime evidence, and is gated with live inference.
- Ponytail plugin is an inherited constant across all three environments.
- Sub-agent and background-service interactions under `--standalone` are unverified.
