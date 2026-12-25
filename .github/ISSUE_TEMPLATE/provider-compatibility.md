---
name: Provider compatibility
about: Behaviour of a specific model provider or adapter against Conductor's contract
title: "provider: "
labels: ["type/provider", "status/triage"]
---

## Provider and version

- Provider:
- Model identifier:
- Adapter or transport:
- Kilo / harness version:

## Contract surface exercised

- [ ] Request shape accepted by the shim
- [ ] Streaming (SSE) response handling
- [ ] Tool-call payload shape
- [ ] Continuation payload normalisation
- [ ] Usage and cost reporting
- [ ] Refusal path (`TASK_NOT_AUTHORIZED`)

## Observed behaviour

## Expected behaviour under the Conductor contract

## Evidence

<!-- Captured request/response shapes with secrets and identifiers redacted. -->

## Financial note

A reported cost of `$0.00` is a reported figure. Provider billing behaviour is not independently
verified by Conductor. Do not record an absent charge as a proven zero.

## Acceptance criteria

- [ ] Adapter handles the provider's actual payload shape
- [ ] Offline fixture reproduces the shape without live inference
- [ ] No credential is required by the test path
- [ ] Containment and financial controls unchanged
