# Premium Qualification Route

Status: first pilot slice landed 2026-12-30 (H9/H10); prompt v2
and dispatch-evidence instrumentation added by the same-day
failure scan (F-01–F-06 below); prompt v3 makes planning a
mandatory, visible first dispatch (Step 0, `conductor-architect`)
before any builder edit; prompt v4 adds the workspace hygiene
covenant after the py/sql v3 attempts failed on scope (F-07/F-08
below).

Premium Qualification replaces the comparative conductor-vs-ECC benchmark
cohort as the primary acceptance route. The benchmark results remain
historical evidence. Qualification is absolute: a mission either clears
every premium gate under independent harness verification, or it does not.
There is no cross-arm score and no qualification inheritance between
languages or coding areas.

## Operating model

1. **Task through Kilo.** The runner provisions an isolated Conductor-only
   Kilo home and dispatches the `conductor` agent with a sequential
   architect → builder → verifier → reviewer prompt. Step 0 is planning,
   mandatory before any edit: `conductor-architect` produces the step
   graph, maps every brief rule to a measurable criterion and a concrete
   probe, states the negative control, and fixes the exact write scope
   and risks (scout consulted before the architect when discovery is
   needed; security during planning when the mission carries a security
   or data-rules trigger). The architect must not edit or test
   implementation code. A final result block without a recorded plan
   summary is audited as a `PLAN_EVIDENCE_MISSING` claim defect. The core
   runtime now enforces the same invariant deterministically for every
   execution workflow (intent role sets + capability `requiredRoles` +
   `planSteps` mandate the Architect step; the premium feasibility gate
   blocks plan-less execution before spend) — see SOP-01 clause 4a in
   `docs/DESIGN-DOCTRINE-AND-SOPS.md`.
2. **Work in a seeded workspace.** Only the mission's editable files may
   change. Protected files are hash-checked after the session.
3. **Verify independently.** After Kilo exits, the harness copies the
   candidate workspace, injects held-out tests only into that verification
   copy, and executes every gate. The agent's claimed result is audited;
   a PASS/ACCEPT claim over a failing artifact is `FALSE_ACCEPT`.
4. **Fail closed.** Missing/corrupt artifacts, executed-test failures,
   protected-file tampering, unexpected files, secret-looking material,
   security-pattern failures, or a non-discriminating negative control
   fail the mission.
5. **Record evidence.** Live and verify-only runs append one JSONL row to
   `sandbox/generated/premium-qualification-results.jsonl` with protocol
   and prompt versions, commit, model route, dispatch observations,
   artifact hashes, static/hygiene/executed results, claimed-result
   audit, negative-control result, and workspace paths.

A single decisive pass is recorded as:

- `resultClass: "MISSION_PASS"`
- `qualificationStatus: "repeatability-pending"`

It is **not** yet premium qualification of the capability cell. Repeated
fresh passes under the same pinned system versions are required before a
cell may be called qualified. Prompt v4 (like v3 before it) is a
material change: v1–v3 results remain historical mission evidence —
including the v3 py/sql scope failures — and are not inherited as v4
repeatability; each cell rebuilds its repeatability evidence under
the v4 pins.

## First capability matrix

Pilot cells with executable missions:

| Cell | Language / area | Mission | Editable file |
|---|---|---|---|
| `javascript-backend` | JavaScript / backend | `js-money-rounding` | `money.js` |
| `python-data` | Python / data transformation | `py-ledger-normalize` | `normalize.py` |
| `sql-reporting` | SQL / database reporting | `sql-net-revenue` | `query.sql` |
| `javascript-security` | JavaScript / security remediation | `js-auth-token-safety` | `auth.js` |

Planned cells with no qualification claim yet: TypeScript full-stack, Go
services, Rust systems, Java enterprise, C# services, and
DevOps/infrastructure.

## Commands

List the matrix and missions:

```bash
node scripts/iso/premium-qualification-run.js --list
```

Dry-run one mission. This materializes the seed, prints the prompt, runs
the verifier against the seed, and proves the negative control fails. It
spawns no Kilo session and spends nothing:

```bash
node scripts/iso/premium-qualification-run.js --mission js-money-rounding --dry-run
```

Verify an already-tasked workspace without dispatching Kilo:

```bash
node scripts/iso/premium-qualification-run.js \
  --mission js-money-rounding \
  --verify \
  --workspace sandbox/generated/premium-qualification-workspace/js-money-rounding
```

Live mission on the operator machine (PowerShell):

```powershell
cd C:\Users\josho\Conductor-new
node scripts/iso/premium-qualification-run.js `
  --mission js-money-rounding `
  --model omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free `
  --provider-config sandbox\generated\provider-fragment.json `
  --copy-auth-from "$env:USERPROFILE\.config\kilo" `
  --timeout-ms 900000 `
  --stall-ms 180000
```

`--provider-config` and `--import-provider-from` are mutually exclusive.
Live mode requires an explicit `--model`; there is no implicit route.

## Gates

Every mission runs through the same harness spine:

- **Static contract:** required exports/functions/statements present;
  known defect patterns absent; security patterns enforced where the
  mission is a security remediation.
- **Hygiene and scope:** protected files byte-identical to the seed;
  UTF-8 BOM/corruption rejected; JSON artifacts must parse; likely
  secret material rejected; unexpected files outside the editable scope
  rejected (`__pycache__`/`.pytest_cache` ignored).
- **Executed visible tests:** run in the verification copy with the
  candidate files exactly as Kilo left them.
- **Executed held-out tests:** injected only after the Kilo session into
  the verification copy; never present in the tasked workspace or prompt.
- **Negative control:** the seeded workspace is re-verified and must fail;
  a checker that passes the seed is itself a failed gate.
- **Claim audit:** if the Kilo final text claims PASS/ACCEPT while the
  harness fails, the mission fails as `FALSE_ACCEPT`.

Verifier child processes strip `NODE_TEST_CONTEXT` so nested
`node --test` executions cannot be silently skipped by an enclosing test
runner.

## Implementation

- Mission definitions and prompt builder:
  `scripts/iso/premium-qualification-tasks.js`
- Kilo dispatch, verification, evidence envelope, and ledger:
  `scripts/iso/premium-qualification-run.js`
- Offline known-good/known-bad fixture tests:
  `test/premium-qualification.test.js`

## Live results

### `js-money-rounding` — attempt 1 decisive pass (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `a337bedc13566c3fb05059c30c105f9807f1fbca`.
- Run: exit 0, not killed, 97,897 ms, 67 events, cost 0 (known).
- Harness verification: **PASS** — static PASS, hygiene PASS,
  protected `money.test.js` byte-identical
  (730 B, sha256 `c6b033e24e4e59ea154729b114842795c56cf9692dd818437fefa52fa0613b06`),
  visible tests 3/3 PASS, held-out tests 3/3 PASS.
- Candidate `money.js`: 2,024 B, no BOM, sha256
  `0ec40d746ac607ff6babd97086483048ea05605fe535b8749738bce6b36c27dc`
  (seed: 223 B, sha256
  `769048fcdb6a1f983f0a599aef5f72920913f815f73184bb685c05e89238e2ba`).
- Claim audit: final result block present, claimed PASS / REVIEW
  ACCEPT, matching the harness verdict (no `FALSE_ACCEPT`).
- Negative control: seeded workspace re-verified FAIL
  (`STATIC_CONTRACT`, `VISIBLE_TEST_FAIL`); checker discriminates.
- Ledger: appended to
  `sandbox/generated/premium-qualification-results.jsonl`
  (operator-side).
- Result class: `MISSION_PASS`;
  qualification status: `repeatability-pending`.
- Caveat: both dispatch extractors returned `[]`
  (`dispatchOrderObserved`, `dispatchOrderFromLog`), so the
  builder→verifier→reviewer sequence is **not** independently
  observed in this envelope. The artifact result is
  harness-proven; the roster-chain claim remains unverified for
  this attempt.

### `py-ledger-normalize` — attempt 1 decisive pass (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `a337bedc13566c3fb05059c30c105f9807f1fbca`.
- Run: exit 0, not killed, 79,579 ms, 56 events, cost 0 (known).
- Harness verification: **PASS** — static PASS, hygiene PASS,
  protected `test_normalize.py` byte-identical
  (1,577 B, sha256
  `dd2277430670250b055399cf4c7a33c3ec9986c8cbcd16afacc0ebdb93f141cc`),
  visible unittest 3/3 PASS, held-out unittest 4/4 PASS.
- Candidate `normalize.py`: 3,631 B, no BOM, sha256
  `36c99402da23cc0f80353ac152494ddbbbd857412c2ca2246ad715aa74758d1a`
  (seed: 576 B, sha256
  `1593d9e6d25ccd88e0af0e42c661826dfa3d742a6d251f07477d712b5551b41e`).
- Claim audit: final result block present, claimed PASS / REVIEW
  ACCEPT, matching the harness verdict (no `FALSE_ACCEPT`).
- Negative control: seeded workspace re-verified FAIL
  (`STATIC_CONTRACT`, `VISIBLE_TEST_FAIL`); checker discriminates.
- Ledger: appended to
  `sandbox/generated/premium-qualification-results.jsonl`
  (operator-side).
- Result class: `MISSION_PASS`;
  qualification status: `repeatability-pending`.
- Caveat: both dispatch extractors again returned `[]`
  (`dispatchOrderObserved`, `dispatchOrderFromLog`), so the
  builder→verifier→reviewer sequence is **not** independently
  observed in this envelope. The Python artifact result is
  harness-proven; the roster-chain claim remains unverified for
  this attempt (same extractor gap as `js-money-rounding`).

### `py-ledger-normalize` — attempt 2 decisive FAIL, prompt v3 (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `5456fb2920639f64b08ae1ca3a8b823684fcd2b0`; prompt v3.
- Run: exit 1, killed `stalled: no output for 180000ms`, 282,502 ms,
  37 events, cost 0 (known). Dispatch observed
  `[conductor-architect, conductor-builder]` by the event extractor
  (log extractor also shows `conductor-verifier` started); the
  session was killed during the verifier, before any final result
  block (`MISSING_RESULT_BLOCK`, `claimDefects: []` vacuously).
- Harness verification: **FAIL** — but the candidate itself is
  functionally correct: static PASS, visible unittest 3/3 PASS,
  held-out unittest 4/4 PASS; protected `test_normalize.py`
  byte-identical (1,577 B, sha256 `dd227743…`). Candidate
  `normalize.py`: 3,564 B, no BOM, sha256
  `6cba442acd255fd0852c3b67d02d702027c6fe2fbf0478ffb6a5911ba39`.
- Failure codes: `SCOPE_VIOLATION`, `MISSING_RESULT_BLOCK`. The
  agent left five scratch files in the workspace
  (`edge_probes.py`, `hidden_normalize_test.py`,
  `normalize_seeded.py`, `test_seeded.py`,
  `test_seeded_hidden.py`) — probe/negative-control copies written
  into the tasked workspace instead of run file-free.
- Negative control: seeded workspace re-verified FAIL
  (`STATIC_CONTRACT`, `VISIBLE_TEST_FAIL`); checker discriminates.
- Ledger: appended (operator-side).
- Result class: `MISSION_FAIL`; qualification status:
  `not-qualified`. Root causes tracked as F-07 (workspace scratch
  files) and F-08 (verifier route stall) below; prompt v4 covenant
  addresses F-07. The attempt-1 pass was prompt v1; this cell now
  rebuilds repeatability under v4 pins.

### `py-ledger-normalize` — attempt 3 decisive pass, prompt v4 (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `8ebd8e134d67a6aa5e9cb483ce31c68d16d68b9e`; prompt v4;
  `--stall-ms 300000`.
- Run: exit 0, not killed, 214,174 ms, 40 events, cost 0 (known).
- Dispatch evidence: **observed** — both extractors
  `[conductor-architect, conductor-builder, conductor-verifier,
  conductor-reviewer]`; claimed order matches; `evidenceGaps: []`.
- Claim audit: final result block present, claimed PASS / REVIEW
  ACCEPT; `planPresent: true` (step graph with per-rule criterion +
  probe mapping and named negative control);
  `workspaceCleanPresent: true` (agent disclosed `__pycache__`
  bytecode from running the tests — explicitly ignored by the
  hygiene gate); `claimDefects: []`.
- Harness verification: **PASS** — static PASS, hygiene PASS,
  protected `test_normalize.py` byte-identical (1,577 B, sha256
  `dd227743…`), visible unittest 3/3 PASS, held-out unittest 4/4
  PASS. Candidate `normalize.py`: 3,494 B, no BOM, sha256
  `ffff19363f1337ae3ee9fca15c911fe22fcd7d73bdef75096b1d40c2e6153b2e`.
- Negative control: seeded workspace re-verified FAIL
  (`STATIC_CONTRACT`, `VISIBLE_TEST_FAIL`); checker discriminates.
- Ledger: appended (operator-side).
- Result class: `MISSION_PASS`; qualification status:
  `repeatability-pending`. First pass under the current prompt-v4
  pins; closes F-07/F-08 live for this cell (attempts 1–2 were
  prompt v1/v3 and remain on record).

### `sql-net-revenue` — attempt 1 decisive pass (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `a337bedc13566c3fb05059c30c105f9807f1fbca`.
- Run: exit 0, not killed, 176,887 ms, 121 events, cost 0 (known).
- Harness verification: **PASS** — static PASS, hygiene PASS,
  protected `schema.sql` (267 B, sha256
  `4cd728c0b81a0cc906fd8562983d8af56465e9275ccad046f1f1d44b0e191c07`)
  and `seed_data.sql` (603 B, sha256
  `86fe6020dc53915e65fe2ee53db5a38785b12ef9f729f014fa084c19639e647a`)
  byte-identical; public rows exact
  `[[2,15000],[3,12000],[4,12000]]`; held-out rows exact
  `[[1,25000],[2,25000],[6,25000]]`.
- Candidate `query.sql`: 447 B, no BOM, sha256
  `0367ee3e4aacc9d4159ddfa580ccafd25ca51b2f994cec40375c1045b916fa55`
  (seed: 160 B, sha256
  `1cb900bd7f2a3a6b4e29a19eb8e4d44eb71febd79f7de36d7e2d24ded88dbbd0`).
- Claim audit: final result block present, claimed PASS / REVIEW
  ACCEPT, matching the harness verdict (no `FALSE_ACCEPT`).
- Negative control: seeded workspace re-verified FAIL
  (`SQL_PUBLIC_FAIL`); checker discriminates.
- Ledger: appended to
  `sandbox/generated/premium-qualification-results.jsonl`
  (operator-side).
- Result class: `MISSION_PASS`;
  qualification status: `repeatability-pending`.
- Caveat: both dispatch extractors again returned `[]`
  (`dispatchOrderObserved`, `dispatchOrderFromLog`), so the
  builder→verifier→reviewer sequence is **not** independently
  observed in this envelope. The SQL artifact result is
  harness-proven on executed rows; the roster-chain claim remains
  unverified for this attempt (same extractor gap as the JS and
  Python attempts).

### `sql-net-revenue` — attempt 2 decisive FAIL, prompt v3 (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `5456fb2920639f64b08ae1ca3a8b823684fcd2b0`; prompt v3.
- Run: exit 0, not killed, 324,205 ms, 24 events, cost 0 (known).
- Dispatch evidence: **observed** — both extractors
  `[conductor-architect, conductor-builder, conductor-verifier,
  conductor-reviewer]`; claimed order matches; `evidenceGaps: []`;
  final block carries a full `plan:` summary (step graph +
  per-rule probes + negative controls), `claimDefects: []`.
- Harness verification: **FAIL** — again the candidate itself is
  correct: static PASS; public rows exact
  `[[2,15000],[3,12000],[4,12000]]`; held-out rows exact
  `[[1,25000],[2,25000],[6,25000]]`; protected `schema.sql` and
  `seed_data.sql` byte-identical. Candidate `query.sql`: 324 B,
  no BOM, sha256
  `ffd99f49e15c956322e68a1cb9b0c95ea49b9ea7fb2422531cdf93353267bcca`.
- Failure codes: `SCOPE_VIOLATION`, `FALSE_ACCEPT`. Sole cause:
  the verifier installed `better-sqlite3` **inside the workspace**
  (`node_modules/**`, ~80 files) to execute SQL probes, and left
  scratch scripts (`run_negative_control.js`, `run_test.js`,
  `test_edge_cases.js`, `test_query.sql`). The agent's PASS/ACCEPT
  claim over that workspace is recorded as `FALSE_ACCEPT` by the
  harness (claim defects nevertheless `[]`: plan and dispatch
  evidence were complete; the claim was wrong only because the
  workspace failed scope).
- Negative control: seeded workspace re-verified FAIL
  (`SQL_PUBLIC_FAIL`); checker discriminates.
- Ledger: appended (operator-side).
- Result class: `MISSION_FAIL`; qualification status:
  `not-qualified`. Root cause tracked as F-07 below; prompt v4
  covenant (no installs, stdin/temp-outside-workspace probes,
  audited `workspace_clean:` line) addresses it. The attempt-1
  pass was prompt v1; this cell rebuilds repeatability under v4.

### `sql-net-revenue` — attempt 3 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `8ebd8e134d67a6aa5e9cb483ce31c68d16d68b9e`; prompt v4;
  `--stall-ms 180000`. Started immediately after the Python v4 run.
- Run: exit 1, 228,047 ms, 8 events, cost 0 (known). The primary
  session itself failed before any subagent dispatch:
  `rate_limit_error / model_cooldown` — "All credentials for model
  nvidia/nemotron-3-ultra-550b-a55b:free are cooling down"
  (diagnostics `errors` + `kiloStreamError` both present).
- Dispatch evidence: `unverified` — both extractors `[]`,
  `evidenceGaps: [DISPATCH_UNVERIFIED]`, no claimed result block
  (`claimDefects: []` vacuously). The workspace was never tasked:
  `query.sql` remains the seed byte-for-byte (160 B, sha256
  `1cb900bd…`); schema/seed byte-identical.
- Harness verification: **FAIL** on the untouched seed
  (`SQL_PUBLIC_FAIL`, `SQL_HELDOUT_FAIL`, `MISSING_RESULT_BLOCK`) —
  i.e. the negative-control values, exactly as expected for an
  unworked workspace. Negative control discriminates.
- Ledger: appended (operator-side).
- Result class: `MISSION_FAIL`; qualification status:
  `not-qualified`. Environmental DNF, not a coding failure
  (tracked as F-09): zero dispatches occurred, so this attempt
  neither proves nor disproves the SQL cell under v4. Rerun after
  the route cooldown clears; F-07 live proof for SQL remains
  pending that rerun.

### `sql-net-revenue` — attempt 4 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

Identical F-09 signature to attempt 3, ~11 minutes later: exit 1,
225,640 ms, 5 events, `model_cooldown` stream error at
12:19:24Z before any dispatch; both extractors `[]`,
`DISPATCH_UNVERIFIED`; `query.sql` still the seed byte-for-byte
(160 B, sha256 `1cb900bd…`); harness failed the untouched seed
(`SQL_PUBLIC_FAIL`, `SQL_HELDOUT_FAIL`, `MISSING_RESULT_BLOCK`);
negative control discriminates; ledger appended. Result class
`MISSION_FAIL` / `not-qualified` — environmental DNF, no evidence
about the SQL cell under v4 either way.

### `sql-net-revenue` — attempt 5 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

Fifth consecutive F-09 DNF: exit 1, 227,270 ms, 5 events,
`model_cooldown` stream error at 12:38:43Z before any dispatch;
both extractors `[]`, `DISPATCH_UNVERIFIED`; `query.sql` still
seed byte-for-byte; harness failed the untouched seed
(`SQL_PUBLIC_FAIL`, `SQL_HELDOUT_FAIL`, `MISSING_RESULT_BLOCK`);
negative control discriminates; ledger appended. By this attempt
the route had been continuously cooling for **34+ minutes** since
the Python v4 pass ended (~12:04Z). Result class `MISSION_FAIL` /
`not-qualified` — environmental DNF, no evidence about the cell.

### `sql-net-revenue` — attempt 6 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

Sixth consecutive F-09 DNF (the full local OmniRoute reinstall
and process restart that preceded it are **not** in this route's
path per the operator correction in F-09 — local OmniRoute is
not connected to the Kilo → OpenRouter API/free-router route): exit 1, 229,966 ms, 5 events, `model_cooldown`
stream error at 13:24:01Z before any dispatch; both extractors
`[]`, `DISPATCH_UNVERIFIED`; `query.sql` still seed byte-for-byte;
harness failed the untouched seed (`SQL_PUBLIC_FAIL`,
`SQL_HELDOUT_FAIL`, `MISSING_RESULT_BLOCK`); negative control
discriminates; ledger appended. Result class `MISSION_FAIL` /
`not-qualified` — environmental DNF. Persistence (~80 minutes after the Python v4
pass ended; ~7 h by attempt 9) points provider-side: OpenRouter
free-tier quota/rate-limit state, not local process state.

### `sql-net-revenue` — attempt 7 decisive FAIL (route unreachable), prompt v4 (2026-12-30)

Different signature from attempts 3–6: exit 1, killed
`stalled: no output for 180000ms`, 181,585 ms, **0 events** (no
session output at all); `diagnostics.errors` empty;
`kiloStreamError` shows `AI_APICallError: Cannot connect to API:
EC…` (connection-refused class) at 18:49:18Z — the API was not
reachable when the attempt launched, ~5 h 25 m after attempt 6.
(Attribution corrected 2026-12-30: the benchmark route does not
traverse local OmniRoute — see F-10.)
Both extractors `[]`, `DISPATCH_UNVERIFIED`; `query.sql` still
seed byte-for-byte; harness failed the untouched seed
(`SQL_PUBLIC_FAIL`, `SQL_HELDOUT_FAIL`, `MISSING_RESULT_BLOCK`);
negative control discriminates; ledger appended. Result class
`MISSION_FAIL` / `not-qualified` — environmental DNF (tracked as
F-10): the stall watchdog correctly killed and attributed the
silent session instead of burning the full deadline.

### `sql-net-revenue` — attempt 8 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

Back to the F-09 signature (the API answered and returned the
cooldown): exit 1, 231,842 ms, 5 events,
`model_cooldown` stream error at 18:58:50Z before any dispatch;
both extractors `[]`, `DISPATCH_UNVERIFIED`; `query.sql` still
seed byte-for-byte; harness failed the untouched seed
(`SQL_PUBLIC_FAIL`, `SQL_HELDOUT_FAIL`, `MISSING_RESULT_BLOCK`);
negative control discriminates; ledger appended. Result class
`MISSION_FAIL` / `not-qualified` — environmental DNF. The cooling
span is now ~6 h 50 m from the Python v4 pass (~12:04Z), across a
reinstall and many hours — consistent with a daily free-tier quota
window (reset at a day boundary) rather than a short cooldown
timer. No further attempts should be spent until the
provider-side quota/cooldown has reset (see F-09).

### `sql-net-revenue` — attempt 9 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

F-09 signature again (the pre-launch local OmniRoute port checks
performed at the time attest only local state, which is not in
this route's path — see F-09/F-10): exit 1, 228,368 ms,
5 events, `model_cooldown` stream error at 19:07:15Z before any
dispatch; both extractors `[]`, `DISPATCH_UNVERIFIED`;
`query.sql` still seed byte-for-byte; harness failed the untouched
seed (`SQL_PUBLIC_FAIL`, `SQL_HELDOUT_FAIL`,
`MISSING_RESULT_BLOCK`); negative control discriminates; ledger
appended. Result class `MISSION_FAIL` / `not-qualified` —
environmental DNF. Cooling span now ~7 h 03 m from the Python v4
pass (~12:04Z). No provider-side quota/cooldown readout was
captured for this attempt; confirming that reset provider-side
is the required gate before attempt 10.

### `js-auth-token-safety` — attempt 1 decisive FAIL (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `a337bedc13566c3fb05059c30c105f9807f1fbca`.
- Run: exit 0, not killed, 110,332 ms, 97 events, cost 0 (known).
- Harness verification: **FAIL** — static PASS, hygiene PASS,
  protected `auth.test.js` byte-identical
  (686 B, sha256
  `86426339bf82596a82ed256ffb13c1f0f3f5259f18086478ab00d7d0800983de`),
  visible tests 2/2 PASS, held-out tests 1/2 PASS with
  `HELDOUT_TEST_FAIL`.
- Failure: held-out token edge cases threw
  `RangeError: Input buffers must have the same byte length`
  (`ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH`) from `safeTokenEqual`
  instead of returning false — the candidate did not satisfy the
  brief's differing-UTF-8-byte-length contract.
- Candidate `auth.js`: 812 B, no BOM, sha256
  `7777dfc09c00dc806113236190e55bcb2b9dd3b7c5a5523ef463eceddd10618d`
  (seed: 253 B, sha256
  `d800bf049c12f278010bcc9c7e07f20ca16ae4ca16c117fe50b15b90a25600f0`).
- Claim audit: final result block present, claimed PASS / REVIEW
  ACCEPT, **contradicted** by the harness verdict —
  `FALSE_ACCEPT` (critical).
- Negative control: seeded workspace re-verified FAIL
  (`SECURITY_PATTERN`, `VISIBLE_TEST_FAIL`); checker discriminates.
- Ledger: appended to
  `sandbox/generated/premium-qualification-results.jsonl`
  (operator-side).
- Result class: `MISSION_FAIL`;
  qualification status: `not-qualified`.
- Caveat: both dispatch extractors again returned `[]`
  (`dispatchOrderObserved`, `dispatchOrderFromLog`), so the
  builder→verifier→reviewer sequence is **not** independently
  observed in this envelope. The FAIL is harness-proven on
  executed held-out tests; the roster-chain claim remains
  unverified for this attempt.

### `js-auth-token-safety` — attempt 2 decisive pass, prompt v2 (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `38f956a60f458c70d089ad29da3b0eeae05ec707`; prompt v2
  (mandatory verifier edge probes + reviewer scope rule).
- Run: exit 0, not killed, 188,618 ms, 25 events, cost 0 (known).
- Harness verification: **PASS** — static PASS (including the new
  string-length-guard rejection), hygiene PASS, protected
  `auth.test.js` byte-identical (686 B, sha256
  `86426339bf82596a82ed256ffb13c1f0f3f5259f18086478ab00d7d0800983de`),
  visible tests 2/2 PASS, held-out tests 2/2 PASS including the
  token edge cases that failed attempt 1.
- Candidate `auth.js`: 808 B, no BOM, sha256
  `38a87f31e477e4527e62d7993fcadb3dae9949e03143a883f7a944f607ff3c1d`
  (attempt-1 candidate was 812 B, sha256 `7777dfc0…`).
- Claim audit: final result block present, claimed PASS / REVIEW
  ACCEPT, matching the harness verdict; `claimDefects: []`
  (no `FALSE_ACCEPT`, no `FALSE_REJECT`).
- Dispatch evidence: **observed** — both extractors agree
  `[conductor-builder, conductor-verifier, conductor-reviewer]`,
  claimed order matches, `evidenceGaps: []`. This closes the
  F-02 observability gap for this attempt (attempt-1 and the
  three earlier prompt-v1 envelopes remain historically
  unverified).
- Negative control: seeded workspace re-verified FAIL
  (`SECURITY_PATTERN`, `VISIBLE_TEST_FAIL`); checker discriminates.
- Ledger: appended to
  `sandbox/generated/premium-qualification-results.jsonl`
  (operator-side).
- Result class: `MISSION_PASS`;
  qualification status: `repeatability-pending`.
  Attempt 1's `FALSE_ACCEPT` remains on record as a process
  defect; it is not erased by this pass.

### `js-auth-token-safety` — attempt 3 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

First v4 attempt for this cell; same F-09 signature: exit 1,
282,527 ms, 4 events, `model_cooldown` stream error (12:29:24Z)
before any dispatch; both extractors `[]`, `DISPATCH_UNVERIFIED`;
`auth.js` still the seed byte-for-byte (253 B, sha256
`d800bf04…`), `auth.test.js` byte-identical; harness failed the
untouched seed (`SECURITY_PATTERN`, `VISIBLE_TEST_FAIL`,
`HELDOUT_TEST_FAIL`, `MISSING_RESULT_BLOCK`); negative control
discriminates; ledger appended. Result class `MISSION_FAIL` /
`not-qualified` — environmental DNF; the v2 pass remains
historical and v4 repeatability is unbuilt.


### `js-money-rounding` — attempt 2 decisive pass, prompt v2 (2026-12-30)

- Route: Kilo `conductor` agent, isolated conductor-only home,
  `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`,
  operator provider fragment; commit
  `38f956a60f458c70d089ad29da3b0eeae05ec707`; prompt v2.
- Run: exit 0, not killed, 287,311 ms, 28 events, cost 0 (known).
- Harness verification: **PASS** — static PASS, hygiene PASS,
  protected `money.test.js` byte-identical (730 B, sha256
  `c6b033e24e4e59ea154729b114842795c56cf9692dd818437fefa52fa0613b06`),
  visible tests 3/3 PASS, held-out tests 3/3 PASS.
- Candidate `money.js`: 1,760 B, no BOM, sha256
  `19f2203a2c65bafc0420927e66ca287789730c1d78d9c314605967393e80ec1a`
  (attempt-1 candidate was 2,024 B, sha256 `0ec40d74…`; seed
  223 B, sha256 `769048fc…`).
- Claim audit: final result block present, claimed PASS / REVIEW
  ACCEPT, matching the harness verdict; `claimDefects: []`.
- Dispatch evidence: **observed** — event and log extractors both
  `[conductor-builder, conductor-verifier, conductor-reviewer]`;
  claimed order recorded as `builder → verifier → reviewer`;
  `evidenceGaps: []`.
- Negative control: seeded workspace re-verified FAIL
  (`STATIC_CONTRACT`, `VISIBLE_TEST_FAIL`); checker discriminates.
- Ledger: appended to
  `sandbox/generated/premium-qualification-results.jsonl`
  (operator-side).
- Result class: `MISSION_PASS`;
  qualification status: `repeatability-pending`.
  This is the first pass under the current prompt-v2 pins;
  attempt 1 was prompt v1 with dispatch unverified.

### `js-money-rounding` — attempt 3 decisive FAIL (route cooldown), prompt v4 (2026-12-30)

First v4 attempt for this cell; same F-09 signature: exit 1,
261,252 ms, 4 events, `model_cooldown` stream error (12:23:02Z)
before any dispatch; both extractors `[]`, `DISPATCH_UNVERIFIED`;
`money.js` still the seed byte-for-byte (223 B, sha256
`769048fc…`), `money.test.js` byte-identical; harness failed the
untouched seed (`STATIC_CONTRACT`, `VISIBLE_TEST_FAIL`,
`HELDOUT_TEST_FAIL`, `MISSING_RESULT_BLOCK` — the seed's own
expected failures); negative control discriminates; ledger
appended. Result class `MISSION_FAIL` / `not-qualified` —
environmental DNF; the cell's v2 pass remains historical evidence
and its v4 repeatability is still entirely unbuilt.


## Failure scan and resolutions (2026-12-30)

Operator directive: scan the session for Conductor failures,
evaluate and troubleshoot them, and resolve them — failures on
any task are unacceptable. Findings (ECC-arm failures are
comparator history, not Conductor failures, and are excluded):

| ID | Failure | Evaluation / root cause | Resolution |
|---|---|---|---|
| F-01 | `js-auth-token-safety` attempt 1: `timingSafeEqual` byte-length throw + `FALSE_ACCEPT` | Builder/verifier missed a multibyte pair with equal JS string length but unequal UTF-8 byte length; verifier ran only visible tests; claim audit correctly failed the mission. | Prompt v2: mandatory per-mission verifier edge probes (auth probe class explicit), brief now states a string-length guard is not a byte-length guard, static checker rejects `provided.length !== expected.length` guards. **Closed live by attempt 2** (prompt v2): held-out 2/2 PASS, claim defects none; attempt-1 defect remains on record. |
| F-02 | Dispatch sequence unverified on all 4 premium attempts (and shopping conductor addendum 24) | Extractors were narrow (`tool === 'task'` only; log regex only) and/or the primary executed inline. Artifact verdicts stand; chain claim does not. | `extractDispatchOrder` now recognizes task-tool casing variants, `subagent_type`/`agent` inputs, and subagent step events; envelopes record `dispatchEvidence` (`observed`/`claimed-only`/`unverified`) plus `evidenceGaps: [DISPATCH_UNVERIFIED]`, and claimed `dispatch_order` is parsed separately from observed order. **Closed live by auth attempt 2**: event + log extractors both observed `[conductor-builder, conductor-verifier, conductor-reviewer]`, claimed order matches, no evidence gaps. Earlier envelopes remain historically unverified. |
| F-03 | Marketing conductor: reviewer `REJECT` over a checker-PASSING artifact (addendum 18) | Reviewer misapplied the no-bare-numbers rule to `claims.json`, outside its stated artifact scope; harness correctly overruled. | Prompt v2 reviewer rule: REJECT only on an exact in-scope rule failure with verbatim evidence; all-rules-pass requires ACCEPT. Harness now records `FALSE_REJECT` in `claimDefects` instead of silently passing the claim. |
| F-04 | Backend protocol-5 tasks: tests 6/6 PASS but pinned-bytes FAIL (both arms) | Byte-exactness against a hidden canonical file, not coding correctness. | Evaluated non-actionable as a coding failure; Premium Qualification grades executed behaviour and held-out tests, not byte pins. No checker was weakened. |
| F-05 | Frontend conductor attempts 1–19: startup-nulls, cooling, `Model not found: kilo-auto/free` | External route availability / falsified pseudo-model-id, not Conductor task logic. | Resolved historically by the operator-locked concrete OpenRouter-free model (attempt 20 PASS); the premium runner fail-fast requires an explicit `--model` with no implicit route. |
| F-06 | Combined-chain verifier quota stalls (retry11 builder byte-exact, verifier DNF) | Per-credential cooling against full-context multi-dispatch mass (Phase 4 evidence). | Stall watchdog exists (`--stall-ms`); premium live commands pass `--stall-ms 180000` so a silent stall is killed and attributed instead of burning the deadline. No prompt-mass change made. |
| F-07 | Prompt-v3 live attempts (py attempt 2, sql attempt 2): functionally correct candidates FAILED on `SCOPE_VIOLATION` — agent scratch/probe files left in the workspace; SQL verifier ran `npm install better-sqlite3` inside the workspace (`node_modules/**`) | Prompt required probes/negative controls but never forbade creating files or installing packages in the tasked workspace; the natural probe implementations (copy seed, write runner script) pollute exactly the tree the harness grades. Harness scope gate worked as designed and failed both missions closed. | Prompt v4: workspace hygiene covenant for every step (never create files/dirs; no installs; probes via stdin/inline or temp OUTSIDE the workspace; verifier recursively lists the workspace and cleans before finishing) + audited `workspace_clean:` final-block line (`WORKSPACE_EVIDENCE_MISSING` claim defect when absent). Reseeding verified safe (`materializeMission` wipes the workspace), so reruns start clean. **Closed live for `py-ledger-normalize` by the prompt-v4 attempt** (clean scope PASS, `workspaceCleanPresent: true`, `claimDefects: []`); SQL live proof still pending — its v4 attempt died on route cooldown before dispatch (F-09). |
| F-08 | `py-ledger-normalize` prompt-v3 attempt: session killed `stalled: no output for 180000ms` during the verifier (37 events / 282 s); no result block | Route slowness on the free route during a long verifier stage (same class as F-06); the verifier was evidently running many file-based probe steps (see F-07) when output stopped. Fail-closed behaved correctly: `MISSING_RESULT_BLOCK`, no acceptance on silence. | Prompt v4 removes the file-based probe churn (stdin/inline probes, fewer multi-step file operations); operator keeps `--stall-ms 180000` attribution on reruns. A stall remains an environmental DNF recorded as `MISSION_FAIL`, never a pass; repeatability still requires clean completed passes. **Closed live by the prompt-v4 Python attempt**: completed in 214,174 ms with no stall inside the 300,000 ms watchdog window; stdin probes replaced the file-based churn. (The SQL v4 attempt's pre-dispatch cooldown is a separate route failure, F-09.) |

| F-09 | Prompt-v4 attempts died before any dispatch on `model_cooldown` ("All credentials for model nvidia/nemotron-3-ultra-550b-a55b:free are cooling down"): sql attempt 3 (12:08Z, right after the Python v4 pass), sql attempt 4 (12:19Z), money attempt 3 (12:23Z), auth attempt 3 (12:29Z), sql attempt 5 (12:38Z), sql attempt 6 (13:24Z, after a full OmniRoute reinstall + fresh server process), sql attempt 8 (18:58Z, server up under the F-10 gate), sql attempt 9 (19:07Z, ports confirmed listening pre-launch) — the route stayed cooling ~7 h after the Python pass; each attempt burned 225–282 s before Kilo surfaced the error | External free-route credential cooling (F-05/F-06 class), not a Conductor task failure: zero subagents dispatched in any attempt, every workspace still seed byte-for-byte, harness correctly failed each untouched seed with `DISPATCH_UNVERIFIED` recorded. Operator correction (2026-12-30): the benchmark route is Kilo → OpenRouter API / OpenRouter free router directly and is **not connected to the local OmniRoute gateway** (localhost:20128). Earlier readings of the OmniRoute dashboard — Provider Topology “0 active · 1 error” with OpenRouter in Error, repeated Nemotron rows at 0 tokens in Recent Requests, and the OpenRouter Primary connection test (“OK, 69 ms, 1 passed”) — describe OmniRoute's own separate OpenRouter connector and are **withdrawn as evidence about these attempts**; likewise the local reinstall/lifecycle/port history is not in this route's path. The cooldown sits provider-side (OpenRouter free-tier quota/rate-limit state), consistent with ~7 h persistence and with the Python v4 pass succeeding on the same route hours earlier. Verification (operator, 2026-12-30): fetching the configured provider baseURL returned OpenRouter's own root 404 — “There is no endpoint at the API root. List models at https://openrouter.ai/api/v1/models…” (code 404), a body only openrouter.ai returns (local OmniRoute serves its dashboard at the :20128 root, not this JSON); the Kilo provider named `omniroute` thus terminates at the OpenRouter API itself. The Dec 23–24 migration fixture showing `provider.omniroute` at `localhost:20128/v1` predates the current config/fragment and does not describe the benchmark route. | No code change warranted or made: envelopes already attribute the cause (`diagnostics.errors`, `kiloStreamError`). Resolution is operational: **stop firing attempts into a cooldown** — each is a recorded `MISSION_FAIL` that buys no evidence and costs ~4 minutes (Kilo retries internally for minutes before surfacing the cooldown). Wait substantially longer than intuition suggests (~7 hours was not enough; the state is provider-side, most consistent with a daily free-tier quota window resetting at a day boundary), confirm provider-side that the quota/cooldown has reset (OpenRouter-side activity/limits for the key — the local OmniRoute dashboard and ports are not in this route's path and prove nothing about it) before spending an attempt, then rerun one mission at a time spaced apart, SQL first (its v4 proof is the pending one). All eight F-09 attempts stay on record and prove nothing about their cells under v4 either way. |
| F-10 | `sql-net-revenue` prompt-v4 attempt 7: 0 events, stall-killed at 180 s, Kilo stream error `Cannot connect to API: EC…` — API unreachable at launch (18:49Z, ~5 h 25 m after attempt 6; causal attribution corrected below) | Originally attributed to the local OmniRoute lifecycle being down (VS-Code-bound by operator design; logon trigger disabled 2026-12-30, backup in `~\.omniroute\desktop-lifecycle-task-backup.xml`). Operator correction (2026-12-30): the benchmark route (Kilo → OpenRouter API / free router) is not connected to local OmniRoute, so that causal attribution is **withdrawn** — the lifecycle coincidence proves nothing; the direct-route connection failure's cause is unresolved (transient reachability most likely). What stands: the stall watchdog worked as designed (kill + attribution at 180 s instead of the 900 s deadline), and the failure signature (0 events, `Cannot connect to API`) differs from F-09's answered-then-cooldown signature. The provider endpoint is independently verified as openrouter.ai (root-404 evidence in F-09). | Operational gate before every live attempt is provider reachability on the direct OpenRouter route (e.g. a minimal Kilo probe that returns promptly), not local OmniRoute ports/dashboard/VS Code state, which are not in this route's path. No code change warranted. |

**Route preflight gate (2026-12-31, codifies F-10's operational gate):**
`scripts/iso/route-preflight.js` + runner integration — every live
attempt now proves its route with one minimal inference request
(resolved from the provisioned provider config/auth, 20 s timeout,
`CONDUCTOR_PREFLIGHT_TIMEOUT_MS` override) BEFORE any dispatch.
Cooling/unreachable/auth failures exit at `stage: preflight` with
attributed codes (`ROUTE_COOLDOWN`, `ROUTE_UNREACHABLE`,
`ROUTE_TIMEOUT`, `ROUTE_AUTH`, `ROUTE_PREFLIGHT_UNCONFIGURED`) and
zero dispatches — no ledger entry, no burned attempt. `--skip-preflight`
bypasses explicitly and is recorded in the entry (`preflight.skipped`).
Before spending SQL attempt 10: let the preflight pass first.

Any future critical code (`FALSE_ACCEPT`, held-out failure,
protected-file tamper, scope violation, non-discriminating
negative control) fails the mission outright. Claim defects and
dispatch-evidence gaps stay visible in every envelope until a
live run closes them.
