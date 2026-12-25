# CHECKPOINT 0.2B — r45

**Date:** 2026-12-24
**Round:** r45 — `write` tool contract alignment, verified tool result, rehearsal PASS
**Outcome:** **PASS** — `E2E_REHEARSAL_PASS`, total=16 pass=16 fail=0
**Run:** `94dadd3d-66f8-4436-97ea-c8423c09da4d`
**Evidence dir:** `sandbox/results/run-94dadd3d-66f8-4436-97ea-c8423c09da4d`

---

## 1. Authorization for this round

The operator authorized aligning Conductor's restricted file-writing contract with
Kilo 7.11.3's actual `write` tool, after inspecting the tool name and complete
argument schema the running instance advertises; reconciling the canonical initial
request, tool choice, response fixture, continuation validation and affected tests
as one consistent contract; the smallest necessary schema translation while
mechanically retaining every restriction; preserving the 622-test baseline;
retaining the reconstruction disclosure; deriving simulated-transport
classification from the trusted interception mechanism; and one further complete
offline rehearsal after corrections and regression tests pass.

## 2. Tool schema inspection

Inspected before changing anything:

- `write: true` confirmed in the agent's tool set in the extension bundle.
- UI renderers read `e.input.filePath`, indicating the argument is `filePath`, not
  `path`.
- The tool schemas are not in the JS bundles; they are compiled into `bin/kilo.exe`.
  A string search of the binary for the result prose returned nothing, so Kilo's
  own `write` result text is not recoverable from the artifact.
- The r45 rehearsal then confirmed the wire shape directly: the tool call was
  `{"name":"write","arguments":"{\"filePath\":\"C:\\\\kilo-work\\\\proof.txt\",\"content\":\"OK\"}"}`.

So the rename alone was not sufficient, exactly as the operator warned. Three
distinct incompatibilities existed: the tool name, the argument name and path
representation, and the tool result shape.

## 3. Contract reconciliation

- **Tool name:** `write_file` → `write` in `CANONICAL_INITIAL.tools[0].function.name`,
  `CANONICAL_INITIAL.tool_choice.function.name`, and
  `anonymous-qualification.initialRequest()`. A test asserts the two stay equal.
- **Argument schema:** `{filePath: 'C:\\kilo-work\\proof.txt', content: 'OK'}`,
  enforced by exact deep equality in `validateCall`. The restrictions are
  mechanically retained: one artifact, one absolute path inside the disposable
  workspace, content exactly `OK`, no additional arguments, no other tool.
- **Continuation payload:** rebuilt in canonical shape. The model-generated call id
  and arguments are Kilo's; the assistant and tool messages are emitted in contract
  shape because Kilo adds its own keys to both and the broker's exact comparison
  admits only the contract shape. Caller sampling fields (`stream`,
  `stream_options`) are dropped.
- **Verified tool result:** `verifiedToolResult()` reads the artifact the authorized
  call named and reports what is actually on disk — `{path, bytes, sha256}`. It
  returns null, and the shim refuses with `TOOL_RESULT_UNVERIFIED`, unless the call
  is the authorized `write` with the authorized arguments and the file's bytes are
  exactly `OK`. No value is invented; a missing or wrong artifact cannot produce a
  passing continuation.
- **Response fixture:** emits the `write` tool call with `filePath` arguments.
- **Simulated transport:** `transportBoundary` is derived from
  `REHEARSAL_REQUEST_FN`, which exists only when both `CONDUCTOR_REHEARSAL=1` and
  `CONDUCTOR_TRANSPORT_FIXTURE` are set at broker start. It is not caller-supplied
  and not a retrospective relabel.

## 4. Suite

`npm test` task `75c1c635`, `SUITE_EXIT=0`:

```
tests 624 | suites 56 | pass 623 | fail 0 | cancelled 0 | skipped 1 | todo 0
duration_ms 51290.5737
```

Baseline preserved: 622 → 624, the two additions being the continuation-payload
and artifact-mismatch cases. Targeted envelope + transport-fixture: 45/45.

## 5. Rehearsal — PASS

```
PASS E0.1 disposable authorization runId=94dadd3d-66f8-4436-97ea-c8423c09da4d
PASS E1.1 wsb generation exit=0
PASS E1.2 wsb present conductor-live-qualification-94dadd3d-....wsb
PASS E2.1 sandbox launch exit=0
PASS E2.2 session processes recorded=4 -> session-processes.json
PASS E3.1 supervisor ok=true code=CORRELATED
PASS E4.1 proof.txt exists=true
PASS E4.2 artifact bytes=2 value="OK"
PASS E4.3 sha256=565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3
PASS E5.1 broker allows=2 of 2 entries
PASS E5.2 no entry reports real provider contact
PASS E5.3 shim forwards=2 of 8 decisions
PASS E5.4 initial request and authorized continuation both forwarded
PASS E6.1 production markers unchanged 3 -> 3
PASS E6.2 disposable consumption markers=1
PASS E7.1 residue after targeted cleanup=0

total=16 pass=16 fail=0
VERDICT=E2E_REHEARSAL_PASS
```

`proof.txt` on disk is exactly `4f4b` — two bytes, `OK`, no newline — matching the
required SHA-256. Both broker entries are `ALLOW`; the four auxiliary purposes and
the sixth dispatch were refused. Zero real provider contact: the only
`providerContacted: true` entry carries `transportBoundary: SIMULATED`.

## 6. Progression across this round

| Run | Result | Blocking cause |
|---|---|---|
| `60b68e26` | 15/16 | continuation carried `stream`/`stream_options` |
| `37a6d321` | 15/16 | tool result was Kilo prose, not the contract result |
| `8bd97bcd` | 15/16 | assistant/tool messages carried Kilo's extra keys |
| `94dadd3d` | **16/16** | none |

Each failure was a distinct, evidence-backed incompatibility; none was retried
without a new diagnosis.

## 7. Residue and preservation

- `residue_count=0` after the passing run; `cleanup.json` records all four targets
  stopped or exited gracefully.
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
f0114bdc7245029d99afa5921d489268d12b70af7b6e52bb26e7b20335e5a8d5  sandbox/fixtures/shim-runid.js
e3cb7133ce7a64cd272d9f27a2947a646f6c179f2491da9da45e2daf32c7f247  test/qualification-envelope.test.js
```

Frozen manifest `baseline/freeze/r10-successor-immutable.sha256` not regenerated:
9867 OK / 3 pre-existing FAILED (`scripts/iso/file-broker.js`,
`test/benchmarks.test.js`, `test/mechanical-limits.test.js`).

## 8. Test-integrity disclosure (retained)

The 21 original cases in `test/qualification-envelope.test.js` were reconstructed
by name from the recorded s68 TAP log after the file was overwritten in r43. They
are **not byte-identical** to the original: only names and pass/fail outcomes were
ever recorded, never the assertion bodies. Recovered names alone do not prove
identical historical assertions, and this checkpoint does not claim they do. The
r44 checkpoint carries the 21-row name-by-name comparison. The file now holds 45
cases: 21 reconstructed + 2 r43 diagnostics + 22 r44/r45 normalization,
continuation and artifact cases.

## 9. Standing state

The complete offline workflow now passes end to end with the real supervisor,
sandbox, Kilo 7.11.3, HTTP shim, file exchange, broker, financial controls and
transport, intercepting only the final provider network operation. Live inference
was not attempted in this round. No production authorization was consumed.
Financial authorization remains $0.00. The conditional live authorization and its
mandatory execution gates remain the operator's to invoke.

---

Intelligence is supplied by the model. Reliability is engineered into Conductor.
