# CHECKPOINT 0.2B r11

Date: 2026-12-24. Successor to r10. Freeze maintained throughout.

## Suite

**394 tests, 394 pass, 0 fail, 0 skipped, exit 0.** 377 baseline preserved, 17
launcher tests added.

## Delivered this checkpoint

| Artifact | Purpose |
|---|---|
| `src/harness/appcontainer-launcher.js` | Contained spawn path, three fail-closed gates |
| `src/harness/inference-broker.js` | Per-request authorization for all six purposes |
| `src/harness/containment-policy.js` | Fail-closed containment resolution |
| `src/harness/model-route-policy.js` | Every effective slot validated, not just primary |
| `config/kilo-qualification.jsonc` | Isolated all-free qualification config |
| `test/appcontainer-launcher.test.js` | 17 integration tests |
| `test/qualification-config.test.js` | 19 policy tests |
| `scripts/iso/appcontainer-loopback-canary.ps1` | Loopback denial with real listener control |
| `scripts/iso/build-successor-manifest.js` | Immutable vs append-only manifest split |
| `scripts/iso/harden-anchor-acl.ps1` | Elevated ACL hardening, operator-run |
| `docs/R10-CONTAINED-INTEGRATION.md` | Consolidated report |

## Proven

- TCP denial: curl 7 on raw IP, outside 0.
- ICMP denial: ping 1 inside, 0 outside.
- Loopback denial: exit 28 inside, 0 outside with a live listener.
- All six inference purposes traverse the broker.
- Credentials never inherited by contained children.
- Missing/unverified containment, disallowed model, unknown purpose, no
  allowlist, spawn throw, missing spawn impl: all fail closed with zero spawns.
- Cleanup: 2 signalled, 0 survivors; orphan reported when kill fails.

## Manifests

| Artifact | Entries | SHA-256 |
|---|---|---|
| `r10-manifest.original.sha256` (preserved) | 6515 | `c9370e06…bfe84e` |
| `r10-manifest.corrected.sha256` (preserved) | 6514 | `95a3dc57…28f6ba` |
| `r10-successor-immutable.sha256` | 6839 | `c11dcb6c…8b5c3e` |
| `r10-successor-appendonly.sha256` | 3 | `39efcc73…955596` |

`sha256sum -c baseline/freeze/r10-successor-immutable.sha256` → exit 0, 6839/6839 OK.

## Preservation

Historical ledger `813eb085…fad21`, qualification ledger `8e22c78b…77809`, global
`kilo.jsonc` `881a17ac…68b7a9`, project `kilo.jsonc` `aefc1da3…ce2e2c` — all
unchanged. 0 AppContainer keys. node=2, kilo=1 (same PIDs), curl=0, ping=0.

## Blockers

| # | Blocker | Status |
|---|---|---|
| B1 | Anchor protection | OPEN — needs elevated run |
| B2 | Network containment | PASS (offline) |
| B3 | Zero-cost route | PARTIAL — payment status unverified |
| B4 | Live qualification | OPEN — depends on B3 |

## Next actions

1. Operator runs `scripts/iso/harden-anchor-acl.ps1` elevated.
2. Operator confirms Kilo free-tier payment status.
3. Authorize launcher wiring into the runtime spawn path.
4. Accept successor manifest as the freeze baseline.

Holds unchanged: live inference, A/B/C preflights, 27-trial benchmark, production
release, firewall/WFP, protected configs, accounts/permissions, OpenCode/Ollama
restoration, Graphify.
