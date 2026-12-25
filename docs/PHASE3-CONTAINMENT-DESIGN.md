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
