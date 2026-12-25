# r12 — Runtime containment wiring and final acceptance

Date: 2026-12-24. Freeze maintained. No elevated ACL run, no live inference, no
firewall change, no payment change, no production activation.

Suite: **418 tests, 418 pass, 0 fail, 0 skipped, exit 0**. The 403 baseline is
preserved; 15 tests added (14 containment-gate, 1 chain-head anchor).

---

## 1. Launcher wired into the runtime dispatch path

`src/core/containment-gate.js` + one insertion in `src/core/runtime.js`.

`runWorkflow` now accepts `containment`. It is resolved once, before any
dispatch, and fails closed:

| Condition | Code |
|---|---|
| `required` and no launcher | `CONTAINMENT_REQUIRED` |
| `required` and launcher not verified | `CONTAINMENT_UNVERIFIED` |
| `required` and no broker | `BROKER_FAILURE` |
| broker throws | `BROKER_FAILURE` |
| broker denies | broker's own code |
| launcher not ready at dispatch | `CONTAINMENT_REQUIRED` |

`wrapAdapter` intercepts `adapter.execute` so a denied request never reaches the
adapter. Verified: on every denial path `adapter.calls.length === 0`.

There is no fallback: omitting `containment` is allowed only when it was never
required, and a run that requires it is blocked before the first step.

## 2. AppContainer identity and containment — confirmed

`evidence/appcontainer-canary-20261223/canary-run10.txt`:

| Test | Result |
|---|---|
| T1 execution | `EXECUTION CONFIRMED` (exit 7) |
| T2 token | `TOKEN CONFIRMED` — `IsAppContainer=1`, `TokenAppContainerSid` equals the profile SID |
| T3 descendant | `DESCENDANT CONTAINED` — grandchild `conhost.exe` carries the same AppContainer SID |
| T4 ICMP | `ICMP DENIED` |
| T5 TCP/HTTPS | `TCP/HTTPS DENIED` |
| T6 controls | both `VALID` — the same commands succeed outside |

This is real AppContainer process identity, not merely a spawn.

**node.exe cannot run inside the container.** Measured: with the container SID
granted RX on a disposable fixture copy and M on a writable `out/`, node starts
and then dies with `EPERM: operation not permitted, lstat 'C:\'` from its module
loader's `realpathSync`. Granting the container read on `C:\` root would be a
broad system ACL change outside authorization, so it was not done. Contained
node execution is therefore **BLOCKED**, and the containment proof rests on
cmd.exe and its descendants.

## 3. Broker traversal — every purpose, including auxiliary

`scripts/iso/e2e-mock-execution.js`: real `child_process.spawn`, real stdio, real
broker, deterministic loopback mock provider.

| Measurement | Result |
|---|---|
| Launch | `SPAWNED`, real pid |
| Credentials dropped | `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `CONDUCTOR_QUAL_MODEL` |
| Allowed purposes | `primary`, `title`, `summarize`, `subagent`, `compaction`, `memory` |
| Denials | `MODEL_NOT_ALLOWED`, `UNKNOWN_PURPOSE` |
| Provider requests | 6 — only authorized ones |
| Provider models | `kilo/nvidia/nemotron-3.5-super-vl:free` only |
| Provider auth headers | `[null]` |
| Shutdown | `survivors: []`, `clean: true` |

Honest limit: these six purposes are modelled on Kilo's documented auxiliary
requests. They were not observed from a live Kilo run, because live inference is
on hold. The broker's coverage is proven; Kilo's actual request set is not.

## 4. The `--allow-net` reconciliation

The flag was needed by the **harness parent**, not the contained child. The
parent binds the loopback mock provider; without `--allow-net` the parent fails at
`handle.bind` with `Access to this API has been restricted`.

The child never had network. Proven two ways:

1. `test/containment-gate.test.js` spawns node with `--permission` and **no**
   `--allow-net`, attempts a loopback listen, and asserts denial
   (`LISTEN_DENIED` / `ERR_ACCESS_DENIED`), never `LISTEN_OK`.
2. In the e2e run the child holds no socket: all six provider requests arrive
   from the broker, with `auth: null`.

Production shape: the contained child needs no network at all; only the broker
egresses, and only after per-request authorization.

## 5. Fail-closed proofs

14 tests in `test/containment-gate.test.js`, all passing:

- omitted containment allowed only when never required
- required + no launcher → `CONTAINMENT_REQUIRED`
- required + unverified launcher → `CONTAINMENT_UNVERIFIED`
- required + no broker → `BROKER_FAILURE`
- broker denial → adapter not called
- unknown purpose → adapter not called
- throwing broker → adapter not called
- launcher not ready → adapter not called
- allowed request → adapter called once
- runtime blocks the whole run on missing containment (adapter not called)
- runtime blocks the run when the broker denies
- contained child has no network without `--allow-net`
- e2e child reports no network of its own

## 6. Independent chain-head anchor

`baseline/freeze/r10-evidence-chain.head` records each file's chain head plus the
chain file's own SHA-256, so rewriting the chain alone no longer suffices. A test
asserts the head matches the chain for all three files.

Independence from the executing agent is **not yet achieved**: the head file sits
on the same host under the same account. `harden-anchor-acl.ps1` now protects it
alongside the verifier anchor, so independence arrives with the elevated run.

## 7. Preservation

| Artifact | Value |
|---|---|
| `r10-manifest.original.sha256` | `c9370e06…bfe84e` unchanged |
| `r10-manifest.corrected.sha256` | `95a3dc57…28f6ba` unchanged |
| `r10-successor-immutable.sha256` | 7934 entries, verify exit 0, 7934/7934 OK |
| Historical ledger | `813eb085…fad21` unchanged |
| Qualification ledger | `8e22c78b…77809` unchanged |
| Global `kilo.jsonc` | `881a17ac…68b7a9` unchanged |
| Project `kilo.jsonc` | `aefc1da3…ce2e2c` unchanged |
| Chain verify | `ok: true` |
| AppContainer keys | 0 |
| Processes | node=2, kilo=1 (same PIDs) |

## 8. Acceptance matrix

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Launcher wired into runtime dispatch | PASS | `containment-gate.js`, runtime insertion, 418/418 |
| 2 | AppContainer process identity | PASS (cmd) / BLOCKED (node) | run10 T2/T3 confirmed; node `EPERM lstat C:\` |
| 3 | Kilo-generated requests via broker | PARTIAL | 6 purposes proven; not observed from live Kilo |
| 4 | `--allow-net` reconciled | PASS | child denied without flag; `auth: null` |
| 5 | Fail-closed on omission/failure/denial | PASS | 14 tests, adapter never called |
| 6 | Independent chain-head anchor | PARTIAL | head recorded + tested; independence needs ACL |
| 7 | 403 baseline preserved | PASS | 418/418, 403 intact |
| 8 | Configurations and artifacts preserved | PASS | all hashes unchanged |

## 9. Operator actions

1. Run `scripts/iso/harden-anchor-acl.ps1` elevated; then run the negative block
   as `josho` — write, delete file, delete directory must all fail.
2. Confirm Kilo free-tier payment status for
   `kilo/nvidia/nemotron-3.5-super-vl:free`.
3. Decide on contained node execution: either authorize a container-SID read
   grant on `C:\` root, or accept cmd-only containment.
4. Authorize one bounded live dispatch to observe Kilo's real auxiliary requests.

Holds unchanged: live inference, A/B/C preflights, 27-trial benchmark, production
release, firewall/WFP, protected configs, accounts/permissions, OpenCode/Ollama
restoration, Graphify.
