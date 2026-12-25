# Checkpoint 0.2B-r24 — r23 acceptance and operator preparation

Date: 2026-12-24. Predecessor: r23, accepted here as the completed offline
qualification-preparation milestone. Status: operator preparation complete,
stopped at the operator approval boundary. No elevation, no production key
provisioning, no ACL application, no catalog refresh, no live dispatch, no route
activation, no production release, no frozen-manifest regeneration.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Verification

| Check | Command | Result |
| --- | --- | --- |
| Full suite | `npm test` | 535 tests, 535 pass, 0 fail, 56 suites, exit 0 |
| Protection and identity fixture (new) | `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/iso/anchor-protection-fixture-r24.ps1` | 17 checks, 17 pass, 0 fail, exit 0 |
| ACL fixture (r23, unchanged) | `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/iso/anchor-acl-fixture-r23.ps1` | 16 checks, 16 pass, 0 fail, exit 0 |
| Frozen manifest | `sha256sum -c baseline/freeze/r10-successor-immutable.sha256` | exit 1, 9867 OK, 3 FAILED (pre-existing set, unchanged) |

Manifest deviations, identical to r22 and r23 and not regenerated:

```
scripts/iso/file-broker.js
test/benchmarks.test.js
test/mechanical-limits.test.js
```

The new fixture is not covered by the frozen manifest, so it adds no deviation.
The 535-test baseline, the 16 ACL fixture checks, the five-call limit, the
120-second deadline and the existing financial safeguards are unchanged.

---

## 2. Acceptance

r23 is accepted as the completed offline qualification-preparation milestone on
the evidence reported in `docs/CHECKPOINT-0.2B-r23.md`.

The exact-route temporary qualification exception is accepted **in principle**.
It remains a separate module (`src/harness/qualification-exception.js`,
`976b29b7...`) reachable only from the anonymous branch of the broker. The
independent production financial eligibility policy is preserved unchanged:
`src/harness/route-eligibility.js` is still `0bcbc9ad...`, is not imported by the
exception, and still requires a provider-side zero-spend control plus
`quotaState === 'healthy'` and `noPaidFallback === true`. No production
eligibility was weakened, and none is weakened by this revision.

Acceptance in principle is not activation. The exception is not registered, not
activated, and cannot dispatch anything until the operator decisions in §7 are
settled.

---

## 3. Item 1 — protection of the key, the approval artifact and consumed-run records

### 3.1 Identities

| Role | Identity | SID | Notes |
| --- | --- | --- | --- |
| Authorization identity | `ASUSTUFLAPTOP\josho` | `S-1-5-21-1217730253-1453791920-2689643377-1001` | Writes the key, signs the artifact, owns the evidence objects. Member of local Administrators; this shell is non-elevated (`IsInRole(Administrator) = False`). |
| Broker identity | `ASUSTUFLAPTOP\josho` | same | The supervisor spawns `scripts/iso/file-broker.js` as the operator account, so the broker **is** the authorization identity. It must read the key to verify the MAC. |
| Workload identity | `WDAGUtilityAccount` | `S-1-5-21-1217730253-1453791920-2689643377-504` | The identity inside Windows Sandbox. The account exists and is currently disabled (no sandbox running). |
| Platform identity | `NT AUTHORITY\SYSTEM` | `S-1-5-18` | Full control on the protected objects. |

### 3.2 Demonstrated

`scripts/iso/anchor-protection-fixture-r24.ps1` (`95c68b7f...`) builds the
evidence layout under the operator temp directory — key, approval artifact,
consumed-run marker, and the two containing directories — with the r23
descriptor, then evaluates it. No production object is created and no elevation
is used.

| Check | Result |
| --- | --- |
| P1.1 | Key, artifact and marker each have inheritance removed |
| P1.2 | `evidence` and `qualification-consumption` directories have inheritance removed |
| P2.1 | No ACE on any of the five objects names a workload SID (`504`, `545`, `0`, `11`, `19`) |
| P2.2 | Workload effective rights on the key = `0x00000000` |
| P2.3 | Workload effective rights on the artifact = `0x00000000` |
| P2.4 | Workload effective rights on the consumed-run marker = `0x00000000` |
| P2.5 | Workload effective rights on the evidence directory = `0x00000000`, so no `FILE_DELETE_CHILD` and therefore no delete-by-parent |
| P3.1 | `CreateNew` refuses replacement of an existing key |
| P4.1 | The authorization/broker identity retains read = `0x001F01FF` |

P2.2–P2.5 are a **computed evaluation of the descriptor** (deny ACEs subtract,
allow ACEs add), not an empirical logon as the workload identity. They show what
the DACL grants, not what a live process was observed to do.

### 3.3 Not demonstrated — stated plainly

1. **On the host, the key is not protected from the workload agent.** The agent
   and the operator share one identity (`...-1001`). Any process of that account
   can read, replace or delete the key, the artifact and the markers, and no ACE
   this procedure writes can change that. The descriptor protects against the
   *sandbox* workload, not against the host agent.
2. **Replay protection is not enforced against a writer.** `consume()` relies on
   `O_EXCL` creating `evidence/qualification-consumption/<runId>.json`. That
   refuses a duplicate consumption and a concurrent second start. It does not
   refuse an actor that deletes the marker and replays the artifact, and the
   operator identity can delete it. Single use is therefore enforced against
   duplication, not against the account that owns the directory.
3. **The broker can read the key by construction.** MAC verification requires the
   key in the broker process, and the broker runs as the operator. A compromised
   agent can start its own broker with the same key.

### 3.4 Conclusion

Protection holds **across the sandbox boundary** and is **administrative on the
host**:

- structural: `evidence\` is not a mapped folder in
  `sandbox/conductor-live-qualification.wsb`, so the in-VM workload cannot reach
  the key, the artifact or the markers by path at all;
- descriptor: if it were reachable, the DACL grants the workload identity
  `0x00000000` on every object (P2.1–P2.5);
- residual: the host agent shares the operator identity and is not separated by
  any ACL.

Separating the host agent would require a distinct low-privilege identity for the
broker and the workload on the host (a new local account or a service identity).
That is a host identity change, is not authorized by this instruction, and is not
proposed here. Until it exists, the honest statement is: the key is protected
from the sandboxed workload, not from the host agent.

---

## 4. Item 2 — rollback identity reconciled with Windows filesystem identity

### 4.1 Finding

The r23 fixture (F3.3) and the r23 procedure (§3.4) both used the creation
timestamp as the rollback identity. That is not identity. A file can be deleted
and recreated with the recorded creation time restored, and the timestamp check
then passes on a different object.

Demonstrated: after delete, recreate and `SetCreationTimeUtc` to the recorded
value, the creation ticks match exactly (I2.1) while the file id differs (I2.2).

### 4.2 Correction

Identity is the Windows file id: volume serial number plus the 128-bit file id,
read with `GetFileInformationByHandleEx(handle, FileIdInfo = 18, ...)` on a
handle opened with `FILE_FLAG_BACKUP_SEMANTICS`. Both files and directories
resolve. The API is present on the installed PowerShell 5.1 through `Add-Type`
P/Invoke and needs no elevation.

Rollback rules, all fail-closed:

| Condition | Action |
| --- | --- |
| Path absent | report `ABSENT`, delete nothing |
| Identity cannot be established (handle open or query fails) | throw `IDENTITY_UNESTABLISHED`, delete nothing |
| Identity differs from the journal | throw `IDENTITY_MISMATCH`, delete nothing |
| Identity matches and content hash matches | delete that one object, non-recursively |

### 4.3 Demonstrated

| Check | Result |
| --- | --- |
| I1.1 | File id established, `volume:128-bit-id` form |
| I1.2 | Directory file id established |
| I2.1 | Replacement reproduces the recorded creation ticks |
| I2.2 | Replacement has a different file id |
| I3.1 | Rollback refuses deletion when the file id differs, and the object survives |
| I4.1 | Absent object is reported `ABSENT`, not deleted |
| I5.1 | Unchanged object with a matching file id is removed |
| I6.1 | Identity of a missing path cannot be established (null, never a guess) |

### 4.4 Consequence for the r23 procedure

`docs/OPTION-B-OPERATOR-PROCEDURE-r23.md` §3.4 must be read with this
substitution: "file identity recorded as creation ticks and re-verified before
rollback" becomes "file identity recorded as volume serial plus 128-bit file id
and re-verified before rollback; automatic deletion is refused when identity
cannot be established". The r23 document is preserved unchanged at its recorded
hash; this checkpoint is the correction of record.

---

## 5. Item 3 — procedures presented for separate operator approval

Neither procedure is executed, and neither is authorized by this instruction.

### 5.1 Elevated application to `C:\ProgramData\Conductor\anchor`

There is **no executable production script** for this target. The r23 fixture
demonstrates the mechanics on disposable objects only, and
`scripts/iso/harden-anchor-acl.ps1` (`1ea2d65e...`) targets
`baseline\accountability` and `baseline\freeze`, not `C:\ProgramData\Conductor`.
Authoring the production script is feature development and is not authorized
here. What can be approved now is the ordered procedure:

```powershell
# elevated, once, after separate approval
$parent = 'C:\ProgramData\Conductor'
$dst    = 'C:\ProgramData\Conductor\anchor'
$me     = 'ASUSTUFLAPTOP\josho'
$ls     = [System.Security.Principal.SecurityIdentifier]'S-1-5-19'

# 1. parent created with inheritance already removed: no writable interval
$sd = New-Object System.Security.AccessControl.DirectorySecurity
$sd.SetOwner((New-Object System.Security.Principal.NTAccount($me)))
$sd.SetAccessRuleProtection($true, $false)
$sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule('S-1-5-18','FullControl','ContainerInherit,ObjectInherit','None','Allow')))
$sd.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
[System.IO.Directory]::CreateDirectory($parent, $sd) | Out-Null

# 2. anchor directory: LOCAL SERVICE traverse + read-attributes only
$sd2 = New-Object System.Security.AccessControl.DirectorySecurity
$sd2.SetOwner((New-Object System.Security.Principal.NTAccount($me)))
$sd2.SetAccessRuleProtection($true, $false)
$sd2.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule('S-1-5-18','FullControl','ContainerInherit,ObjectInherit','None','Allow')))
$sd2.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($me,'FullControl','ContainerInherit,ObjectInherit','None','Allow')))
$sd2.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($ls, [System.Security.AccessControl.FileSystemRights]0x001000A0, 'None', 'None', 'Allow')))
[System.IO.Directory]::CreateDirectory($dst, $sd2) | Out-Null

# 3. confirm inheritance is gone and record the descriptor
icacls $parent /inheritance:r
icacls $dst    /inheritance:r
(Get-Acl $dst).Sddl
```

Remaining requirements, each already demonstrated on fixtures and each needing
the production script:

- durable journal created before the first object, updated atomically after each
  one, with `File.Replace($tmp, $journal, "$journal.bak")` once it exists and
  `File.Move` when it does not;
- file identity recorded as volume serial plus 128-bit file id (§4), re-verified
  before rollback, deletion refused when identity cannot be established;
- scheduled-task registration that tolerates an existing task name rather than
  failing or duplicating;
- rollback limited to objects the journal records as newly created,
  non-recursive, idempotent on a second pass;
- `Get-Acl` SDDL compared against the descriptor recorded at creation, failing on
  any difference rather than reporting success.

Residual trust, unchanged: the operator account is a member of the local
Administrators group, so an elevated process can defeat any ACE this procedure
writes. The store protects against non-elevated tampering, not against an
administrator.

### 5.2 Authorization-key provisioning

Order matters: protect the evidence objects **before** the key exists, so the key
and the consumption markers inherit a protected descriptor and there is no window
in which they are world-readable.

```powershell
# 1. protect the evidence directory first (non-elevated; owner may rewrite the DACL)
icacls evidence /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "ASUSTUFLAPTOP\josho:(OI)(CI)F"
icacls evidence /inheritance:r

# 2. write a 32-byte key, never echoed
node -e "require('fs').writeFileSync('evidence/qualification-authorization.key', require('crypto').randomBytes(32))"

# 3. write the artifact fields, then sign it
node -e "const fs=require('fs'),c=require('crypto'),a=require('./src/harness/qualification-authorization');const p='evidence/kilo-anonymous-pricing.json';const now=new Date();const exp=new Date(now.getTime()+3600000);const o={artifact:'kilo-anonymous-qualification-authorization',schemaVersion:1,runId:c.randomUUID(),status:'APPROVED',routeId:a.ROUTE_ID,providerModelId:a.PROVIDER_MODEL,endpoint:a.ENDPOINT,maxCalls:a.MAX_CALLS,deadlineMs:a.DEADLINE_MS,approvedAt:now.toISOString(),expiresAt:exp.toISOString(),pricingArtifact:'evidence/kilo-anonymous-pricing.json',pricingArtifactSha256:c.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),nonce:c.randomBytes(32).toString('hex')};const k=fs.readFileSync('evidence/qualification-authorization.key');o.mac=c.createHmac('sha256',k).update(a.canonical(o)).digest('hex');fs.writeFileSync('evidence/kilo-anonymous-qualification-authorization.json',JSON.stringify(o,null,2));console.log(o.runId)"

# 4. verify without consuming
node -e "const a=require('./src/harness/qualification-authorization');console.log(JSON.stringify(a.loadAuthorization()))"
```

Step 4 must print `"ok":true,"code":"AUTHORIZED"`. It does not create a
consumption marker; only `consume()` does, and only the broker and the supervisor
call it.

### 5.3 What approval would cover

Approving §5.1 covers one elevated run of the procedure above against
`C:\ProgramData\Conductor\anchor`, with the SDDL reconciliation and the journal
retained as evidence. Approving §5.2 covers creating the key and the signed
artifact at their fixed paths. Neither approval covers a live dispatch, a route
activation, a catalog refresh or a production release.

---

## 6. Item 4 — minimum ordered operator commands

### 6.1 Two blocking defects in the r23 execution path

Both are reported, not fixed: correcting them is a code or configuration change
and this instruction authorizes no further development.

**D1 — results directory mismatch.** The supervisor allocates and waits on
`sandbox/results/run-<runId>/` (`scripts/iso/qualification-run.js`,
`resultsDirFor`), while `sandbox/conductor-live-qualification.wsb` maps
`sandbox\results\live-1` to `C:\Conductor\results`, and
`sandbox/fixtures/live-entry-anonymous.ps1` writes its completion marker and
proof there. As configured, the supervisor would never see the marker and would
exit 9 with `COMPLETION_MARKER_ABSENT` after the deadline. Minimum correction:
point the second `MappedFolder` `HostFolder` at
`sandbox\results\run-<runId>`. The `.wsb` is not in the frozen manifest, so this
changes its recorded hash (`3a2305fa...`) but adds no manifest deviation.

**D2 — run id not propagated.** In LIVE+ANONYMOUS the broker refuses any request
whose `runId` is not the authorized run id (`RUN_ID_MISMATCH`,
`scripts/iso/file-broker.js:229`). `sandbox/fixtures/http-shim.js` forwards the
caller's body verbatim and sets only `id`, and Kilo's OpenAI client sends no
`runId`. Every dispatch would therefore be denied. Minimum correction: have the
shim add the authorized run id to the forwarded body, or have the broker accept
the run id from its own startup state for queue requests. Either is a code
change.

Until D1 and D2 are corrected, the ordered commands below run and fail closed at
correlation. That is the correct behaviour, and it is why no live run is
requested here.

### 6.2 Ordered commands

```powershell
# 1. fresh pricing evidence — requires catalog-refresh authorization, not granted here
node -e "const https=require('https'),fs=require('fs');https.get('https://ai-gateway.kilo.ai/api/v1/models',{headers:{accept:'application/json'}},r=>{const b=[];r.on('data',d=>b.push(d));r.on('end',()=>{const buf=Buffer.concat(b);const at=new Date().toISOString();fs.writeFileSync('evidence/kilo-anonymous-catalog-'+at.replace(/[:.]/g,'')+'.json',buf);const j=JSON.parse(buf.toString('utf8'));const list=j.data||j.models||[];const m=list.find(x=>x&&x.id==='nvidia/nemotron-3.5-super-vl:free');if(!m){console.error('MODEL_ABSENT');process.exit(1)}const p=m.pricing||{};const n=v=>{const x=Number(v);return Number.isFinite(x)?x:null};const i=n(p.prompt),o=n(p.completion);if(i===null||o===null){console.error('PRICING_NOT_NUMERIC');process.exit(1)}fs.writeFileSync('evidence/kilo-anonymous-pricing.json',JSON.stringify({source:'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',retrievedAt:at,maxAgeMs:86400000,models:[{routeId:'kilo/nvidia/nemotron-3.5-super-vl:free',providerModelId:'nvidia/nemotron-3.5-super-vl:free',inputPricePerMillion:i,outputPricePerMillion:o}]},null,2));console.log('PRICING_OK '+i+' '+o)})}).on('error',e=>{console.error('FETCH_FAILED '+e.message);process.exit(1)})"

# 2. gate the pricing file through the single reviewed evaluator
node -e "const t=require('./src/harness/kilo-provider-transport'),fs=require('fs');console.log(JSON.stringify(t.evaluateAnonymousPricingEvidence(JSON.parse(fs.readFileSync('evidence/kilo-anonymous-pricing.json','utf8')))))"

# 3. protect the evidence objects, then provision the key and sign the artifact
#    (commands in §5.2, steps 1-4)

# 4. point the sandbox at the authorized run directory and the anonymous entry
#    (D1: HostFolder -> sandbox\results\run-<runId>; LogonCommand -> live-entry-anonymous.ps1)

# 5. one controlled live qualification, then launch the sandbox inside the window
node scripts/iso/qualification-run-r23.js
```

Step 2 must print `"ok":true`. Step 3 step 4 must print `"code":"AUTHORIZED"`.
Step 5 exit codes: 0 correlated, 7 authorization refused, 8 results directory
refused, 9 launch or correlation failure.

Timing risk, stated because it cannot be fixed inside the fixed limits: the
broker's 120-second deadline starts when the supervisor spawns it, and the
sandbox must boot, start the shim and complete the Kilo run inside that window.
A cold sandbox boot consumes a large part of it.

### 6.3 Stop conditions

Stop and report, without retrying, on: any authorization refusal code; a
non-empty results directory; `RUN_ID_MISMATCH`; `PRICING_EVIDENCE_UNAVAILABLE`;
any nonzero or ambiguous cost in a provider response; quota exhaustion or 429;
`BROKER_SURVIVED`; any change to the production eligibility module or the route
registry.

---

## 7. Preservation

| Artifact | SHA-256 |
| --- | --- |
| `baseline/accountability/verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `baseline/freeze/r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` |
| `src/harness/route-eligibility.js` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `src/harness/qualification-authorization.js` | `23f80c1c2726ef55312608cdc20533496f135eae4aa811f3c6e461e35e4c014d` |
| `src/harness/qualification-exception.js` | `976b29b7f5a484f563fdc810346f62c8a72d525f3eca543fd3db3894bcbf940c` |
| `scripts/iso/anchor-acl-fixture-r23.ps1` | `d5a6a10803d0619d3ff34f0671ebe528c5655e945927428eea526d0251dd3e21` |
| `scripts/iso/harden-anchor-acl.ps1` | `1ea2d65ecc2887229f7a7142d56212d10ef223e673c8dd121072c84ae4d26a6a` |
| `sandbox/conductor-live-qualification.wsb` | `3a2305fafe7a287b9c0d0036e56ba9486c40941d3243cc35fa8128610e35cd1c` |
| `sandbox/fixtures/http-shim.js` | `b8bceda3f4abcd67dfc951ebac262c651fefa39b0739acc6a62c5b936fd78db5` |
| `docs/OPTION-B-OPERATOR-PROCEDURE-r23.md` | unchanged |

New in this revision:

| File | SHA-256 |
| --- | --- |
| `scripts/iso/anchor-protection-fixture-r24.ps1` | `95c68b7f20ec1ff83bd91c6940f64cee1900e18ea92301d64a0802cb9780ee59` |
| `docs/CHECKPOINT-0.2B-r24.md` | this document |

No existing file was modified. `harden-anchor-acl.ps1` was not executed.

Absent, as required: `evidence/kilo-anonymous-pricing.json`,
`evidence/kilo-anonymous-qualification-authorization.json`,
`evidence/qualification-authorization.key`,
`evidence/qualification-consumption/`, `C:\ProgramData\Conductor`.

---

## 8. Operator decisions required

1. Approve or reject the exact-route temporary exception, and authorize or refuse
   provisioning of the HMAC key at `evidence/qualification-authorization.key`.
2. Approve the elevated Option B application separately (§5.1), if it is wanted at
   all, and authorize authoring of the production script it needs.
3. Authorize the catalog refresh that produces fresh pricing evidence (§6.2 step
   1), then provision the pricing file and the signed artifact (§5.2).
4. Record data-use consent (NVIDIA trial terms; `mayTrainOnYourPrompts: true`).
5. Authorize correction of D1 and D2, without which a live run cannot correlate.
6. Authorize exactly one live run, with the phrase "yes, run that command".

Until 1, 3, 5 and 6 are settled, the qualification path is complete but
unexecutable, and that is the intended state.

---

## 9. Not authorized by this revision

Elevation; ACL application to `C:\ProgramData\Conductor`; production key
provisioning; catalog refresh; route activation; live or paid inference;
production release; registry activation; frozen-manifest regeneration; the
27-trial benchmark; any further feature development.
