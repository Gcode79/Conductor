# ADR-0004 — Independent acceptance separate from implementation tests

- Status: Accepted
- Date: 2026-12-24
- Deciders: Operator (Gcode79)
- Supersedes: none

## Context

When the same party writes the implementation and the tests that judge it, a passing suite proves
only internal consistency. In a benchmark this is worse than useless: an arm that writes weak
tests scores well on its own terms. Byte equality between two fixture files does not establish
that either matches the intended contract.

## Decision

Acceptance is a separate, frozen suite that re-derives the contracted behaviour itself and does not
rely on the implementation's assertions. It is pinned by a manifest, and the artifacts are bound to
their exact bytes.

For the comparative benchmark this means:

- both arms are judged by the same frozen suite;
- the suite is scored independently of the arm's own `planner.test.cjs`;
- the assignment is bound by task hash, and the disclosure that it is a reconstruction rather than
  a byte-identical recovery of the original prompt is retained.

## Consequences

- An arm cannot pass by writing permissive tests.
- Changing the acceptance suite is a deliberate, reviewed act, not a side effect of implementation.
- The suite must be maintained as a first-class artifact with its own freeze record.
- Where the contract itself is uncertain, the uncertainty is disclosed rather than resolved by
  assertion.

## Evidence

`sandbox/fixtures/benchmark-acceptance.js` and its manifest,
`test/benchmark-acceptance.test.js`, `scripts/iso/benchmark-evaluate.js`,
`docs/CHECKPOINT-0.2B-r49c.md` section 4 (assignment provenance disclosure).
