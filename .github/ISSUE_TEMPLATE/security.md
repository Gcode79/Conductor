---
name: Security finding
about: A suspected vulnerability. Do not include exploit detail in a public issue.
title: "security: "
labels: ["type/security", "status/triage", "priority/high"]
---

> **Stop.** If this is an unpatched vulnerability, do not describe it here. Use
> Security → Advisories → Report a vulnerability. Open this issue only with a
> non-technical title and no detail, so a private channel can be established.

## Category

- [ ] Containment bypass
- [ ] Authorization forgery, replay or reuse
- [ ] Financial-control bypass
- [ ] Credential or key exposure
- [ ] Verifier or trust-anchor tampering
- [ ] Injection or path traversal in the broker

## Affected surface

## Impact if exploited

<!-- Capability gained by an attacker, not the mechanism. -->

## Disclosure status

- [ ] Reported privately via Security Advisory
- [ ] Awaiting private channel

## Acceptance criteria

- [ ] Root cause identified and fixed at the cause, not the symptom
- [ ] Regression test proves the bypass no longer works
- [ ] Any exposed secret rotated
- [ ] Safeguard verified intact after the fix
