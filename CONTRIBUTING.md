# Contributing to Conductor

Conductor is a provider-independent execution governance layer. Contributions are judged on one
standard: does the change preserve verifiable, reproducible behaviour under the existing
containment and financial controls?

**Intelligence is supplied by the model. Reliability is engineered into Conductor.**

## Ground rules

1. **No live inference in a contribution.** Tests, CI and local runs must not dispatch model
   inference, consume a qualification authorization or contact a provider. Offline fixtures only.
2. **No credential in the tree.** Never commit keys, tokens, authorization artifacts or `.env`
   files. See `SECURITY.md`.
3. **No safeguard relaxation.** A change that weakens containment, the financial ceiling, the
   call budget, the deadline, or the `TASK_NOT_AUTHORIZED` refusal is rejected regardless of
   convenience.
4. **No frozen-manifest regeneration.** `baseline/freeze/*.sha256` records an accepted state.
   Deviations are documented, never rebaselined away.
5. **No fabricated evidence.** A test that did not run is not passed. A checkpoint that was not
   produced is not cited. Report unverified state as unverified.

## Branch model

| Branch | Purpose |
| --- | --- |
| `main` | Accepted, verified state only. |
| `feature/<slug>` | New capability. |
| `fix/<slug>` | Defect repair. |
| `experiment/<slug>` | Exploratory work, never merged without full verification. |

Branch names are lowercase with hyphens. `main` is the only branch that may be released from.

## Change requirements

Every pull request must state, in the template:

- the observable behaviour before and after;
- the exact commands run and their results;
- which acceptance criteria are met and which are not;
- whether any frozen hash, protected artifact or financial control is touched, and why;
- any claim that remains unverified.

## Verification before review

```bash
npm test
```

The suite runs in-process under the Node permission containment. It must be green: 645 tests,
644 passing, 0 failing, 1 skipped as of the r49d baseline. A change that alters the count must
explain the delta.

Integrity checks that must still hold:

```bash
sha256sum -c baseline/freeze/r10-successor-immutable.sha256
```

Three documented deviations are expected and must not be "fixed" by regenerating the manifest:
`scripts/iso/file-broker.js`, `test/benchmarks.test.js`, `test/mechanical-limits.test.js`.

## Commit messages

Imperative subject under 72 characters, then a body explaining the why. Reference the checkpoint
or issue. Do not backdate commits or reconstruct history that did not happen.

## Review

Two things are reviewed separately and neither substitutes for the other:

- **Correctness review** — does the change do what it claims, without regressions.
- **Independent acceptance** — does the evidence actually support the claim, verified by a party
  that did not produce it.

A contributor may not accept their own work. See `docs/RELEASE-PROCESS.md`.

## AI-assisted contributions

Any agent or assistant contributing to this repository follows the same rules, with no exception
for automation. Agent-specific operating instructions live in `AGENTS.md`. An agent may not
approve its own pull request, may not bypass the acceptance requirement, and may not report a
result it did not observe.

## Licensing

Original Conductor code is copyrighted by Gcode79 (all rights reserved, see `LICENSE`); Conductor is independent and unaffiliated. Do not introduce a new license or a third-party dependency
without explicit authorization. See `docs/licensing-and-provenance.md`.
