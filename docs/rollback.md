# Conductor Beta 0.2A — Rollback Procedure

**Scope:** This workspace only (`C:\Users\josho\Conductor\Beta-0.2A\`).
Rollback never touches stable OpenCode, ECC, OmniRoute or commercial repositories, and does not
run the ECC installation rollback script.

## What a rollback must restore

The Beta 0.2A workspace is self-contained: code, tests, fixtures, evidence. Nothing outside it
was modified by Beta 0.2A development (verified by the stable-environment integrity checks and
the documented single configuration change made earlier: the OmniRoute MCP enable, backed up at
`opencode.json.bak-mcpon-20261222-005947`).

## Procedure A — workspace rollback (default)

1. Preserve evidence:
   `Copy-Item C:\Users\josho\Conductor\Beta-0.2A\evidence C:\Users\josho\Conductor\Beta-0.2A-evidence-<timestamp> -Recurse`
2. Verify the evidence ZIP manifest against included files (see `scripts`/docs in this repo).
3. Remove or rename the workspace:
   `Rename-Item C:\Users\josho\Conductor\Beta-0.2A Beta-0.2A-rolledback-<timestamp>`
   (rename, not delete — recovery stays possible).
4. No stable configuration change is required; nothing else is affected.

## Procedure B — configuration rollback (only if the OmniRoute MCP enable must be reverted)

1. `Copy-Item C:\Users\josho\.config\opencode\opencode.json.bak-mcpon-20261222-005947 C:\Users\josho\.config\opencode\opencode.json -Force`
2. Verify: SHA-256 of the restored file equals
   `5F8471429295CEB1C20550B5F7AC7C43990326712D8EBDFD2165FED2083EC7E4`
3. Reload OpenCode configuration.

This is an owner decision; it was not executed during Beta 0.2A.

## Procedure C — evidence rollback verification (demonstrated pattern)

Corrupt a working copy → restore from the pristine baseline → verify hash equality:

```
$base = '...\baseline\native-opencode\opencode.json'
$work = '...\evidence\rollback-test.json'
Copy-Item $base $work
Add-Content $work 'CORRUPT'
(Get-FileHash $work).Hash -ne (Get-FileHash $base).Hash   # True (corrupted)
Copy-Item $base $work -Force
(Get-FileHash $work).Hash -eq (Get-FileHash $base).Hash   # True (restored)
```

The same hash-verified restore pattern was executed and recorded in Beta 0.1
(`evidence\rollback\`), and the Beta-0.2A ledgers are append-only files that can be snapshotted
before any experimental run (`evidence/benchmark-ledgers/` is regenerated on every benchmark run).
