# CHECKPOINT 0.2B — r43

**Date:** 2026-12-24
**Round:** r43 — shim refusal diagnostics + one authorized rehearsal
**Outcome:** FAILED (rehearsal), DIAGNOSIS ESTABLISHED
**Verdict:** `E2E_REHEARSAL_FAIL` — total=14 pass=9 fail=5
**Run:** `55d8e275-309c-4b2e-a4e5-eeb200ba99e7`
**Evidence dir:** `sandbox/results/run-55d8e275-309c-4b2e-a4e5-eeb200ba99e7`

---

## 1. Authorization for this round

The operator authorized exactly two things: one diagnostic addition to the shim
decision log, and one rehearsal to capture the exact difference. The
`TASK_NOT_AUTHORIZED` refusal itself was explicitly not to be relaxed. Both were
done; no authorization logic was changed.

## 2. Diagnostic addition

`sandbox/fixtures/shim-runid.js` gained `describeIncoming(body)`, exported
alongside the existing API. For a refused request it reports:

- top-level key list, `model`, `purpose`, `messageCount`
- role sequence, `userMessageCount`, `taskExactMatch`
- per message: `role`, key list, `contentLength`, `contentSha256`, and a
  `contentPrefix` truncated to 200 characters

The full caller prompt is never persisted. `authorizeIncoming()` is byte-for-byte
unchanged: the same model, purpose and exact-task checks still refuse.

`sandbox/fixtures/http-shim-r25.js` attaches `diagnostics` to the decision record
only when `decision.action !== 'forward'`, so forwarded traffic logs no content.

## 3. Test suite

`npm test` (task `c230f50e`, exit 0):

```
tests 600 | suites 56 | pass 599 | fail 0 | cancelled 0 | skipped 1 | todo 0
duration_ms 52894.6318
```

`test/qualification-envelope.test.js` targeted run: 21 tests, 21 pass, 0 fail.

Disclosure: while adding the two new diagnostic tests, this file was overwritten
with `file_write` instead of appended to, destroying the 19 pre-existing cases.
There is no git history in this tree and no second copy on disk. The file was
reconstructed from the live module API (`anonymous-qualification.js`,
`shim-runid.js`) back to 21 cases — the original 19 behaviours plus the 2 new
diagnostic cases — and passes. The reconstruction is behaviourally equivalent but
is not a byte-identical restoration of the prior file; its hash below is new.

## 4. Rehearsal result

```
PASS E0.1 disposable authorization runId=55d8e275-309c-4b2e-a4e5-eeb200ba99e7
PASS E1.1 wsb generation exit=0
PASS E1.2 wsb present conductor-live-qualification-55d8e275-....wsb
PASS E2.1 sandbox launch exit=0
PASS E2.2 session processes recorded=4 -> session-processes.json
FAIL E3.1 supervisor ok=false code=CORRELATION_NO_AUDIT
FAIL E4.1 proof.txt exists=false
FAIL E5.1 broker allows=0 of 0 entries
PASS E5.2 no entry reports provider contact
FAIL E5.3 shim forwards=0 of 6 decisions
FAIL E5.4 initial request and authorized continuation both forwarded
PASS E6.1 production markers unchanged 3 -> 3
PASS E6.2 disposable consumption markers=1
PASS E7.1 residue after targeted cleanup=0
```

Sandbox-local outcome (`live-anonymous-result.txt`): node present, kilo present
(sha256 `4D30322FCF2146376233578208DCCFB4ECFECCDF986D4AAA5526CAFA9C07E906`),
shim pid 6672 ready, broker ready, `conductor-broker` route resolved, Kilo exit 1,
`proof.txt` absent. Auxiliary title/summary/subagent/compaction all 403 denied.
Sixth dispatch 403 refused. Broker `in`=0 `out`=0, audit file absent.

Zero provider contact: no entry reports provider contact (E5.2 PASS).

## 5. Established diagnosis

Decision 1 is the primary request. Its recorded diagnostics:

```
keys          max_tokens, messages, model, stream, stream_options, tool_choice, tools
roles         ["system","user"]
userMessageCount 1
taskExactMatch   false
messages[0]   role=system  contentLength=13736  sha256=5ecb741f...
messages[1]   role=user    contentLength=260    sha256=28b5d767...
              contentPrefix: [{"type":"text","text":"\"Create proof.txt containing
              exactly OK with no newline.\""},{"type":"text","text":"\n\n
              <environment_details>\nMessage time: 2026-12-24T17:36:16Z\n
              Working directory: C:\\kilo-...
```

The divergence is now identified exactly, and it is not the message count alone:

1. **Content shape.** Kilo sends the user message `content` as an **array of typed
   content parts** (`[{"type":"text","text":...}, ...]`), not a plain string.
   `authorizeIncoming()` compares `user[0].content !== AUTHORIZED_TASK`, so an
   array can never equal the authorized string.
2. **Task text is wrapped.** The first part's text is the task **quoted**
   (`"Create proof.txt containing exactly OK with no newline."` including the
   surrounding double quotes).
3. **Environment block appended.** A second part appends
   `\n\n<environment_details>` with message time and working directory.
4. **System prompt is Kilo's own** (13,736 characters), not the authorized
   two-message contract.

So the r42 `messageCount: 2` observation was a symptom: the count matched the
authorized contract's two messages, but the user message content is a
content-part array carrying a quoted task plus environment metadata. The refusal
is correct under the current contract; the contract and Kilo's wire format do not
agree.

Decision 6 (`purpose: primary`, one user message, content `sixth`) is the
harness's sixth-dispatch cap probe and was refused as designed.

## 6. Residue and preservation

- `residue_count=0` after targeted cleanup; `cleanup.json` records all four
  targets stopped or exited gracefully (`WindowsSandboxRemoteSession.exe` 17204,
  `WindowsSandboxServer.exe` 4184, `vmwp.exe` 29436, `vmmemWindowsSandbox` 3404).
- Preserved and alive: Kilo PID 12756, OmniRoute node PIDs 25536 and 25444.
- Production consumption markers: 3 (`0c7f289f…`, `4cfd1b57…`, `d7638e30…`).
  Disposable marker for this run: 1.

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
1bd5d68bfc20fedf5a5a1b4b3b1c7e3bc4aafa5d44f8adeafbc2d0eb191c738e  sandbox/fixtures/shim-runid.js
6077ed93dba3808adc2aed680f79f3c53fdd52870f0b4ff1b2578c0c2cecbd6b  sandbox/fixtures/http-shim-r25.js
7194d5448d3a5ea9ada06d2a2bd8911d40ed17df071272836ae43d3366de4b96  test/qualification-envelope.test.js
```

Frozen manifest `baseline/freeze/r10-successor-immutable.sha256` not regenerated:
9867 OK / 3 pre-existing FAILED (`scripts/iso/file-broker.js`,
`test/benchmarks.test.js`, `test/mechanical-limits.test.js`).

## 7. What was not done

No fix was applied. The contract/Kilo wire-format mismatch is recorded, not
corrected: changing `authorizeIncoming()` to accept content-part arrays, strip
surrounding quotes, or ignore `<environment_details>` would each relax the
authorization check, which the operator forbade without a new decision. Live
inference was not attempted. No production authorization was consumed. Financial
authorization remains $0.00.

## 8. Next decision required

The operator must choose how the authorized task contract meets Kilo's wire
format. Options, each a change to the authorization surface and therefore each
requiring explicit authorization:

- **A.** Accept a content-part array whose concatenated text equals the authorized
  task exactly, with no environment block — requires Kilo to stop appending
  `<environment_details>`.
- **B.** Normalize the incoming user content (join parts, strip one layer of
  surrounding quotes, drop a trailing `<environment_details>` block) and then
  require exact equality with the authorized task.
- **C.** Keep the contract strict and change the launch so Kilo emits a plain
  string user message.

Until one is authorized, the rehearsal remains blocked at the shim with a correct
`TASK_NOT_AUTHORIZED` refusal.

---

Intelligence is supplied by the model. Reliability is engineered into Conductor.
