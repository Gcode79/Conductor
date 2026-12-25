# FREEZE — Conductor 0.2B r10

Frozen: 2026-12-23. Implementation frozen at checkpoint r10. No further general
development or remediation phase is authorized. Only the four outstanding
operational blockers below may be worked, and each requires its own approval.

## Frozen baseline

| Artifact | SHA-256 |
|---|---|
| Freeze manifest, original (6515 lines, self-entry included) | `c9370e069e73261f8eb47e0328ca92b543363b4385c05b4f283039b958bfe84e` |
| Freeze manifest, corrected (6514 lines, self-entry excluded) | `95a3dc57c840411841d36fbaeaa6d3433fa9c26e2ee94022b8fb73784128f6ba` |
| Historical ledger | `813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21` |
| Qualification ledger | `8e22c78bf58cc43db9363c41dabe4cde831f8f072d23e47876d9f25869577809` |
| Verifier anchor | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| Global `~/.config/kilo/kilo.jsonc` | `881a17aca2516d96893c6fa10bf8e488a958c365cd45f6c5d31c9c948468b7a9` |
| Project `~/.kilo/kilo.jsonc` | `aefc1da341c179b6bfb17874d8eaa53173336d9802bf608d56cec906cace2e2c` |

Manifest: `baseline/freeze/r10-manifest.corrected.sha256` (6514 entries, exit 0,
6514/6514 OK). The original 6515-line manifest is preserved as
`baseline/freeze/r10-manifest.original.sha256`; its single failure was its own
self-entry, hashed while the file was still empty during generation. Verify with
`sha256sum -c baseline/freeze/r10-manifest.corrected.sha256` from the Conductor
root.

Test baseline: 358 tests, 358 pass, 0 fail, 51 suites, exit 0, run twice.

## Processes at freeze

Three processes were running and **none belong to this work**; all were left
untouched:

| PID | Process | Started | Owner |
|---|---|---|---|
| 16124 | `omniroute serve --no-open` | 2026-12-22 19:03 | operator (OmniRoute service) |
| 17184 | `omniroute` worker | 2026-12-22 19:03 | operator (OmniRoute service) |
| 17236 | `kilo serve --port 0` | 2026-12-23 08:35 | Kilo VS Code extension |

No Ollama process. No Conductor test or canary process remains.

## Tamper-marker incident — documented, not blocking

The `# SIMULTANEOUS_TAMPER` marker was removed from the global `kilo.jsonc` under
authorization and the file now parses. Its author remains unattributed. This is
recorded in `docs/PHASE3-BASELINE-RECONCILIATION.md` and is explicitly **not** a
qualification gate: an inconclusive historical investigation does not block
operational qualification. It is retained as an open security observation only.

## Blocker matrix

| # | Blocker | Status | Blocking what |
|---|---|---|---|
| B1 | Verifier anchor is a file on the same host, not independently protected | OPEN | Production acceptance |
| B2 | No OS-level network containment for execution processes | OPEN | Production activation |
| B3 | No eligible zero-cost route (0 of 11) | OPEN | Any live dispatch |
| B4 | Controlled live qualification not yet authorized | OPEN | Benchmark readiness |

## Authorization requests

**A1 — Anchor protection.** Choose one: (a) store the anchor digest in a
location Conductor cannot write, such as a separate OS account or a
write-protected volume, and give me the read path; or (b) accept same-host file
anchoring as sufficient for qualification and record the residual risk. No code
change either way; (a) needs a path, (b) needs a recorded decision.

**A2 — Network containment.** Approve creation of one named, reversible Windows
Firewall rule scoped to a single executable path, permitting loopback only and
denying other egress, with a documented one-command rollback. I need the exact
executable path to constrain. Nothing is applied until you name it.

**A3 — Zero-cost route.** Either (a) supply a provider-side zero-spend control
or entitlement record I can cite as provenance, or (b) authorize the read-only
Groq header probe by replying "yes, run that command". Note (b) alone does not
establish eligibility — it only supplies rate-limit evidence.

**A4 — Controlled live dispatch.** Approve one bounded run: agent `build`, 120 s
deadline, call budget 5, on a route that passes the gate with `source:
live-audit`. Cannot proceed until A3 resolves.

## Holds unchanged

Live inference, A/B/C comparative preflights, 27-trial benchmark, production
release, firewall/WFP modification, protected-config change, OpenCode/Ollama
restoration. No Graphify invocation.
