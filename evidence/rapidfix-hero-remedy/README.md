# RapidFix hero remedy (Conductor-authored, Round 9 candidate v3)

Baseline: `36eb697daaf9eda90264b03091996c280f8ee58e6edcc5c563a8f71f86e38b72`
(62,805 B) → Remedy v3: `066b364bede669ddfc540a0cab7b411364d56080b9b1536530f004ba8cdd9b51`
(66,046 B). Diff vs baseline: hero CSS/markup + three instant-navigation
tokens (below). Script diff vs baseline is exactly two lines
(`behavior:'instant'` ×2); no element ids added or removed; JS
syntax-checked.

## Defects remedied (Premium §8 hero/layout/motion criteria)

| # | Defect (evidence) | Remedy |
|---|---|---|
| P1 | "Fixed" phone screen was an empty flat gradient — reads as placeholder, not a repaired phone (Round 6/7 375px hero captures) | Real home-screen inside `.ba-fixed`: app-icon tiles (inline SVG, decorative) + glass dock; gradient deepened (#0369a1→#1d4ed8→#6d28d9) |
| P2 | Stats row wrapped orphan-style at 375px ("4.9/5" dropped to line 2) — flex-wrap with wide labels | 3-column grid (`repeat(3,minmax(0,1fr))`, max-width 520px); number/label sizes clamp down on mobile, `white-space:nowrap`; three-across rhythm at 360px and up (confirmed in Round 8 captures) |
| P3 | Phone mockup (290px @ 9/19 ≈ 585px tall at 375px viewport) dominated the mobile hero | `.ba` width `min(290px,74vw)` → `min(256px,64vw)`; hero bottom padding 56px → 44px on mobile |
| P4 | Crack streaks were uniform diagonals with no impact origin | Radial impact glint at the existing crack origin (22% 12%) layered under the streaks |
| P5 | H1 leading inherited 1.08 — loose for display type at 40–84px | `.hero-title` line-height 1.04 (break positions unchanged: balance/14ch/nowrap-em all kept) |
| P6 | (v2, seen in Round 8 captures) The v1 clock/date text straddled the 46% divider — first paint showed sliced ":41 / Jun 10" glyph fragments | Removed clock/date; icon tiles/dock remain (rectangular tiles slice cleanly at any divider position, like a photo reveal); apps margin-top 16% → 8% |
| P7 | (Premium §8 M7, operator directive) Clicks started an animated scroll journey to the destination instead of meeting the customer instantly — CSS `scroll-behavior:smooth` on all anchors, `behavior:'smooth'` in `scrollToId` (estimator CTA, service Book buttons, wizard reset) and in the booking confirmation reveal | All navigation lands instantly: `scroll-behavior:auto`, `behavior:'instant'` in both JS sites. In-place feedback (estimator count, step switches, carousel) unchanged |

Explicitly NOT changed: all pricing/booking/ICS logic, slider
pointer/keyboard handling, carousel/FAQ/nav behaviors, the sticky mobile
CTA mechanism, section order/content, and every non-hero style.

## Operator: apply the remedy

```powershell
cd C:\Users\josho\Conductor-new
git pull origin arena/21b2adb7-conductor
Copy-Item ".\evidence\rapidfix-hero-remedy\index.html" "C:\Users\josho\Desktop\phone-repair-landing\index.html" -Force
(Get-FileHash "C:\Users\josho\Desktop\phone-repair-landing\index.html" -Algorithm SHA256).Hash
# expect 066B364BEDE669DDFC540A0CAB7B411364D56080B9B1536530F004BA8CDD9B51
```

## Operator: dispatch Round 9 verification

Fresh dedicated folder, verification-only (no edits), same gates:

```powershell
node scripts/check-round-bundle.js --init --starting-file "C:\Users\josho\Desktop\phone-repair-landing\index.html" --final-file index.html --test-folder "C:\Users\josho\Desktop\phone-repair-landing\rapidfix-round9-test" --capture-widths 375,768,1440,1920 --capture-sections hero,services,pricing,process,reviews,faq,booking,footer --capture-prefix round9 --require-probe liveness,load,estimator:named-combinations,estimator:after-cta,invalid-phone-rejection,persistence:reload,ics:canonical,schedule:count-no-sunday,unavailable-slot-rule,slider:pointer-drag,slider:keyboard,faq:aria-toggle,carousel:auto-manual,nav:mobile-toggle,contrast:faint-text,nav:instant-arrival --baseline-captures
```

Kilo task: same Round 8 pipeline against `rapidfix-round9-test`,
but capture the **baseline** matrix first (`round9-base-<width>-<section>.png`
from the folder's `baseline.html`, same widths/sections), then the
candidate matrix — baseline pairs are declared in the manifest
(init above includes `--baseline-captures`) and pixel-diffed by the
checker (`visualDiff`). Pipeline: liveness → baseline captures →
exact-width candidate captures incl. 1023/1024-hero and 639/640/641
mobilecta → full probe-log → `--build-report --verdict accept` → checker
with `--previous-report` pointing at the Round 8 report). Record probes
with exactly the ids pinned above (a missing pinned probe fails the
bundle, `probe-missing`); the contrast probe must record real fg/bg
colors (the checker recomputes the ratio and token-matches the fg).
Plus one new probe, `nav:instant-arrival`: click "Get an estimate" and
a service "Book" button and record that the booking section is in view
immediately (no scroll animation) — e.g.
`getComputedStyle(document.documentElement).scrollBehavior === 'auto'`
and the target's bounding rect at/above the viewport top on the next
frame after the click. Upload the PNGs as a zip (or ≤20-file batches);
desktop heroes are the acceptance visual for P1–P3/P6 at 1440/1920, and
the 375 hero must show no sliced glyphs at the divider.

## Round 9 result (2027-01-01): PASS

Executed in `rapidfix-round9-test-b` (nonce `7c20eca16e1d95c5`; the first
folder `rapidfix-round9-test` was manifest-occupied from an earlier attempt
and left untouched). Checker `ok:true`, all seven checks, verdict ACCEPT;
identity locked at remedy v3 `066b364b…9b51` (starting = final,
verification-only, 0 hunks). 69 captures (32 candidate + 32 baseline + 5
exact-width extras); baseline pairs pixel-identical by construction.

Grade from the bundle (visuals at 375/639/640/641/768/1023/1024/1440/1920):

- **P1 PASS** — repaired half shows app-icon tiles + glass dock over the
  deepened gradient; no empty-gradient placeholder at any width.
- **P2 PASS** — stats row three-across on one line at 375px.
- **P3 PASS** — mobile mockup reduced; CTAs/stats above the fold at 375px.
- **P4 PASS** — crack streaks converge from an upper impact zone with a
  radial glint (desktop heroes).
- **P5 PASS** — H1 leading tight (1.04) at every width.
- **P6 PASS** — no clock/date glyphs at the divider; tiles slice cleanly
  between columns at 375–1920.
- **P7 PASS** — `scroll-behavior:auto` + `behavior:'instant'` at both JS
  sites (source-verified, no `smooth` remaining). The first
  `nav:instant-arrival` probe recorded `pass:false` (booking top 2595.48)
  because it measured after the estimator click, which targets a different
  section; the corrected probe (service "Book" click, next frame) recorded
  `scrollBehavior:"auto"`, booking top 0.48px, `pass:true` — the only entry
  changed between probe-log versions.
- **Breakpoints PASS** — mobile CTA present at 640 / absent at 641;
  stacked→desktop hero layout transition exact at 1023→1024.

Two checker defects surfaced and were fixed in `a3212cf3` (battery117
1151/1143/0/8, CI `53113596773` green): `--build-report` listed declared
baseline PNGs as candidate extras, tripping `capture-duplicate-content` on
every legitimately identical pair in a verification-only round; the checker
now skips declared baseline files in its extras sweep (candidate-vs-candidate
duplicates still fail; +2 regression tests). The contrast probe also required
`output.fg/bg/contrastRatio` (`#7a7e88` on `#08080a` = 4.92, the `--faint`
token at AA) — corrected schema, no recapture needed.

## Round 10 candidate v4 (hero psychology redesign, 2027-01-01)

Remedy v3: `066b364bede669ddfc540a0cab7b411364d56080b9b1536530f004ba8cdd9b51`
(66,046 B) → Remedy v4: `935286010777291685a49743838f199b832bdbcfcd01976217b84c12232409d0`
(66,518 B). Diff vs v3 is confined to hero CSS/markup; **zero JS changes**
(syntax-checked), no element ids added or removed. The Round 9 PASS above
stands for v3 under the H1–H8 bar; v4 is graded against the hero-psychology
rows H9–H16 added to `docs/PREMIUM-STANDARD.md` §8 (funnel contract:
specificity, objection + risk reversal, CTA hierarchy, proof at the
decision point, cognitive-load budget, visual-as-proof, message match).

| # | Gap in v3 (new bar) | v4 change |
|---|---|---|
| R10-1 | H11: "Get an estimate" was an equal-weight outline pill competing with the primary CTA | Demoted to subordinate underline text link (`.hero-estimate`); "Book a repair" is the single visually primary hero action (header/sticky repeats of the same action unchanged) |
| R10-2 | H11/H12: strongest proof (stats) sat *below* the ask | Stats block moved between subcopy and CTAs (claim → proof → ask) and compacted (smaller numerals, tighter rhythm) so it reads as one receipt line, not a competing focal block (H13) |
| R10-3 | H10/H15: no reassurance at the decision point; cost objection answered only mid-paragraph | Reassurance microcopy directly under the CTA: "Free diagnostic · Firm quote before any work · Screen replacement from $79" — all pre-existing page claims; answers cost magnitude + process at the highest-doubt moment |
| R10-4 | H9: subcopy opened with a service inventory ("fixes screens, batteries, charging ports and more") | Outcome/objection-led subcopy: "Diagnosed free, quoted firm before we start, and backed by a 90-day warranty on every repair — the price you approve is the price you pay." No new claims (firm-quote/warranty restated) |

Explicitly NOT changed: headline text (already H2-passing: outcome +
timeframe, 7 words), the before/after mockup (the H14 proof visual and the
single signature moment), stats values and count-up JS, all
pricing/booking/ICS/slider/carousel/FAQ/nav behavior, instant navigation
(M7), section order/content below the hero.

Operator: apply v4, verify hash, init a fresh folder (verification-only,
starting = v4):

```powershell
cd C:\Users\josho\Conductor-new
git pull origin arena/21b2adb7-conductor
Copy-Item ".\evidence\rapidfix-hero-remedy\index.html" "C:\Users\josho\Desktop\phone-repair-landing\index.html" -Force
(Get-FileHash "C:\Users\josho\Desktop\phone-repair-landing\index.html" -Algorithm SHA256).Hash
# expect 935286010777291685A49743838F199B832BDBCFCD01976217B84C12232409D0
node scripts/check-round-bundle.js --init --starting-file "C:\Users\josho\Desktop\phone-repair-landing\index.html" --final-file index.html --test-folder "C:\Users\josho\Desktop\phone-repair-landing\rapidfix-round10-test" --capture-widths 375,768,1440,1920 --capture-sections hero,services,pricing,process,reviews,faq,booking,footer --capture-prefix round10 --require-probe liveness,load,estimator:named-combinations,estimator:after-cta,invalid-phone-rejection,persistence:reload,ics:canonical,schedule:count-no-sunday,unavailable-slot-rule,slider:pointer-drag,slider:keyboard,faq:aria-toggle,carousel:auto-manual,nav:mobile-toggle,contrast:faint-text,nav:instant-arrival,hero:primary-cta --baseline-captures
```

Kilo task: same pipeline as Round 9 against `rapidfix-round10-test`
(baseline captures first from the folder's `baseline.html`, candidate
matrix incl. 1023/1024-hero and 639/640/641 mobilecta, folder `index.html`
provisioned byte-identical to the landing file), with Round 9's lessons
baked in: contrast probe records `output.fg`/`output.bg`/`output.contrastRatio`
with measured colors; `nav:instant-arrival` clicks a service "Book" button
(`#booking`) and records the next-frame booking rect (expect ≈0,
`scrollBehavior:"auto"`). New probe `hero:primary-cta` records measured
values: count of visually primary (glow/solid) CTAs in the hero (expect 1),
estimator link computed background/border (expect none/subordinate), stats
block bottom ≤ CTA row top (proof before ask, at 375 and desktop), and the
reassurance line text. Finish with `--build-report --verdict accept`
(regenerate with `--force` if a scaffold exists) and the checker with
`--previous-report` at the Round 9 report. Upload the PNGs as a zip;
heroes at 375/1023/1024/1440/1920 are the acceptance visual for R10-1…R10-4.

## Round 10 final: PASS (2027-01-01)

Mechanical verification (operator bundle `rapidfix-round10-test`, nonce
`489c30cbb642e183`, 32 captures / 17 probes): checker `ok:true`, errors [],
all 7 checks true (identity/diffMap/captures/freshness/cssContrast/
premiumLint/verdictConsistent), verdict **accept**. The new
`hero:primary-cta` probe passed (`observedAt 2027-01-01T09:20:00Z`):
`primaryGlowCount:1`, estimator `bg:"rgba(0, 0, 0, 0)"` /
`border:"0px"` (subordinate, not a pill), statsAboveCtas true at desktop
and mobile, reassurance text verbatim
("Free diagnostic · Firm quote before any work · Screen replacement from $79").

Visual grading (uploaded frames width-verified: 375 ×5, 639/640/641,
768 ×8, 1023, 1024, 1440 ×2, 1920 ×1 — the 1440 and 1920 heroes supplied
in the final batch, widths confirmed 1440/1920):

| Item | Grade | Evidence |
|---|---|---|
| R10-1 / H11 single primary CTA | PASS | Exactly one solid glow CTA ("Book a repair") per hero frame; "Get an estimate →" is a subordinate underline link at 375 through 1920; header/sticky repeats are the same action |
| R10-2 / H11+H12 proof before ask | PASS | Stats receipt (18,420+ · 52 min · 4.9/5) between subcopy and CTAs at every width incl. 1440/1920; compact numerals stay scannable |
| R10-3 / H10+H15 reassurance | PASS | Microcopy directly under the CTA at all widths; one line ≥640, two lines at 375, legible dim contrast |
| R10-4 / H9 specificity | PASS | Outcome/objection-led subcopy at every width; service inventory gone; no superlatives; no new claims |
| H13 load budget | PASS | Focal points: headline, proof row, before/after mockup — the competing outline pill is gone; claim → proof → ask → reassurance reading path holds 375→1920 |
| Breakpoints | PASS | Sticky CTA present 639/640, absent 641; stacked 1023 → side-by-side 1024; 1440/1920 desktop composition clean (mockup right, full nav + phone) |
| Regressions | None | Estimator, wizard, process, reviews, FAQ, services, footer render as Round 9 — expected, v4 diff was hero CSS/markup only (zero JS changes) |

**Round 10 verdict: PASS.** Remedy v4
(`935286010777291685a49743838f199b832bdbcfcd01976217b84c12232409d0`, 66,518 B)
is the accepted candidate under the H1–H16 bar. Round 9's PASS for v3
under H1–H8 stands as recorded above.

## Round 11 note: hero visual auto-apply (2027-01-01, operator observation)

Operator call after Round 10: the hero section never visually improved —
v3→v4 changed funnel mechanics (CTA hierarchy, proof order, reassurance
microcopy) but the headline, layout, and the CSS before/after phone
mockup were unchanged from baseline. Round 10's PASS is therefore
scoped to funnel mechanics only; it was never a visual-improvement
verdict, and the record is corrected here rather than re-graded.

Conductor now applies premium visual design automatically instead of
anyone hand-curating imagery per round:

- `photographic-direction` v2: a simulated CSS/SVG mockup of a real
  product/place/person is a defect, replaced by sourcing genuine
  project assets or verified free-license library photography by
  codified checklist (per-image license recorded as
  `image_provenance_verified`; watermarked previews and paid-stock
  hosts rejected automatically). Single-file surfaces embed one
  optimized image data-URI within the page-weight budget (documented
  srcset deviation); external delivery requires srcset.
- `hero-design` v4 routes hero proof visuals to that protocol.
- The round checker's premium lint gained the executable gate
  (`hero-fake-visual`, hero-img alt/layout/srcset/priority/provenance/
  unlicensed-source rules). Remedy v4 now **fails** premium lint by
  design (`hero-fake-visual`: `.ba-phone` mockup, no `<img>`) — this is
  intentional: any future bundle carrying a simulated hero visual is
  rejected until the protocol is applied.

Round 11 execution (operator/Kilo, Conductor-routed — not hand-curated
in this repo): apply photographic-direction v2 to the hero, replacing
the `.ba` mockup with a compliant real photo (alt, reserved layout,
fetchpriority=high, figcaption provenance, srcset or embedded
data-URI); the `slider:pointer-drag`/`slider:keyboard` probes are
superseded by a `hero:photo-loaded` probe (naturalWidth > 0, complete,
alt present) since the slider dies with the mockup — pin it at dispatch
with `--probe-expectations` (e.g. `hero:photo-loaded` /
`output.naturalWidth` / `gt` / `0`) so the checker validates the value,
not just the probe's presence. `SYNTHETIC_EXTERNAL` fixture selections
never count as provenance (vacuity audit V9). Round 10's funnel
fixes (single primary CTA, proof before ask, reassurance) carry over
unchanged.

Simulated-proof inventory (vacuity audit, 2027-01-01 — same class as
the fake hero mockup; full audit in `docs/PREMIUM-VACUITY-AUDIT.md`):
the page currently presents invented proof as fact — stats
(18,420+ repairs / 52 min / 4.9 of 5), four review quotes with names
and 5-star glyphs, the fictional `(555) 012-3456` number (now caught
by premium lint `placeholder-contact`), and the "Since 2012" claim.
These were never operator-verified and cannot be auto-fixed —
inventing better numbers is the same defect. Before any ship-grade
round, the operator supplies genuine values (real phone, real counts,
real reviews with permission) or the page is explicitly labeled a
specimen. Pricing tables are functional business config and likewise
operator-confirmed, not lint-verifiable.

Intended-model derivation (operator directive, 2027-01-01): RapidFix is a
local walk-in repair service; its one downstream event is a booking
(standard archetype table: local service → bookings/calls →
outcome+proof-led). The hero visual therefore evidences
place/team/process — a technician repairing a phone in the lab — not a
product render: the `.ba` device mockup was a SaaS product-led pattern
on a local-service surface, which is how it survived ten rounds.
Round 11 pins `--hero-archetype local-service` with `--intent booking`
at dispatch (pair-validated against the archetype); premium lint then
requires a real hero photograph and a primary hero action for the
booking intent. These pins are this specimen's derivation — RapidFix
is a Conductor test fixture, not a template: future surfaces derive
archetype and intent from their own user's business model at dispatch
(custom slugs permitted; no Conductor-wide default).

### Round 11 dispatch (operator/Kilo)

Data note: this page is a Conductor test specimen (operator clarified
2027-01-01), so its fixture stats/reviews/number stand as test content
for test rounds and are not presented as a real business's verified
claims; genuine-data requirements apply per user at their own dispatch
if a real surface ever ships from this template. Photo selection
follows photographic-direction v2
by codified checklist (genuine assets first, then verified
free-license libraries; `SYNTHETIC_EXTERNAL` fixture selections never
count as provenance — gate on `usableAsProvenance`).

```powershell
cd C:\Users\josho\Conductor-new
git pull origin arena/21b2adb7-conductor
Copy-Item ".\evidence\rapidfix-hero-remedy\index.html" "C:\Users\josho\Desktop\phone-repair-landing\index.html" -Force
$exp = @'
[
  { "id": "hero:photo-loaded", "field": "output.naturalWidth", "op": "gt", "value": 0 },
  { "id": "hero:photo-loaded", "field": "output.complete", "op": "eq", "value": true },
  { "id": "hero:primary-cta", "field": "output.primaryGlowCount", "op": "eq", "value": 1 },
  { "id": "hero:primary-cta", "field": "output.statsAboveCtasDesktop", "op": "eq", "value": true },
  { "id": "hero:primary-cta", "field": "output.statsAboveCtasMobile", "op": "eq", "value": true },
  { "id": "hero:primary-cta", "field": "output.reassureText", "op": "eq", "value": "Free diagnostic · Firm quote before any work · Screen replacement from $79" },
  { "id": "nav:instant-arrival", "field": "output.bookingTop", "op": "lt", "value": 5 },
  { "id": "nav:instant-arrival", "field": "output.scrollBehavior", "op": "eq", "value": "auto" }
]
'@
Set-Content -Path "C:\Users\josho\Desktop\phone-repair-landing\rapidfix-round11-expectations.json" -Value $exp -Encoding UTF8
node scripts/check-round-bundle.js --init --starting-file "C:\Users\josho\Desktop\phone-repair-landing\index.html" --final-file index.html --test-folder "C:\Users\josho\Desktop\phone-repair-landing\rapidfix-round11-test" --capture-widths 375,768,1440,1920 --capture-sections hero,services,pricing,process,reviews,faq,booking,footer --capture-prefix round11 --hero-archetype local-service --intent booking --probe-expectations "C:\Users\josho\Desktop\phone-repair-landing\rapidfix-round11-expectations.json" --require-probe liveness,load,estimator:named-combinations,estimator:after-cta,invalid-phone-rejection,persistence:reload,ics:canonical,schedule:count-no-sunday,unavailable-slot-rule,faq:aria-toggle,carousel:auto-manual,nav:mobile-toggle,contrast:faint-text,nav:instant-arrival,hero:primary-cta,hero:photo-loaded --baseline-captures
```

Kilo task: same pipeline as Round 10 against `rapidfix-round11-test`,
with the hero visual replaced under photographic-direction v2 (real
lab-process photograph, alt, reserved layout, `fetchpriority=high`,
figcaption provenance naming source + license; srcset, or one embedded
optimized data-URI for the single-file surface). The
`slider:pointer-drag`/`slider:keyboard` probes are superseded by
`hero:photo-loaded` recording `output.naturalWidth`, `output.complete`,
`output.alt`. Finish with `--build-report --verdict accept` and the
checker with `--previous-report` at the Round 10 report. Upload the
PNGs as a zip; heroes at 375/1023/1024/1440/1920 are the acceptance
visual.

Gate-audit addendum (2027-01-01): the first Round 11 candidate
(sha256 `0937b95d…`) shipped four defect classes past the gates as
they stood — verified by running the lint directly: dead `.ba` CSS
(18 rules), remote srcset on this single-file surface (protocol
requires an embedded data-URI), imprecise provenance ("Unsplash
contributor - CC0"), and a likely-inaccurate alt — while the only
failure raised was the specimen's fixture phone number. Premium
lint now enforces `hero-mockup-css-remnant`,
`hero-img-not-embedded` (dispatch pin `--single-file`),
`hero-img-provenance-imprecise`, and specimen-scoped
`placeholder-contact` (dispatch pin `--specimen`); re-init Round 11
bundles with both pins. Handoff rule: a candidate is not done on
the edit alone — the checker JSON is the receipt, and an
environment tooling gap records as incomplete, never as pass.
Alt-vs-image accuracy remains rendered-visual grading (no
mechanical gate can verify it).

### Round 11 sandbox remediation (2027-01-02, Arena sandbox)

A working copy of the candidate was remediated sandbox-side:
`index-9-fixed.html`, sha256 `749eae36a81b3858a01a37293301248d006d6182a00b37de1aae254018d58f6c`
(62,617 B; original `0937b95d…` unchanged). Tracked copy:
`index-round11-fixed.html` in this folder (added 2027-01-02 so the
operator PC can pull it directly; the runbook `work/` staging copy
stays untracked). Fixed: all 18 dead `.ba`
CSS rules removed (JS verified byte-identical; the before/after
slider init is null-guarded on absent elements), and the figcaption
corrected to the exact asset ID + Unsplash License (false CC0 claim
and generic "Unsplash contributor" removed; photographer unnamed —
not verifiable from the sandbox, upgrade in the dispatch
environment). Lint receipt (`--lint-file --single-file --specimen
--hero-archetype local-service --intent booking`): the sole
remaining failure is `hero-img-not-embedded` (placeholder-contact is
a specimen warning). Remaining in the dispatch environment: embed
the optimized data-URI (sandbox network allowlist blocks fetching
the `…ee157` bytes; searches returned different frames and no
substitution was made), sight the actual frame to verify the alt
(B10), then captures (375/1023/1024/1440/1920 + baseline 1440),
`photo-loaded` probe values, and the checker bundle JSON receipt.

### Round 11 asset-death finding (2027-01-02, operator PC)

The pinned hero asset itself is gone: `images.unsplash.com/photo-1581091226825-a6a2a5aee157`
returns HTTP 404 on every variant (base, `?w=1200`, `?q=75` — operator-PC
curl verbatim). The frame is unrecoverable (searches surface only the
sibling `…ee158` in old posts, other/premium frames) — there is nothing
to embed and no frame to sight for alt verification. The dispatched
candidate therefore cannot render its hero as-is; Step 5 remains
INCOMPLETE until the operator approves a replacement genuine photo
(verified-live, free license, named photographer), which the dispatch
environment then embeds optimized, sights for the alt, and credits by
name. One verified-free option identified sandbox-side: “Man repairing
Android smartphone” by Clint Bustrillos (Unsplash License,
unsplash.com/photos/K7OUs6y_cm8). Unsplash+ premium repair frames were
rejected on license. Captures additionally require browser tooling
absent from the Kilo env (no Playwright/Puppeteer) — operator-side
install or manual capture is an operator decision.

### Round 11 completion (2027-01-02, operator PC)

Replacement executed per B13 and graded. Facts (operator-PC receipts,
attested by the local agent; captures/probes live in the untracked
`work/` staging on that machine):

- Photo: “Man repairing Android smartphone” by Clint Bustrillos
  (Unsplash License) — HTTP 200, JPEG 329,736 B, 1200×2133, embedded
  as downloaded (under the 400KB budget; no re-encode).
- Candidate: `749eae36…` base → embedded final sha256
  `0c8a29e96ed1f4ea3b49bcf87b7ef054604d95023233b8ad4c907b1a59b0857e`
  (501,942 B; worktree `index.html` identical). Remote srcset/sizes
  deleted; 1200×800 attrs + fetchpriority=high + eager kept.
- Alt rewritten from the sighted frame (the dispatched alt claimed
  "precision tools" / "replace a smartphone screen" — neither is in
  the frame): *"Man repairing a disassembled Android smartphone,
  holding its exposed circuit board and battery over a cluttered
  workbench with tools and cables"*. Figcaption: `Photo by Clint
  Bustrillos via Unsplash (Unsplash License)`.
- Lint receipt: `--lint-file --single-file --specimen
  --hero-archetype local-service --intent booking` → exit 0,
  failures `[]` (placeholder-contact specimen warning only).
- Captures: 66 PNGs (32 candidate + 32 baseline at 375/768/1440/1920
  × 8 sections + 1023/1024 hero pair). Probes: 16 pinned, all pass
  (`hero:photo-loaded` naturalWidth 1200/complete/isDataUri;
  `hero:primary-cta` exact reassure match; `nav:instant-arrival`
  bookingTop 0; contrast:faint-text ratio 4.92).
- Checker bundle: exit 0, `ok:true`, all seven checks true
  (identity/diffMap/captures/freshness/cssContrast/premiumLint/
  verdictConsistent); verdict subsequently **sealed `accept`**
  (2027-01-02, operator PC): `--build-report` refused twice first —
  ENOENT exit 1 because the supplied command passed base-prefixed
  relative paths and `--base` joins relative paths (absolute paths
  are honored as-is via `resolveIn`); then `report-exists` exit 2
  without `--force` (overwrite guard correctly refused). Sealed
  instead via the report disposition + checker re-run:
  `verdictConsistent: true`, `"verdict":"accept"`, exit 0 — a
  machine-verified seal, recorded verbatim in the runbook. Warnings: visual-diff-zero on unmapped non-hero
  sections (expected), placeholder-contact specimen warning.
  Agent note: manifest gained `"singleFile": true, "specimen": true`
  in the work staging so bundle pins match the lint receipt.
- Visual grade (agent, from captures): genuine improvement over the
  v4 baseline at 375/1023/1024/1440/1920 — device mockup + drag
  handle gone, real photograph in hero; 1023→1024 breakpoint clean.
  Residual observations (not gate failures): 375px sticky CTA bar
  overlays the photo mid-frame; portrait source in a 1200×800
  attribute box renders at natural aspect (not squashed).

Step 5 gate outcome: PASS on mechanical receipts + rendered grade.
Step 6 recording/decisions remain operator-gated; C-010 stays OPEN.
