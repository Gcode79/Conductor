# Premium Qualification Route

Status: first pilot slice landed 2026-12-30 (H9/H10); prompt v2
and dispatch-evidence instrumentation added by the same-day
failure scan (F-01–F-06 below); prompt v3 makes planning a
mandatory, visible first dispatch (Step 0, `conductor-architect`)
before any builder edit.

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
cell may be called qualified. Prompt v3 is a material change: v1/v2
passes remain historical mission evidence and are not inherited as v3
repeatability; each cell rebuilds its repeatability evidence under the
v3 pins.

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

Any future critical code (`FALSE_ACCEPT`, held-out failure,
protected-file tamper, scope violation, non-discriminating
negative control) fails the mission outright. Claim defects and
dispatch-evidence gaps stay visible in every envelope until a
live run closes them.
