# ADR-0002 — Deny-by-default authorization with single-use, run-bound artifacts

- Status: Accepted
- Date: 2026-12-24
- Deciders: Operator (Gcode79)
- Supersedes: none

## Context

Any path that can reach a model provider is a path that can spend money and disclose content. A
configuration flag is not an authorization: it can be flipped, copied between runs, or left on.
An authorization must be a durable artifact that names exactly what it permits, cannot be reused,
and cannot be forged without the signing key.

## Decision

Every live dispatch requires a single-use authorization artifact that is:

- bound to one run id (UUID v4);
- bound to the exact route, provider model identifier and endpoint;
- bounded by `maxCalls`, `deadlineMs` and a cost ceiling;
- time-limited by `expiresAt`;
- integrity-protected by an HMAC over its canonical form;
- consumed by a marker written before any launch, so a second use is refused.

Absent a valid artifact, the path refuses. The refusal is a recorded outcome, not an error to be
worked around.

## Consequences

- Replay is refused by construction (`ALREADY_CONSUMED`), not by convention.
- A copied artifact is useless for a different run id.
- The signing key becomes a high-value secret: it is excluded from version control and never
  printed.
- Operators must mint an artifact per run, which is deliberate friction on a spending path.

## Evidence

`src/harness/qualification-authorization.js` (load, canonical form, HMAC, consume),
`scripts/iso/benchmark-authorize.js` (refuses without `--authorize`),
`evidence/qualification-consumption/` (four markers, unchanged through r49d).
