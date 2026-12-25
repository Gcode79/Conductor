# Conductor Beta 0.2A — Contract Reconciliation

Traceable reconciliation of every declared contract against its enforcement, verification evidence and remaining limitations. Executable checks are registry-derived where practical (`test/contracts-f-g.test.js`, `test/contracts-h.test.js`, `test/acceptance-corrections.test.js`).

Legend: **ENFORCED** = rejected at runtime if violated · **INFORMATIONAL** = declared but not enforced · **TESTED** = covered by an executable check.

## 1. Capability descriptors (6)

| Descriptor | Required roles | Permitted ops | Evidence contract | Enforcement | Verification | Limitation |
|---|---|---|---|---|---|---|
| design-direction | Scout, Architect, Reviewer | discover, plan, review | direction_rationale, rendered_inspection | ENFORCED (dispatch + evidence gate) | TESTED (registry loop) | rendered inspection is simulated |
| research-discovery | Scout, Reviewer | discover, review | source_cited | ENFORCED | TESTED | simulated citations |
| security-review | Security, Verifier, Reviewer | evaluate_policy, verify, review | finding_with_location, negative_control_attempted | ENFORCED | TESTED | simulated findings |
| dependency-audit | Scout, Security, Reviewer | discover, evaluate_policy, review | license_identified, attribution_recorded | ENFORCED | TESTED | simulated metadata |
| implementation | Builder, Verifier | implement_synthetic, verify, review | artifact_produced, test_executed | ENFORCED | TESTED | mock only |
| verification | Verifier, Reviewer | verify, negative_control, review | verification_methodology, negative_control_attempted | ENFORCED | TESTED | mock only |

Required-role participation is derived from each descriptor and asserted for every descriptor (`Finding G`).

## 2. Role resource limits (7 roles)

| Role | Declared limits | Enforced | Verification |
|---|---|---|---|
| Conductor | maxSteps 20, maxCalls 40, maxCorrections 3 | maxCalls ENFORCED; maxCorrections used to clamp caller budgets; maxSteps INFORMATIONAL | F-series tests |
| Scout | maxCalls 10, maxDiscoveryItems 50 | maxCalls ENFORCED; maxDiscoveryItems INFORMATIONAL | F-series |
| Architect | maxSteps 20 | maxCalls default ENFORCED if exceeded (no maxCalls declared → no cap) | F-series |
| Builder | maxCalls 10 | ENFORCED | F-series |
| Verifier | maxCalls 10 | ENFORCED | F-series |
| Reviewer | maxCalls 5 | ENFORCED (exact boundary, over boundary, resumed) | F1–F3 |
| Security | maxCalls 20 | ENFORCED | F-series |

Cumulative accounting spans retries, corrections and resumed execution (prior `step_started` events are replayed from the ledger).

## 3. Budget parameters (caller-supplied)

| Parameter | Supported | Validation | Clamp |
|---|---|---|---|
| maxAttempts | yes | non-negative integer | ≤ 3 |
| maxCorrections | yes | non-negative integer | ≤ Conductor.maxCorrections (3) |
| calls | yes | non-negative integer | enforced before dispatch, **cumulative** across resume |
| steps | yes | non-negative integer | enforced before dispatch, **cumulative** across resume |
| deadlineMs | yes | positive integer | absolute lifecycle bound, **cumulative**; fails closed if prior consumption is unrecorded |

Cumulative accounting: prior `step_started` (calls), `step_succeeded` (steps) and recorded `consumptionMs` (deadline) are replayed from the ledger, so resumed execution cannot reset an exhausted budget. Reproduced independently (R1) before correction; regression sensitivity demonstrated by controlled defect injection (`evidence/traces/INJECTED-defect-red.txt` vs `RESTORED-green.txt`).
| any other key | **rejected explicitly** | `unsupported budget parameter` | — |

## 4. Run and step events (KNOWN_EVENTS, 12)

| Event | Legal source state | Enforcement |
|---|---|---|
| run_created | none (once) | ENFORCED, TESTED |
| run_finished | run created, valid outcome, no running step, once | ENFORCED, TESTED (H1–H6) |
| step_authorized | run created, run not finished | ENFORCED |
| step_started | absent / pending / interrupted | ENFORCED, TESTED (B1, B3, B4) |
| step_requeued | running only | ENFORCED, TESTED (B1, B3b) |
| step_succeeded / step_rejected / step_blocked / step_failed / step_interrupted / step_budget_exceeded | running only | ENFORCED, TESTED (B1) |
| completed_marker | run created, not finished, step succeeded | ENFORCED, TESTED (B7, H6) |
| unknown event type | never | REJECTED (B5) |

Replay applies the same matrix to the recorded history (H7); a hash-valid but sequence-invalid ledger is refused.

## 5. Terminal outcomes

| Kind | Enumeration | Enforcement |
|---|---|---|
| Step terminal | succeeded, rejected, blocked, failed, budget_exceeded | no reversal possible (B1) |
| Recoverable step state | interrupted | startable again (B3) |
| Run outcome | accepted, rejected, blocked, failed | closed set; `banana` refused (H1, H4) |

## 6. Evidence acceptance requirements

| Rule | Enforcement | Test |
|---|---|---|
| Artifact content hash matches content | REJECT | evidence tests |
| Artifact bound to the candidate under test | REJECT | ORC-003 |
| Artifact claimKey matches the claim | REJECT | evidence tests |
| Artifact claimType matches the claim | REJECT | NEW-5 test |
| Producer identity actually executed in this run | REJECT (mandatory) | ORC-011 |
| Exit code alone never satisfies a claim | REJECT | ORC-002 |
| Contradictory artifacts for one claim key | REJECT | ORC-007 |
| Required claim types covered ≥ minEvidence | REJECT | ORC-008 |
| Contract applies when a capability was selected | ENFORCED for the **first** selected capability | Finding G fix |

**Tracked limitation (final review NEW-1, 2026-12-22):** when an intent matches multiple capabilities, only the first (highest-scoring) capability's evidence contract and permitted operations are enforced; the others' required roles are not planned. Must be resolved before any live adapter. Also tracked: classification-required roles are not planned (NEW-2), and `maxSteps`/`maxDiscoveryItems`/Architect `maxCalls`-absence remain INFORMATIONAL declared metadata (NEW-3).

**Tracked limitation (delta review, 2026-12-22):** cross-session duration accounting uses the latest terminal value per step; a step interrupted in one session and completed in another loses the earlier segment on a third resume (deadline over-credited by that segment). Fail-closed for all other recorded cases (dangling start, invalid value). To be closed before live adapters.

Limitation: structural validation only — the engine does not understand arbitrary evidence semantics.

## 7. Mandatory packaging artifacts

Enumerated in `scripts/package-evidence.ps1` §1. Packaging fails if any is missing, and additionally requires: recomputed fingerprint matching `candidate-fingerprint.txt`, a green trace without failure markers, `test-summary.json` agreeing with the trace (exit 0, zero failures, equal test totals, matching fingerprint and trace hash), and an archive reopened and hash-verified with `BINDING.json` binding trace and manifest to the candidate.

## 8. Remaining limitations

- No live adapter integration; application-level policy is not OS security.
- Power-loss durability not demonstrated (fsync unavailable under the permission model).
- Unkeyed hash chain: detects edits/truncation, not a deliberate adversary with write access; single-writer ledger.
- Simulated benchmarks only; no real-agent or commercial claim.
