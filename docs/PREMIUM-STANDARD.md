# Premium Standard — Phase Blueprints

Normative annex to SOP-04 §8 (DESIGN-DOCTRINE-AND-SOPS.md). Every phase
exit criterion in this system derives from a row of this blueprint; a
phase may not exit on producer prose — each row demands its named
evidence artifact. Thresholds are labeled **[industry]** (externally
benchmarked, sources in §8) or **[house]** (Conductor floor, stricter or
equal). Deviations require an explicit, labeled accepted-risk record
(owner + expiry), never a silent lower bar.

## 1. Delivery system standard (all phases)

| # | Criterion | Threshold | Evidence |
|---|---|---|---|
| D1 | Change lead time (commit → production) | < 1 day **[industry: DORA elite]** | Deploy log |
| D2 | Deployment frequency | On demand, multiple/day **[industry: DORA elite]** | Deploy log |
| D3 | Change fail rate | ≤ 5% **[industry: DORA elite]** | Incident/deploy records |
| D4 | Failed-deployment recovery | < 1 hour **[industry: DORA elite]** | Incident timeline |
| D5 | Production-readiness verdict | Go / Conditional-Go / No-Go classified by evidence, blockers named with owner + deadline **[industry: PRR]** | Readiness record |

DORA levels are emergent clusters from survey data, read per-metric
against their band — Elite is the operating target; a metric outside
its band is a diagnosed defect of the delivery system, not a rounding
error. (Pressing note: D1–D4 describe the *system that ships*; a single
run cannot "be" DORA-elite — the blueprint binds the practices in
§2–§6 that produce those numbers.)

## 2. Phase blueprints

### G0 — Plan (Architect exit)

Expected artifacts: step graph; per-step measurable criteria with
named probes; variant/state enumeration incl. zero/null; pinned
boundary semantics (exact counts, breakpoint thresholds ±1,
interaction modalities, per-style contrast pairs); aggregate display
semantics derived from the enumerated matrix (e.g. "from $X" = minimum
across variants); canonical machine values distinct from display
strings; single UI state mechanism; named mutation negative control;
exact write scope; risk register.

Strict rows:
| # | Criterion | Threshold / form |
|---|---|---|
| P1 | Enumeration completeness | Every variant/option/state incl. zero/null has a criterion covering its reachable path, or an explicit exclusion **[house]** |
| P2 | Boundary pinning | No ambiguous predicates ("mobile", "next 7 days") survive planning **[house]** |
| P3 | SLOs defined where services are touched | Availability + latency SLIs with source, window, target, owner, approver (§4) **[industry: SRE]** |
| P4 | Break-even defined where spend is touched | Break-even CPA/ROAS computed from margin before any plan (§5) **[industry]** |
| P5 | Creative brief complete where ads are touched | Objective, audience, core message, hook direction, format specs, tone (§6) **[industry]** |
| P6 | Mutation control named | One deliberate breakage the probe must catch, identified pre-build **[house]** |

Reject conditions: any of P1–P6 unaddressed; criteria that are not
measurable; scope overlapping without lane disjointness.

### G1 — Build (Builder exit)

Expected artifacts: candidate bound to exact bytes; claims enumerated
and backed; every change mapped to a confirmed defect ID with probe
evidence; reachable-path walk performed by the Builder or paths named
unverified; unpinned-semantics assumptions flagged in claims.

Strict rows (advanced coding techniques are binding here):
| # | Criterion | Threshold |
|---|---|---|
| B1 | Test discipline | TDD or characterize-first for changed behavior; property-based tests for parsers/serializers/money/time logic **[house]** |
| B2 | Coverage of changed code | ≥ 80% line/branch on changed paths, automated in CI **[industry: PRR automation guidance]** |
| B3 | Mutation resistance | Critical-path logic survives deliberate mutation probes (the G0 mutation control at minimum) **[house]** |
| B4 | Static gates | Lint/type clean; zero Critical/High dependency vulnerabilities **[industry: PRR]** |
| B5 | Accessibility (UI) | WCAG AA: contrast ≥ 4.5:1 normal text, ≥ 3:1 large, computed per style actually used; focus visible; ≥ 24px targets (44px touch preferred) **[industry: WCAG]** |
| B6 | Web performance (UI) | Core Web Vitals "good": LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1 at p75 **[industry]** |
| B7 | Error isolation | Feature inits guarded so one component's throw cannot cascade-disable unrelated features **[house]** |
| B8 | Traceability | 100% of changes mapped to confirmed defects; unmapped = scope violation **[house]** |
| B9 | Final-bytes exercise | Builder walk executed on final bytes; post-exercise edits re-exercised **[house]** |

Reject conditions: unmapped changes; walk claims over superseded
bytes; any B-row threshold missed without labeled accepted-risk.

### G2 — Verify (Verifier exit)

Expected artifacts: load probe result; shipped-artifact probe outputs
(exact commands + exit codes + output); boundary probes at ±1;
per-style contrast table; negative/mutation control results;
regression walk; unverified list.

Strict rows:
| # | Criterion | Threshold |
|---|---|---|
| V1 | Load probe | Zero console errors before any walk; load failure = automatic REJECT **[house]** |
| V2 | Shipped-artifact execution | Probes load/run the candidate files themselves; re-implemented logic in tests is invalid evidence **[house]** |
| V3 | Candidate binding | Evidence artifacts bound to exact candidate hash/bytes **[house]** |
| V4 | Negative controls attempted | Wrong-candidate / tamper / mutation controls actually performed and recorded, never declared **[house]** |
| V5 | Production-readiness evidence (production-bound work) | Load report, rollback rehearsal timing, restore exercise, dashboard/alert proof — gaps classified Blocker / Conditional / Accepted-risk / N-A **[industry: PRR]** |

### G3 — Review (Reviewer exit)

Expected artifacts: explicit ACCEPT/REJECT verdict citing evidence
per blueprint row; residual risks classified (Blocker / Conditional
with owner+deadline / Accepted-risk with approver+expiry / N-A with
rationale). Absent verdict = reject. Reviewer judges the evidence
bundle against this blueprint, discharged row-by-row — a row without
evidence is an open finding, not a pass.

## 3. Advanced coding techniques (binding in G1)

- **Deterministic verification culture:** exact commands, outputs, and
  candidate hashes in evidence; exit code alone never satisfies a claim.
- **Boundary & property thinking:** threshold±1 probes, zero/null/empty
  enumeration, property-based tests for invariants (round-trips,
  monotonicity, idempotence), fuzzing inputs where parsers exist.
- **Mutation thinking:** every critical claim gets a falsification
  attempt (mutation control, wrong candidate, spoofed identity).
- **Performance as behavior:** latency/throughput measured, not
  asserted; budgets (B6, §4) enforced like correctness.
- **Resilience defaults:** explicit timeouts on outbound calls
  (≤ 3s **[industry: PRR]**), retries only on idempotent operations
  with exponential backoff + jitter, bounded pools/queues,
  circuit breakers, graceful degradation.
- **Security defaults:** least-privilege access, secrets via manager
  (never in source/artifacts) with tested rotation, encryption in
  transit/at rest where applicable, input validation at every boundary.

## 4. Building & scaling standard (capability: scaling)

| # | Criterion | Threshold | Evidence |
|---|---|---|---|
| S1 | Availability SLO | 99.9% / 30d default → error budget 0.1% (e.g. 3,000 failed req / 3M) **[industry: SRE Workbook]** | SLO document + dashboard |
| S2 | Latency SLIs | Stated thresholds per service (e.g. 90% < 100ms, 99% < 400ms internal) **[industry: SRE Workbook]** | SLI definitions |
| S3 | Burn-rate alerting | Alert on error-budget burn rate (short+long window), not static CPU/memory thresholds **[industry]** | Alert config + test fire |
| S4 | RED per service | Rate, errors, duration instrumented on every request-driven service **[industry: RED]** | Dashboard |
| S5 | USE per resource | Utilization, saturation, errors per resource (CPU, disk, pools, queues) **[industry: USE]**

| S6 | Load proof | Load test at expected peak; stress ≥ 50% beyond peak; bottleneck + saturation point reported **[industry: PRR]** | Load report |
| S7 | Autoscaling validated | Scale-up/down triggered in test; response + stability measured **[industry: PRR]** | Test record |
| S8 | Rollback | Rehearsed and timed (< 5 min target) **[industry: PRR]**; schema changes backward-compatible or with tested rollback **[industry]** | Rehearsal log |
| S9 | Data safety | PITR where state owned; restore exercised against stated RTO/RPO **[industry: PRR]** | Restore exercise |
| S10 | Admission control | Rate limits, timeouts, bounded queues, load shedding behave as designed under test **[industry]** | Test results |

## 5. Marketing standard (capability: marketing)

| # | Criterion | Threshold | Evidence |
|---|---|---|---|
| M1 | Business-metric primacy | Judge on new customers, LTV:CAC, MER — platform ROAS/CTR are diagnostics, never goals **[industry]** | Metric pack |
| M2 | Break-even first | Break-even CPA/ROAS computed from margin before spend (break-even ROAS = 1 / gross margin) **[industry]** | Unit-economics sheet |
| M3 | Funnel instrumentation | impression → click → landing → conversion → retained measured from one source of truth before optimization **[house]** | Instrumentation map |
| M4 | Baselines | Medians over 30–90 days, learning periods (~7d post-change) excluded **[industry]** | Baseline report |
| M5 | Deviation triggers | Core metric > 30% off 30-day median for 3+ consecutive days → diagnose before budget moves **[industry]** | Trigger log |
| M6 | Message match | Creative → landing → offer continue one promise; high-CTR/low-conversion diagnosed as mismatch first **[industry]** | Message-match check |
| M7 | Test discipline | One variable per test; predeclared hypothesis, metric, min volume/duration; no decisions on noise **[house]** | Test registry |

## 6. Advertising standard (capability: advertising)

| # | Criterion | Threshold | Evidence |
|---|---|---|---|
| A1 | Creative quality score | ≥ 67% of best-practice signals present (top-third band): hook ≤ 3s, brand early, single CTA, native format, legible text/captions — top-third creative observed ~15% cheaper CPM and higher ad recall than bottom-third **[industry: CQS study]** | CQS checklist per asset |
| A2 | Attention metrics | Hook rate 25–30% solid, > 40% elite; hold rate 40–50% typical, > 60% strong **[industry]** | Platform report |
| A3 | CTR judged by placement | Feed ranges ≠ reels/stories (structurally lower link CTR); compare within placement/format/audience **[industry]** | Benchmark table |
| A4 | Kill/scale rules | Predeclared per asset (e.g. kill at CTR < 50% of control or CPA > 25% worse than target, sustained 48–72h); minimum test volume (≥ 3 days, ~2,000 impressions / 50–100 clicks) before judgment **[industry]** | Rule sheet |
| A5 | Fatigue watch | Frequency > ~2.5–3.0 on cold audiences with rising CPM → refresh creative or expand audience; never bid through fatigue **[industry]** | Fatigue report |
| A6 | Efficiency truth | CPA judged against break-even (M2); incrementality checked with holdouts where feasible — platform ROAS is not incremental ROAS **[industry]** | Economics pack |

## 7. Evidence & audit

Every row above maps to a named evidence artifact; the Reviewer
discharges the blueprint row-by-row (G3). Production-bound verdicts
use the PRR classification — **Go** (evidence satisfies criteria, no
open blocker), **Conditional Go** (each condition concrete: mitigation,
owner, deadline, verification), **No-Go** (blocker open) — with the
approver and evidence set recorded. Anything not exercised is reported
as unverified; silence is never coverage.

## 8. Sources

- DORA 2024 elite/high/medium/low bands (lead time, frequency, fail
  rate, recovery): https://www.teamretro.com/guides/agile-metrics/dora-metrics/ ;
  https://calculateyogi.com/technology/dora-metrics-calculator
- Production readiness (Go/Conditional/No-Go, load/stress ≥ 50% over
  peak, rollback/restore rehearsal, RED, zero Critical/High):
  https://maddevs.io/amp/blog/software-go-live-readiness-assessment/ ;
  https://dryfixtech.com/production-readiness-review/ ;
  https://github.com/Kython99/production-readiness-checklist ;
  https://stackpractices.com/docs/production-readiness-review-template/
- SLO/error budget, RED/USE/golden signals, latency SLI examples:
  https://www.groundcover.com/blog/4-golden-signals ;
  https://gainhq.com/blog/application-performance-metrics/ ;
  https://www.nobl9.com/site-reliability-engineering-tools/sre-best-practices
- Creative Quality Score (67–100% top-third: −15% CPM, +15% ad recall):
  https://thearf.org/wp-content/uploads/2023/03/CQS-report-updated.pdf
- Hook/hold/CTR bands, fatigue, min-volume and kill rules:
  https://hawky.ai/blog/tools-to-evaluate-creative-performance ;
  https://runneth.com/blog/key-creative-performance-metrics
- Business-metric primacy, break-even math, baselines/triggers:
  https://mhigrowthengine.com/blog/ad-creative-terms-glossary/ ;
  https://adlibrary.com/posts/meta-ads-performance-benchmarks
