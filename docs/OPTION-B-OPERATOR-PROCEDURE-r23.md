# Option B — Operator Procedure r23 (corrected)

Supersedes the r21 procedure for the four operational blockers only. The r20 and
r21 procedures are preserved unchanged at their recorded hashes.

Scope of this revision: financial authorization, operator authorization, protected
trust store, qualification execution. Nothing here authorizes elevation, ACL
application, catalog refresh, route activation, live inference or production
release.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 0. What changed and why

| Blocker | r21 state | r23 correction |
| --- | --- | --- |
| Financial authorization | A general `PREVENTIVE_REMOTE` allowance would have accepted an unverified paid-fallback guarantee | Exact-route, temporary qualification exception in a separate module; production eligibility untouched |
| Operator authorization | Caller-influenced artifact path, no schema, no single use | HMAC-authenticated artifact at a fixed path, strict schema, strict dates, exact bindings, UUID run id, atomic single-use consumption |
| Protected trust store | Procedure used an API absent from the installed PowerShell and a recursive rollback | API-compatible calls verified on the installed PowerShell, durable journal, file identity, non-recursive rollback, disposable-fixture demonstration |
| Qualification execution | Results directory reused, cleanup not guaranteed, run id not bound | Fresh per-run directory, absence preconditions, `try/finally` cleanup, sanitized environment, one run id across all evidence |

---

## 1. Financial authorization — exact-route temporary exception

### 1.1 Separation from production eligibility

`src/harness/route-eligibility.js` is **not imported and not modified** by the
exception. Its recorded SHA-256 is
`0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a`, unchanged.

Production continues to require all of:

- a provider-side zero-spend control from `PREVENTIVE_REMOTE_CONTROLS`
  (`provider-zero-spend-key-cap`, `nonbillable-credential`, `account-zero-spend-lock`);
- `quotaState === 'healthy'`;
- `noPaidFallback === true`.

The exception module `src/harness/qualification-exception.js` grants nothing to
production. It is reachable only from the anonymous branch of the broker.

### 1.2 What the exception accepts

One exact route, one exact provider model, one exact endpoint:

- route `kilo/nvidia/nemotron-3.5-super-vl:free`
- provider model `nvidia/nemotron-3.5-super-vl:free`
- endpoint `https://ai-gateway.kilo.ai/api/v1`

It additionally requires a registry record carrying
`providerSidePreventiveControl: 'anonymous-free-model-only-gateway'` and
`boundedAnonymous: true`, a consumed operator authorization, and fresh pricing
evidence bound to the authorization by artifact hash.

Limits may only be lowered: `maxCalls <= 5`, `deadlineMs <= 120000`.

### 1.3 What the exception does not claim

The granted verdict reports, and must be quoted with, these values:

```
assurance.providerDocumentedNonbilling : DOCUMENTED
assurance.runtimeEnforcement          : UNVERIFIED
assurance.quotaHealth                 : UNKNOWN
assurance.paidFallbackGuarantee       : UNKNOWN
```

Provider documentation is not runtime enforcement. No quota health and no
paid-fallback guarantee are asserted anywhere in this path.

### 1.4 Pricing evidence

`evidence/kilo-anonymous-pricing.json` is **absent** and is not created by any
script in this revision. Until the operator provisions it, anonymous dispatch
fails closed with `PRICING_EVIDENCE_UNAVAILABLE`. The file must satisfy the single
reviewed pricing evaluator in `src/harness/kilo-provider-transport.js`
(`source`, `retrievedAt`, `maxAgeMs`, one unambiguous model record with numeric
zero input and output prices).

---

## 2. Operator authorization

### 2.1 Fixed paths

| Object | Path |
| --- | --- |
| Artifact | `evidence/kilo-anonymous-qualification-authorization.json` |
| HMAC key | `evidence/qualification-authorization.key` |
| Consumption markers | `evidence/qualification-consumption/<runId>.json` |

No path is taken from a request, an argument or an environment variable. The CLI
`scripts/iso/qualification-run-r23.js` refuses any argument with
`ARGUMENTS_REFUSED` and exit 7.

### 2.2 Strict schema

Exactly these keys, no more and no fewer:

```
artifact, schemaVersion, runId, status, routeId, providerModelId, endpoint,
maxCalls, deadlineMs, approvedAt, expiresAt, pricingArtifact,
pricingArtifactSha256, nonce, mac
```

Validation order and refusal codes:

| Check | Code |
| --- | --- |
| Key set differs from the required set | `AUTHORIZATION_SCHEMA` |
| `artifact` / `schemaVersion` wrong | `AUTHORIZATION_SCHEMA` |
| `status !== 'APPROVED'` | `AUTHORIZATION_STATUS` |
| `runId` not a v4 UUID | `AUTHORIZATION_RUN_ID` |
| route / model / endpoint mismatch | `AUTHORIZATION_ROUTE`, `AUTHORIZATION_MODEL`, `AUTHORIZATION_ENDPOINT` |
| `maxCalls !== 5` or `deadlineMs !== 120000` | `AUTHORIZATION_LIMITS` |
| `pricingArtifact` not the fixed relative path | `AUTHORIZATION_PRICING_PATH` |
| `pricingArtifactSha256` / `nonce` / `mac` not 64 lowercase hex | `AUTHORIZATION_PRICING_HASH`, `AUTHORIZATION_NONCE`, `AUTHORIZATION_MAC` |
| HMAC mismatch | `AUTHORIZATION_MAC` |
| Date not strict `YYYY-MM-DDTHH:MM:SS[.mmm]Z` | `AUTHORIZATION_DATE` |
| `expiresAt <= approvedAt` | `AUTHORIZATION_DATE` |
| `now < approvedAt` | `AUTHORIZATION_NOT_YET_VALID` |
| `now >= expiresAt` | `AUTHORIZATION_EXPIRED` |
| Key file absent or shorter than 32 bytes | `AUTHORIZATION_KEY_UNAVAILABLE`, `AUTHORIZATION_KEY_WEAK` |
| Marker already exists | `AUTHORIZATION_REPLAY` |

The MAC is HMAC-SHA256 over a canonical, key-sorted serialization of every field
except `mac`, compared with `timingSafeEqual`.

### 2.3 Single use

`consume()` creates `evidence/qualification-consumption/<runId>.json` with
`O_EXCL`. A second attempt for the same run id is `AUTHORIZATION_REPLAY`. The
marker's existence is the guarantee; the flush is best effort because Node's
permission model disables `fsync`.

### 2.4 Operator commands

Provision (operator only, outside this procedure's authority):

```
# 1. write a 32-byte key, never echoed
node -e "require('fs').writeFileSync('evidence/qualification-authorization.key', require('crypto').randomBytes(32))"

# 2. write the artifact with the fields above, then sign it
node -e "const a=require('./src/harness/qualification-authorization');const fs=require('fs');const p='evidence/kilo-anonymous-qualification-authorization.json';const o=JSON.parse(fs.readFileSync(p,'utf8'));delete o.mac;const k=fs.readFileSync('evidence/qualification-authorization.key');o.mac=require('crypto').createHmac('sha256',k).update(a.canonical(o)).digest('hex');fs.writeFileSync(p,JSON.stringify(o,null,2))"
```

Verify without consuming:

```
node -e "const a=require('./src/harness/qualification-authorization');console.log(JSON.stringify(a.loadAuthorization()))"
```

---

## 3. Protected trust store

### 3.1 Installed PowerShell compatibility

Installed: **Windows PowerShell 5.1.26100.10248, Desktop edition**.

| API | Status on 5.1 | Use |
| --- | --- | --- |
| `[System.IO.FileSystemAclExtensions]` | **absent** | must not be used |
| `Directory.CreateDirectory(String, DirectorySecurity)` | present | create protected directory with DACL at creation |
| `FileStream(String, FileMode, FileSystemRights, FileShare, Int32, FileOptions, FileSecurity)` | present | create protected file with DACL at creation |
| `File.Replace(src, dst, backup)` | present, **rejects a null backup** | journal update; use `File.Move` when the journal does not yet exist |
| `New-ScheduledTaskPrincipal` / ScheduledTasks module | present | task registration |

### 3.2 Owner

Setting the owner to `BUILTIN\Administrators` fails without elevation with
"This security ID may not be assigned as the owner". Non-elevated fixtures must
use the current user as owner. In production the owner change is elevated-only and
must be recorded as such.

### 3.3 Disposable-fixture demonstration

`scripts/iso/anchor-acl-fixture-r23.ps1` runs entirely under the operator's temp
directory. It creates no `C:\ProgramData` object, applies no production ACL and
requires no elevation.

```
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/iso/anchor-acl-fixture-r23.ps1
```

Result: **16 checks, 16 pass, 0 fail, exit 0.**

Covered: parent and anchor inheritance removed; owner is the current user; LOCAL
SERVICE holds traverse and read-attributes only on the directory and
`0x00120089` on the file, which excludes delete, write-DAC, write-owner,
write-data, append, write-EA, write-attributes and delete-child while including
read-data; exactly four files; `CreateNew` refuses an existing file; the journal
records six objects with target pre-existence; file identity (creation ticks) is
stable for every object; rollback removes four files and two directories
non-recursively; a second rollback is a no-op; a content change is detected by
hash; owner-to-Administrators is refused without elevation.

### 3.4 Production application (not authorized here)

Target `C:\ProgramData\Conductor\anchor`. Requirements the procedure must satisfy
when it is authorized:

- `icacls <path> /inheritance:r` before any grant, because `BUILTIN\Users` confers
  `0x001201BF` on `C:\ProgramData` and LOCAL SERVICE inherits it;
- LOCAL SERVICE: traverse and read-attributes on the directory, read on the file,
  nothing else;
- durable journal created before the first object and updated atomically after
  each one, with `File.Replace(..., "$journal.bak")` once it exists;
- file identity recorded as creation ticks and re-verified before rollback;
- scheduled-task registration that tolerates an existing task name;
- rollback limited to objects the journal records as newly created, non-recursive,
  and idempotent;
- `Get-Acl` SDDL reconciled against the expected descriptor, failing on any
  difference rather than reporting success.

Residual trust, stated plainly: the operator account is a member of the local
Administrators group, so an elevated process can defeat any ACE this procedure
writes. The store protects against non-elevated tampering, not against an
administrator.

---

## 4. Qualification execution

### 4.1 Preconditions, all fail-closed

- a valid, unexpired, correctly signed authorization that has not been consumed;
- a results directory `sandbox/results/run-<runId>/` that does not exist or is
  completely empty — a pre-existing `proof.txt`, `live-anonymous-done.txt` or any
  queue entry is `RESULTS_DIR_NOT_EMPTY`;
- no caller-supplied path, route, budget or deadline.

### 4.2 Broker

`scripts/iso/file-broker.js`, LIVE + ANONYMOUS only:

- consumes the authorization once at startup, before reading the queue; refusal
  exits 7;
- refuses any request whose `runId` is not the authorized run id
  (`RUN_ID_MISMATCH`);
- applies the exact-route exception instead of the production gate for anonymous
  dispatch; credential dispatch still uses the production gate;
- records `runId` on every audit entry, allow and deny alike.

### 4.3 Supervisor

`scripts/iso/qualification-run.js`:

- sanitized environment: only an allow-list of OS variables survives; anything
  matching `API_KEY`, `APIKEY`, `_TOKEN`, `TOKEN$`, `SECRET`, `PASSWORD`,
  `PASSWD`, `CREDENTIAL`, `_AUTH$`, `AUTH_PATH` or `PROXY` is dropped and reported;
- broker started with `CONDUCTOR_BROKER_MODE=LIVE`,
  `CONDUCTOR_KILO_AUTH_MODE=anonymous`, `CONDUCTOR_ALLOWED_PURPOSES=primary`,
  `CONDUCTOR_MAX_CALLS_PER_RUN=5`, `CONDUCTOR_DEADLINE_MS=120000`;
- `try/finally` stops the broker on success, timeout, launch failure and
  correlation failure; a surviving broker is reported as `BROKER_SURVIVED`;
- correlation requires every audit entry to carry the same run id, the completion
  marker to read `done`, and `proof.txt` to read `OK`.

### 4.4 Negative controls

Negative controls are evaluated from the audit trail and the queue state of the
single authorized run. No additional live dispatch is made to demonstrate a
refusal.

### 4.5 Command

```
node scripts/iso/qualification-run-r23.js
```

Exit codes: 0 correlated, 7 authorization refused, 8 results directory refused,
9 launch or correlation failure.

---

## 5. Stop conditions

Stop and report, without retrying, on: any authorization refusal code; a
non-empty results directory; `RUN_ID_MISMATCH`; `PRICING_EVIDENCE_UNAVAILABLE`;
any nonzero or ambiguous cost in a provider response; quota exhaustion or 429;
`BROKER_SURVIVED`; any change to the production eligibility module or the route
registry.

## 6. Not authorized by this procedure

Elevation; ACL application to `C:\ProgramData\Conductor`; catalog refresh; route
activation; live or paid inference; production release; registry activation;
frozen-manifest regeneration; the 27-trial benchmark.
