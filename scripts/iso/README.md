# scripts/iso — Catalog

Isolation/qualification harness scripts (75 files). Catalogued by
`docs/HOUSEKEEPING.md` (H2); physical reorganization is gated (H7)
because tests, CI and docs reference these paths directly.

## Runners and transports

| File | Purpose |
|---|---|
| `conductor-only-run.js` | Protocol-5 comparison runner (conductor-only / ecc-only / combined arms) |
| `conductor-benchmark.js` | Gated live benchmark entry (authorization + broker) |
| `benchmark-artifacts.js` | F-03 artifact store: runs-dir resolution + migrated-tranche manifest build/verify |
| `domain-benchmark-run.js` | Slice-4 per-domain benchmark runner (`--list` / `--dry-run` / live) |
| `domain-benchmark-tasks.js` | Slice-4 task definitions + deterministic checkers (12 domains) |
| `kilo-transport.js` | Real Kilo binary spawn/verify/version gate |
| `opencode-transport.js` | OpenCode transport (historical) |
| `file-broker.js` | Loopback file broker for contained runs |
| `e2e-child.js`, `e2e-mock-execution.js` | End-to-end mock execution fixtures |
| `session-a-run.js` | Historical session-A driver |

## Benchmark pipeline

`benchmark-artifacts.js`, `benchmark-authorize.js`, `benchmark-broker.js`, `benchmark-execute.js`,
`benchmark-evaluate.js`, `benchmark-artifact-verify.js`,
`benchmark-sandbox-run.js`, `build-evidence-chain.js`,
`build-successor-manifest.js`, `package-preflight.ps1`

## Qualification

`qualification-run.js`, `qualification-run-r23.js`,
`qualification-wsb.js`, `qualification-e2e-r37.js`,
`qualification-e2e-r38.js`, `qualification-canary-r39.js`,
`qualification-rehearsal-r34.js`, `replay-qualification.js`,
`native-qualify.js`

## Kilo / ECC wiring checks

`kilo-config-check.js`, `kilo-permission-canary.js`,
`kilo-provider-resolution.js`, `apply-kilo-skills.js`,
`verify-kilo-skills-diff.js`, `verify-kilo-subset.js`,
`measure-skill-catalog.js`, `evidence-index.js` (C-082 P1 prototype,
isolated fixtures only), `system-prompt-capture.js`,
`inspect-outbound-payload.js`, `agent-canary.js`

## Windows containment probes and canaries

AppContainer (11): `appcontainer-diag.ps1`, `appcontainer-exec-canary.js`,
`appcontainer-exec-canary.ps1`, `appcontainer-identity-canary.ps1`,
`appcontainer-launch-probe.ps1`, `appcontainer-loopback-canary.ps1`,
`appcontainer-probe.js`, `appcontainer-probe.ps1`,
`appcontainer-state.ps1`, `appcontainer-tcp-fixture-canary.ps1`,
`appcontainer-tcp-probe.ps1`.
Job objects (2): `job-object-canary.js`, `job-object-runner.ps1`.
Other: `native-tools-check.js`, `node-in-container-feasibility.ps1`,
`run-environment.ps1`, `permission-canary.js`,
`ops-probe-fixture.ps1`, `ops-probe-payload.ps1`, `ops-probe-run.ps1`,
`ops-probe-verifier-check.js`.

## ACL / anchor fixtures (PowerShell)

`acl-common.ps1`, `acl-fixture-test.ps1`, `acl-harden-core.ps1`,
`acl-rollback-fixture-test.ps1`, `anchor-acl-fixture-r23.ps1`,
`anchor-protection-fixture-r24.ps1`, `anchor-store-fixture-r25.ps1`,
`harden-anchor-acl.ps1`, `provision-anchor-store.ps1`,
`provision-anchor-store-prod.ps1`, `flatten-ollama-models.ps1`,
`restore-ollama-models.ps1`

## Misc

`b-policy-fix.js`, `b-routing-differential.js` (B-cycle policy/routing
differentials).
