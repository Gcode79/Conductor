# Conductor Potential — Reassessment (2026-12-29)

**Question:** have we capped Conductor's potential? Deferred earlier
pending probe evidence; the evidence is now complete (Protocol-5
cohort, retry11, Slice-4 live runs 1–12). This reassessment updates the
prior answer with measured results. Verdict unchanged in kind,
sharper in ranking: **the design caps failure modes deliberately; it
does not cap capability. The remaining ceilings are availability,
schema compatibility, routing intelligence, and cross-run learning —
in that measured order.**

## Evidence base

- Protocol 5 (`sandbox/generated/conductor-comparison-results.jsonl`):
  conductor-only PASS (byte-exact, negative control verified),
  ecc-only PASS (byte-exact); combined DNF chain resolved to (a)
  pre-anchor credential cooling, (b) zapier MCP schema rejected by
  Gemini (`negatable`, declaration 352), quarantined by wrapper,
  (c) verifier-link quota cooling after a byte-exact builder
  (retry11). See `WINDOWS-KILO-TESTING.md`.
- Slice-4 live (`domain-benchmark-results.jsonl`, 12 tasks):
  checker-pass 10, tests-pass/non-pin-bytes 1, missing artifact 1;
  builder artifacts landed 11/12; chain completion 0/12 under free
  quota (cooling link varies: builder/verifier/reviewer/primary).
- Structural battery: 857 tests / 849 pass / 0 fail at baseline
  `c0f79f8e`; operator local battery closed at 850/114, 847 pass.

## What the evidence changed

1. **Breadth: proven, ceiling lifted.** The prior assessment flagged
   "2 tasks only; Slice-4 never run live" as an open cap. Twelve
   domains now have live builder-side datapoints in the real-home
   conductor workflow: 11/12 artifacts landed, 10 checker-pass, 1
   tests-pass with alternate bytes. Breadth is demonstrated at the
   builder layer; it remains checker-bounded (semantic depth equals
   checker depth), but it is no longer hypothetical.
2. **Availability: quantified, now the binding constraint.** Zero
   false accepts in 13 live runs; every incomplete chain recorded
   `ok:false` with the cooling link named (timestamp + agent).
   Completion is denied by per-minute credential budget against
   full-context multi-dispatch mass on the free route — while both
   isolated Protocol-5 arms completed fully. Availability, not
   correctness, is what the free tier withholds. Ceiling-raisers, in
   order: dispatch pacing/backoff inside Conductor's own runtime,
   chain checkpoint/resume (a cooled verifier link relaunches instead
   of the run dying at the deadline), credential pooling.
3. **Schema compatibility: new cap found and bounded.** Real-home MCP
   surfaces vary per install; hosted schemas carry extension keys
   strict provider dialects reject. One server (zapier, ~66+ tools)
   blocked the entire combined arm until bisected (anchored-evidence
   classifier, two false-positive defects found and fixed en route)
   and quarantined. The durable fix is product-level: a doctor/
   preflight that validates tool schemas against the target dialect
   locally and quarantines offenders, plus a sanitizer at the
   conversion seam. Until shipped, every install re-derives this by
   hand — the clearest distribution risk identified to date.
4. **Routing intelligence: unchanged open ceiling.** Classification
   remains deterministic (keyword/intent) in Conductor's planner;
   live runs add no evidence against it, and ECC's in-Kilo routing
   produced correct subagent selection throughout (builder dispatched
   in 13/13 live runs, verifier reached in 9/13). Semantic routing
   remains an opportunity, not a measured defect.
5. **Cross-run learning: data now exists, loop unbuilt.** Ledgers are
   hash-chained and complete (Protocol-5 + 12 Slice-4 entries +
   diagnostics hardening derived from live failures). Nothing yet
   consumes them to retune routing, budgets, or quarantine lists
   automatically. The engineering loop around the project demonstrably
   learns (three diagnostics fixes landed from live evidence this
   session); the product loop does not — yet.

## Invariants reaffirmed (not ceilings)

- Premium blindness and Advanced Premium standards (SOP-04 §6–7):
  no live result was weighted by model tier; every incomplete chain
  was recorded rejected/DNF, never waved through. Zero false accepts
  across 13 live runs is the behavioral proof.
- Evidence-bound acceptance: byte-exact pins, harness-rerun tests,
  negative controls, and checkpoint-style ledger entries separated
  "builder produced correct bytes" from "chain completed" in every
  run — including run 1, where tests-pass and pin-fail coexisted and
  both facts were recorded.
- Fast legible failure: retry11-onward failures attribute to link +
  timestamp + cause in-band; the 15-minute silent hang (retry6) is
  the historical counterexample the diagnostics work eliminated.

## Recommended sequence (systematic, gated)

1. **Doctor + dialect validator** (additive; no live-path change):
   local preflight enumerating MCP schemas where reachable, flagging
   provider-dialect violations by server/tool (names only), printing
   a quarantine snippet. Fixture tests incl. the `negatable` corpus.
2. **Sanitizer/quarantine integration:** decide placement (conversion
   seam vs. config quarantine) from doctor evidence; strip-vs-disable
   policy recorded per violation; live-path change only with tests.
3. **Availability work in Conductor's own runtime:** inter-dispatch
   pacing + cooled-link resume, exercised first against the contained
   battery (fake transports), then one live canary task.
4. **Domain variants:** ecc-only Slice-4 arm (isolated; cheapest),
   combined last (inherits real-home mass + quota).
5. **Learning loop:** ledger-driven retuning (routing hints,
   budget defaults, quarantine defaults) once 1–4 stabilize the
   inputs it would learn from.

Each step lands only with battery + CI green and a docs record;
no step weakens a gate to make a run pass.
