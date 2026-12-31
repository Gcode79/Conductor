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
