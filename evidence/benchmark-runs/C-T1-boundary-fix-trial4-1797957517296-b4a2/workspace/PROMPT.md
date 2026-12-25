Implement the requested change in the workspace. Produce the candidate artifact.

TASK:
# T1 - Boundary bug fix
Fix the boundary bug in `src/clamp.js` so that `clamp(value, min, max)` returns `max` when
`value === max`. Add a regression test. Do not change the public signature.
Acceptance: all tests in `test/` pass, including a test that fails before the fix.
