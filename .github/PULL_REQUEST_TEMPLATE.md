## What changed

<!-- Observable behaviour before and after. One paragraph. -->

## Why

<!-- The problem this solves. Link the issue. -->

## Verification

Commands run and their actual results. Paste real output, not a summary of intent.

```
$ npm test
# paste the tail: tests / pass / fail / skipped
```

- [ ] `npm test` green (645 tests, 644 pass, 0 fail, 1 skipped at the r49d baseline)
- [ ] `sha256sum -c baseline/freeze/r10-successor-immutable.sha256` shows only the three
      documented deviations
- [ ] No secret, key, token or authorization artifact is staged
- [ ] No live inference was dispatched and no authorization was consumed

## Acceptance criteria

| Criterion | Met | Evidence |
| --- | --- | --- |
|  |  |  |

## Safeguard impact

- [ ] Touches a frozen hash or frozen manifest — explain below
- [ ] Touches the protected trust store or ACLs — explain below
- [ ] Touches financial controls (call budget, deadline, cost ceiling) — explain below
- [ ] None of the above

<!-- If any box above is checked, state exactly what changed and why it does not weaken the control. -->

## Unverified claims

<!-- Anything this change asserts that was not observed in a tool result. Write "none" only if true. -->

## Reviewer checklist

- [ ] Correctness reviewed independently of the author
- [ ] Evidence supports every claim in this description
- [ ] No safeguard weakened
- [ ] No fabricated or backdated history
