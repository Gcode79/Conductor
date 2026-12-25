# Security Policy

## Reporting a vulnerability

Report security findings privately through GitHub Security Advisories on this repository
(Security → Advisories → Report a vulnerability). Do not open a public issue for a suspected
vulnerability, and do not include exploit detail in a pull request description.

If advisories are unavailable on the current plan, open an issue titled
`SECURITY: private disclosure requested` containing no technical detail, and a private channel
will be established.

## Scope

In scope:

- containment bypass in the sandbox or broker path;
- authorization forgery, replay or reuse of a single-use artifact;
- financial-control bypass (call budget, deadline, cost ceiling);
- credential or key exposure in the repository or its history;
- verifier or trust-anchor tampering;
- path traversal or injection in the file-queue broker.

Out of scope:

- the behaviour of third-party model providers;
- vulnerabilities requiring a compromised host account with existing elevated rights;
- the synthetic benchmark fixtures, which are not production data.

## Handling of secrets

- HMAC signing keys (`*.key`), authorization artifacts and `.env` files are excluded from version
  control and must never be committed.
- If a secret is committed, treat it as compromised: rotate it first, then purge it from history.
  Removing the file in a later commit is not remediation.
- Secret values must never appear in an issue, pull request, CI log or commit message.

## Containment model, stated precisely

Conductor's application-level policy engine is **not** OS security against arbitrary processes.
The runtime boundary for offline work is the Node permission model; the boundary for benchmark
execution is Windows Sandbox with networking disabled plus a host broker as the sole inference
egress.

Two consequences are stated plainly rather than implied:

- A hosted CI runner cannot reproduce Windows Sandbox containment or the elevated LOCAL SERVICE
  verification path. CI does not claim those pass.
- Provider billing behaviour is not independently verified. A reported `$0.00` is a reported
  figure, not a proven absence of charge.

## Supported versions

| Baseline | Status |
| --- | --- |
| Beta 0.2B r46 | Accepted bounded operational qualification |
| r49c | Verified offline governed benchmark workflow |
| r49d | Prepared benchmark arms, not executed live |

Pre-release software. No production support commitment is made.
