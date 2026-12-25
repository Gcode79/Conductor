# Phase 3 — Conductor Operational Qualification and Governance Integration

**Consolidated operational readiness report**
Date: 2026-12-23
Workspace: `C:\Users\josho\Conductor\Beta-0.2A\`
Scope: Phase 3 items 1–10. No production activation, no live inference, no
billing or credential change, no firewall/WFP change, no release.

---

## 1. Verdict summary

| # | Item | Status | Confidence | Evidence |
|---|---|---|---|---|
| 1 | Preserve 305-test baseline and incident evidence | PASS | High | 334/334 pass; 5/5 compromised hashes OK |
| 2 | Synthetic provenance / injected clock / trust override isolation | PASS | High | 12 tests; production denies all overrides |
| 3 | Independent verifier binding + protected evidence | PASS | High | 13 tests; self-verification rejected 2 ways |
| 4 | Accountability in runtime policy execution path | PASS | High | 6 tests; block persisted as `step_blocked` |
| 5 | Historical ledger preserved; separate qualification ledger | PASS | High | Hash `813eb085…fad21` unchanged; new scoped ledger |
| 6 | Kilo permission enforcement via deterministic canaries | PARTIAL | Medium | Schema acceptance proven; runtime enforcement UNVERIFIED |
| 7 | Narrow network containment design | PASS (design only) | High | Nothing applied; runtime denial measured |
| 8 | PowerShell under a more restrictive child-process boundary | PASS (investigated) | High | Boundary is binary; no narrower option exists |
| 9 | Reconcile three files lacking audited baselines | PASS | High | All three reconstructable byte-exactly |
| 10 | Zero-cost route evaluation, read-only | PASS | High | 0 of 11 eligible; no freshness manufactured |

Full suite: **334 tests, 334 pass, 0 fail, 0 skipped** (exit 0, 34.7 s).
Baseline preserved: the original 305 tests all still pass; 29 Phase 3 tests added.

---

## 2. Item 1 — Baseline and incident evidence preserved

- `npm test` → `ℹ tests 334 / pass 334 / fail 0`, exit 0.
- Compromised-artifact hashes re-verified from
  `evidence/incident-20261223/compromised/`:
  `bench-entry.test.js: OK`, `completion-gate.ps1: OK`,
  `conductor-route-registry.json: OK`, `route-eligibility.js: OK`,
  `zero-cost-models.json: OK` (5/5).
- No incident evidence file was modified this phase.

## 3. Item 2 — Authorization context boundary

New module `src/harness/authorization-context.js`. Production is the default and
**rejects** any injected clock or trusted-source list:

- `resolveAuthorizationContext({ nowMs })` → denied.
- `resolveAuthorizationContext({ trustedSources: [...] })` → denied.
- `resolveAuthorizationContext({ trustedSources: [] })` → denied (an empty
  override is refused, not silently ignored).
- `resolveAuthorizationContext({})` → production mode, real clock, frozen
  `TRUSTED_PROVENANCE_SOURCES`, which does not contain `test-synthetic-fixture`.

Test mode requires **both** an explicit `testMode` flag **and**
`CONDUCTOR_TEST_MODE=1`, plus a finite `nowMs` and a non-empty string list. The
resolved context and its trust list are frozen; a caller mutating the source
array afterwards cannot widen the resolved list (asserted).

End-to-end: a `test-synthetic-fixture` provenance route evaluated under
production trust returns `UNTRUSTED_SOURCE`, not eligible. The benchmark entry
point returns code 2 for injected trust without test mode, and code 2 for test
mode without the environment opt-in.

## 4. Item 3 — Independent verifier binding

New module `src/core/verifier.js`. A binding is accepted only when all hold:
identity present and well formed; not a self/placeholder alias; not the
producer; registered in the trusted registry; bound hash equals the hash
recomputed from the evidence bytes; and, when a manifest is supplied, the
manifest pins the same hash.

Self-verification is resolved **without weakening the gate**: the alias path
(`self`, `n/a`, `-`, …) and the producer-identity path are both rejected with
`SELF_VERIFICATION`. The completion gate is unchanged in strictness — it still
blocks the historical ledger (108 blockers, exit 1).

`validateProtectedEvidence` recomputes every pinned hash and now fails closed on
an empty manifest (`EMPTY_MANIFEST`) rather than passing vacuously.

## 5. Item 4 — Runtime integration

`runWorkflow` accepts an optional `accountability` context. When supplied, a
completed step is accepted only if every artifact carries an independent,
registered, hash-bound verification. On failure the run is blocked, the reason
is recorded, and a `step_blocked` event with `error: accountability: <CODE>` is
persisted in the run ledger (asserted by reading the ledger back).

Verified behaviours: no context → unchanged (`accepted`); unverified artifacts →
`MISSING_VERIFIER` block; self-verifying adapter → `SELF_VERIFICATION` block;
independent verifier → `accepted`; protected-manifest mismatch → block.

## 6. Item 5 — Ledger separation

- Historical ledger `evidence/accountability/accountability-evidence-ledger.md`
  is byte-identical to its pin: `813eb085c19b8af6abe94740abb5fc62e8f893b5e5b901e2ddca97e8c26fad21`,
  547 lines. Unchanged across every suite run this phase.
- New independently scoped ledger:
  `evidence/qualification-ledger/qualification-evidence-ledger.md`
  (`8e22c78b…77809`), with `manifest.json` pinning the historical ledger and
  declaring `frozen: true`.
- The qualification ledger contains no entries and no `### [` headings, so the
  gate reports `EMPTY_LEDGER` and exits 1 — absence of entries is never treated
  as absence of blockers.
- The gate on the historical ledger still reports 90 entries / 108 blockers /
  `COMPLETION BLOCKED`, exit 1.

## 7. Item 6 — Kilo permission enforcement (PARTIAL)

Re-ran the deterministic config-shape check only (`kilo-config-check.js`,
Kilo 7.11.2, isolated home, no inference):

| Shape | Verdict |
|---|---|
| V2 `permissions` array | REJECTED — `V2 permissions are not supported by OpenCode V1` |
| V1 `permission` map, pattern deny | ACCEPTED — `No config warnings.` |
| V1 `permission` scalar (`bash: "deny"`) | ACCEPTED |
| V1 `permission` exact-name deny | ACCEPTED |
| V1 `permission` ask rule | ACCEPTED |
| V1 `permission` + `policies` | REJECTED — `Unrecognized key: policies` |

**Schema acceptance is proven. Runtime enforcement remains UNVERIFIED.** The
enforcement canary cannot drive a tool call because Kilo 7.11.2 will not register
the loopback mock provider (`Model not found: canary-mock/canary`). Six provider
variants already failed deterministically; per the standing constraint they were
not repeated. A Graphify hard-deny cannot be expressed as a policy in Kilo — only
as a V1 `permission` rule, which is order-sensitive and overridable by a later
broader allow.

## 8. Item 7 — Network containment (design only)

Nothing applied. No firewall rule, no WFP filter, no `netsh` call. Design record:
`docs/PHASE3-CONTAINMENT-DESIGN.md`.

Measured runtime control: with `--permission` and no `--allow-net`, binding a
loopback socket fails with `Access to this API has been restricted. Use
--allow-net to manage permissions.` The suite command carries no `--allow-net`,
so the 334-test run has no network capability. The proposed OS-level layer is
defence in depth and requires separate authorization.

## 9. Item 8 — PowerShell child-process boundary

Investigated empirically on Node v26.15.1. The permission model exposes a single
boolean `--allow-child-process`; there is **no per-command or per-binary
allowlist**. Without the flag, `spawnSync('powershell', …)` fails with
`ERR_ACCESS_DENIED`, `permission: 'ChildProcess'` (reproduced). With the flag,
all child processes are permitted.

Consequence: the current `package.json` test script necessarily grants broad
child-process capability (with the `PERM0002` SecurityWarning). No narrower
boundary is available in this Node version. Residual risk is bounded by the
filesystem allowlist and the absence of `--allow-net`, and is recorded rather
than claimed as solved.

## 10. Item 9 — Baseline reconciliation

`docs/PHASE3-BASELINE-RECONCILIATION.md`. All three files are reconstructable
byte-exactly from `evidence/package/conductor-beta-0.2a-evidence-v12.zip`:

| File | Baseline | Current |
|---|---|---|
| `scripts/iso/conductor-benchmark.js` | `a3f63f50…4af8ab` (5199 B) | `e2f98608…4f5cfa` (7744 B) |
| `test/opencode-adapter.test.js` | `4c42147e…bd320` (9888 B) | `34e161ed…a43cf` (10209 B) |
| `package.json` | `639b9803…fee17` (925 B) | `d8307843…94ed9` (993 B) |

Corroborated independently: `rollbacks/gate-20261222-232555/conductor-benchmark.js`
hashes to `a3f63f50…4af8ab`, matching the archive. Current deltas are the
intentional Phase 3 edits. Not reconstructable: `~/.config/opencode` contents
beyond `opencode.json` (agents/plugins/skills have no surviving copy), and no
clean pre-marker baseline exists for the global `kilo.jsonc`.

## 11. Item 10 — Zero-cost routes (read-only)

Evaluated at `2026-12-23T22:28Z` against production trust with
`localRuntimeAvailable: () => false`. **0 of 11 routes eligible.**

- 3 `ollama-local/*` → `EXPIRED` (provenance age 58 406 s > 21 600 s max).
- 8 `omniroute/*` → `FALLBACK_FORBIDDEN` (route permits paid fallback).

No freshness was manufactured and no dispatch was inferred. The allowlist
snapshot remains `generatedAt 2026-12-22T03:31:33.7864500-10:00` with 10 models.
No Groq header probe was run.

---

## 12. Remaining authorization requirements

Each requires an explicit decision; none has been actioned.

1. **Repair global `kilo.jsonc`** — **completed** under Phase 3 remediation
   item 1: marker removed, JSONC valid, `kilo models` exit 0, provider catalog
   restored, credentials untouched. Backup and differential under
   `rollbacks/kilo-jsonc-repair-20261223-123849/`.
2. **Kilo enforcement proof** — either an operator-supplied working local
   provider registration example, or one approved bounded zero-cost live
   dispatch with a `permission` deny on a harmless canary command.
3. **Network containment** — approval naming the executable path and confirming
   a named, reversible firewall rule may be created.
4. **`~/.config/opencode` restoration** — withdrawn from the blocker list.
   OpenCode and Ollama were removed intentionally by the operator; their
   restoration is neither required nor authorized. Historical adapters and
   evidence are retained unchanged.
5. **Single controlled live dispatch** — agent `build`, 120 s, budget 5, on a
   verified zero-cost route with `source: live-audit`. Blocked today: no route
   is eligible (item 10).
6. **Groq header probe** — requires the exact phrase "yes, run that command".

## 13. Holds still in force

Production activation, live inference, financial operations, benchmark
(A/B/C preflights, 27-trial), and release remain on hold. No firewall/WFP
change. No Graphify invocation. OpenCode and Ollama not restored. No previously
failed configuration variant repeated without new evidence.
