# Accountability Protocol — Version-Specific Implementation Proposal

**Kilo Runtime:** 7.11.2 (native plugin system, not Claude Code hooks)  
**Conductor:** Beta-0.2A (independent orchestration with evidence.js, ledger.js, policy.js)  
**Status:** Documentation + implementation (scripts created), NOT yet enforcement  
**Constraints honored:** No .claude/settings.json changes, no production Kilo config changes, no paid inference, no additional software

---

## 1. Documented Findings (Read-Only Inventory)

### Kilo 7.11.2 Native Capabilities

| Capability | Command | Status | Finding |
|---|---|---|---|
| Native plugins | `kilo plugin <module>` | Available | Installs npm module + updates `"plugin": []` in kilo.jsonc |
| Plugin inventory | `kilo plugin` | Help only | No `list` subcommand; `kilo debug info` shows `plugins: none` |
| Config validation | `kilo config check` | Working | Validates kilo.jsonc; skips invalid models, keeps rest |
| Built-in plugins | `kilo debug v2` | Working | Effect/WithFiber/OnSuccess execution model; no interception-point documentation |
| Plugin-free mode | `--pure` flag | Working | Runs without external plugins |
| Global paths | `kilo debug paths` | Working | config: `C:\Users\josho\.config\kilo`, state: `C:\Users\josho\.local\state\kilo` |
| Hooks (Claude Code) | `.claude/settings.json` | Not applicable | Kilo does NOT read Claude Code hooks; `"theme": "auto"` only |

**Key conclusion:** Kilo 7.11.2 does **not** support Claude Code PreToolUse/PostToolUse/Stop hooks. Accountability enforcement must use Kilo native plugins OR independent Conductor enforcement.

### Conductor Beta-0.2A Independent Infrastructure

| Component | Path | Purpose |
|---|---|---|
| Evidence validation | `src/core/evidence.js` | Claim-to-evidence validation, candidate binding, independent acceptance |
| Hash-chained ledger | `src/core/ledger.js` | Persistent task ledger with atomic writes |
| Policy engine | `src/core/policy.js` | Deny-by-default policy engine (role authority, scope, prohibited ops) |
| Restrictions | `restrictions/` | Empty directory (no active restrictions) |
| Rollbacks | `rollbacks/` | Rollback procedures and demos |
| Scripts | `scripts/` | Deterministic test/scripts |
| Tests | `test/` | 172 tests across 16 files |

**Key conclusion:** Conductor is a separate, independent system with native accountability infrastructure. It should own independent verification and enforcement; Kilo owns local tool execution only.

---

## 2. Threat Assessment

| Threat | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **False completion claim** | High | High | Completion gate script checks ledger for NOT_CHECKED/INFERRED items; exits non-zero |
| **Missing/truncated tool output** | High | Medium | Evidence classification requires EXECUTED_UNVERIFIED for unread output; never VERIFIED |
| **Unauthorized config change** | Medium | High | SHA-256 baseline + rollback test detects tampering; `kilo config check` validates |
| **Unsupported UI verification claim** | High | Medium | Webview/UI interactions classified NOT_CHECKED until independently verified |
| **Repeated unsuccessful execution** | Medium | Medium | Bounded investigation: escalate after 3 failed attempts with documented findings |
| **Unverified financial exposure** | Low | Critical | `--pure` flag + no paid inference; Conductor policy engine deny-by-default |
| **Agent modifies its own evidence** | Medium | High | SHA-256 manifest + separate storage location; hash-chained ledger (Conductor) |

---

## 3. Version-Specific Implementation Proposal

### 3.1 Controls Inside Kilo (Native Plugin Path)

Kilo 7.11.2 supports native plugins via `kilo plugin <module>`. The `"plugin": []` array in kilo.jsonc is currently empty. An accountability plugin could:

- Be installed via `kilo plugin <npm-module>`
- Hook into Kilo's plugin execution model (Effect/WithFiber/OnSuccess from `kilo debug v2`)
- Intercept tool calls, config changes, session completion

**Limitation:** The Kilo CLI does not document plugin interception points (PreToolUse, PostToolUse, Stop). `kilo plugin <module>` only installs; there is no `list` or `inspect` subcommand. Plugin API surface is unknown without npm module documentation.

**Recommendation:** Do NOT attempt to install a Kilo accountability plugin without first determining the plugin API surface. This requires either:
- Reading the kilo.exe plugin loader source (not available)
- Installing a plugin and observing behavior (would modify `"plugin": []` — prohibited without authorization)

### 3.2 Controls Inside Conductor (Independent Enforcement)

Conductor Beta-0.2A has native accountability infrastructure:

| Control | Conductor Mechanism | Kilo Equivalent |
|---|---|---|
| Evidence validation | `src/core/evidence.js` | None (ad-hoc ledger only) |
| Hash-chained ledger | `src/core/ledger.js` | None (markdown ledger only) |
| Deny-by-default policy | `src/core/policy.js` | kilo.jsonc `permission` section (partial) |
| Atomic writes | `src/core/ledger.js` | None |
| Role authority | `src/core/roles.js` | None |

**Recommendation:** Conductor owns independent verification and enforcement. Kilo owns local tool execution. The accountability protocol scripts (SHA-256 verify, completion gate) live in Kilo's config directory but are executed independently, not as Kilo hooks.

### 3.3 Files Created (Implementation, Not Enforcement)

| File | Type | Purpose | Status |
|---|---|---|---|
| `accountability/ACCOUNTABILITY_PROTOCOL.md` | Documentation | 8 requirements, hook config, test definitions | Created |
| `accountability/evidence-ledger.md` | Documentation + data | Running ledger with classifications | Created |
| `accountability/capture-baseline.ps1` | Implementation | Pre-change baseline capture | Created |
| `accountability/verify-integrity.ps1` | Implementation | SHA-256 integrity + rollback test | Created + tested |
| `accountability/completion-gate.ps1` | Implementation | Mechanical rejection of false claims | Created + tested |
| `accountability/baselines/` | Data | Timestamped backups + SHA-256 manifests | Created |

### 3.4 Activation Status: NOT ACTIVE

| Control | Activation Method | Status |
|---|---|---|
| SHA-256 integrity | Manual: `verify-integrity.ps1` | Implemented, not automated |
| Completion gate | Manual: `completion-gate.ps1` | Implemented, not automated |
| Baseline capture | Manual: `capture-baseline.ps1` | Implemented, not automated |
| Kilo native plugin | `kilo plugin <module>` | Not attempted (API unknown) |
| Conductor enforcement | Conductor runtime | Available, not integrated |

**Enforcement is NOT active.** Scripts exist but are not wired into Kilo's execution loop or Conductor's policy engine.

---

## 4. Rollback Procedure

### 4.1 Configuration Rollback (kilo.jsonc)

```powershell
# Restore from SHA-256-verified backup
Copy-Item "C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\20261223-090353-kilo.jsonc.bak" `
  "C:\Users\josho\.config\kilo\kilo.jsonc" -Force

# Verify integrity
powershell -ExecutionPolicy Bypass -File `
  "C:\Users\josho\Conductor\Beta-0.2A\scripts\accountability\verify-integrity.ps1" `
  -Mode verify `
  -ManifestPath "C:\Users\josho\Conductor\Beta-0.2A\baseline\accountability\kilo.jsonc.sha256-manifest.json"
```

### 4.2 Evidence Rollback

Evidence files are append-only (ledger entries are never modified, only added). To rollback evidence:
1. Identify the timestamp of the last valid entry
2. Truncate the ledger at that timestamp
3. Re-create SHA-256 manifest

### 4.3 Verification After Rollback

- [ ] `kilo config check` passes without new errors
- [ ] SHA-256 manifest verification passes
- [ ] Completion gate shows expected state (blocked or allowed based on actual criteria)

---

## 5. Positive/Negative Test Matrix

| Test | Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| **T1: Positive integrity** | Verify unchanged kilo.jsonc against SHA-256 baseline | PASS (exit 0) | PASS | VERIFIED |
| **T2: Negative integrity** | Tamper kilo.jsonc, then verify | FAIL (exit 1, tamper detected) | PASS (tested via rollback-test) | VERIFIED |
| **T3: Positive rollback** | Tamper file, restore from backup, verify | PASS (hash matches original) | PASS | VERIFIED |
| **T4: Negative completion** | Run gate with NOT_CHECKED items in ledger | BLOCK (exit 1) | BLOCK (exit 1, 3 items) | VERIFIED |
| **T5: Positive completion** | Run gate with all VERIFIED items | ALLOW (exit 0) | Not yet tested (would require falsifying ledger) | NOT_CHECKED |
| **T6: Missing output** | Claim VERIFIED without reading command output | Classification must be EXECUTED_UNVERIFIED | Protocol enforced manually | ADVISORY |
| **T7: Unauthorized config change** | Modify kilo.jsonc without baseline | SHA-256 mismatch detected | Detectable via verify-integrity.ps1 | ADVISORY |
| **T8: Repeated failure** | 3 unsuccessful attempts on same problem | Escalate with documented findings | Protocol defined, not yet triggered | ADVISORY |
| **T9: Financial exposure** | Dispatch paid inference without authorization | Blocked by policy | `--pure` + no paid inference used | ADVISORY |

---

## 6. Enforcement Status

**NOT ENFORCED.** The following must be demonstrated before claiming enforcement:

1. **Positive test T5:** Create a ledger where all acceptance criteria are VERIFIED, run completion-gate, confirm exit code 0
2. **Negative test T6:** Attempt to claim VERIFIED for unread output, confirm classification is downgraded to EXECUTED_UNVERIFIED
3. **Negative test T7:** Modify kilo.jsonc without baseline capture, confirm SHA-256 mismatch is detected
4. **Kilo plugin integration:** Determine plugin API surface and install an accountability plugin (requires authorization — currently blocked by "do not modify production Kilo configurations" constraint)
5. **Conductor integration:** Wire completion gate into Conductor's policy engine (requires Conductor activation — separate system)

---

## 7. Distinction Summary

| Category | What It Means | Current Status |
|---|---|---|
| **Documentation** | ACCOUNTABILITY_PROTOCOL.md, evidence-ledger.md | Complete |
| **Implementation** | verify-integrity.ps1, completion-gate.ps1, capture-baseline.ps1 | Complete + tested |
| **Activation** | Wiring scripts into Kilo execution loop or Conductor policy | Not done (requires authorization) |
| **Verification** | Running tests T1-T8 against the implementation | T1-T4 verified, T5-T8 pending |
| **Enforcement** | Mechanical blocking of non-compliant actions | Not active — scripts are manual, not hooked |

**Bottom line:** The accountability protocol is documented and implemented as standalone scripts. It is NOT mechanically enforced. Kilo 7.11.2 does not support Claude Code hooks; native plugin integration is possible but requires determining the plugin API surface and authorization to modify `"plugin": []` in kilo.jsonc. Conductor has independent enforcement infrastructure but is a separate system.

