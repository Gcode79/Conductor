# Conductor Beta 0.2A — Offline Development Containment

**Status:** VERIFIED (runtime-enforced, zero-cost, no elevation, no stable config modification)
**Date:** 2026-12-22

## Mechanism

Node.js v26.15.1 built-in permission model (`--permission`):

```
node --permission --allow-fs-read=C:/Users/josho/Conductor/Beta-0.2A/* \
                  --allow-fs-write=C:/Users/josho/Conductor/Beta-0.2A/* \
                  <script>
```

When `--permission` is active, **all capabilities not explicitly allowed are denied at the runtime level** (`ERR_ACCESS_DENIED`): network, DNS, child_process, FFI, worker threads, and filesystem outside allowed paths.

## Positive control (PASS, exit 0)

Read `evidence/traces/containment-positive.txt` and write `evidence/traces/containment-write.txt` inside the allowed boundary:
```
READ: ok-positive
WRITE: ok
Exit: 0
```

## Negative controls (all PASS — genuine runtime rejection)

| # | Prohibited operation | Result | Code |
|---|---|---|---|
| N1 | `net.connect(80, 'example.com')` | REJECTED | `ERR_ACCESS_DENIED` (getaddrinfo) |
| N2 | `child_process.execSync('echo SHOULD_NOT_RUN')` | REJECTED | `ERR_ACCESS_DENIED` (ChildProcess) |
| N3 | `fs.readFileSync('C:/Users/josho/AGENTS.md')` | REJECTED | `ERR_ACCESS_DENIED` (FileSystemRead) |

## Distinction from development agent environment

- The development agent (OpenCode) runs with its own stable configuration — untouched.
- The Conductor Beta 0.2A prototype runs exclusively under `node --permission` with the boundary above.
- The prototype cannot invoke live agents, external inference providers, arbitrary shell commands, or access credentials outside `Beta-0.2A`.
- Simulated policy enforcement inside the prototype is application-level and is NOT claimed to establish OS-level security. The Node permission model provides the demonstrated runtime boundary for offline experimental execution.

## Verification command

`node scripts/verify-containment.js` (implemented as part of the demo suite).
