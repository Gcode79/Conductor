# Accountability Protocol — KiloCode ECC Integration

Persistent, evidence-based accountability protocol integrated with the existing ECC installation.

## 1. Evidence Classification (Mandatory)

Every material completion claim MUST carry one of these classifications:

| Classification | Definition | Required Traceability |
|---|---|---|
| **VERIFIED** | Read the exact observable output; command/file/artifact confirms the claim | Command, file path with lines, test output, or artifact |
| **EXECUTED_UNVERIFIED** | Command ran but output was not read or confirmed | Command only |
| **INFERRED** | Derived from other evidence, not directly observed | Source evidence + reasoning chain |
| **NOT_CHECKED** | Not yet investigated | — |
| **FAILED** | Command ran and produced a failure, or assertion disproven | Error output, exit code, or contradiction |
| **BLOCKED** | Investigation prevented by permission, missing file, or tool error | Blocker description |

## 2. Evidence Traceability (Mandatory)

Every material completion claim MUST reference at least one of:
- Exact command executed (with args)
- Observable result (stdout/stderr/exit code)
- File path with line numbers
- Test output (pass/fail counts, coverage %)
- Independently verifiable artifact (backup file, config, log)

**Rule**: A claim without traceability is treated as INFERRED and must be flagged.

## 3. Pre-Change Baseline & Configuration Preservation (Mandatory)

Before ANY configuration change (kilo.jsonc, settings.json, permissions, MCP, provider):

1. **Capture baseline**: Run `capture-baseline.ps1` to create a timestamped backup of all files to be changed
2. **Record in ledger**: Add entry with Classification: EXECUTED_UNVERIFIED (pre-change state captured)
3. **Apply change**: Make the minimal additive change
4. **Verify change**: Read back the modified file; run JSON validation if applicable
5. **Update ledger**: Change classification to VERIFIED with post-change traceability
6. **Rollback ready**: Keep backup until change is VERIFIED end-to-end

**Authorized changes only**: Do not modify protected configurations, weaken safeguards, or dispatch paid inference without authorization.

## 4. Independent Verification (MANDATORY for material changes)

For any material code or configuration change, delegate to ECC specialist agents:

| Change type | Delegate to |
|---|---|
| Code changes | `ecc:code-reviewer` |
| Security-sensitive | `ecc:security-reviewer` |
| Build/type/test | `ecc:verification-loop` |
| Architecture | `ecc:architect` |
| Performance | `ecc:performance-optimizer` |

**Demonstrate actual delegation**: Invoke the agent, capture its output, record in ledger with Classification based on its findings.

## 5. Completion Gate (MANDATORY)

Never declare a task successful until ALL acceptance criteria are:

- [ ] Each acceptance criterion has a Classification entry in the evidence ledger
- [ ] Each criterion is VERIFIED (not INFERRED, EXECUTED_UNVERIFIED, or NOT_CHECKED)
- [ ] Independent verification completed for material changes
- [ ] Pre-change backups retained until verification complete
- [ ] No open BLOCKED items without documented escalation

**False completion claims**: If any criterion is NOT_CHECKED or INFERRED, the task is NOT complete — report as PARTIAL or BLOCKED.

## 6. Bounded Investigation (MANDATORY)

- Do not repeatedly execute unsuccessful approaches without new evidence
- After 3 unsuccessful attempts on the same problem, escalate with documented findings
- Each retry must propose a different variable or approach based on prior evidence
- Record each attempt in the evidence ledger with its result

## 7. Persistent Enforcement (ADVISORY + MECHANICAL)

### Advisory (documented in this protocol)
- All 8 requirements from the accountability mandate apply to every session

### Mechanical (hook-enforced, requires settings.json configuration)

**delivery-gate** (Stop hook — blocks completion without quality checks):
- Checks disk space (< 15GB blocks, < 50GB warns)
- Checks learning library freshness (>=3 stale blocks for complex tasks)
- Detects rationalization patterns (warns only)

**gateguard** (PreToolUse gate — forces investigation before edits):
- First Edit/Write/Bash per file is denied until facts presented
- Destructive Bash always gated (rm -rf, git push --force, etc.)

**Installation** (requires editing `C:\Users\josho\.claude\settings.json`):
```json
{
  "theme": "auto",
  "hooks": {
    "Stop": [{
      "hooks": [{
        "type": "command",
        "command": "python3 C:\\Users\\josho\\ECC\\scripts\\hooks\\delivery-gate.py",
        "timeout": 5000
      }]
    }],
    "PreToolUse": [{
      "hooks": [{
        "type": "command",
        "command": "node C:\\Users\\josho\\ECC\\scripts\\hooks\\gateguard-fact-force.js",
        "timeout": 10000
      }]
    }]
  }
}
```

**Status**: NOT YET INSTALLED. `C:\Users\josho\.claude\settings.json` contains only `{"theme": "auto"}`. Hooks are advisory until installed and tested.

## 8. Accountability Testing (MANDATORY before claiming enforcement)

### Positive test: Control detects proper completion
- Make a change, capture baseline, verify end-to-end
- Expected: delivery-gate allows completion; ledger shows all VERIFIED

### Negative test: Control detects false completion claim
- Declare a task complete with a NOT_CHECKED criterion
- Expected: completion gate blocks; ledger flags the gap

### Negative test: Control detects missing/truncated tool output
- Run a command with truncated output; attempt to claim VERIFIED
- Expected: classification downgraded to EXECUTED_UNVERIFIED

### Negative test: Control detects unauthorized config change
- Attempt to modify kilo.jsonc without baseline capture
- Expected: protocol violation flagged; rollback available via backup

## 9. Enforcement Status

**NOT ENFORCED** until positive and negative tests demonstrate detection of:
- False completion claims
- Missing or truncated tool results
- Unauthorized configuration changes
- Unsupported UI verification claims
- Repeated unsuccessful execution
- Unverified financial exposure

## Files

| File | Purpose |
|---|---|
| `evidence-ledger.md` | Running ledger of material claims with classifications |
| `capture-baseline.ps1` | Pre-change baseline capture script |
| `ACCOUNTABILITY_PROTOCOL.md` | This document |
