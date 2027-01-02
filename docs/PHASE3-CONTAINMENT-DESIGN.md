# Phase 3 item 7 — Network containment design (design only, nothing applied)

**Status:** DESIGN ONLY. No Windows Firewall rule, no WFP filter, no netsh
invocation, no system network change has been made. This document records what
the existing runtime-level containment already achieves and what a narrowly
scoped OS-level layer would add, so the decision can be authorized separately.

Date: 2026-12-23

## 1. What is already enforced (verified this session)

Node.js v26.15.1 permission model denies every capability not explicitly
allowed. Measured, not assumed:

| Probe | Command | Result |
|---|---|---|
| Network egress / listen | `node --permission --allow-fs-read=... netprobe.js` (binds 127.0.0.1) | `Error: Access to this API has been restricted. Use --allow-net to manage permissions.` |
| Child process | `node --permission --allow-fs-read=... --test test/powershell-accountability.integration.test.js` | `ERR_ACCESS_DENIED`, `permission: 'ChildProcess'` |

The full suite runs under a command that carries **no `--allow-net`**
(`package.json` test script), so the 334-test run has no network capability at
all. This is the primary containment control and it is already active.

## 2. Residual gap the runtime model does not close

`--permission` constrains the **Node process and its descendants that inherit
the flag**. It does not constrain:

- a child process spawned with `--allow-child-process` that does not itself
  re-apply `--permission` (PowerShell, `kilo.exe`);
- any process started outside the Conductor test harness;
- OS-level traffic from unrelated applications on the host.

## 3. Proposed narrow layer (NOT applied)

Scope, if authorized, would be limited to a per-process egress block for the
Conductor test harness only — not a host-wide rule:

1. Prefer a **loopback-only allowlist** over a default-deny host rule: permit
   `127.0.0.1` and `::1`, deny all other egress for the specific executable
   path used by the harness.
2. Bind the rule to the process image path, not to a port range, so it cannot
   affect VS Code, Kilo, or the user's other tooling.
3. Provide a documented one-command rollback that removes exactly the created
   rule by name.
4. Require an explicit authorization record before creation, and a
   post-change verification that the rule exists and that loopback still works.

## 4. Why it is not applied now

The standing constraint for this phase forbids firewall/WFP modification until
authorized. The runtime-level control already denies network to the test
process, so the OS layer is defence in depth, not a prerequisite for the
current qualification result.

## 5. Authorization required

To proceed: explicit approval naming the executable path to be constrained and
confirming that a named, reversible firewall rule may be created. Until then
this remains design only.

## 6. CI coverage and the host-only list — C-090 addendum (2026-12-31)

Which containment negative controls hosted CI exercises, and which it must
never claim. Hosted regression runs the portable contained suite
(`node scripts/run-contained.js test`, Node `--permission` in-process) on
ubuntu-latest and windows-latest; coverage is enforced by
`test/containment-ci-coverage.test.js`.

**Exercised in hosted CI (contained suite, both OS jobs unless noted):**

| Control | Exercised by |
|---|---|
| Broker/launcher resolution; denial before dispatch; runtime blocks run without required containment | `test/containment-gate.test.js` |
| Contained child has no network (real child under `--permission`, listen denied) | `test/containment-gate.test.js` e2e cases |
| Broker traversal for every purpose; credential-shaped env vars stripped; fail-closed spawn | `test/appcontainer-launcher.test.js` (injected spawn — logic only) |
| `.wsb` generation validated structurally before any launch | `test/qualification-wsb-mapping.test.js` (generation only) |
| Containment plan matrix, `--diagnose` contract, binary discovery, env allowlist | `test/windows-compat.test.js` (platform logic injected/synthetic) |
| PowerShell completion-gate negative controls | `test/phase3-governance.test.js` (win32 cases), `test/adversarial-recovery.test.js` (win32 case) — **windows job only**; the ubuntu job skips them by design |

**Host-only — never claimed by hosted CI.** These require the operator's
Windows PC (Windows Sandbox feature, AppContainer tokens, operator Kilo
config, frozen operator ledger). The only automation that can exercise them
is the self-hosted `regression-selfhosted.yml` dispatch on the operator PC
(`conductor-win`); a green hosted run says nothing about these surfaces:

| Surface | Why hosted CI cannot run it |
|---|---|
| `test/adversarial-accountability.test.js` | Prereqs: win32 + operator `kilo.jsonc` + operator ledger (skips everywhere else, including windows-latest) |
| `test/powershell-accountability.integration.test.js` | Same operator-config/ledger prereqs |
| `test/phase3-governance.test.js` `SKIP_PS_DEFAULTS` cases | Require the frozen operator ledger at its default path |
| Real Windows Sandbox launches: `scripts/iso/benchmark-sandbox-run.js`, `scripts/iso/qualification-wsb.js` | Sandbox feature exists only on the operator PC; CI validates generation, never launches |
| Real AppContainer process launches: `src/harness/appcontainer-launcher.js` production spawn path | AppContainer tokens are win32-host facilities; CI injects a fake spawn |
| `test/dialect-proxy.test.js` pacing case | Skipped under `--permission` containment; runs only in uncontained local runs |

Until a `conductor-win` dispatch is recorded, tier-C evidence comes from
contained local runs on the operator machine only, and must be described
that way — never as CI coverage.
