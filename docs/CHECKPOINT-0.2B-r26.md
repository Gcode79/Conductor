# Checkpoint 0.2B-r26 — development freeze and operator execution preparation

Date: 2026-12-24. Predecessor: r25, accepted as the completed offline
implementation milestone. Status: development frozen, operator execution prepared,
stopped at the final operator approval boundary. No gated operation was executed.

Commercial positioning, unchanged: **"Intelligence is supplied by the model.
Reliability is engineered into Conductor."**

---

## 1. Freeze

General development is frozen as of this checkpoint. No new development phase is
initiated. The only change in this revision is the scheduled-task ownership guard
in §2, required by the operator's own constraint that no existing task may be
overwritten without verified ownership and explicit authorization.

Preserved and re-verified:

| Check | Command | Result |
| --- | --- | --- |
| Full suite | `npm test` | 546 tests, 545 pass, 0 fail, 1 skipped, 56 suites, exit 0 |
| Store fixture | `... anchor-store-fixture-r25.ps1` | 26 checks, 26 pass, exit 0 |
| Protection fixture | `... anchor-protection-fixture-r24.ps1` | 17 checks, 17 pass, exit 0 |
| ACL fixture | `... anchor-acl-fixture-r23.ps1` | 16 checks, 16 pass, exit 0 |
| Frozen manifest | `sha256sum -c baseline/freeze/r10-successor-immutable.sha256` | exit 1, 9867 OK, 3 FAILED (pre-existing, unchanged) |

The 535 original tests all still pass. The one skip is the shim's HTTP case, which
is skipped only because the suite runs under `--permission` without `--allow-net`;
it passes unconfined (11/11). Manifest deviations remain exactly
`scripts/iso/file-broker.js`, `test/benchmarks.test.js`,
`test/mechanical-limits.test.js`, not regenerated.

The temporary anonymous qualification exception design is accepted. Production
financial eligibility is unchanged: `src/harness/route-eligibility.js` is still
`0bcbc9ad...` and still requires a provider-side zero-spend control plus
`quotaState === 'healthy'` and `noPaidFallback === true`. Host-agent isolation
remains unqualified, as recorded in r25 §7.

---

## 2. Scheduled-task ownership guard

`scripts/iso/provision-anchor-store.ps1` previously called
`Register-ScheduledTask -Force` unconditionally, which would overwrite any
existing task of that name. That is now refused.

Ownership is verified on both dimensions before any write:

| Existing task state | Behaviour |
| --- | --- |
| absent | registered |
| one task, same principal as the store owner and same action target | updated in place |
| one task, either check fails | `TASK_OVERWRITE_REFUSED`, nothing written |
| one task, either check fails, `-AuthorizeTaskOverwrite` supplied | replaced |
| more than one task of that name | `TASK_DUPLICATE`, nothing written |

A duplicate is never created, and a denial from the platform is still reported as
a step rather than swallowed.

Not verified: the refusal branch cannot be exercised without elevation, because
creating the pre-existing task requires the same privilege that registration
needs. The fixture therefore verifies the reported-denial path and the
no-duplicate outcome, not an actual overwrite refusal. That remains unverified
until an elevated run.

---

## 3. Script under review

`scripts/iso/provision-anchor-store.ps1`, SHA-256
`972d6bc70113bbf53db7c7c3439684d2cc43f22b03940c9c4fc6a0f67d3b8f68`, 321 lines.
Presented in full in the accompanying reply.

### 3.1 Exact dry-run invocation

Non-elevated, mutates nothing, exits 0:

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\Users\josho\Conductor\Beta-0.2A\scripts\iso\provision-anchor-store.ps1"
```

Expected: `D1` target, `D2` `production=True elevated=False apply=false (dry run,
nothing mutated)`, `D3` journal path, `D4` owner and SID, `D5` plan, then
`"code": "DRY_RUN"` with `"mutated": false`.

### 3.2 Proposed production invocation

Elevated, once, after separate approval:

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\Users\josho\Conductor\Beta-0.2A\scripts\iso\provision-anchor-store.ps1" -Apply -AuthorizeProduction -EmitJson
```

Expected: `A0` journal created, `A1` parent, `A2` anchor, `S-Conductor` and
`S-anchor` descriptors reconciled, then `"code": "PROVISIONED"` and exit 0. Any
`FAIL` line yields exit 1 `VERIFICATION_FAILED`.

Journal default: `C:\ProgramData\provision-journal.json`, outside the tree it rolls
back. Rollback, if ever needed, is
`-Rollback -AuthorizeProduction` from an elevated shell, non-recursive and
identity-verified.

---

## 4. Sequential operator commands

Each step is gated. Nothing below is executed. Steps 1, 2, 4, 7 and 8 each need
their own authorization; a bare "yes" does not authorize a gated step.

### Step 1 — Limited host-trust acceptance

Record the decision that the store protects against the sandboxed workload and not
against the host agent (r25 §7). No command. This is the operator's written
acceptance that the residual host-agent trust is accepted for the trial, and it is
the precondition for steps 2 and 3.

### Step 2 — Protected-store deployment

```powershell
# elevated
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "C:\Users\josho\Conductor\Beta-0.2A\scripts\iso\provision-anchor-store.ps1" -Apply -AuthorizeProduction -EmitJson
```

Verify afterwards, non-elevated:

```powershell
icacls "C:\ProgramData\Conductor\anchor"
(Get-Acl "C:\ProgramData\Conductor\anchor").Sddl
```

### Step 3 — Trial-specific HMAC key provisioning

Protect the evidence objects before the key exists, then write the key without
echoing it:

```powershell
cd "C:\Users\josho\Conductor\Beta-0.2A"
icacls evidence /inheritance:r /grant:r "SYSTEM:(OI)(CI)F" "ASUSTUFLAPTOP\josho:(OI)(CI)F"
node -e "require('fs').writeFileSync('evidence/qualification-authorization.key', require('crypto').randomBytes(32))"
```

### Step 4 — One authorized catalog refresh

Exactly one request, no retry:

```powershell
cd "C:\Users\josho\Conductor\Beta-0.2A"
node -e "const https=require('https'),fs=require('fs');https.get('https://ai-gateway.kilo.ai/api/v1/models',{headers:{accept:'application/json'}},r=>{const b=[];r.on('data',d=>b.push(d));r.on('end',()=>{const buf=Buffer.concat(b);const at=new Date().toISOString();fs.writeFileSync('evidence/kilo-anonymous-catalog-'+at.replace(/[:.]/g,'')+'.json',buf);console.log('CATALOG_OK bytes='+buf.length+' at='+at)})}).on('error',e=>{console.error('FETCH_FAILED '+e.message);process.exit(1)})"
```

### Step 5 — Pricing evidence validation

```powershell
cd "C:\Users\josho\Conductor\Beta-0.2A"
node -e "const fs=require('fs'),g=require('glob');const f=g.sync('evidence/kilo-anonymous-catalog-*.json').sort().pop();const j=JSON.parse(fs.readFileSync(f,'utf8'));const list=j.data||j.models||[];const m=list.find(x=>x&&x.id==='nvidia/nemotron-3.5-super-vl:free');if(!m){console.error('MODEL_ABSENT');process.exit(1)}const p=m.pricing||{};const n=v=>{const x=Number(v);return Number.isFinite(x)?x:null};const i=n(p.prompt),o=n(p.completion);if(i===null||o===null){console.error('PRICING_NOT_NUMERIC');process.exit(1)}fs.writeFileSync('evidence/kilo-anonymous-pricing.json',JSON.stringify({source:'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models',retrievedAt:new Date().toISOString(),maxAgeMs:86400000,models:[{routeId:'kilo/nano/nvidia/nemotron-3.5-super-vl:free',providerModelId:'nvidia/nemotron-3.5-super-vl:free',inputPricePerMillion:i,outputPricePerMillion:o}]},null,2));console.log('PRICING_OK '+i+' '+o)"
node -e "const t=require('./src/harness/kilo-provider-transport'),fs=require('fs');console.log(JSON.stringify(t.evaluateAnonymousPricingEvidence(JSON.parse(fs.readFileSync('evidence/kilo-anonymous-pricing.json','utf8')))))"
```

The second command must print `"ok":true`. The `routeId` value must be taken from
`src/harness/qualification-authorization.js` `ROUTE_ID` rather than typed by hand;
if it differs, the artifact will be refused `ROUTE_MISMATCH`.

### Step 6 — Synthetic data-use consent

Record the operator's consent to the NVIDIA trial terms, including
`mayTrainOnYourPrompts: true`, as a dated evidence file. No command; this is a
written decision, and it is a precondition for step 8.

### Step 7 — Signed single-use authorization

```powershell
cd "C:\Users\josho\Conductor\Beta-0.2A"
node -e "const fs=require('fs'),c=require('crypto'),a=require('./src/harness/qualification-authorization');const p='evidence/kilo-anonymous-pricing.json';const now=new Date();const exp=new Date(now.getTime()+3600000);const o={artifact:'kilo-anonymous-qualification-authorization',schemaVersion:1,runId:c.randomUUID(),status:'APPROVED',routeId:a.ROUTE_ID,providerModelId:a.PROVIDER_MODEL,endpoint:a.ENDPOINT,maxCalls:a.MAX_CALLS,deadlineMs:a.DEADLINE_MS,approvedAt:now.toISOString(),expiresAt:exp.toISOString(),pricingArtifact:'evidence/kilo-anonymous-pricing.json',pricingArtifactSha256:c.createHash('sha256').update(fs.readFileSync(p)).digest('hex'),nonce:c.randomBytes(32).toString('hex')};const k=fs.readFileSync('evidence/qualification-authorization.key');o.mac=c.createHmac('sha256',k).update(a.canonical(o)).digest('hex');fs.writeFileSync('evidence/kilo-anonymous-qualification-authorization.json',JSON.stringify(o,null,2));console.log(o.runId)"
node -e "const a=require('./src/harness/qualification-authorization');console.log(JSON.stringify(a.loadAuthorization()))"
```

The second command must print `"ok":true,"code":"AUTHORIZED"` and does not consume
the authorization. Record the printed run id; it is needed for step 8.

### Step 8 — Exactly one controlled live qualification

```powershell
cd "C:\Users\josho\Conductor\Beta-0.2A"
node scripts/iso/qualification-wsb.js --run-id <runId>
node scripts/iso/qualification-run-r23.js
```

Then launch the generated configuration inside the readiness window:

```powershell
& "C:\Windows\System32\WindowsSandbox.exe" "C:\Users\josho\Conductor\Beta-0.2A\sandbox\generated\conductor-live-qualification-<runId>.wsb"
```

Exit codes: 0 correlated, 7 authorization refused, 8 results directory refused,
9 launch or correlation failure. The supervisor waits up to 300 s for
`sandbox-ready.txt` before the broker's 120-second window opens.

### Step 9 — Cleanup and final evidence review

```powershell
cd "C:\Users\josho\Conductor\Beta-0.2A"
powershell.exe -NoProfile -NonInteractive -Command '"node=" + @(Get-Process node -EA 0).Count + " kilo=" + @(Get-Process kilo -EA 0).Count + " sandbox=" + @(Get-Process WindowsSandbox* -EA 0).Count + " vmwp=" + @(Get-Process vmwp -EA 0).Count'
ls sandbox/results/run-<runId>
sha256sum -c baseline/freeze/r10-successor-immutable.sha256 > "$TEMP/x.log" 2>&1; echo "IMM_EXIT=$? ok=$(grep -c ': OK$' "$TEMP/x.log") failed=$(grep -c ': FAILED$' "$TEMP/x.log")"
```

Confirm: no sandbox or broker process survives, the run directory holds the audit,
proof and completion marker, the manifest still shows 9867 OK and the same 3
deviations, and the consumption marker exists for exactly one run id.

---

## 5. Stop conditions

Stop and report, without retrying, on: any authorization refusal code; a non-empty
results directory; `RUN_ID_MISMATCH`; `PRICING_EVIDENCE_UNAVAILABLE`; any nonzero
or ambiguous cost in a provider response; quota exhaustion or 429;
`BROKER_SURVIVED`; `TASK_OVERWRITE_REFUSED`; any change to the production
eligibility module or the route registry.

---

## 6. Preservation

| Artifact | SHA-256 |
| --- | --- |
| `baseline/accountability/verifier-registry.anchor.json` | `4e587d78daadfa62bc5b8fce67dcfe5ca436f89d05e75d095ffae48b6ffd2b1a` |
| `baseline/freeze/r10-successor-immutable.sha256` | `be6ae3f3ca2b452391be99730306801ee62eac0cb7a98dc1942108b68ce33301` |
| `src/harness/route-eligibility.js` | `0bcbc9ad6daa333d8c38d1f2e02b3ddb57d5ef5d5430b311c4e49867a9f5a24a` |
| `src/harness/qualification-authorization.js` | `23f80c1c2726ef55312608cdc20533496f135eae4aa811f3c6e461e35e4c014d` |
| `src/harness/qualification-exception.js` | `976b29b7f5a484f563fdc810346f62c8a72d525f3eca543fd3db3894bcbf940c` |
| `sandbox/fixtures/http-shim.js` (frozen) | `b8bceda3f4abcd67dfc951ebac262c651fefa39b0739acc6a62c5b936fd78db5` |
| `sandbox/fixtures/live-entry.ps1` (frozen) | `916a68a1f53f3236ce833a954778b7bdd41f4da54589d989d034668a09a18980` |
| `sandbox/conductor-live-qualification.wsb` | `3a2305fafe7a287b9c0d0036e56ba9486c40941d3243cc35fa8128610e35cd1c` |
| `scripts/iso/qualification-run.js` | `eeb4ccf7237ea2f97974e8a2a09d6a2af1e228d506599343ee36cc024cbe53b3` |
| `scripts/iso/file-broker.js` | `2fa016b5ba5eb1c2ec08bb62c349b7c31090d1de1fd7b5b7813a93c6e8839711` |
| `scripts/iso/qualification-wsb.js` | `dfe90e1e986860abf54b9da0f35192243e8f9df3823c40b16f1138ae0740ab1e` |
| `scripts/iso/anchor-store-fixture-r25.ps1` | `3a17ed179e4a935d05e3f1a08797a18b76a79e2f60119cfae8f5313822c5dd8a` |
| `scripts/iso/anchor-protection-fixture-r24.ps1` | `95c68b7f20ec1ff83bd91c6940f64cee1900e18ea92301d64a0802cb9780ee59` |
| `scripts/iso/anchor-acl-fixture-r23.ps1` | `d5a6a10803d0619d3ff34f0671ebe528c5655e945927428eea526d0251dd3e21` |
| `scripts/iso/harden-anchor-acl.ps1` (not executed) | `1ea2d65ecc2887229f7a7142d56212d10ef223e673c8dd121072c84ae4d26a6a` |

Changed in this revision:

| File | SHA-256 |
| --- | --- |
| `scripts/iso/provision-anchor-store.ps1` | `972d6bc70113bbf53db7c7c3439684d2cc43f22b03940c9c4fc6a0f67d3b8f68` |

New in this revision:

| File | SHA-256 |
| --- | --- |
| `docs/CHECKPOINT-0.2B-r26.md` | this document |

Absent, as required: `evidence/kilo-anonymous-pricing.json`,
`evidence/kilo-anonymous-qualification-authorization.json`,
`evidence/qualification-authorization.key`,
`evidence/qualification-consumption/`, `C:\ProgramData\Conductor`,
`sandbox/generated/`.

---

## 7. Not authorized by this revision

Elevation; ACL application to `C:\ProgramData\Conductor`; key provisioning;
catalog refresh; route activation; live or paid inference; production release;
registry activation; frozen-manifest regeneration; the 27-trial benchmark; any
further development phase.
