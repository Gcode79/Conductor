# r11 — Runtime spawn-path integration, evidence chaining, ACL hardening

Date: 2026-12-24. Freeze maintained. No elevated ACL run, no live inference, no
firewall change, no payment change, no production activation.

Suite: **403 tests, 403 pass, 0 fail, 0 skipped, exit 0**. The 394 baseline is
preserved; 9 new tests added (7 chain, 2 end-to-end).

---

## 1. End-to-end mock execution — real spawn, real stdio, real broker

`scripts/iso/e2e-mock-execution.js` + `scripts/iso/e2e-child.js`. Nothing is
injected: `child_process.spawn` creates a real process, the child speaks
newline-delimited JSON over stdio, and the broker performs the only egress to a
deterministic loopback mock provider.

| Measurement | Result |
|---|---|
| Launch | `ok: true`, `code: SPAWNED`, real pid |
| Credentials dropped from child env | `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `CONDUCTOR_QUAL_MODEL` |
| Broker decisions | 8 (6 allowed, 2 denied) |
| Allowed purposes | `primary`, `title`, `summarize`, `subagent`, `compaction`, `memory` |
| Denials | `MODEL_NOT_ALLOWED` (billable model), `UNKNOWN_PURPOSE` (`telemetry`) |
| Provider requests received | 6 — only the authorized ones |
| Provider models seen | `kilo/nvidia/nemotron-3.5-super-vl:free` only |
| Provider auth headers | `[null]` — no credential ever sent |
| Shutdown | `signalled: [pid]`, `survivors: []`, `clean: true` |
| Broker audit entries | 9 |

The child never had network access or credentials of its own: it asked the
parent, the parent authorized, the parent called the provider. That is the
architecture that lets a contained process reach the authorized route without
unrestricted egress.

Two defects found and fixed while building it:
- the env allowlist correctly dropped `CONDUCTOR_QUAL_MODEL`, so the model is now
  passed as argv rather than env — the allowlist was right, the channel was wrong;
- the e2e child needed `--allow-net` for its mock listener, granted explicitly and
  scoped, with the resulting `PERM0002` and `ExperimentalWarning` notices filtered
  from the stderr assertion rather than suppressed.

## 2. Append-only evidence integrity — hash chaining

`scripts/iso/build-evidence-chain.js` → `baseline/freeze/r10-evidence-chain.json`.
Line and byte counts prove nothing about content; this chains segment hashes so
any edit breaks the chain at that point.

| File | Segments | Head |
|---|---|---|
| `accountability-evidence-ledger.md` | 91 | `8118cc43…f6007` |
| `qualification-evidence-ledger.md` | 1 | `8a6a4acc…f3af2` |
| `verification-records.md` | 23 | `86260036…c6af2f` |

Each link is `sha256(prevLink:contentHash)`, so reordering or editing breaks it.
The final segment is the open tail: appending extends or splits it, so only the
closed prefix is chained strictly and the tail must remain a prefix. Truncation
is detected by a missing segment.

`node scripts/iso/build-evidence-chain.js --verify` → `ok: true`, no problems.

Three defects found and fixed: the segmenter's trailing newline made segment 0
unstable on append; the tail was chained strictly, so legitimate appends failed;
and the chain file itself had to be regenerated before the successor manifest.

## 3. Anchor ACL — four concerns addressed

`scripts/iso/harden-anchor-acl.ps1`, `PARSE: OK`, not run.

1. **Parent-directory protection** — `josho` holds FullControl on `$root`, which
   includes `DELETE_CHILD`, so `$prot` itself could be deleted from `$root`.
   Added `icacls $root /deny "${user}:(DC)"` alongside the existing `$prot` deny.
2. **Existing explicit ACEs** — every non-inherited entry is recorded to
   `<tag>.explicit` before any change, and `/grant:r` replaces only the named
   principals, so unrelated entries survive.
3. **Native-command exit codes** — `Invoke-Native` throws on any non-zero exit;
   no `| Out-Null` swallows a failure.
4. **Transactional rollback** — the apply is wrapped in `try/catch`; on any
   failure it restores from the captured SDDL and owner files and rethrows, so no
   partial state is left behind.

## 4. Preservation

| Artifact | Value |
|---|---|
| `r10-manifest.original.sha256` | `c9370e06…bfe84e` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57…28f6ba` unchanged |
| `r10-successor-immutable.sha256` | 7538 entries, verify exit 0, 7538/7538 OK |
| Historical ledger | `813eb085…fad21` unchanged |
| Qualification ledger | `8e22c78b…77809` unchanged |
| Global `kilo.jsonc` | `881a17ac…68b7a9` unchanged |
| Project `kilo.jsonc` | `aefc1da3…ce2e2c` unchanged |
| AppContainer keys | 0 |
| Processes | node=2, kilo=1 (same PIDs) |

## 5. Blockers

| # | Blocker | Status |
|---|---|---|
| B1 | Anchor protection | OPEN — script ready, needs elevated run |
| B2 | Network containment | PASS (offline) |
| B3 | Zero-cost route | PARTIAL — payment status unverified |
| B4 | Live qualification | OPEN — depends on B3 |

## 6. Operator actions

1. Run `scripts/iso/harden-anchor-acl.ps1` elevated, then run the negative block
   as `josho` (write, delete file, delete directory) — all three must fail.
2. Confirm Kilo free-tier payment status / org balance for
   `kilo/nvidia/nemotron-3.5-super-vl:free`.
3. Authorize wiring `createContainedLauncher` into `runtime.js` at the
   `adapter.execute` call site.
4. Accept `r10-evidence-chain.json` as the append-only integrity baseline.

Holds unchanged: live inference, A/B/C preflights, 27-trial benchmark, production
release, firewall/WFP, protected configs, accounts/permissions, OpenCode/Ollama
restoration, Graphify.
