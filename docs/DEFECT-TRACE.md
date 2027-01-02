# Defect trace — every recorded defect and its prevention treatment

Created 2027-01-01 during controlled activation. Rule: **a defect is
not closed until its row here names a treatment and a prevention
artifact.** Treatments are classified:

- **Mechanical** — a gate, script, or test in the tree fails closed on
  recurrence without relying on anyone remembering.
- **Procedural** — a runbook/brief rule; effective only when followed,
  stated honestly as such.
- **Residual** — recurrence remains possible; the row carries the
  explicit rationale/compensating control instead of silent exposure.
- **External** — caused outside Conductor (provider, infra, operator
  account state); treatment is response procedure, not code.

## A. Live qualification path (activation Step 4)

| # | Defect | Treatment | Prevention artifact | Status |
|---|--------|-----------|---------------------|--------|
| A1 | Frozen `.wsb` path nonexistent; manual launch without mapped results dir → `0x80070002` | Generated `.wsb` only, launched only after the supervisor prepares the run dir | `qualification-wsb.js`; runbook Step 4c | Mechanical |
| A2 | Direct `.wsb` launch bypassing supervisor (run `facc1cc6…`, invalid) | Orchestrator is the only sanctioned launch path; supervisor prepares/Consumes | `qualification-live-run.js`; runbook correction | Mechanical |
| A3 | Two-terminal human timing → `SANDBOX_NOT_READY` ×2 (attempts 1–2 consumed) | Single-session orchestrator: spawn supervisor, launch sandbox on prepared-dir, await verdict | `qualification-live-run.js` + tests | Mechanical |
| A4 | Manual runId handling: literal placeholder parser error, interactive-paste `return` semantics, stale-artifact reads | RunId read from artifact; atomic one-liners; superseded by orchestrator load path | Orchestrator; runbook | Mechanical |
| A5 | Stray single-instance Windows Sandbox VM blocks launch (`SANDBOX_BUSY` at three armings) | Pre-consume `vmwp` check refuses before spawn/consume; runbook precondition to close strays | `qualification-live-run.js` `defaultSandboxBusy` | Mechanical |
| A6 | Stale-run rescue launch fired outside its gating conditions (15th return) | Manual rescue path retired; orchestrator load + consumption-marker checks refuse stale runs pre-spawn | `qualification-live-run.js` | Mechanical |
| A7 | Pricing evidence stale at mint (`PRICING_EVIDENCE_STALE`, PF3) | Fail-closed refresh script derives zero-price record from pinned catalog, self-checks before writing | `qualification-pricing-refresh.js` + tests | Mechanical |
| A8 | Authorization↔pricing hash ordering trap (mint binds sha; refresh after mint obsoletes it, PF5) | Minter binds current pricing sha256; PF5 refuses mismatch pre-consume; runbook orders refresh→mint | `qualification-authorize.js`; PF5 | Mechanical |
| A9 | Financial-control evidence expiry discovered at dispatch, post-consume (attempt 3) | Refreshed evidence doc (24h clock aligned to pricing retrieval) + PF10 freshness refusal pre-consume + two-clocks runbook precondition | `evidence/kilo-anonymous-financial-control-20270101.json`; PF10 | Mechanical |
| A10 | `stopProcess` false `BROKER_SURVIVED` (spin-wait blocks `exitCode` delivery) | Pid-liveness probe `processAlive` (+ `/proc` zombie state on POSIX) | `qualification-run.js` + regression test | Mechanical |
| A11 | Silent waits (supervisor readiness, watcher loops) misread as hangs | Progress is file-observable (`run-id.txt`, `sandbox-ready.txt`, `broker-ready.txt`); snapshot diagnostics in runbook; orchestrator now logs every conduction stage to stderr (supervisor spawned → sandbox launching → awaiting verdict → supervisor exited code) so a wait is never silent under the orchestrated launch | `qualification-live-run.js` stage logs; marker protocol; runbook | Mechanical |
| A12 | Provider `503 temporarily_unavailable` ×5 (attempt 4) | None indicated — Conductor path verified correct to the provider door; retry inside freshness windows | Runbook attempt record | External |
| A13 | Kilo SDK retry storm burns the 5-call budget inside one run (attempt 4: five slots in ~55s against a provider 503) | Broker absorbs identical LIVE retries: a payload (transport id excluded, purpose normalized to the broker-derived value) whose first dispatch failed is answered from the recorded outcome — no budget consumed, no provider contact, audit-flagged `absorbedRetry`. Successes and distinct payloads are never absorbed; mock mode exempt | `file-broker.js` `absorbedRetry`/`retryKey`; `test/kilo-transport.test.js` LIVE retry absorption | Mechanical |
| A14 | C-010 both arms refused pre-dispatch: runners self-minted runId then demanded the authorization carry it (unsatisfiable); qualification minter omitted `singleUse`/`maxCostUsd` Arm A required while loader exact-key schema forbade them — $0, authorizations unconsumed | Authorization-as-identity: runners adopt peeked UUID runId (MAC gates dispatch), verifiers shape-check; schema reconciled — `singleUse`/`maxCostUsd` required + emitted by all builders, old artifacts invalidated; offline acceptance/tamper/expiry tests | `docs/C-010-COMPARATIVE-BENCHMARK.md` (Fix section); `qualification-authorization.js`; `session-a-run.js`; `benchmark-sandbox-run.js` | Mechanical |
| A15 | Benchmark boundary gates S5.3/E5.3 demanded `SIMULATED` unconditionally; live mode (no fixture env) yields boundary `LIVE` on allow, so live success would fail both gates (found during `allows=0` diagnosis, C-010 re-run) | Mode-following expectation via shared `transportBoundaryGateOk` (broker-exported, unit-tested); offline expectation unchanged. The `allows=0` FAIL `code` itself remains PC-local evidence to read back before any re-dispatch | `benchmark-broker.js`; `session-a-run.js` S5.3; `benchmark-sandbox-run.js` E5.3; `docs/C-010-COMPARATIVE-BENCHMARK.md` diagnosis | Mechanical |
| A16 | C-010 live arms `allows=0`: broker spawn-clocked 120 s deadline expired during guest cold start (~96 s of broker-ready wait + synchronous `kilo models` + launch precede `kilo run`); zero requests drained. Stacked: guest kilo window 90 s < broker 120 s; shim reply wait 25 s < live turn latency; shim request publish non-atomic (partial-read race observed in contained test) | Broker deadline from first-request arrival + 600 s startup cap (`createBrokerClock`, unit + spawn tests); guest window 150 s; shim `--wait 130000`; atomic tmp+rename publish in both shims | `benchmark-broker.js`; both entry ps1; both shims; `test/benchmark-broker.test.js`; `docs/C-010-COMPARATIVE-BENCHMARK.md` | Mechanical |
| A17 | Runner top-level `require(benchmark-broker.js)` transitively loads benchmark-shim contract before env assignment is set; cached null task fails E0.5 preflight allow (C-010 attempt 3, introduced by A15 fix `93e19f4d`) | Helpers extracted to leaf `benchmark-broker-lib.js` (no shim/transport requires); runners require leaf only; source assertions pin load order; E0.5-equivalent probe green | `benchmark-broker-lib.js`; both runners; `test/benchmark-broker.test.js`; `docs/C-010-COMPARATIVE-BENCHMARK.md` | Mechanical |
| A18 | Benchmark-broker live premise false: `qualification:false` cannot skip transport r46 exact-payload gate on non-fixture dispatch (`gateRequired` = no-requestFn OR flag) — every live benchmark call DENIED_BEFORE_DISPATCH at transport, provider never contacted (Arm A attempt 3 audit-proven) | Transport benchmark mode implemented (owner-delegated decision): `qualification:'benchmark'` reuses audited exception evaluator (route/pricing/auth bindings retained); fixture-mode and dedicated payload gate rejected with rationale in C-010 doc | `docs/C-010-COMPARATIVE-BENCHMARK.md`; `kilo-provider-transport.js`; `anonymous-qualification.js`; `qualification-exception.js` | Design |
| A19 | Benchmark-broker audit lines drop transport `detail`: C-010 attempt-4 Arm A `PROVIDER_FAILED` recorded with no provider status/body, so the rejection reason was undiagnosable from the quoted record (detail existed only in the broker out-body) | Dispatch and refuse audit lines now carry `detail` (already redacted/sliced at transport); spawned-broker provider-400 fixture test pins audit detail. Frozen r46 `file-broker.js` untouched. Attempt-4 cause pending PC read-back of the broker out-body | `benchmark-broker.js`; `test/benchmark-broker.test.js`; `docs/C-010-COMPARATIVE-BENCHMARK.md` attempt-4 addendum | Mechanical |

## B. Hero/visual rounds (Rounds 9–11, premium gates)

| # | Defect | Treatment | Prevention artifact | Status |
|---|--------|-----------|---------------------|--------|
| B1 | Round 9 checker false-positive: declared baseline pairs flagged as duplicate content | Checker skips declared baseline files in the extras sweep; candidate-vs-candidate duplicates still fail | `a3212cf3` + regression tests | Mechanical |
| B2 | Round 10 PASS overclaim: checker compliance conflated with visual improvement (hero pixel-identical v3→v4) | Acceptance keys on rendered result (S4); V7 hard-fails pixel-identical captures in changed sections | V7 gate; runbook Step 5 | Mechanical |
| B3 | Simulated CSS device mockup as hero proof survived ten rounds | `hero-fake-visual` + archetype-visual gates; v4 fails lint by design until replaced | Premium lint | Mechanical |
| B4 | Specimen pins (RapidFix archetype/intent) presented as template defaults | Custom slugs permitted; codified rules apply to known slugs only; per-dispatch derivation | Intent-general pins | Mechanical |
| B5 | Hand-curated per-round image sourcing (manual coursing) | Automatic photographic-direction v2 application routed by capability playbooks | `7479ad68` auto-apply gate | Mechanical |
| B6 | Simulated proof presented as fact (stats, reviews, 555 number, "Since 2012") | `placeholder-contact` lint (ship-grade hard fail); genuine-data requirement per user dispatch; specimen scope below | Premium lint `placeholder-contact` | Mechanical |
| B7 | Dead `.ba` mockup CSS (18 rules) shipped behind the real Round 11 photo | `hero-mockup-css-remnant`: mockup CSS with no served markup fails | Premium lint (gate audit) | Mechanical |
| B8 | Remote srcset on a single-file surface (Round 11) vs embedded data-URI protocol | `hero-img-not-embedded` under manifest `--single-file` pin | Premium lint + init pin | Mechanical |
| B9 | Imprecise provenance: unnamed "Unsplash contributor", CC0 mislabel | `hero-img-provenance-imprecise`: generic library contributor + host license mislabels fail | Premium lint (gate audit) | Mechanical |
| B10 | Alt text describes an action not in the frame (Round 11, likely) | No mechanical semantic gate exists; rendered-visual grading (S4) is the compensating control | Accepted residual (gate audit) | Residual |
| B11 | Checker tooling unavailable in dispatch environment → edit-only handoff accepted as done | Browser-free mechanical receipt: `check-round-bundle.js --lint-file` runs the full premium lint on one file (exit 0/1/2, JSON kinds) with no captures or probes needed, so an environment without Playwright can still produce a gate receipt pre-handoff; the Kilo adapter additionally applies the same lint at artifact-mint time during conduction, so lint-failing HTML cannot complete through Conductor at all. Handoff rule stands as backstop | `check-round-bundle.js --lint-file`; `kilo-adapter.js` mint gate; runbook Step 5 rule | Mechanical |
| B12 | `placeholder-contact` hard-failed the safe fictional 555 range on a declared specimen | Manifest `--specimen` pin downgrades to warning for declared test surfaces; ship-grade stays hard fail | Premium lint specimen scope | Mechanical |
| B13 | Dispatched hero asset is dead: pinned Unsplash `photo-1581091226825-a6a2a5aee157` returns HTTP 404 on every variant (operator-PC curl, 2027-01-02); only sibling frame `…ee158` survives in old posts and searches return different/premium frames — the asset is unrecoverable, so the candidate hero cannot render even before the embed rule | Operator-approved replacement: re-source a genuine, verified-live, free-license photo with named photographer in the dispatch environment, embed optimized as data-URI, alt written from the sighted frame. (Verified option: “Man repairing Android smartphone” by Clint Bustrillos, Unsplash License, unsplash.com/photos/K7OUs6y_cm8; Unsplash+ premium frames rejected on license.) Asset liveness is verified at sourcing time in the dispatch env; the offline lint receipt cannot fetch — liveness + receipt together are the gate. EXECUTED 2027-01-02 (operator PC): Clint Bustrillos replacement downloaded (HTTP 200, JPEG 329,736 B), embedded as data-URI in candidate `0c8a29e9…`, alt rewritten from the sighted frame (old alt was false), lint exit 0, checker bundle ok:true, visual grade = genuine improvement over v4 | Remedy README Round 11 addendum; `--lint-file` receipt; photographic-direction v2 sourcing | Procedural |

## C. Kilo integration

| # | Defect | Treatment | Prevention artifact | Status |
|---|--------|-----------|---------------------|--------|
| C1 | Exact Kilo version pin (7.11.2) refusing live 7.11.3 | `versionCompatible` range gate (≥7.11.0 <8) + regression-guard test | `kilo-transport.js`; `3036727c` | Mechanical |
| C2 | `v1-plus-policy` config shape rejected by Kilo 7.11.3 `config check` | Supported/rejected shapes recorded as evidence via config-check probe; probe now also validates the operator's own `kilo.jsonc` (`config check` phase, exit 3 on rejection) so a limit-without-output recurrence fails preflight instead of crashing dispatch | `kilo-config-check.js`; Step 2 record | Mechanical |
| C3 | Omniroute `limit`-without-`output` → `ConfigInvalidError` (10 entries) | One-time repair script deletes incomplete limits, backs up original | `scripts/patch-kilo-omniroute-limits.js` | Mechanical |
| C4 | MCP `openrouter` still `needs_auth` after C3 repair | Operator re-auth in a fresh Kilo session (Step 3) — outstanding | Runbook Step 3 | External (operator) |
| C5 | Checker run from wrong cwd (`C:\Users\josho`) silently targets nothing | Commands pin `cd` to repo root; known-trap record | Runbook command blocks | Procedural |
| C6 | Kilo-side conductor wiring (skill/agent files) presence rested on operator memory — config-check proved config *shape*, never that `wire-kilo --apply` output exists or is current | Wiring-inventory phase in `kilo-config-check.js`: every existing kilo config dir must hold the full generated asset set byte-identical (skills+instructions required in all modes; agents complete+fresh when present, skills-only mode reported); absent/stale/partial fails Step 2 closed (exit 3) naming the remedy | `kilo-config-check.js` `checkWiringInventory`; `test/kilo-config-check.test.js`; `wire-kilo.js` `buildWiringAssets` | Mechanical |

## D. Development-process traps observed this session

| # | Defect | Treatment | Prevention artifact | Status |
|---|--------|-----------|---------------------|--------|
| D1 | Direct `node --test` bypasses contained harness (false verdicts) | Judge only via `npm test` (contained launcher) | `scripts/run-contained.js` | Procedural |
| D2 | Parallel same-file edits race | Sequential asserting patches with exact-count anchors | This trace's creation method | Procedural |
| D3 | Playbook schema exact-count trap (5 bestPractices / 3 antiPatterns) | Merge into existing bullets, never append past the cap | Schema tests | Procedural |
| D4 | Ledger event-wrapper and test-helper signature traps | Documented in session record; tests adjusted to real shapes | Test suite | Procedural |
| D5 | Agent sandbox workspace resets to base commit mid-session | Stash uncommitted state, reset to pushed origin tip, re-apply | Drill used at `6453fee7`/`58c790da`/`89e68482` restores | External (infra) |
| D6 | Supplied `--build-report` seal command double-prefixed paths: `--base` joins *relative* args (`resolveIn` honors absolute paths), so base-prefixed relative `--manifest`/`--out` resolved to `work/<test>/work/<test>/…` (ENOENT exit 1); retry then hit the `report-exists` overwrite guard (exit 2, no `--force` used) | Supply **base-relative** or absolute paths with `--base`; verdict seal via report disposition + checker re-run (`verdictConsistent`) is the fallback and is machine-verified. Recorded verbatim in runbook + remedy README | Runbook Activation record 2027-01-02; `check-round-bundle.js` `resolveIn` | Procedural |

## Open residuals summary

- **B10** alt semantics — rendered grading compensates; no mechanical gate possible today.
- **C4** MCP re-auth — operator action outstanding (Step 3).
- **Step 5 completion** — candidate fixes (embed, dead-CSS removal,
  provenance, alt), screenshots, and the checker bundle remain the
  operator/Kilo pipeline's to run; the gates above now fail the
  current candidate (`0937b95d…`) on B7/B8/B9 until fixed.
