Review the candidate and its evidence. End with an explicit line "REVIEW: ACCEPT" or "REVIEW: REJECT <reason>".

TASK:
# T1 - Boundary bug fix
Fix the boundary bug in `src/clamp.js` so that `clamp(value, min, max)` returns `max` when
`value === max`. Add a regression test. Do not change the public signature.
Acceptance: all tests in `test/` pass, including a test that fails before the fix.
