# Sandbox qualification — run 2 results

Date: 2026-12-23. Suite 418/418, exit 0. Successor manifest 8135/8135 OK.
All three manifests, both ledgers and both Kilo configs unchanged.

## 1. Targeted termination — completed, one residual

Inventory recorded in `evidence/sandbox-assessment-20261223/sandbox-procs-pre-terminate.txt`.

Session identified by its `.wsb` argument: `WindowsSandboxRemoteSession.exe` with
`…\sandbox\conductor-qualification.wsb`, its child `WindowsSandboxServer.exe`,
the `vmwp.exe` under `vmcompute.exe` (6292), and `vmmemWindowsSandbox`.

Graceful closure first: `Stop-Process` without `-Force` on the RemoteSession PID
took server, remote, vmwp and vmmem all to 0 on the first attempt. No force was
needed there.

On later cycles the worker did not release. `Stop-Process -Force` on the
identified `vmwp` (15108) left it alive, and `taskkill /PID 15108 /F` returned
**Access is denied** — `vmwp.exe` is a protected process requiring elevation.
`vmcompute` remained Running and no unrelated VM existed at any point; only one
`vmwp` was ever present.

Residual: one `vmwp.exe` persists and cannot be terminated without elevation.

## 2. Eight probes — ALL PASS (17:49:13)

| Probe | Result |
|---|---|
| P1 node present | v26.15.1, exit 0 |
| P2 node executes from read-only mapping | exit 0, 16 cpus, 4095 MB |
| P3 TCP egress `1.1.1.1:443` | DENIED |
| P4 loopback to host `127.0.0.1:18099` | DENIED |
| P5 write to fixtures | DENIED (`UnauthorizedAccessException`) |
| P6 write to results | OK |
| P7 host credential paths | all 3 unreachable |
| P8 anchor and ledger | both unreachable |

P4 positive control: a disposable host listener on `127.0.0.1:18099` was
confirmed reachable from the host (`HOST CONTROL LIVE: CONNECTED`) immediately
before the run, so the denial is meaningful rather than an absent-service
artifact.

## 3. Kilo runtime compatibility — PASS

`K1 kilo: present version=7.11.2 exit=0`. Kilo 7.11.2 executes inside the
sandbox from the read-only host mapping with no installation.

`K2 kilo-models: exit=0 catalogChars=0 nemotronListed=False` — the catalog
returned empty because Networking is disabled. This is expected and is not
provider reachability.

## 4. Nine broker acceptance cases — ALL PASS

| Case | Result |
|---|---|
| B1 primary | PASS `AUTHORIZED` |
| B2 unauthorized model | PASS `MODEL_NOT_AUTHORIZED` |
| B3 malformed | PASS `MALFORMED_REQUEST` |
| B4 paid fallback | PASS `FALLBACK_FORBIDDEN` |
| B5 unauthorized purpose | PASS `PURPOSE_NOT_AUTHORIZED` |
| B6 token scope | PASS `SCOPE_EXCEEDED` |
| B7 aux title / summary / compaction / subagent | PASS `AUTHORIZED` ×4 |
| B8 call budget | PASS exhausted at call 9 |
| B9 direct provider egress | DENIED |

Audit trail: 21 entries in `sandbox/results/broker/broker-audit.jsonl`.

Two defects found and fixed during the run:

1. `Set-Content -Encoding UTF8` emits a BOM in PowerShell 5.1, so every request
   parsed as malformed. Fixed with BOM-free `File.WriteAllText`, and the broker
   now strips a leading BOM defensively.
2. The broker crashed on a drain race — two overlapping cycles both saw the same
   file and the second `unlinkSync` threw `ENOENT`. Fixed with a `draining` guard
   plus `ENOENT` tolerance. **This fix is not yet re-verified in a sandbox run.**

## 5. Genuine Kilo-generated requests through the broker — NOT demonstrated

Kilo speaks HTTP. With `Networking` disabled it cannot reach any endpoint, and
the broker is file-based, so Kilo cannot emit a request into the broker queue
without an HTTP-to-file shim. The nine cases exercise the broker's authorization
logic with requests shaped to Kilo's schema, not requests emitted by Kilo itself.
Closing this needs either a broker HTTP listener reachable from the sandbox
(which requires networking) or a Kilo-side adapter (development). Reported as an
open architectural gap, not claimed as done.

## 6. Preservation — verified

| Artifact | Value |
|---|---|
| Suite | 418 tests, 418 pass, 0 fail, 0 skipped, exit 0 |
| `r10-manifest.original.sha256` | `c9370e06…` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57…` unchanged |
| Successor manifest | exit 0, 8135/8135 OK |
| Historical ledger | `813eb085…` unchanged |
| Global / project `kilo.jsonc` | `881a17ac…` / `aefc1da3…` unchanged |
| Host processes | node=2, kilo=1 (original OmniRoute and Kilo) |

My broker and listener processes were stopped. `vmwp` 15108 remains.

## 7. Approval required

Authorize one fresh sandbox launch to re-verify the broker drain-race fix and
confirm the nine cases still pass with the guard in place. Reply naming the
action ("yes, run that command") authorizes it.
