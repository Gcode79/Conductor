# Engineering authorization authority and pinned pricing window

Parent: 4beec4cb66324ed78fe3bca4c1d9e1d3b71d7ea5.
This change is an offline protocol increment, not operational qualification.

The earlier controller descriptor and controller authorization use Ed25519,
but the production engineering authorization still used an HMAC with the
same historical protection key. The engineering runner now requires
`conductor.engineering-authorization/2` for operational trust. The entire
canonical engineering contract is Ed25519-signed (except its enclosing digest
and signature), with key identity derived from the public SPKI bytes. Its
digest includes the signature and remains the controller authorizationId
binding. The fixed protected public verification material is passed from the
trust-root resolver; the runner does not accept a caller-supplied operational
public or private key. Legacy /1 HMAC authorization is available only for
synthetic validation, without changing historical fixtures or evidence.

A separate regression demonstrated that a legitimately re-signed contract
could extend the catalog freshness window while preserving the pinned catalog
ID and digest. Retrieval timestamp, maximum age, expiry, ID and digest now
match the existing pinned values exactly. No evidence was refreshed, replaced,
or extended, and no pricing or provider request was made. The existing
transport gate still needs its own preventive zero-cost evidence; an
engineering authorization does not by itself confer financial eligibility.

## Verification

Six new controls verified with generated in-memory synthetic Ed25519
keypairs and fixed historical time: refusal of symmetric operational authority,
refusal of extended pricing even with a proper signature, exact asymmetric
positive control, alternate public/private/symmetric material refused, altered
signed fields refused despite rehashing, and exact existing catalog expiry.
The original implementation failed all six controls (two behavior defects,
four missing /2 API controls). After correction: 6/6 passed.

Local CI diagnostic now includes this suite: **182/182 passed**, zero failures,
zero skips. The existing production-runner and trust-boundary suites under
the same Linux partial-checkout/permission conditions as the parent produced
99 tests, 90 pass, 9 fail, exit 1; failures 37, 38, 39, 47, 48, 49, 50, 57,
58 are the previously reproduced child-process and Windows-path environment
failures. No test was disabled and no Windows full regression was claimed.

No key files were created, historical pins regenerated, host settings changed,
provider dispatch executed or interlock lifted. Historical HMAC protection and
containment records, independent host bootstrap, complete trust-root inventory,
controller process/launch binding, and native Kilo integration remain separate
requirements.
