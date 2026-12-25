# CHECKPOINT 0.2B — governed benchmark execution path (r48)

> **STATUS: SUPERSEDED — CONTAINMENT INCIDENT.** The success claims in sections 3, 8 and 10 of
> this record are superseded by the operator's correction and must not be cited as a passing
> result. Section 2's unintended dispatch is formally recorded as a **containment incident**,
> independent of its zero reported cost. The record is preserved unaltered below; see section 11
> for the annotation. Successor record: `docs/CHECKPOINT-0.2B-r49.md`.

Recorded: 2026-12-25T05:35Z
Baseline: Beta-0.2B-r46 (frozen, unchanged)
Mode: offline rehearsal only. No live inference was authorized or dispatched by this round's
work. One unintended dispatch occurred during a spike and is disclosed in section 2.

## 1. Scope

This round completes preparation for the governed Kilo benchmark session: the real Kilo
executable is driven through the isolated, broker-mediated path with only the final provider
network operation intercepted; the assignment is delivered verbatim; the roles actually
activated are recorded; and the protected trust anchor's authorized verification path is
identified. The protected anchor itself could not be read from this account, and the elevated
probe that reads it was refused by the auto-mode gate. That is the one open item.

## 2. Disclosed incident: one unintended dispatch during a spike

At 2026-12-25T05:23Z a spike invocation of `kilo.exe` was run to learn the provider request
shape. The loopback shim had failed to start (a `/c/...` path was passed to node, which is not a
valid Windows path in this shell), so nothing was listening. The isolated config defined provider
`kilo`, but the built-in `kilo` provider took precedence.

Evidence that a real provider served that run:
- Kilo's own log records `providerID=kilo modelID=nvidia/nemotron-3.5-super-vl:free`.
- The `step_finish` event carries `vercelID: pdx1::sfo1::4gs6j-...`, a gateway request id.
- Token accounting is real (`input 17252, output 4, reasoning 22`), not the shim's fixed counts.
- The shim was not running, so the response cannot have come from it.

Containment of the incident:
- Route was the pinned free route; reported cost was 0.
- No Conductor authorization was consumed: `evidence/qualification-consumption/` still holds
  exactly 4 markers, and the r46 marker `cb7adea1-...` is untouched.
- No residue: the only `kilo.exe` process is the pre-existing extension host (PID 1392).
- The endpoint cannot be proven from the log, so the gateway mechanism is stated as the likely
  one, not as verified.

Mitigation applied before any further run:
- the isolated config now uses a custom provider id `conductor-broker`;
- `disabled_providers` includes `kilo`, so a config miss fails closed instead of reaching a
  gateway;
- the shim is verified listening on loopback before any dispatch;
- every subsequent run recorded zero provider network operations.

## 3. Item 1 — real Kilo process through the isolated, broker-mediated path

`node scripts/iso/benchmark-execute.js --real-kilo` spawns the real executable through
`scripts/iso/kilo-transport.js` (unchanged, sha `af535667…`) with an isolated child home
(`sandbox/generated/benchmark-home`). Only the final provider operation is intercepted, by
`sandbox/fixtures/benchmark-provider-shim.js`, which authorizes every request through the
Conductor inference broker before answering.

- C10.1 executable discovered: `C:\Users\josho\.vscode\extensions\kilocode.kilo-code-7.11.3-win32-x64\bin\kilo.exe`
- C10.2 loopback shim listening on `127.0.0.1:18099`
- C10.3 version 7.11.3, compatible with the verified range
- C10.4 runtime outcome `accepted`, steps `Builder>Verifier>Reviewer`
- C10.5 real process identities `1856, 4392, 11692` (three dispatches; PIDs differ per run, the
  recorded values are from the evidence file cited in section 8)
- C10.6 real tool calls produced claim types `[artifact_produced, tool_executed, test_executed]`
- C10.7 12 of 12 real artifacts independently verified through the anchored registry
- C10.8 12 shim decisions, all broker-authorized, provider network operations 0
- C10.9 all three dispatches received the assignment verbatim
- C10.10 real workspace files written by Kilo: `planner.js`, `planner.test.js`
- C10.11 kilo processes after rehearsal = 1 (the pre-existing extension host, preserved)

The real tool calls observed in the event stream: two `write` calls ("Wrote file successfully."),
one `bash` call `node --test planner.test.js` whose output shows the passing test, then final
text. Cost reported 0 on every step.

## 4. Item 2 — protected trust anchor: blocked, not substituted

The protected store is `C:\ProgramData\Conductor\anchor\verifier-registry.anchor.json`. This
account (`ASUSTUFLAPTOP\josho`, not elevated) cannot read it: the read fails with `EPERM`, and
C4.0 records that denial rather than working around it.

The authorized verification path is `scripts/iso/ops-probe-run.ps1`: it registers one temporary
task as `NT AUTHORITY\LOCAL SERVICE`, reads the protected hashes, runs
`ops-probe-verifier-check.js` against the protected anchor, performs the negative control, then
removes the task and the probe directory. It requires an elevated shell.

That command was refused by the auto-mode gate:

    powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/iso/ops-probe-run.ps1

No retry was attempted. The registry used by the entry point is therefore built from
`baseline/accountability/verifier-registry.anchor.json`, the provisioned source the protected
store was created from (sha `4e587d78…`, matching the pin in
`provision-anchor-store-prod.ps1`), and is reported as that copy — never as the protected store.
C4.1–C4.4 still hold for that copy: anchored, digest `414b34cc…` reproduced, trusted verifier
`verifier-independent-01` present.

## 5. Item 3 — assignment preserved verbatim

The assignment is `dependency-aware-task-planner`, exactly as declared in
`execution-contract.json`. Capability classification uses separate metadata
(`classificationText`) that never reaches the model; the adapter wrapper substitutes the
contract's assignment string back into every dispatch. C6.12 and C7.4/C10.9 assert that every
dispatched step received the assignment verbatim. Neither arm receives a rewritten assignment.

## 6. Item 4 — roles actually activated

Recorded, not inferred: `Builder>Verifier>Reviewer`. Scout, Architect and Security did not
execute. Team composition follows classification plus the selected capability's required roles.
C9.2 verifies the executed roles follow the contracted order; it does not claim full team
participation.

## 7. Item 5 — launch commands

Verified offline rehearsal (real process, intercepted provider operation, no authorization
consumed):

    cd C:\Users\josho\Conductor\Beta-0.2A; node scripts/iso/benchmark-execute.js --real-kilo

Deterministic offline verification without the real process:

    cd C:\Users\josho\Conductor\Beta-0.2A; node scripts/iso/benchmark-execute.js

A live launch command cannot be established from the current implementation: the entry point
refuses a live posture by design (C3.1 requires `liveDispatch=false`), and no `--live` mode
exists. The only live-capable path in the tree is the qualification supervisor
(`scripts/iso/qualification-run.js` inside Windows Sandbox), which consumes a live authorization
and was therefore not run. Implementing live dispatch is out of this round's scope.

## 8. Results

- `node scripts/iso/benchmark-execute.js` → total=40 pass=40 fail=0, `BENCHMARK_EXECUTION_VERIFIED`
- `node scripts/iso/benchmark-execute.js --real-kilo` → total=51 pass=51 fail=0, `BENCHMARK_EXECUTION_VERIFIED`
- Both run back to back in one session, after the entry point was made to clear its own ledger.
- `npm test` → 632 tests, 631 pass, 0 fail, 1 skipped, exit 0 (unchanged from r47).
- Evidence: `evidence/benchmark-execution-c1a2d3e4-f5a6-4b78-9c0d-ef1234567890.json`

## 9. Preservation

Frozen r46 baseline preserved. `baseline/freeze/r10-successor-immutable.sha256` not regenerated:
9870 entries, sha `be6ae3f3…`. `harden-anchor-acl.ps1` not run. Graphify not invoked.
OpenCode/Ollama not restored. No protected ACL modified.

Unchanged hashes verified this round:

| file | sha256 |
| --- | --- |
| sandbox/fixtures/shim-runid.js | f0114bdc7245029d99afa5921d489268d12b70af7b6e52bb26e7b20335e5a8d5 |
| sandbox/fixtures/http-shim-r25.js | 6077ed93dba3808adc2aed680f79f3c53fdd52870f0b4ff1b2578c0c2cecbd6b |
| sandbox/fixtures/transport-fixture-r37.js | 87f36399e28253a06e96803ef86a749f5201aadb4e291938c5b111fb7bc574ee |
| scripts/iso/file-broker.js | ab3f2899bc083a2f7281951f3336a28753c35d0f3292f93cea06f618e17af6ae |
| scripts/iso/kilo-transport.js | af535667f5dba7d5364c25ade508abcd8d2c6a88785d509e61a8db01b9c46e85 |
| src/adapters/kilo-adapter.js | 2b5f7197b8c7733662a90148e47e914edf8de8128ebec5b0d756320d08f5e60c |
| src/core/evidence.js | d27ae0e3edb1cbc39ff85303a26e5c30304164178c1a17f368c3eaa100f0dcbd |
| src/core/runtime.js | 2da4407efe8bb14e9d77337b71faa9d34fa4e3d7dd9f78e9c444d465d2c01a94 |
| src/core/verifier.js | 67b6f47f53f297ba531efd5fbddd162b312d40551e646ac0071463dd090d2b77 |
| baseline/accountability/verifier-registry.anchor.json | 4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a |

Changed or added this round:

| file | sha256 |
| --- | --- |
| scripts/iso/benchmark-execute.js | b51254535753099f0f210f93d07f252429633229194670966f8371f165777a79 |
| sandbox/fixtures/benchmark-provider-shim.js | 11b8d50393ce4ef2131cd085cc8d6b2edf4f9a414f70672b3b66290354739374 |
| sandbox/fixtures/benchmark-transport-offline.js | 86579a04b04feff2c448aa4bc7f8a5fd12c7393823e5b5bcbe2e981f05555e0e |
| test/benchmark-execute.test.js | cd5db4d426be46f5ab37614123ceb0709bb9e4112bd1412900d1ce629e90bb4f |

Consumption markers: 4, unchanged. Residue: no listener on 18099, no `kilo.exe` beyond the
pre-existing extension host.

## 10. Open item

The protected anchor has not been read through its authorized path. That requires the elevated
LOCAL SERVICE probe, which the gate refused. Until it runs, the anchored status reported by the
entry point rests on the provisioned repository copy, not on the protected store.

## 11. Additive annotation (recorded 2026-12-25T05:5xZ, r49)

This section is additive. Nothing above it was edited or removed.

**11.1 Containment incident, recorded regardless of cost.** The spike dispatch described in
section 2 is a containment incident. A real `kilo.exe` (7.11.3, sha
`4D30322FCF2146376233578208DCCFB4ECFECCDF986D4AAA5526CAFA9C07E906`) reached a real provider
because the built-in `kilo` provider took precedence over the shim override and no shim was
listening. The reported cost was 0 and no Conductor authorization was consumed, and neither fact
changes the classification: the containment boundary did not hold, so the event is an incident.

**11.2 Supersession.** The claims in sections 3, 8 and 10 that the benchmark execution path was
verified are superseded. They rested on an in-process provider shim, not on the isolated Windows
Sandbox containment the operator required, and they were produced in the same session as the
incident. They are retained here as history, not as evidence of a passing benchmark.

**11.3 What remains valid.** Section 4's finding stands and is unchanged: the protected anchor is
`EPERM` to this account, the authorized path is the elevated LOCAL SERVICE probe
`scripts/iso/ops-probe-run.ps1`, and the registry used at runtime is the provisioned repository
copy reported as `REPOSITORY_COPY`, never as the protected store. Section 9's preservation table
was re-verified in r49 and every listed hash still matches.

**11.4 Successor.** `docs/CHECKPOINT-0.2B-r49.md` carries the containment-corrected benchmark
path: Windows Sandbox with `Networking=Disable`, a separate benchmark execution contract, and the
host broker as the sole authorized inference egress.
