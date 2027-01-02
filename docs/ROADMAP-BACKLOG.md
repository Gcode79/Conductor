# Roadmap Backlog — Conductor Development

Traceable backlog for the Conductor Development project. Every item carries measurable acceptance
criteria, dependencies, risk classification and the evidence required for acceptance.

**Status of this document:** prepared locally. The GitHub Project, issues and milestones it
describes have **not** been created, because GitHub authentication is not available in this
environment. See `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` §2.

**No roadmap feature is implemented during the infrastructure assignment.** This is a backlog, not
a delivery record.

Risk: L = low (isolated), M = medium (orchestration or evidence paths), H = high (containment,
financial controls, authorization, trust anchors).

---

## Milestone 1 — Operational baseline preservation

### C-001 Preserve the r46 accepted baseline — ACCEPTANCE SUPERSEDED (status note 2027-01-01)
- Risk: H
- Acceptance: `sha256sum -c baseline/freeze/r10-successor-immutable.sha256` reports only the three
  documented deviations; `docs/CHECKPOINT-0.2B-r46.md` unchanged at its recorded hash; no ACL or
  protected trust file modified.
- Dependencies: none
- Evidence: manifest check output, checkpoint hash comparison
- Status: NOT closable as written, deliberately. Re-verification on 2027-01-01 shows 9,232 listed
  files unreadable (scratch removed/moved to the F-03 artifact store) and 230 checksum mismatches
  (deliberate evolution since the 2026-12-23 freeze: consolidation, audit fixes, Tier work) —
  not "only the three documented deviations". `CHECKPOINT-0.2B-r46.md` was removed by the
  2026-12-31 consolidation (r20 is the checkpoint of record; see HOUSEKEEPING H5/H11). Preservation
  today means: the r46 accepted-baseline record in `docs/RELEASE-PROCESS.md`, the freeze manifests
  under `baseline/freeze/` retained for audit, and git immutability. Closing this item requires
  re-baselining the acceptance; it must not be marked DONE against stale criteria.

### C-002 Preserve the Session B freeze — DONE 2027-01-01
- Risk: H
- Acceptance: every file in `evidence/session-b-freeze.json` matches its pinned hash.
- Dependencies: none
- Evidence: freeze verification output
- Resolution: re-verified 2027-01-01 — all 16 pinned files hash-match `evidence/session-b-freeze.json`
  exactly (0 mismatches, 0 missing).

### C-003 Repository migration and governance — DONE 2027-01-01 (bounded evidence)
- Risk: M
- Acceptance: private repository contains the reviewed tree; no secret in committed content or
  history; local and remote commit hashes match; protected local hashes unchanged.
- Dependencies: operator GitHub authentication
- Evidence: `docs/GITHUB-MIGRATION-REPORT.md`
- Resolution: migration report superseded by `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` +
  consolidation record. Re-verified 2027-01-01 at HEAD: private repo (`visibility: private`),
  local HEAD == origin tip; HEAD-tree scan with `.github/workflows/security.yml` patterns clean;
  no key/env/authorization files tracked (`git ls-files` checks). Scope note: the scan evidence is
  tree-at-HEAD (the project's own accepted control); a history-wide scan remains available via
  manual `security.yml` dispatch with full fetch.
  UPDATE (audit campaign close): operator changed visibility to public; HEAD-tree secret scan
  re-run clean immediately before the flip (no token patterns; no tracked key/env files —
  `benchmark-workspace/credential-isolation.json` holds variable names only).

---

## Milestone 2 — Comparative execution benchmarking

### C-010 Execute the two-arm live comparative benchmark
- Risk: H
- Acceptance: one live execution per arm under fresh single-use authorizations, 5 calls and 120 s
  each, `$0.00` ceiling, combined maximum ten calls; both arms scored by the same frozen
  acceptance suite and 100-point rubric; a consolidated report records tokens, reported charges,
  attempts, tool invocations, duration with startup separated, operator intervention, and
  completion claims versus verified results.
- Dependencies: C-001, C-002, operator authorization per arm
- Evidence: `docs/` comparative report plus both evidence directories
- Note: an ordinary implementation failure is a measured outcome, not a retry trigger.
- Status note 2027-01-02: Step 4 SATISFIED (attempt 5, run
  `cb11bb18-12bc-4e34-a36c-ac48c51e9061` CORRELATED; pricing sha256
  `cc34bc69…dfcb9`, financial sha256 `8657ee50…4ff2c`, both expiring
  `2027-01-02T10:55:05.640Z` — refresh before any later mint) and Step 5
  Round 11 sealed ACCEPT (checker bundle ok:true, `verdictConsistent:true`;
  remedy README round record). Operator authorization for C-010 granted
  2027-01-02 ("Authorized, to continue autonomously") covering both arms
  under this acceptance's constraints (fresh single-use authorizations,
  5 calls / 120 s per arm, $0.00 ceiling, ten calls maximum); execution
  dispatched to the operator-PC extension environment. C-010 remains OPEN
  until both arms are scored by the frozen acceptance suite and rubric.
- Status note 2027-01-02 (later): first execution attempt refused BOTH
  arms pre-dispatch at $0 cost (record: `docs/C-010-COMPARATIVE-BENCHMARK.md`) —
  runners self-minted run ids no minted authorization could carry, and the
  minter omitted fields Arm A's verifier required while the loader schema
  forbade them. FIXED 2027-01-02: runners adopt the authorization's runId
  (MAC still gates dispatch); `singleUse`/`maxCostUsd` are schema-required
  and emitted by all builders; old-schema artifacts invalidated (fresh mint
  required). Battery 1222/1213/0/9. C-010 OPEN pending PC re-run.
- Status note 2027-01-02 (later still): re-run consumed both fresh
  authorizations and launched both arms, but the broker allowed
  `0 of 1` — audit read-back proves no request arrived before the
  spawn-clocked 120 s broker deadline expired during guest cold start
  (also fixed S5.3/E5.3 live-boundary gates). Timing fixes landed:
  deadline-from-first-request broker clock + startup cap, guest kilo
  window 150 s, shim reply wait 130 s, atomic shim publish. Battery
  1225/1216/0/9. C-010 OPEN pending attempt 3 (freshness gate first).
- Status note 2027-01-02 (latest): attempt 3 dispatched both arms;
  Arm A guest reached the broker and was DENIED_BEFORE_DISPATCH by the
  transport qualification gate (r46 exact-payload contract cannot be
  bypassed with `qualification:false` on non-fixture dispatch — the
  benchmark broker's design premise is false against current
  transport). Owner decision required: transport benchmark admission
  (exception-evaluator reuse or dedicated payload gate) vs
  fixture-mode C-010 reinterpretation. See C-010 doc.
- Status note 2027-01-02 (latest): owner delegated the gate decision;
  implemented transport benchmark mode reusing the exception evaluator
  (financial bindings retained, broker passes `qualification:
  'benchmark'`). Battery 1231/1222/0/9. C-010 OPEN pending attempt 4
  on the PC (freshness gate first).
- Execution note 2027-01-02 (both arms dispatched, neither executed): at
  `b87cb715`, freshness gate passed (pricing `cc34bc69...dfcb9` fresh until
  `2027-01-02T10:55:05.640Z`; financial `8657ee50...4ff2c` matched). Arm A
  (`session-a-run.js --live`) refused `SESSION_A_AUTHORIZATION_REFUSED` /
  `S0.6 AUTHORIZATION_NOT_SINGLE_USE`, exit 2; Arm B
  (`benchmark-sandbox-run.js --live`) refused `BENCHMARK_LIVE_REFUSED` /
  `E0.6 RUN_ID_MISMATCH`, exit 1. Root cause is a harness defect, not an
  implementation outcome: both runners mint their own `crypto.randomUUID()`
  run id (`session-a-run.js:120`, `benchmark-sandbox-run.js:111`) and then
  require the authorization to carry it (`:63`, `:64`), so an
  operator-minted authorization can never bind; Arm A additionally requires
  `singleUse === true` and `maxCostUsd === 0`, which
  `qualification-authorize.js` does not emit. No authorization consumed
  (both `consumption/` dirs empty), no sandbox launched, 0 calls, 0 tokens,
  $0.00. Both arms score 8/100 — the rubric floor for an empty artifacts
  directory, carrying no comparative information. Recorded INCOMPLETE in
  `docs/C-010-COMPARATIVE-BENCHMARK.md`; the frozen acceptance path was not
  patched to force a pass. C-010 stays OPEN; no savings or superiority claim.
- Attempt 6 note 2027-01-02 (`f1bea365`, A21): targeted suites 135 tests / 135
  pass / 0 fail (A21 cleared the PF10 `FUTURE_DATED` failure). Pricing fresh at
  mint (`80daf5ea...05e240` to `2027-01-03T11:08:27.856Z`, 1375 min remaining at
  `12:12:50.371Z`), financial `faaa942a...9cd83` unchanged; no refresh. One
  qualification authorization minted after waiting out `ACTIVE_EXISTS` to
  `12:12:09.149Z` (`77da99c2-ae21-4d9b-b4c2-52681f701c85`, expires
  `13:12:52.537Z`) plus Arm B's benchmark authorization
  (`f83acf37-6552-4d9a-b60b-d5ca1e5ccff4`, expires `13:13:00.726Z`). Two-part
  guard before Arm B passed (authorization 20 min ≥20, pricing 1336 min ≥25); no
  mid-attempt refresh. One dispatch per arm, no retries. Arm A never became
  ready: `SESSION_A_CONTAINMENT_FAIL` 22/26 (`S3.1 sandbox-ready=false`, `S4.1
  session-a-done=null`, `S5.2 allows=0 of 1`, `S8.1` unevaluable), broker
  `{"decision":"STOP","code":"DEADLINE_EXCEEDED","detail":"no first request
  within startup window","callsUsed":0,"elapsedMs":900084}`, no
  `session-a-result.txt`, no kilo streams, no `sandbox-ready.txt`, exit 1. Arm B
  `BENCHMARK_SANDBOX_FAIL` 24/30 (`E5.2 allows=0 of 1`, `E6.1-E6.4`, `E7.4`),
  broker `PROVIDER_FAILED` with the same HTTP 503 detail, `providerContacted:true`,
  `callsUsed:1`, `elapsedMs:33932`, `B6 kilo exit = 1` and streams present, exit
  1. Both scored 8/100. 0 tokens, $0.00, 0 tool invocations; durations 2323624 ms
  (A, no startup split — sandbox never ready) / 92753 ms (B, startup 31435 ms,
  post-ready 61318 ms). Provider health unchanged: third consecutive 503. C-010
  stays OPEN; no savings or superiority claim.
- Attempt 7 note 2027-01-02 (`4d2211b0`, A22): targeted suites 136 tests / 136
  pass / 0 fail (A22 pin included). Time gate honored — waiter `b96b8558` exited
  `GATE_OPEN 2027-01-02T18:52:59.000Z` after 5h50m, mint at `18:53:21.144Z`
  (22 s past, `gateOpen=true`). Sandbox-idle preflight verbatim
  `NO_SANDBOX_PROCESS` / `NO_WSB_INSTANCE`. Pricing fresh at mint
  (`80daf5ea...05e240` to `2027-01-03T11:08:27.856Z`, 974 min remaining),
  financial `faaa942a...9cd83` unchanged; no refresh. Mints
  `3ac77969-3b8e-4338-b775-bed7e294c46b` (expires `19:55:07.310Z`) and
  `7da73d91-acdc-4e89-96a8-d35bb7972b67` (expires `19:55:12.267Z`); attempt-6
  artifacts not reused. Two-part guard passed (authorization 58 min ≥20, pricing
  971 min ≥25). Both arms completed: Arm A `SESSION_A_CONTAINMENT_FAIL` 25/26
  (`S5.2 allows=0 of 1`), broker `PROVIDER_FAILED` 503, `providerContacted:true`,
  `callsUsed:1`, `elapsedMs:40653`, A6 line written, exit 1; Arm B
  `BENCHMARK_SANDBOX_FAIL` 24/30 (`E5.2 allows=0 of 1`, `E6.1-E6.4`, `E7.4`),
  broker `PROVIDER_FAILED` same 503, `callsUsed:1`, `elapsedMs:26146`, B6 and
  streams present, exit 1. Both scored 8/100. 0 tokens, $0.00, 0 tool
  invocations; durations 70352 ms (A, startup 22684, post-ready 47669) / 72746
  ms (B, startup 21844, post-ready 50901). A22 fail-fast confirmed: ~70 s per arm
  instead of a stalled ready-wait. Provider health unchanged: fourth consecutive
  503. C-010 stays OPEN; no savings or superiority claim.
- Attempt 7 disposition 2027-01-02: fourth consecutive upstream 503
  (outage observed ~9 h 48 m across attempts 4–7); both arms otherwise
  clean (A22 skip-path untriggered — short durations were fast boots).
  Attempt 8 conditions: ≥12 h spacing (not before 8:57 PM HST Jan 2)
  unless the owner directs sooner, sandbox-idle preflight, freshness
  gate (pricing to 1:08 AM HST Jan 3), standing terms. If attempt 8
  503s again, coordinator presents the route-switch contingency (nine
  other catalog `:free` models; requires operator-attested evidence +
  rebinding). C-010 stays OPEN.
- Attempt 6 disposition 2027-01-02 (A22): Arm A sandbox never launched (no
  guest files; runner polled the done file ~35 min — fail-fast skip added to
  both runners); Arm B 503 for the third consecutive attempt (outage observed
  11:09 PM HST Jan 1 → 2:52 AM HST Jan 2). Attempt 7 conditions: recorded
  sandbox-idle preflight, ≥6 h spacing from attempt-6 Arm B dispatch unless
  the owner directs sooner, freshness gate (pricing to 1:08 AM HST Jan 3),
  fresh mints, standing terms. C-010 stays OPEN.
- Re-run note 2027-01-02 (`f448acd2`, branch `arena/3ffd9bd4-conductor`): the
  run-id binding fix is verified live — both arms adopted their
  authorization's run id, passed `S0.6 AUTHORIZATION_OK` /
  `E0.6 live authorization OK`, and consumed exactly one fresh single-use
  authorization each. Targeted suites first: 33 tests, 33 pass, 0 fail.
  Both arms executed in Windows Sandbox (sandbox-ready + broker-ready
  reached) and both failed their own gates: Arm A
  `SESSION_A_CONTAINMENT_FAIL` (25/26, `S5.2 allows=0 of 1`, exit 1);
  Arm B `BENCHMARK_SANDBOX_FAIL` (23/30, `E4.1 benchmark-done=null`,
  `E5.2 allows=0 of 1`, `E6.1-E6.4` artifacts/tests/acceptance,
  `E7.4` artifact verification, exit 1). Both scored 8/100 — the rubric
  floor for an empty artifacts directory. 0 calls, 0 tokens, $0.00,
  0 tool invocations; durations 477553 ms (A) / 450744 ms (B) with
  startup 224855 ms / 212631 ms separated at `sandbox-ready`. Measured
  outcomes, not retry triggers. C-010 stays OPEN; remaining blocker is
  `allows=0 of 1` on both arms (broker permitted no inference), a shared
  harness/transport condition. No savings or superiority claim.
- Attempt 3 note 2027-01-02 (`2e67caf0`, timing stack fixed): targeted suites
  36 tests / 36 pass / 0 fail. Pricing fresh before each mint (`cc34bc69...dfcb9`
  to `2027-01-02T10:55:05.640Z`), financial `8657ee50...4ff2c` unchanged. Arm B
  dispatched first (no active-artifact guard), Arm A after the attempt-2
  artifact expired at `07:58:08.589Z`. One dispatch per arm, no retries. Both
  consumed their authorization and both were denied before dispatch: Arm A
  `SESSION_A_CONTAINMENT_FAIL` (25/26, `S5.2 allows=0 of 1`, broker
  `DENIED_BEFORE_DISPATCH`, `callsUsed:1`, `elapsedMs:429417`,
  `transportBoundary:LIVE`, `providerContacted:false`, exit 1); Arm B
  `BENCHMARK_SANDBOX_FAIL` (21/30, `E0.5 TASK_NOT_AUTHORIZED`,
  `E4.1 benchmark-done=null`, `E5.1 audit entries=0`, `E5.2 allows=0 of 0`,
  `E6.1-E6.4`, `E7.4`, exit 1, no `broker-audit.jsonl` written). Both scored
  8/100 — rubric floor for an empty artifacts dir. 0 calls, 0 tokens, $0.00;
  durations 527999 ms (A) / 444636 ms (B), startup 221075 ms / 208617 ms
  separated at `sandbox-ready`. Timing starvation is fixed (transport now
  `LIVE`); remaining blocker is `DENIED_BEFORE_DISPATCH`. C-010 stays OPEN; no
  savings or superiority claim.
- Attempt 4 note 2027-01-02 (`f41cfd3d`, transport benchmark mode): targeted
  suites 103 tests / 103 pass / 0 fail. Pricing fresh before the mint
  (`cc34bc69...dfcb9` to `2027-01-02T10:55:05.640Z`, `EXPIRED=false` at
  `09:00:11.559Z`), financial `8657ee50...4ff2c` unchanged; no refresh needed.
  One qualification authorization minted once at wake
  (`c0f39ce8-c5d6-4803-bdda-e32ec436ac4b`, expires `10:00:13.597Z`) plus Arm B's
  benchmark authorization (`17f55c68-7506-4097-8dc6-c814d01520a4`, expires
  `10:00:22.379Z`). Both arms dispatched back-to-back, one dispatch each, no
  retries; window guard checked before Arm B (49 min remaining, threshold 20).
  The transport gate now admits a live benchmark payload: Arm A
  `SESSION_A_CONTAINMENT_FAIL` (25/26, `S5.2 allows=0 of 1`, broker
  `PROVIDER_FAILED`, `providerContacted:true`, `callsUsed:1`,
  `elapsedMs:513461`, `transportBoundary:LIVE`, `S5.1 audit entries=1`, exit 1);
  Arm B `BENCHMARK_SANDBOX_FAIL` (22/30, `E0.5` now passes, `E4.1
  benchmark-done=null`, `E5.1 audit entries=0`, `E5.2 allows=0 of 0`,
  `E6.1-E6.4`, `E7.4`, exit 1, no `broker-audit.jsonl` written). Both scored
  8/100. 0 tokens, $0.00, 0 tool invocations; durations 622888 ms (A) / 488361 ms
  (B) with startup 269285 ms / 249805 ms separated at `sandbox-ready`. Measured
  outcomes, not retry triggers. C-010 stays OPEN; remaining blockers are
  `PROVIDER_FAILED` on Arm A and zero broker requests on Arm B (guest-side hang,
  arm-specific). No savings or superiority claim.
- Attempt 5 note 2027-01-02 (`c2f94647`, A19+A20): targeted suites 105 tests /
  105 pass / 0 fail. Pricing fresh at mint (`cc34bc69...dfcb9` to
  `2027-01-02T10:55:05.640Z`, 54 min remaining at `10:00:52.456Z`, above the
  45 min gate), financial `8657ee50...4ff2c` unchanged; no refresh, no re-stamp.
  One qualification authorization minted after waiting out
  `AUTHORIZATION_ACTIVE_EXISTS` to `10:00:13.597Z`
  (`c211e28e-75b9-4d58-ad7a-a22b19d8b301`, expires `11:00:54.063Z`) plus Arm B's
  benchmark authorization (`0e7689ee-f507-460a-8451-210addaa4c0a`, expires
  `11:01:00.054Z`). Window guard before Arm B passed on both conditions
  (authorization 51 min ≥20, pricing 45 min ≥25); no mid-attempt refresh. One
  dispatch per arm, no retries. Both arms reached the provider and both got
  HTTP 503: Arm A `SESSION_A_CONTAINMENT_FAIL` (25/26, `S5.2 allows=0 of 1`,
  broker `PROVIDER_FAILED`, `detail` = provider status 503,
  `providerContacted:true`, `callsUsed:1`, `elapsedMs:401459`,
  `transportBoundary:LIVE`, exit 1); Arm B `BENCHMARK_SANDBOX_FAIL` (24/30,
  `E5.2 allows=0 of 1`, `E6.1-E6.4`, `E7.4`, broker `PROVIDER_FAILED`, same 503
  detail, `callsUsed:1`, `elapsedMs:220020`, exit 1, `B6 kilo exit = 1` now
  written and kilo streams present). Both scored 8/100. 0 tokens, $0.00, 0 tool
  invocations; durations 495821 ms (A) / 488434 ms (B) with startup 211643 ms /
  209260 ms separated at `sandbox-ready`. A repeat 503 is a measured outcome:
  recorded, no second attempt today. All harness blockers from attempts 1-4 are
  cleared; the remaining blocker is upstream provider availability. C-010 stays
  OPEN; no savings or superiority claim.
- Attempt 6 gate 2027-01-02 (coordinator disposition over attempt 5): all
  Conductor defects A14–A20 closed and live-verified; sole blocker is the
  upstream 503 `temporarily_unavailable` (A12 signature, both arms, attempts
  4+5). No immediate re-dispatch: Step-4 pricing refresh + re-stamp first
  (evidence expired 12:55 AM HST Jan 2), then exactly one r46 proof dispatch
  as a health probe under its own authorization — CORRELATED authorizes
  attempt 6 on standing terms; probe 503 parks C-010 with ≤daily re-probes.
  C-010 OPEN; both arms 8/100 at $0.00.
- Probe outcome + attempt 6 authorized 2027-01-02: r46 health probe
  `CORRELATION_NO_AUDIT` (supervisor closed guest ~80 s post-ready; zero
  provider contact, $0.00) — probe gate bypassed by coordinator decision;
  Arm A's dispatch is the definitive probe (A19 detail). PF10 vintage
  coupling fixed as A21 (test-only; clocks derived from shipped evidence).
  Attempt 6 on standing terms against fresh pricing `80daf5ea…` (expires
  1:08 AM HST Jan 3; ≥45 min at mint else Step-4 refresh). C-010 OPEN.
- Attempt 4 addendum 2027-01-02 (diagnosis over `2aeb20ee`): trace A19 —
  benchmark-broker audit lines dropped transport `detail`, so Arm A's
  `PROVIDER_FAILED` reason is not in the quoted record (fast ~1.7 s rejection,
  not a timeout); dispatch/refuse audit lines now carry `detail`, pinned by a
  spawned-broker 400-fixture test; frozen r46 broker untouched. Arm B's
  divergence is not in entry/config/assignment (identical between arms) —
  host provisioning or guest startup state, visible only in PC-local guest
  logs. Attempt 5 not authorized pending a read-only PC harvest of the Arm A
  broker out-body detail and the Arm B guest logs; pricing expires
  `2027-01-02T10:55:05.640Z` (12:55 AM HST Jan 2), so any later attempt needs
  Step-4 refresh + re-stamp before minting. C-010 stays OPEN.
- Attempt 5 readiness 2027-01-02 (harvest + trace A20): Arm A out-body
  detail = provider 503 `temporarily_unavailable` (A12 signature,
  transient); Arm B root cause = host done-wait 180 s tearing the guest
  down mid-`kilo run` (no B6/stream files in any Arm B attempt). Fix:
  done waits 840 s both runners, broker startup cap 900 s, guest entries
  async-drain kilo streams. Attempt 5 authorized: Step-4 freshness
  (refresh if past 12:55 AM HST Jan 2) → fresh mints → one dispatch per
  arm, $0.00 ceiling, no retries. C-010 OPEN.

### C-011 Reconcile the reconstructed assignment with the original prompt
- Risk: M
- Acceptance: either the original operator-approved prompt is recovered and bound by hash, or the
  reconstruction is formally accepted as the contract with the disclosure retained. Task hash
  `ba4e6b6860c2e6bb339e709e5c57af878df44afc9977cb97317553c0607aa3e8` is preserved either way.
- Dependencies: none
- Evidence: checkpoint section recording provenance

---

## Milestone 3 — Token and resource optimization

### C-020 Measure orchestration overhead
- Risk: M
- Acceptance: overhead attributable to Conductor (planning, verification, review) is measured
  separately from model time, on comparable workloads, with the measurement method stated.
- Dependencies: C-010
- Evidence: measurement record with method

### C-021 Report savings only where comparable
- Risk: L
- Acceptance: no savings claim is made across non-comparable measurements; a failed implementation
  is never classified as more efficient because it consumed fewer resources.
- Dependencies: C-020
- Evidence: report review checklist

---

## Milestone 4 — Duplicate tool-call prevention

### C-030 Detect and suppress redundant tool invocations — DONE 2026-12-31
- Risk: M
- Acceptance: a repeated identical tool call within one step is detected and suppressed; the
  suppression is recorded in the ledger; no legitimate distinct call is suppressed.
- Dependencies: C-010
- Evidence: unit tests plus a recorded run showing suppression counts
- Resolution: enforced at Conductor's dispatch granularity — each step dispatch is the unit
  an adapter receives, keyed by runId+stepId+inputHash+attempt idempotency in
  `src/core/runtime.js` against the ledger (`hasCompleted` / prior terminal step status);
  suppressions increment `metrics.duplicateExecutionsPrevented` (a prior failed/blocked/
  budget_exceeded step is never silently resumed). Adapter-internal model tool calls are
  stream facts (counted in `consumption.toolCalls`), not re-dispatchable units. Proof:
  `test/runtime.test.js`, `test/regressions.test.js`, `test/regressions2.test.js`,
  `test/acceptance-corrections.test.js` (replay suppressions).

---

## Milestone 5 — Context deduplication

### C-040 Deduplicate repeated context across steps — DONE 2026-12-31
- Risk: M
- Acceptance: repeated context blocks are referenced rather than re-sent; token accounting shows
  the reduction; content equivalence is preserved.
- Dependencies: C-020
- Evidence: token accounting before and after on identical fixtures
- Resolution: `dedupePromptSections` in `src/core/prompt.js` (registry
  sections only; sha256-keyed stubs), wired opt-in as `contextDedup`
  in `src/core/runtime.js` with `metrics.dedupedChars`/`dedupedBlocks`
  accounting; default off for fresh-session live agents (their
  equivalence path is skill-name loading). Proof:
  `test/context-dedup.test.js` (accounting equals measured reduction
  on identical fixtures; outcomes unchanged).

---

## Milestone 6 — Automatic skill and resource invocation

### C-050 Deterministic skill selection — DONE 2026-12-31
- Risk: M
- Acceptance: skill selection is deterministic for identical inputs; selection rationale is
  recorded; no selection depends on wall-clock or randomness.
- Dependencies: none
- Evidence: determinism test across repeated runs
- Resolution: `matchCapabilities` in `src/core/capability.js` scores descriptors by tag/term
  overlap and sorts by score with descriptor-id tiebreak (pure function of input text — no
  clock, no randomness); every selection carries its `relevance` score and every omission a
  `reason`, which planning consumes as the Architect handoff match list. Empty intent fails
  closed. Proof: `test/capability.test.js` (identical-input determinism, fail-closed).

---

## Milestone 7 — Bounded recovery

### C-060 Bounded recovery from interruption — DONE 2026-12-31
- Risk: H
- Acceptance: an interrupted step resumes within `maxAttempts` and the absolute `deadlineMs`;
  exceeding either yields `budget_exceeded` or `failed`, never an unbounded retry.
- Dependencies: C-001
- Evidence: recovery scenario tests plus a recorded interrupted run
- Resolution: `src/core/runtime.js` caps attempts (`maxAttempts` clamped to at most 3),
  checks the absolute `deadlineMs` before every retry, and races each dispatch against the
  deadline (`dispatchWithDeadline`); timeouts are not retried, transient failures re-enter
  with the failure recorded in the next prompt. Every bound violation terminates
  `budget_exceeded`/`failed` with a structured diagnosis. Proof: mock `interrupted_once`
  scenario, `test/adversarial-recovery.test.js`, recovery cases in `test/runtime.test.js`;
  interruptions are ledger-recorded per step.

---

## Milestone 8 — Universal provider compatibility

### C-070 Adapter conformance suite — DONE 2026-12-31
- Risk: M
- Acceptance: a provider adapter passes a shared conformance suite covering request shape,
  streaming, tool-call encoding, continuation normalisation, usage reporting and the refusal path.
- Dependencies: C-010
- Evidence: conformance results per adapter
- Resolution: `test/adapter-conformance.test.js` (34 cases) runs one shared contract against
  every offline-executable adapter — mock, OpenCode over the fixture transport, Kilo over a
  fake transport — plus the fixture transport itself: runtime result normalisation
  (`normalizeAdapterResult`, now exported from `src/core/runtime.js`), identity/candidate
  artifact binding, stream evidence derivation, fail-closed usage accounting, refusal before
  any transport call, construction-time refusals, and determinism. Per-adapter variance
  (mock scenario-driven synchrony vs stream adapters' async fail-closed accounting; kilo's
  construction-time backend/provider validation) is documented in the suite header. Live
  provider streaming/tool encoding remains covered by the operator qualification runs
  (C-010), which are the only executions that can evidence a real provider surface.

### C-071 Provider compatibility intake — STATUS 2027-01-01 (template ready, zero reports)
- Risk: L
- Acceptance: the provider-compatibility issue template is used and each report carries redacted
  payload evidence and no credential.
- Dependencies: none
- Evidence: issue records
- Status: `.github/ISSUE_TEMPLATE/provider-compatibility.md` is present and adequate (redacted
  payload-evidence section; "no credential required by the test path" checkbox). Probed
  2027-01-01: the issue tracker holds only the C-0xx backlog tracking issues (#1-#21); zero
  provider-compatibility reports have been filed. Acceptance requires filed reports, which are
  operator/external-driven — remains OPEN, not DONE.

---

## Milestone 9 — Independent verification

### C-080 Protected anchor verification in the runtime path
- Risk: H
- Acceptance: artifact verification reports `PROTECTED_ATTESTED` from the protected store, with no
  repository fallback, through the authorized elevated read-only probe.
- Dependencies: operator authorization for the elevated probe
- Evidence: attestation plus `BENCHMARK_ARTIFACTS_VERIFIED`

### C-081 Acceptance suite independence audit — DONE 2026-12-31
- Risk: M
- Acceptance: the acceptance suite is shown to fail a deliberately weakened implementation, proving
  it does not merely mirror the implementation's own tests.
- Dependencies: none
- Evidence: mutation test record
- Resolution: `test/mutation-independence.test.js` copies the tree phase3-governance needs into
  scratch, proves the unmutated copy passes the verifier-binding assertions (control), then applies
  five single-check weakenings to `src/core/verifier.js` — producer self-verification accepted,
  evidence-hash mismatch accepted, unanchored registry accepted, untrusted verifier accepted,
  empty-artifact step accepted — and requires the suite to fail each time. Mutation anchors are
  asserted exactly-once in the source, so verifier drift fails the record loudly instead of
  silently vacating it; the real tree is never modified. (Harness note: grandchild runners must
  not inherit `NODE_TEST_*` env or Node's recursion guard skips every file.)

---

### C-082 Design content-addressed evidence index — OPEN (design only)
- Risk: H
- Acceptance: an additive, versioned SHA-256 content index of reusable fixtures and unique
  per-run evidence, bound to the source commit and accepted run manifests; exact path/byte
  reconstruction, run identities, ledger chain, timestamps and independent verification preserved;
  deterministic serialization, collision/missing-blob checks, atomic publication, tamper negatives
  and round-trip tests; checkout/materialization time, path count and actual storage measured
  separately (repeated paths are not Git storage savings); no historical evidence, frozen
  manifests, Session B or r46 records deleted, moved, overwritten or rewritten.
- Dependencies: C-001, C-002, C-081; separate operator approval before any prototype (isolated
  fixtures only). (Former "PR #1 verification corrections" dependency discharged 2027-01-01:
  PR #1 closed as superseded — its Dec-25 tree snapshot predates consolidation and the audit
  passes; see the closing comment on the PR.)
- Evidence: schema/design decision, read-only inventory, equivalence and negative-control reports.
- Status note 2027-01-02: P0 design drafted (`docs/EVIDENCE-INDEX-DESIGN.md`) with measured
  read-only inventory at `93c35333` (408 tracked files, 368 unique blobs, 515,035 repeated
  bytes); equivalence argument and TN-1..TN-6 negative controls are design-level until the
  gated P1 prototype on isolated fixtures. Implementation remains gated on separate operator
  approval; no evidence moved/deleted/rewritten.
- Status note 2027-01-02 (later): P1 prototype built and tested on isolated fixtures only
  (`scripts/iso/evidence-index.js`; TN-1..TN-6 + round-trip green; CLI refuses real roots by
  default). Read-only overhead measured: evidence/ index 102,552 canonical bytes. P2 (real
  publication) and P3 remain gated on separate operator decisions.
- Status note 2027-01-02 (later still): P2 scratch generate+verify executed on the operator PC
  at `c47e6d0c` (store in %TEMP%, digest `fca8beda…`, verify ok, nothing published into
  `evidence/`). Publication remains the operator's separate go/no-go.
- Status note 2027-01-02 (Step 6): P2 publication GO under operator
  authorization ("Authorized, to continue autonomously"). Decisions:
  (a) in-repo store `evidence/index/` (`blobs/<aa>/<sha256>`,
  `index-<digest>.json`, `CURRENT` pointer-last inside the store);
  (b) scope `evidence/` only (fixtures excluded for now; additive later);
  (c) pointer beside the store (store-root `CURRENT`, script-native).
  Generation stays read-only over the tree (store excluded from scan);
  verify mode added to CI (regression workflow, clean-checkout tree
  equivalence). P3 remains gated on a separate decision.
  Correction 2027-01-02: first generation indexed ignored scratch;
  regenerated with `--tracked-only` (digest `873b6841…`, 376/350).
- Provenance: operator-filed GitHub issue #21 (additional tracking item, not an original C-ID in
  the 19-item backlog) transcribed 2027-01-01 to keep backlog and tracker in sync. Implementation
  is explicitly gated by separate operator authorization; no implementation, live inference, paid
  activity or production activation is authorized by this entry.

---

## Milestone 10 — Security qualification

### C-090 Containment negative controls in CI where reproducible — DONE 2026-12-31
- Risk: H
- Acceptance: negative controls that can run without Windows Sandbox are exercised in CI; those
  that cannot are documented as host-only and are not claimed to pass in CI.
- Dependencies: C-003
- Evidence: workflow results plus a documented host-only list
- Resolution: hosted regression runs the portable contained suite
  (`scripts/run-contained.js test`, Node `--permission`) on ubuntu-latest and windows-latest,
  exercising broker/launcher fail-closed gates, contained-child network denial, credential-env
  stripping, .wsb generation validation, and the platform plan matrix (PowerShell gate negatives
  on the windows job). The host-only list — operator-config/ledger-gated suites, `SKIP_PS_DEFAULTS`
  cases, real Sandbox/AppContainer launches, and the uncontained-only dialect-proxy pacing case —
  is documented in `docs/PHASE3-CONTAINMENT-DESIGN.md` section 6 and enforced by
  `test/containment-ci-coverage.test.js`; the operator-PC `conductor-win` self-hosted dispatch is
  the only automation that can exercise host-only surfaces, and no hosted run claims them.

### C-091 Secret scanning and push protection status — DONE 2027-01-01
- Risk: H
- Acceptance: availability of GitHub secret scanning and push protection is recorded as AVAILABLE
  or PLAN_RESTRICTED with evidence, and the local pattern scan is retained as defence in depth.
- Dependencies: operator GitHub authentication
- Evidence: capability matrix entry
- Resolution: PLAN_RESTRICTED. Probed 2027-01-01: secret-scanning and dependabot alerts endpoints
  return 403 `Resource not accessible by integration` on this private free-plan repo;
  `security_and_analysis` absent from the API response. Recorded in
  `docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md` (2027-01-01 capability record) under the $0
  constraint — no paid plan proposed. Local defence in depth retained:
  `.github/workflows/security.yml` pattern scan + tracked-file rejections + zero-dependency
  assertion (header updated from UNVERIFIED). Guarded by `test/claims-register.test.js`.
  UPDATE: the `PLAN_RESTRICTED` verdict above is superseded by the operator's visibility
  change to public. Hosted runners are now free in standard minutes (Windows included),
  retiring the `conductor-win` self-hosted runner requirement; secret scanning and push
  protection are default-enabled for public repositories by platform default (read-back via
  the integration token remains restricted). Local defence-in-depth scan retained; guards
  updated in `test/claims-register.test.js`.

---

## Milestone 11 — Commercial readiness

### C-100 Evidence-backed positioning — DONE 2027-01-01
- Risk: M
- Acceptance: every public claim traces to a recorded measurement; no claim of universal
  compatibility, production readiness or demonstrated token savings beyond available evidence.
- Dependencies: C-010, C-020
- Evidence: claims-to-evidence register
- Resolution: register at `docs/CLAIMS-EVIDENCE-REGISTER.md` inventories README/INDEX/QUICKSTART
  claims with SUPPORTED/QUALIFIED dispositions traced to CI runs, tests, and artifacts. Two
  absolutes tightened 2027-01-01 ("any agent, any model" → bring-your-own wording; unqualified
  "no live agents…" → offline-by-default with operator-gated live adapters named). The simulated-
  benchmark anti-claim is retained and guarded. C-010/C-020 remain the only path to any future
  live-savings claim; none is made today. Guarded by `test/claims-register.test.js`.

### C-101 Licensing decision
- Risk: M
- Acceptance: licensing is confirmed by the operator. Existing state is all rights reserved for original Conductor
  code with zero runtime dependencies; no new license is introduced without explicit authorization.
- Dependencies: operator decision
- Evidence: recorded decision
- Working direction (operator, 2027-01-01): build toward primary income.
  Position Conductor as ECC-grade prompt/content doctrine carried on a
  stronger deterministic runtime (containment, qualification, evidence).
  Fastest cash first, in parallel with evidence milestones: productized
  services (fixed-fee harness setup/qualification; no comparative claims
  needed) and GitHub Sponsors now; activation completion and the C-010
  live benchmark next (the only path to public "better than ECC" claims
  and to product pricing). All-rights-reserved posture HELD until C-010
  evidence supports a product/license decision; no OSS relicense without
  explicit operator authorization.
- Status note 2027-01-02 (Step 6): reviewed under the operator's Step 6
  authorization. The generic authorization names no license and is NOT
  treated as relicense authorization; per the standing working direction
  above, the all-rights-reserved posture is HELD until C-010 evidence
  supports a product/license decision. C-101 remains an explicit operator
  decision after C-010.
