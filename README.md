# Conductor Core — Beta 0.2A

Independent, platform-agnostic orchestration core with a deterministic mock execution adapter.
Offline by default: **the core, demo and test suite run with no live agents, no external inference and no credentials**; live provider adapters exist only behind explicit operator-run qualification entry points (see `docs/PREMIUM-QUALIFICATION.md`).

## Requirements

- Node.js >= 26 (uses the built-in `node:test` runner and the `--permission` model)
- Zero npm dependencies

## Try Conductor in Kilo (bring your own agent and model)

```
node scripts/wire-kilo.js --skills-only          # dry-run plan, writes nothing
node scripts/wire-kilo.js --apply --skills-only  # backup, then install skills + SOP instructions
```

Installs the skill layer only — no agent files; keep your current Kilo agent and model. Full setup paths (skill layer, conductor agent mode, offline demo), prerequisites, and undo: [docs/QUICKSTART.md](docs/QUICKSTART.md).

## Single demonstration command

```
npm run demo
```

Runs six deterministic scenarios under the Node permission containment (fs restricted to this
directory, no network, no child processes): accepted, rejected (invalid evidence), recovered
(interrupted execution), blocked (policy denial), rejected (reviewer authority), blocked
(absolute deadline).

## Tests

```
npm test
```

The full suite runs in-process under containment (`scripts/run-contained.js` launches `scripts/run-tests.js`), because the built-in
`node --test` runner spawns child processes, which containment correctly denies.
The suite covers unit, integration, contract matrices, qualification envelope and transport fixtures, benchmark acceptance, and Session A isolation (counts vary by platform — clean Linux checkout vs the Windows/PowerShell accountability suites; the run summary reports pass/fail/skip with reasons).

## Benchmarks

```
npm run benchmark
```

Runs ORC-001…014 and ORC-020…024 against the Conductor engine and a naive baseline on identical
fixtures; writes `local-out/benchmark-results.json` (gitignored; local runs never mutate tracked `evidence/`). **Simulated results only** — they are not
evidence of real-model-token savings, live-agent superiority or commercial effectiveness.

## Architecture (summary)

```
src/core/
  canonical.js    recursive canonical JSON + SHA-256 (single hashing source)
  intent.js       intent classification, risk assessment, dynamic role selection
  capability.js   capability registry, deterministic relevance routing, SOP-06 playbooks (metadata-only planning views; bodies load at dispatch)
  domain.js       domain leadership registry (SOP-06 §7 leadership inheritance; metadata-only planning views)
  context.js      operating contexts (develop/research/review; SOP-07 modes)
  ruleset.js      versioned common ruleset (always-on, digest-bound)
  roles.js        seven immutable role contracts (Conductor, Scout, Architect,
                  Builder, Verifier, Reviewer, Security)
  policy.js       deny-by-default policy engine (role authority, scope, prohibited ops)
  scheduler.js    DAG construction, cycle detection, topological waves, idempotency keys
  evidence.js     claim-to-evidence validation, candidate binding, independent acceptance
  ledger.js       hash-chained persistent task ledger with atomic writes
  runtime.js      orchestrator: plan → authorize → execute → verify → review → accept
src/adapters/
  mock-adapter.js deterministic simulated agent (12 required scenarios + extras)
src/harness/
  benchmark.js    ORC benchmark runner vs naive baseline
  orc-cases.js    ORC case definitions
  external-metadata.js synthetic external asset metadata (no network)
```

The core depends only on the adapter interface. Future OpenCode / KiloCode adapters implement the
same interface without the core adopting their configuration syntax.

## State model

Run: `accepted | rejected | blocked | failed`.
Step: `pending → running → succeeded | rejected | blocked | failed | interrupted | budget_exceeded`
(authorization is recorded as an event, not a state; `requeued` returns a running step to pending).
Corrections are bounded (`maxCorrections`, clamped to the Conductor contract); retries are bounded
(`maxAttempts`); an absolute `deadlineMs` bounds the whole lifecycle including retries.

## Limitations (explicit)

- Application-level policy enforcement is **not** OS security against real agents or arbitrary
  processes. The Node permission model provides the runtime boundary for offline experimentation.
- The mock adapter demonstrates orchestration behavior, not real model behavior.
- Benchmarks are synthetic and deterministic; no real-agent performance claim is made.
- Independent review status: see `evidence/review/`.

## Licensing

Original Conductor code: Copyright (c) 2026 Gcode79, all rights reserved (see `LICENSE`). Conductor is independent and unaffiliated; no third-party runtime dependencies.
See `docs/licensing-and-provenance.md`.

## Design doctrine

Orchestration, role, prompt, routing, guardrail, and verification standards are governed by `docs/DESIGN-DOCTRINE-AND-SOPS.md`.
