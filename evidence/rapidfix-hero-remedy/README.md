# RapidFix hero remedy (Conductor-authored, Round 9 candidate v2)

Baseline: `36eb697daaf9eda90264b03091996c280f8ee58e6edcc5c563a8f71f86e38b72`
(62,805 B) → Remedy v2: `b57354af24522baa3b75784f4491d3a5d51cfe5af824a5afd5681b41fce1e278`
(66,094 B). Diff vs baseline: hero CSS/markup only (v2 adds one 2-line
removal vs v1). Script block byte-identical to baseline (verified); no
element ids added or removed; JS syntax-checked.

## Defects remedied (Premium §8 hero/layout criteria)

| # | Defect (evidence) | Remedy |
|---|---|---|
| P1 | "Fixed" phone screen was an empty flat gradient — reads as placeholder, not a repaired phone (Round 6/7 375px hero captures) | Real home-screen inside `.ba-fixed`: app-icon tiles (inline SVG, decorative) + glass dock; gradient deepened (#0369a1→#1d4ed8→#6d28d9) |
| P2 | Stats row wrapped orphan-style at 375px ("4.9/5" dropped to line 2) — flex-wrap with wide labels | 3-column grid (`repeat(3,minmax(0,1fr))`, max-width 520px); number/label sizes clamp down on mobile, `white-space:nowrap`; three-across rhythm at 360px and up (confirmed in Round 8 captures) |
| P3 | Phone mockup (290px @ 9/19 ≈ 585px tall at 375px viewport) dominated the mobile hero | `.ba` width `min(290px,74vw)` → `min(256px,64vw)`; hero bottom padding 56px → 44px on mobile |
| P4 | Crack streaks were uniform diagonals with no impact origin | Radial impact glint at the existing crack origin (22% 12%) layered under the streaks |
| P5 | H1 leading inherited 1.08 — loose for display type at 40–84px | `.hero-title` line-height 1.04 (break positions unchanged: balance/14ch/nowrap-em all kept) |
| P6 | (v2, seen in Round 8 captures) The v1 clock/date text straddled the 46% divider — first paint showed sliced ":41 / Jun 10" glyph fragments, a glitch read at jury distance | Removed clock/date; icon tiles/dock remain (rectangular tiles slice cleanly at any divider position, like a photo reveal); apps margin-top 16% → 8% |

Explicitly NOT changed: all JS (estimator, wizard, slider pointer/keyboard,
carousel, FAQ, ICS, persistence, pricing data), the sticky mobile CTA
mechanism, section order/content, and every non-hero style.

## Operator: apply the remedy

```powershell
cd C:\Users\josho\Conductor-new
git pull origin arena/21b2adb7-conductor
Copy-Item ".\evidence\rapidfix-hero-remedy\index.html" "C:\Users\josho\Desktop\phone-repair-landing\index.html" -Force
(Get-FileHash "C:\Users\josho\Desktop\phone-repair-landing\index.html" -Algorithm SHA256).Hash
# expect B57354AF24522BAA3B75784F4491D3A5D51CFE5AF824A5AFD5681B41FCE1E278
```

## Operator: dispatch Round 9 verification

Fresh dedicated folder, verification-only (no edits), same gates:

```powershell
node scripts/check-round-bundle.js --init --starting-file "C:\Users\josho\Desktop\phone-repair-landing\index.html" --final-file index.html --test-folder "C:\Users\josho\Desktop\phone-repair-landing\rapidfix-round9-test" --capture-widths 375,768,1440,1920 --capture-sections hero,services,pricing,process,reviews,faq,booking,footer --capture-prefix round9
```

Kilo task: same Round 8 pipeline against `rapidfix-round9-test`
(liveness → exact-width captures incl. 1023/1024-hero and 639/640/641
mobilecta → full probe-log → `--build-report --verdict accept` → checker
with `--previous-report` pointing at the Round 8 report). Upload the PNGs
as a zip (or in ≤20-file batches) — the desktop heroes are the acceptance
visual for P1–P3/P6 at 1440/1920, and the 375 hero must show no sliced
glyphs at the divider.
