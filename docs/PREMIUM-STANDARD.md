# Premium Standard — Phase Blueprints

Normative annex to SOP-04 §8 (DESIGN-DOCTRINE-AND-SOPS.md). Every phase
exit criterion in this system derives from a row of this blueprint; a
phase may not exit on producer prose — each row demands its named
evidence artifact. Thresholds are labeled **[industry]** (externally
benchmarked, sources in §9) or **[house]** (Conductor floor, stricter or
equal). Deviations require an explicit, labeled accepted-risk record
(owner + expiry), never a silent lower bar. This blueprint is one half
of the core mission — **reliability and premium at every phase**:
premium sets the measurable bar; reliability (fail-closed gates,
evidence bound to exact bytes, negative controls) proves it was met,
at each phase, every time.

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
| V6 | Mechanical bundle gate (standalone rounds) | `scripts/check-round-bundle.js` against the dispatch manifest passes (one tool for the round lifecycle: `--init` assigns the test folder, `--build-report` scaffolds the disposition from disk, the checker verifies): starting/final hashes agree manifest↔disposition↔disk, computed diff hunks exactly match mapped rows, required captures exist at the requested widths bound to the final hash and pass content verification (no duplicate bytes across distinct captures, no blank/error-page diversity signature), probes carry the round nonce and fresh timestamps with no recycled evidence tokens, and all round evidence lives in the assigned dedicated test folder inside the project folder under test (evidence resolving outside it fails closed); contrast probes are recomputed from recorded fg/bg — a transparent background, a ratio that does not match the computation, or an fg that does not match the named design token in the candidate fails the bundle; probes pinned in the manifest at dispatch are presence-enforced (`probe-missing` fails the bundle like a missing capture) and pinned probe-value expectations (`--probe-expectations`: {id, field, op, value} with eq|ne|lt|lte|gt|gte|exists on dotted paths) are validated against the recorded probes (`probe-expectation` fails the bundle — presence is not correctness); the candidate stylesheet itself is also scanned — opaque rule-internal color/background pairs below WCAG AA fail the bundle, while translucent/composited pairs and token-on-base ratios are reported for the reviewer, and a scan examining zero opaque pairs fails as unverifiable; declared baseline capture pairs are pixel-diffed with the changed-pixel fraction per pair reported for hunk mapping; computable premium rows are linted from source — `<img>` without an alt attribute and `:focus` rules removing the outline without a compensating indicator fail the bundle, and sub-44px tap-target declarations on interactive selectors fail the bundle; pixel-identical baseline captures fail as `visual-diff-zero` when a computed visual hunk mechanically maps to that capture's section (hunk→section mapping from the diff and final-source landmarks; script/comment/aria-only hunks and hunks mapping to other sections surface as warnings, V7); remaining probe semantics not pinned by expectations and capture-to-section correspondence remain reviewer-judged from the artifacts); a prose-only report or a rejected bundle cannot support ACCEPT **[house]** |

### G3 — Review (Reviewer exit)

Expected artifacts: explicit ACCEPT/REJECT verdict citing evidence
per blueprint row; residual risks classified (Blocker / Conditional
with owner+deadline / Accepted-risk with approver+expiry / N-A with
rationale). Absent verdict = reject. Reviewer judges the evidence
bundle against this blueprint, discharged row-by-row — a row without
evidence is an open finding, not a pass. An ACCEPT issued while any
core reachable path is admitted unverified is invalid — conditional
acceptance exists only as a labeled accepted-risk with owner and
expiry (§2 G3 row discipline applies to the verdict itself).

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

## 8. Design arsenal — by business-model intent

Design capability is selected by what the business must make the
visitor do. Everything on the surface — hierarchy, visual, motion,
copy, CTA — is built according to that intent, and the intent is
pinned at dispatch (`--intent`, pair-validated against
`--hero-archetype`) so premium lint enforces the match mechanically:
mismatched pairs fail, and a hero with no primary action for the
pinned intent fails. The arsenal (capabilities `design-direction`,
`hero-design`, `motion-design`, `web3d-experiences`,
`photographic-direction`) composes per intent; every surface ships
exactly **one signature moment** specified precisely (trigger, phases,
timing, mobile version, reduced-motion version, static fallback) —
scattered effects are noise, and usability (load, responsiveness,
accessibility, Core Web Vitals) is a design constraint, not a QA phase
below the line. Type is the design: display/body scale contrast
≥ 10:1, negative tracking on display, deliberate line breaks,
tokens (type, color, spacing, motion) defined before markup; no pure
#000/#fff (use warm physical variants).

| Business model | Primary metric | Hero archetype | Lead capabilities |
|---|---|---|---|
| Local service | Bookings / calls | Outcome- + proof-led (visual: real place/team/process photography — device/product mockups are the SaaS pattern and auto-fail here) | hero-design, photographic-direction, motion-design (restrained) |
| SaaS / product | Trials / signups | Product-led (real UI or product scene) | hero-design, web3d-experiences, motion-design |
| Ecommerce / DTC | Purchases | Editorial / photographic product hero | photographic-direction, hero-design, web3d-experiences (viewer) |
| Portfolio / agency / creative | Inquiries / shortlist | Immersive signature (3D/WebGL, kinetic type) | web3d-experiences, motion-design, hero-design |
| Personal brand / expert | Calls / follows | Typography-first editorial | design-direction, photographic-direction, hero-design |

### Hero standard (capability: hero-design)

| # | Criterion | Threshold |
|---|---|---|
| H1 | Five-second comprehension | Outcome + audience + why-you answerable above the fold; < 4/5 respondents recalling all three = rework **[industry]** |
| H2 | Headline discipline | Concrete outcome in visitor language; 5–8 words target, ≤ 25 max; two sentences max **[industry]** |
| H3 | One primary CTA | Single visually unmistakable action; label describes the result ("Get my free quote"), not the mechanism **[industry]** |
| H4 | Proof adjacency | One checkable proof element (metric, rating, logo strip, tied quote) in the same above-fold section as the claim **[industry]** |
| H5 | First-paint visibility | Hero text/CTA/media visible on first paint; reveals below the fold only, never delaying LCP **[house]** |
| H6 | Mobile-first composition | Stacked at 375px with headline, CTA, proof visible without scrolling; desktop expands from mobile **[industry]** |
| H7 | Judged on the downstream event | Primary conversion event (booking/trial/purchase) declared pre-build and pinned at dispatch with its archetype (`--intent` + `--hero-archetype`, pair-validated — unpinned or mismatched intent fails dispatch/checker); scroll depth/clicks are diagnostics **[industry]** |
| H8 | Rendered headline breaks | At every target width the key phrase never hyphen-splits across lines and the last line never strands a single word; breaks fall at phrase boundaries (manual break spans, measure capped in `ch`, or `text-wrap: balance`), verified in rendered output — break points move with viewport, source inspection cannot prove them **[house]** |
| H9 | Specificity, no adjectives | Headline/support carry zero unquantified superlatives (powerful, seamless, world-class, leading, best-in-class…); every claim carries a number, timeframe, price-from, or guarantee, or is cut; specific counts ("52,847") beat round ones ("50,000+") **[industry]** |
| H10 | Objection named, risk reversed | The category's baked-in objection is named above the fold and answered in place (local service: firm quote before work starts, free diagnostic; SaaS: no card, cancel anytime); reassurance microcopy adjacent to the primary CTA states what happens next and what proceeding costs **[industry]** |
| H11 | CTA hierarchy integrity | Exactly one visually primary CTA in the hero; secondary actions are subordinate (text link/ghost); repeating the SAME primary action (header, sticky bar) is allowed, two equal-weight competing actions are a defect; proof sits between claim and ask, not only after it **[industry]** |
| H12 | Proof at the decision point | A compact proof element (rating + count, guarantee, named metric) repeats immediately adjacent to the primary CTA — the moment of highest doubt; below-fold proof sections never substitute; proof is attributed (platform, name, source) where possible **[industry]** |
| H13 | Cognitive-load budget | Above-fold inventory: ≤1 primary CTA, ≤3 competing focal points, one reading path (headline → support → proof → CTA); heavy-blur test still identifies the headline and CTA blocks, else the hierarchy is noise **[industry]** |
| H14 | Visual carries the proof | The hero visual shows the actual product/outcome in action (real UI, real device before/after, real place/team); generic stock, decorative illustration, or atmosphere-only imagery is a defect — the visual must evidence the headline claim, not decorate it, matched to the declared archetype — local-service proof is place/team/process in action, SaaS proof is the real UI/product in use, ecommerce proof is the real product; a visual borrowed from another archetype (e.g. a device mockup on a local-service hero) is a defect however polished, and the archetype is pinned at dispatch (`--hero-archetype`) so premium lint enforces the match **[industry]** |
| H15 | Intent + message match | Campaigned traffic sees the ad's promise repeated above the fold in the same words (offer/price/number); cold traffic orients (what/who/why) before any ask; the primary ask matches intent stage — lowest-friction advancing commitment for cold visitors, direct transactional ask only where intent is already transactional **[industry/house]** |
| H16 | Five-second protocol | Scored recall test: audience-matching respondents, timed 5s exposure, verbatim recall of what/who/why/next-action; <4/5 all-correct = rework (H1); iterate one change at a time and judge on the downstream event (H7), never on clicks or scroll depth alone **[industry]** |

Reading the H rows as one rule: **premium is restraint plus receipts.**
One idea, generous negative space, typographic confidence, proof instead
of adjectives, specificity (numbers, times, prices, names) instead of
superlatives, first-paint speed (lag reads cheap before a word is read),
and exactly one signature moment (§8 above). Clutter, competing CTAs,
vague claims, and stock atmosphere are the tells of the opposite — the
visitor cannot tell "premium" from "desperate" in five seconds, so the
hero must not ask them to. The Reviewer's question for every hero: *what
is the one thing this makes the visitor believe, and what checkable
receipt sits next to it — before the ask?* These rows are
Reviewer-graded criteria (like H8's rendered breaks); the mechanical
lint scans what it can (contrast, premium lint) and never discharges
psychology it cannot compute.

### Layout & spacing standard (capability: design-direction)

| # | Criterion | Threshold |
|---|---|---|
| S1 | Container + measure discipline | One container shared by every section; a block narrower than ~60% of the container is centered (`margin-inline: auto`) or deliberately paired in an intentional multi-column layout — narrow blocks hugging the container's edge with dead space at the other side are defects unless asymmetry is the documented design **[house]** |
| S2 | Section rhythm | Vertical section padding and head-to-content gaps come from one spacing scale (token steps) applied consistently across sections; per-section arbitrary values are defects **[house]** |
| S3 | Internal alignment | Panel footers sit inside the panel's padding; label/value pairs share an intentional baseline or center alignment; no control floats outside its container's box **[house]** |
| S4 | Rendered layout proof | Hero and every section screenshot-inspected at each declared target width (desktop, mobile, breakpoint±1) on the exact final bytes; DOM/console verification alone never discharges layout criteria, and a screenshot alone is never evidence without hash binding plus executed probes **[house]** |

### Motion standard (capability: motion-design)

| # | Criterion | Threshold |
|---|---|---|
| M1 | Compositor-only animation | transform + opacity only in scroll-driven motion; never width/height/top/left/margin/box-shadow/filter per frame **[industry]** |
| M2 | Frame budget | ~10ms JS per 60fps frame; verified by 4× CPU-throttled scroll recording with no layout/paint bands **[industry]** |
| M3 | Hidden states in JS | CSS never hides content pending animation; no-JS / reduced-motion = fully visible **[house]** |
| M4 | Reduced motion engineered | Fades without travel/parallax/scrub; scrubbed media frozen on best frame; matchMedia auto-reverts on OS change **[industry]** |
| M5 | Orchestration economy | Batched triggers (not per-element), measured-once geometry, pin spacing reserved in CSS, will-change scoped + removed after use **[industry]** |
| M6 | Device truth | Sustained 60fps on a named mid-range device; desktop-only smoothness is unproven **[house]** |
| M7 | Instant click response | Any click/tap meets the customer instantly: anchor and programmatic navigation land at the destination immediately (`scroll-behavior:auto`, `behavior:'instant'`) — animated scroll travel to a section is a defect, not polish; brief in-place feedback (state changes, counters) may animate, but arrival at the destination may not be delayed **[house]** |
| M8 | Declarative scroll-driven timelines | Scroll-linked motion uses CSS `animation-timeline: scroll()/view()` (named timelines + `timeline-scope` where the subject sits outside the scroller), never scroll listeners writing styles per frame; declare the timeline AFTER the `animation` shorthand (the shorthand resets it); `animation-range` (entry/contain/exit) completes reveals while visible; everything progressive: `@supports (animation-timeline: view())` + `prefers-reduced-motion: no-preference` gates, content fully visible without support; reduced-motion resets `animation-timeline: auto` explicitly — collapsing duration alone leaves view()-timeline elements stuck at their from-state **[industry/house]** |
| M9 | View transitions for state changes | Same-document View Transitions (`document.startViewTransition`) for view/state changes only — never for anchor travel (M7 instant wins there); shared elements carry one `view-transition-name` per state (duplicates silently skip the morph); focus is moved programmatically to the new heading/container (`tabindex="-1"`) as the DOM updates — transitions do not manage focus; keep durations on tokens (short), suppress sticky/focus-ring/tooltip artifacts mid-transition (`:active-view-transition`), never transition actively-animating elements; unsupported browsers get the instant DOM update by design **[industry/house]** |
| M10 | Springs for direct manipulation | Gesture-driven and interruptible motion (drag release, slider/knob follow, sheets, toggles) is spring-based — physics (stiffness/damping/mass) or perceptual (bounce + visualDuration) — inheriting gesture velocity on release/interrupt instead of snapping to a canned tween; UI defaults bounce ≤0.2 (overshoot is for reactions, not panels); choreographed/system sequences stay duration-based tweens (predictable end times); CSS `linear()` spring approximations only for non-interruptible enters, with a cubic-bezier fallback under `@supports` and the spring parameters recorded in a comment for regeneration **[industry/house]** |
| M11 | FLIP for layout changes | When layout itself changes (expand/collapse, reorder, step panels), apply the final layout instantly once, then animate via FLIP (First–Last–Invert–Play) with WAAPI transforms — never animate height/top/margin per frame; measure inside the ~100ms post-interaction window, cancel any in-flight animation before re-measuring; scale-based inversion distorts children — counter-scale or crossfade content where distortion shows **[industry/house]** |
| M12 | Motion tokens | Durations/easings are named tokens (primitive → semantic → component) defined before markup, never magic numbers per component; duration scales with traversed area/distance (≈100–200ms feedback, 250–400ms standard, 450–600ms complex, ≤1000ms full-screen); enter decelerates, exit accelerates at ~⅔ the enter duration, moves ease in-out; linear reserved for continuous indicators (spinners/progress), never UI travel **[industry/house]** |

### 3D standard (capability: web3d-experiences)

| # | Criterion | Threshold |
|---|---|---|
| T1 | Scene budget table | glb < ~1.5MB mobile target (≤ 3–5MB ceiling), triangles 5k–25k mobile, draw calls < ~25 mobile / ~50 ceiling, textures ≤ 1024 (2048 single hero max) KTX2/WebP, Draco/Meshopt **[industry]** |
| T2 | Pixel-ratio cap | `Math.min(devicePixelRatio, 2)` (1.5 for background shaders); never uncapped 3–4× **[industry]** |
| T3 | Render discipline | Pause off-screen/hidden; render-on-demand for static scenes; shadows/post-processing degrade first on low tiers **[industry]** |
| T4 | Designed fallback | Poster still in reserved aspect box, real HTML copy/CTA, contextlost/no-WebGL/reduced-motion all land on the poster intact; lazy-mount near viewport, never blocking LCP **[industry]** |
| T5 | GPU hygiene | Dispose geometry/material/texture/renderer on unmount/switch; no leak across mount cycles **[industry]** |
| T6 | Thermal proof | ≥ 60 seconds sustained on a named mid-range phone (heat throttling) **[house]** |

### Photography standard (capability: photographic-direction)

| # | Criterion | Threshold |
|---|---|---|
| F1 | Art direction first | Concept, focal subject, grade/treatment tokens defined before sourcing; one consistent grade system across all imagery **[house]** |
| F2 | Real over cliché | Real photography for people/places/products/proof; no stock clichés, no placeholder imagery ships; simulated CSS/SVG device mockups of real products/places/people auto-fail premium lint — sourcing is automatic by protocol (genuine project assets, then verified free-license libraries with the per-image license recorded), never hand-curated taste, watermarked previews, or paid-stock hosts **[industry: award practice]** |
| F3 | Responsive art direction | srcset (w descriptors + sizes), distinct focal-preserving mobile crops, AVIF/WebP + fallback, below-fold lazy **[industry]** |
| F4 | Weight + layout budgets | Hero image managed as LCP candidate; aspect-ratio reserved everywhere (CLS < 0.05 target); first-view imagery inside the page-weight budget **[house]** |
| F5 | Alt discipline | Content alt conveys meaning; decoration alt=""; provenance credited on the image itself (figcaption/photo-credit naming source + license) — uncredited licensed imagery auto-fails premium lint **[industry: WCAG]** |
| F6 | Proof adjacency | Imagery shows the actual outcome/place/product/people behind the claim, next to the claim **[house]** |

## 9. Sources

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
- Design/motion/3D/hero standards (award rubrics, compositor budgets,
  WebGL scene budgets, five-second test):
  https://github.com/SandroHub013/awwwards-skill/blob/main/SKILL.md ;
  https://github.com/wondelai/skills/blob/main/top-design/SKILL.md ;
  https://createsomething.io/experiments/awwwards-patterns ;
  https://github.com/greensock/gsap-skills/blob/aed9cfd3277740755f6bfc1155c7aa645403b760/skills/gsap-performance/SKILL.md ;
  https://kaev.ai/blog/scroll-driven-animation-without-killing-performance ;
  https://goodhandover.co.uk/guides/threejs-webgl-performance-guide/ ;
  https://altshift.agency/journal/webgl-performance-budget ;
  https://optiwolf.com/academy/value-proposition-five-second-test ;
  https://framerwebsites.com/blog/hero-section-design-best-practices ;
  https://canvasbuilder.co/blog/above-the-fold-landing-page-five-second-test
- Hero psychology (H9–H16: specificity over superlatives, objection +
  risk reversal, proof adjacency/at-decision-point placement, single
  primary CTA, cognitive-load/LIFT suppressors, message match):
  https://searchfoundry.co.uk/blog/the-psychology-of-conversion-cognitive-biases-ux-laws-and-the-lift-model/ ;
  https://dock7.digital/en/landing-page-structure-conversion/ ;
  https://briefd.it/blog/social-proof-website-placement/
- Business-metric primacy, break-even math, baselines/triggers:
  https://mhigrowthengine.com/blog/ad-creative-terms-glossary/ ;
  https://adlibrary.com/posts/meta-ads-performance-benchmarks
