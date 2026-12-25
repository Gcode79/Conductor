# Checkpoint 0.2B-r30 — financial preflight activation

Date: 2026-12-24. Predecessor: r29, accepted as the controlled provisioning
outcome. Status: preflight complete, stopped before the single live
qualification. No inference, no production routing, no registry change.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Operational qualification accepted

The LOCAL SERVICE operational verifier-component qualification is accepted on the
r29 evidence: exit 0, 56 checks, 56 passed, 0 failed, under the real
`NT AUTHORITY\LOCAL SERVICE` token.

Both probe evidence sets are now preserved in the project:

| Set | File | SHA-256 |
| --- | --- | --- |
| `20261224T122444Z` (first run) | `orchestrator-summary.json` | `e301dc46219be5acbab695c6a5f0d47bfff7f0318bd9cbec35741b5e0e49fb40` |
| | `probe-result.json` | `85561dbcc41c93969994b9903e8ed53ae0fb7f82c84687b23780410d44c3c50b` |
| `20261224T122733Z` (corrective run) | `orchestrator-summary.json` | `8b8674771bd8f28cbd91cd39fb4a01d4b6d5d40a481d0da0004b2f2bc54df283` |
| | `probe-result.json` | `61b139915cd57cf79f71fda240d1a87a4d9ca8a7c92f1bf7d9118b5c3002695c` |
| | `verifier-result.json` | `3a72beead3230b93f1015cf398cbd741e4239c41d58aa25b9ea6f3ad1648510a` |
| | `negative-control.json` | `194913897bb407f3e43fe2c267705e962c4dce303310e38d68f417a51c6b6c01` |

Limited host-trust model accepted **exclusively** for this isolated qualification
trial. Production host-agent independence remains unqualified: the agent and the
operator share identity `…-1001`, and no ACL separates them.

---

## 2. Catalog refresh — one request

| Field | Value |
| --- | --- |
| Method | `GET https://ai-gateway.kilo.ai/api/v1/models` |
| Authentication | none |
| Requests issued | 1 |
| Retries | 0 |
| Redirects | none (`location` absent) |
| Status | 200 |
| Bytes | 644,042 |
| SHA-256 | `923a36f41fed7bb543ef6b12bf61530dd0bc20a47e29a02ca08c15f33bc3c686` |
| Retrieved | `2026-12-24T12:30:36.809Z` |

Artifacts: `evidence/kilo-anonymous-catalog-2026-12-24T123036809Z.json` and
`.headers.txt`. No inference, no credentials, no paid fallback.

---

## 3. Pricing validation

The catalog contains 480 models and **two** Nemotron matches:

| id | pricing |
| --- | --- |
| `nvidia/nemotron-3.5-super-vl` | prompt `0.0000002`, completion `0.0000005`, cache-read `0.00000004` |
| `nvidia/nemotron-3.5-super-vl:free` | prompt `0`, completion `0` |

Only the exact `:free` id is the approved route. The paid variant is a different
model and was not used. `evidence/kilo-anonymous-pricing.json` was written from the
exact match only, with `inputPricePerMillion: 0`, `outputPricePerMillion: 0`,
`isFree: true`, `mayTrainOnYourPrompts: true`, and the catalog digest bound in
`catalogSha256`.

`evaluateAnonymousPricingEvidence` returned:

```json
{ "ok": true, "eligible": false, "scope": "INPUT_OUTPUT_ONLY",
  "routeId": "kilo/nvidia/nemotron-3.5-super-vl:free",
  "providerModel": "nvidia/nemotron-3.5-super-vl:free",
  "retrievedAt": "2026-12-24T12:30:36.809Z" }
```

**`eligible: false` is the evaluator's own verdict and is reported as such.**
Pricing evidence establishes input/output price only. It does not establish
eligibility, and this checkpoint does not claim it does. Eligibility for the
anonymous route rests on the separately accepted temporary exception, not on this
file.

---

## 4. HMAC key provisioned

Protection was limited to the specific trial objects. The `evidence` directory
inheritance was **not** removed, per the r27 correction:
`EVIDENCE_DIR_PROTECTED_UNCHANGED=False` (still inheriting, as before).

| Object | State |
| --- | --- |
| `evidence/qualification-authorization.key` | exists, 32 bytes, `protected=True`, owner `ASUSTUFLAPTOP\josho` |
| key SDDL | `O:…-1001G:…-1001D:P(A;;FA;;;SY)(A;;FA;;;…-1001)` |
| `evidence/qualification-consumption/` | exists, `protected=True` |
| consumption SDDL | `O:…-1001G:…-1001D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;…-1001)` |

The key was generated with `RandomNumberGenerator`, written through a
`FileStream` with the descriptor applied at creation, and the buffer cleared. The
key value was never printed, logged or transmitted.

---

## 5. Authorization payload prepared, not activated

Staged at `evidence/kilo-anonymous-qualification-authorization.PENDING.json`.
The active path `evidence/kilo-anonymous-qualification-authorization.json` does
**not** exist, and `evidence/qualification-consumption/` holds **0** markers.

| Binding | Value |
| --- | --- |
| runId | `0c7f289f-6e42-4bb3-a5fc-b94050a104c8` |
| routeId | `kilo/nvidia/nemotron-3.5-super-vl:free` |
| providerModelId | `nvidia/nemotron-3.5-super-vl:free` |
| endpoint | `https://ai-gateway.kilo.ai/api/v1` |
| maxCalls | 5 |
| deadlineMs | 120000 |
| pricingArtifactSha256 | `7243211c6abd54dcecfda0e61dcae4542265cbf52164f514d2bad0e5f350a7b5` |
| approvedAt | `2026-12-24T12:32:05.406Z` |
| expiresAt | `2026-12-24T13:32:05.406Z` |
| mac | `89e4da321c88712cb726d987f05e602b184378c876ffeb62b1cc77b0d1a47409` |

`loadAuthorization({ artifactPath: staging })` returned
`{"ok":true,"code":"AUTHORIZED","consumed":false}`. Validation does not consume;
only `consume()` writes a marker, and it was not called.

The payload expires one hour after approval. If approval is not given within that
window, the staged payload must be regenerated rather than reused.

---

## 6. Preservation

| Check | Result |
| --- | --- |
| `npm test` | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Frozen manifest | exit 1, 9867 OK, 3 FAILED (pre-existing, unchanged) |
| Production route registry | unmodified |
| `src/harness/route-eligibility.js` | `0bcbc9ad…`, unmodified |
| Trust store | unmodified, four hashes unchanged |
| OmniRoute / Kilo | untouched, still running |
| Scheduled tasks | none registered |

---

## 7. Outstanding operator decisions

1. Synthetic data-use consent (NVIDIA trial terms; `mayTrainOnYourPrompts: true`).
2. Permission to execute the single live qualification, with the run id above.

Until both are given, no dispatch occurs.

---

## 8. Not authorized by this revision

Inference; production routing activation; registry modification; financial
safeguard weakening; protected configuration changes; credential provisioning
beyond the trial key; further development.
