# CHECKPOINT 0.2B — r44

**Date:** 2026-12-24
**Round:** r44 — Option B normalization, test-integrity recovery, two rehearsals
**Outcome:** FAILED (rehearsal), TWO DEFECTS FIXED, ONE CONTRACT DECISION OPEN
**Verdicts:** `E2E_REHEARSAL_FAIL` (run `e311a460…`), `E2E_REHEARSAL_FAIL` (run `da37eb28…`)

---

## 1. Authorization for this round

The operator authorized Option B with restrictions: a deterministic, bounded
normalization of the observed Kilo wire format; no generic quote stripping, no
arbitrary concatenation, no substring matching, no unrestricted environment-block
removal; environment metadata excluded from the provider-bound payload; exact
authorization validation preserved; equivalent strictness for continuations; and a
bounded test-integrity recovery. Autonomous continuation within the existing
mandate was granted for this correction.

## 2. Normalization contract (implemented)

`sandbox/fixtures/shim-runid.js` gained `normalizeUserContent(content)`, plus
`isTextPart` and `parseEnvironmentBlock`. Accepted inputs, and nothing else:

- the exact plain string equal to `AUTHORIZED_TASK`; or
- exactly two typed text parts, where part 1 is `{type:'text', text:'"<task>"'}` —
  the authorized task in exactly one pair of double quotes — and part 2 is a
  bounded `<environment_details>` block.

The environment block is accepted only when it starts with `\n\n<environment_details>\n`,
ends with `</environment_details>`, is at most 512 characters, has at most 8 lines,
and every line matches `^[A-Za-z][A-Za-z0-9 _-]{0,40}: \S.{0,199}$`. It is returned
as metadata (`length`, `lines`, `keys`) and never as authorization input.

Refused: unquoted task part, extra instruction text, task variation inside the
wrapper, one-part or three-part arrays, unexpected part type, extra part field,
malformed open/close wrapper, block not at the end, non-key-value line, oversized
or over-long block, and any non-string non-array content.

The environment block cannot reach the provider payload because the shim
substitutes the canonical contract wholesale; a test asserts the serialized
forwarded body contains neither `<environment_details>` nor `Message time` nor
`Working directory`.

`authorizeIncoming()` keeps the same model, purpose and exact-task requirements;
it now delegates the task comparison to `normalizeUserContent`. Continuation
requests are unchanged: a four-message body is still forwarded as sent and the
broker's exact continuation check still decides it. No tool result and no
correlation identifier is fabricated.

## 3. Test-integrity reconciliation

Bounded search performed: `grep` across the tree for the file's distinctive header
and for a distinctive test name; `unzip -l` across all 13 archives in
`evidence/package/` and `evidence/baseline-0.2b-20261222/`; `grep` across
`C:/Users/josho/AppData/Local/Temp`. No archive or backup contains the file.

**Recovery succeeded from recorded test evidence.** The s68 TAP log
(`C:/Users/josho/AppData/Local/Temp/s68.log`) preserves all 21 original test names
verbatim. Those 21 cases were restored by name and re-implemented against the live
module API, then extended.

Traceable coverage comparison, original 21 → restored:

| # | Original case (from s68 log) | Restored |
|---|---|---|
| 1 | shim forwarding transform is accepted by preflight | yes |
| 2 | transport metadata is stripped before payload comparison | yes |
| 3 | a foreign run id is refused | yes |
| 4 | a malformed correlation id is refused | yes |
| 5 | an unexpected field is still refused | yes |
| 6 | a modified inference payload is refused | yes |
| 7 | the authorized tool-result continuation is accepted | yes |
| 8 | a continuation with a mismatched tool call id is refused | yes |
| 9 | a continuation carrying a forged proof digest is refused | yes |
| 10 | a continuation with an extra message is refused | yes |
| 11 | the shim refuses a caller-supplied foreign run id before forwarding | yes |
| 12 | the shim refuses when no trusted run id is available | yes |
| 13 | the shim canonical payload matches the authorized contract exactly | yes |
| 14 | a Kilo-built request body is replaced by the authorized payload and accepted | yes |
| 15 | the shim forwards the authorized continuation unchanged and is accepted | yes |
| 16 | a tampered continuation is still refused after forwarding | yes |
| 17 | an unauthorized model is refused, never converted into an approved request | yes |
| 18 | a provider-prefixed authorized model is accepted | yes |
| 19 | an unauthorized purpose is refused | yes |
| 20 | an unrelated task is refused, never converted into an approved request | yes |
| 21 | a request with no user task is refused | yes |

All 21 names are present and passing. The file is **not byte-identical** to the
original: the original bodies were never recorded, only the names and pass/fail
outcomes. Coverage is therefore established by name and by behaviour, not by byte
equality, and this checkpoint does not claim otherwise. The file grew from 21 to 38
cases: 21 restored + 2 r43 diagnostics + 15 r44 normalization/adversarial.

## 4. Suite

`npm test` task `dafccad6` (exit 0), before the two evidence fixes:

```
tests 622 | suites 56 | pass 621 | fail 0 | cancelled 0 | skipped 1 | todo 0
```

Targeted: `qualification-envelope.test.js` + `qualification-transport-fixture.test.js`
= 43 tests, 43 pass, 0 fail.

## 5. Rehearsal 1 — run `e311a460-81d7-42fe-86ad-1c1d00d6f7d8`

`total=14 pass=10 fail=4`, `E2E_REHEARSAL_FAIL`.

```
FAIL E3.1 supervisor ok=false code=CORRELATION_RUN_ID
FAIL E4.1 proof.txt exists=false
FAIL E5.1 broker allows=0 of 3 entries
PASS E5.2 no entry reports provider contact
PASS E5.3 shim forwards=3 of 8 decisions
FAIL E5.4 initial request and authorized continuation both forwarded
PASS E6.1 production markers unchanged 3 -> 3
PASS E6.2 disposable consumption markers=1
PASS E7.1 residue after targeted cleanup=0
```

Normalization worked: decisions 1–3 forwarded. The broker then failed every
dispatch with `BROKER_ERROR: request.write is not a function`, and those ERROR
entries carried no `runId`, which is what produced `CORRELATION_RUN_ID`.

Two defects fixed:

- `sandbox/fixtures/transport-fixture-r37.js` implemented only `end()`, but the
  transport writes with `request.write(payload)` then `request.end()`. The fixture
  now implements `write()` and accumulates across both calls.
- Every broker audit entry now carries `runId`: the two `STOP`/`DEADLINE_EXCEEDED`
  sites and both `ERROR`/`BROKER_ERROR` sites previously omitted it.

Regression test added: `test/qualification-transport-fixture.test.js`, 5 cases
pinning the ClientRequest contract (`write`, `end`, split writes, continuation
response, no fabricated digest).

## 6. Rehearsal 2 — run `da37eb28-1091-473b-894f-0f51f9e165cd`

`total=14 pass=10 fail=4`, `E2E_REHEARSAL_FAIL`.

```
FAIL E3.1 supervisor ok=false code=PROOF_ABSENT
FAIL E4.1 proof.txt exists=false
FAIL E5.1 broker allows=1 of 2 entries
FAIL E5.2 no entry reports provider contact
PASS E5.3 shim forwards=2 of 7 decisions
PASS E5.4 initial request and authorized continuation both forwarded
PASS E6.1 production markers unchanged 3 -> 3
PASS E6.2 disposable consumption markers=1
PASS E7.1 residue after targeted cleanup=0
```

Both the initial request and the continuation were forwarded and the broker
dispatched: entry 1 `ALLOW PROVIDER_RESPONSE_CONFIRMED`, `callsUsed 1/5`,
`elapsedMs 28300`. Entry 2 `FAIL DENIED_BEFORE_DISPATCH`, `callsUsed 2/5`.

The sandbox-local result records the cause verbatim:

```
✗ write_file {"path":"proof.txt","content":"OK"} failed
Error: Model tried to call unavailable tool 'write_file'.
Available tools: agent_manager_models, background_process, bash, board_post,
board_read, cancel_wakeup, cron_create, cron_delete, cron_list, edit, glob, goal,
goal_report, grep, kilo_local_recall, link_pr, read, schedule_wakeup, skill, task,
todowrite, webfetch, write.
```

**Kilo 7.11.3 has no `write_file` tool. Its write tool is named `write`.** The
authorized contract's `tool_choice` names `write_file`, so Kilo rejected the
model's tool call, the tool result was an error rather than the proof, and the
continuation was correctly denied at preflight. `proof.txt` was never written.

E5.2 also failed here for a separate, evidence-only reason: the transport cannot
distinguish the intercepted rehearsal boundary from a real socket, so it reported
`providerContacted: true`. The broker's own comment claimed the audit recorded
that the boundary was simulated, but it did not. Fixed: audit entries now carry
`transportBoundary: 'SIMULATED' | 'LIVE'`, and E5.2 asserts no entry reports
*real* provider contact. This is an evidence-integrity correction, not a
relaxation: a `providerContacted: true` entry is still a failure unless the
boundary is explicitly SIMULATED.

## 7. Residue and preservation

- `residue_count=0` before and after both rehearsals; both `cleanup.json` files
  record all four targets stopped or exited gracefully.
- Preserved and alive: Kilo PID 12756, OmniRoute node PIDs 25536 and 25444.
- Production consumption markers: 3 (`0c7f289f…`, `4cfd1b57…`, `d7638e30…`).

Preservation hashes, all unchanged:

```
57a90d3405d2aee74717065c4dff54a5c9d612c12b73806f7ebe947ba90223d3  evidence/conductor-route-registry.json
0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a  src/harness/route-eligibility.js
7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5  evidence/kilo-anonymous-pricing.json
923a36f41fed7bb543ef6b12bf61530dd0bc20a47e29a02ca08c15f33bc3c686  evidence/kilo-anonymous-catalog-2026-12-24T123036809Z.json
19d8bfda50612b1a682235e18cded1cb5523dc8af15dc2f946430c744be84eeb  docs/CHECKPOINT-0.2B-r36.md
```

Files changed this round:

```
d390a7ad7d4ba17318c16159983415a79c409e629979a571de66ca3908d4ed8c  sandbox/fixtures/shim-runid.js
6077ed93dba3808adc2aed680f79f3c53fdd52870f0b4ff1b2578c0c2cecbd6b  sandbox/fixtures/http-shim-r25.js
a3855db8891dd01be72d97c4906795ee04f422324c441f70d87906a8bc50482c  sandbox/fixtures/transport-fixture-r37.js
ab3f2899bc083a2f7281951f3336a28753c35d0f3292f93cea06f618e17af6ae  scripts/iso/file-broker.js
c5ca52a7bd67dd16a9e7e93638aad37d44fa1e7db1b9d1532d741baee25d93ac  scripts/iso/qualification-e2e-r38.js
f067feb723ac203145e02a8641fa0bb02fbee78f6d613273f629088c6af1167d  test/qualification-envelope.test.js
eaeb2a790011f55b3f70ba298a88eaeb577b932172d8b98d6e7ff19459a8441d  test/qualification-transport-fixture.test.js
```

Frozen manifest `baseline/freeze/r10-successor-immutable.sha256` not regenerated:
9867 OK / 3 pre-existing FAILED (`scripts/iso/file-broker.js`,
`test/benchmarks.test.js`, `test/mechanical-limits.test.js`).

## 8. Open decision — tool name in the authorized contract

The rehearsal cannot succeed while the contract names a tool Kilo does not have.
Correcting it changes the authorized inference contract, not the normalization, so
it was not applied. The exact change required:

- `CANONICAL_INITIAL.tools[0].function.name`: `write_file` → `write`
- `CANONICAL_INITIAL.tool_choice.function.name`: `write_file` → `write`
- the same two fields in `anonymous-qualification.initialRequest()`, which a test
  asserts must stay equal
- the transport fixture's tool-call name, and the affected test expectations

The enum constraints that carry the security property are unchanged by this
rename: `path` stays `enum: ['proof.txt']`, `content` stays `enum: ['OK']`,
`additionalProperties: false`, `required: ['path','content']`. No constraint is
relaxed; only the function name is corrected to the tool Kilo actually exposes.

Until this is authorized, the rehearsal stops at the continuation with a correct
`DENIED_BEFORE_DISPATCH` and `proof.txt` is absent.

---

Intelligence is supplied by the model. Reliability is engineered into Conductor.
