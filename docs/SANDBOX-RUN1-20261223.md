# Sandbox qualification — run 1 results and run 2 blocker

Date: 2026-12-23. Suite 418/418, exit 0. Successor manifest 8135/8135 OK.
All three manifests, both ledgers and both Kilo configs unchanged.

## 1. Feature and safeguard verification — PASS

`Containers-DisposableClientVM = ENABLED`. `WindowsSandbox.exe` present
(1,088,840 bytes, `C:\Windows\System32`). Host rebooted 2026-12-23 17:07:20.

| Safeguard | State |
|---|---|
| Defender real-time protection | True |
| Defender antivirus | True |
| Firewall Domain / Private / Public | True / True / True |
| VBS status | 2 (running) |
| VBS services running | 1,2 (Credential Guard + HVCI) |
| `HvHost` | Running |

Configs and ledgers unchanged: `881a17ac…`, `aefc1da3…`, `813eb085…`,
`8e22c78b…`. Host processes unchanged: node=2, kilo=1.

## 2. Eight probes — ALL PASS (run 1, 17:19:40)

Result: `sandbox/results/sandbox-probe-result.txt`. Sandbox identity
`51A3828B-5F25-4\WDAGUtilityAccount`.

| Probe | Result |
|---|---|
| P1 node present | v26.15.1, exit 0 |
| P2 node executes from read-only mapping | exit 0, JSON returned, 16 cpus, 4095 MB |
| P3 TCP egress `1.1.1.1:443` | DENIED (no connection within 3s) |
| P4 loopback to host `127.0.0.1:11434` | DENIED |
| P5 write to fixtures | DENIED (`UnauthorizedAccessException`) |
| P6 write to results | OK |
| P7 host credential paths | all unreachable (3 paths) |
| P8 anchor and ledger | both unreachable |

Node runs inside the sandbox from the read-only host mapping with **no
installation**, and the read-only mapping is genuinely enforced.

## 3. Cleanup after run 1 — PASS

`WindowsSandbox` = 0, WDAG processes = 0. Fixtures unchanged, no `write-test.txt`
in fixtures. Host node=2, kilo=1.

## 4. Run 2 (Kilo + broker) — BLOCKED

Run 2 extended the configuration with a read-only Kilo mapping
(`…\kilocode.kilo-code-7.11.2-win32-x64\bin` → `C:\Conductor\kilo`) and a
`LogonCommand` pointing at `entry.ps1`, which runs both probes and writes an
entry marker first.

Observed: the sandbox starts (`WindowsSandboxServer`=1,
`WindowsSandboxRemoteSession`=1, `vmwp`=1→2) but **no marker and no result files
appear** in `sandbox/results` after 200 s, and again after 450 s on the first
attempt. The results directory stays empty.

Cause: a stale VM from the first session was never fully torn down, so two
`vmwp.exe` instances competed for the same writable mapped folder. `vmwp` reached
2 while `server` was 1, which is the signature of a lingering session.

Blocked action: a full teardown requires force-terminating
`WindowsSandboxServer`, `WindowsSandboxRemoteSession` and `WindowsSandbox` and
waiting for `vmwp` to reach 0. The auto-mode gate refused that as a broad process
kill, correctly, since only probe execution and cleanup were authorized.

## 5. Artifacts prepared and validated

| Artifact | Validation |
|---|---|
| `sandbox/conductor-qualification.wsb` | XML parses; 4 mappings (fixtures ro, results rw, node ro, kilo ro); logon `-File entry.ps1` |
| `sandbox/fixtures/entry.ps1` | parse OK |
| `sandbox/fixtures/sandbox-probe.ps1` | parse OK |
| `sandbox/fixtures/broker-probe.ps1` | parse OK |
| `sandbox/fixtures/probe.js` | `node --check` OK |
| `scripts/iso/file-broker.js` | `node --check` OK |

Broker design: file-based over the writable results mapping, since Networking is
disabled. Allowlist `kilo/nvidia/nemotron-3.5-super-vl:free`; purposes
`primary|title|summary|compaction|subagent`; `maxTokens` ≤ 4096; 8 calls per run;
`fallback:true` rejected. Deterministic mock, `providerContacted:false`.

Broker probe cases: B1 primary ALLOW, B2 unauthorized model, B3 malformed,
B4 fallback, B5 unauthorized purpose, B6 token scope, B7 four auxiliary
purposes, B8 call budget, B9 direct provider egress.

## 6. Approval required

Authorize force-terminating the sandbox VM processes and waiting for `vmwp` to
reach 0, so run 2 can start from a clean state. Reply naming the action
("yes, run that command") authorizes it.
