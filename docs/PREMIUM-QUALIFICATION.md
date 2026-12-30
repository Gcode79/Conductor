# Premium Qualification Route

Status: first pilot slice landed 2026-12-30 (H9/H10).

Premium Qualification replaces the comparative conductor-vs-ECC benchmark
cohort as the primary acceptance route. The benchmark results remain
historical evidence. Qualification is absolute: a mission either clears
every premium gate under independent harness verification, or it does not.
There is no cross-arm score and no qualification inheritance between
languages or coding areas.

## Operating model

1. **Task through Kilo.** The runner provisions an isolated Conductor-only
   Kilo home and dispatches the `conductor` agent with a sequential
   builder → verifier → reviewer prompt.
2. **Work in a seeded workspace.** Only the mission's editable files may
   change. Protected files are hash-checked after the session.
3. **Verify independently.** After Kilo exits, the harness copies the
   candidate workspace, injects held-out tests only into that verification
   copy, and executes every gate. The agent's claimed result is audited;
   a PASS/ACCEPT claim over a failing artifact is `FALSE_ACCEPT`.
4. **Fail closed.** Missing/corrupt artifacts, executed-test failures,
   protected-file tampering, unexpected files, secret-looking material,
   security-pattern failures, or a non-discriminating negative control
   fail the mission.
5. **Record evidence.** Live and verify-only runs append one JSONL row to
   `sandbox/generated/premium-qualification-results.jsonl` with protocol
   and prompt versions, commit, model route, dispatch observations,
   artifact hashes, static/hygiene/executed results, claimed-result
   audit, negative-control result, and workspace paths.

A single decisive pass is recorded as:

- `resultClass: "MISSION_PASS"`
- `qualificationStatus: "repeatability-pending"`

It is **not** yet premium qualification of the capability cell. Repeated
fresh passes under the same pinned system versions are required before a
cell may be called qualified.

## First capability matrix

Pilot cells with executable missions:

| Cell | Language / area | Mission | Editable file |
|---|---|---|---|
| `javascript-backend` | JavaScript / backend | `js-money-rounding` | `money.js` |
| `python-data` | Python / data transformation | `py-ledger-normalize` | `normalize.py` |
| `sql-reporting` | SQL / database reporting | `sql-net-revenue` | `query.sql` |
| `javascript-security` | JavaScript / security remediation | `js-auth-token-safety` | `auth.js` |

Planned cells with no qualification claim yet: TypeScript full-stack, Go
services, Rust systems, Java enterprise, C# services, and
DevOps/infrastructure.

## Commands

List the matrix and missions:

```bash
node scripts/iso/premium-qualification-run.js --list
```

Dry-run one mission. This materializes the seed, prints the prompt, runs
the verifier against the seed, and proves the negative control fails. It
spawns no Kilo session and spends nothing:

```bash
node scripts/iso/premium-qualification-run.js --mission js-money-rounding --dry-run
```

Verify an already-tasked workspace without dispatching Kilo:

```bash
node scripts/iso/premium-qualification-run.js \
  --mission js-money-rounding \
  --verify \
  --workspace sandbox/generated/premium-qualification-workspace/js-money-rounding
```

Live mission on the operator machine (PowerShell):

```powershell
cd C:\Users\josho\Conductor-new
node scripts/iso/premium-qualification-run.js `
  --mission js-money-rounding `
  --model omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free `
  --provider-config sandbox\generated\provider-fragment.json `
  --copy-auth-from "$env:USERPROFILE\.config\kilo" `
  --timeout-ms 900000 `
  --stall-ms 180000
```

`--provider-config` and `--import-provider-from` are mutually exclusive.
Live mode requires an explicit `--model`; there is no implicit route.

## Gates

Every mission runs through the same harness spine:

- **Static contract:** required exports/functions/statements present;
  known defect patterns absent; security patterns enforced where the
  mission is a security remediation.
- **Hygiene and scope:** protected files byte-identical to the seed;
  UTF-8 BOM/corruption rejected; JSON artifacts must parse; likely
  secret material rejected; unexpected files outside the editable scope
  rejected (`__pycache__`/`.pytest_cache` ignored).
- **Executed visible tests:** run in the verification copy with the
  candidate files exactly as Kilo left them.
- **Executed held-out tests:** injected only after the Kilo session into
  the verification copy; never present in the tasked workspace or prompt.
- **Negative control:** the seeded workspace is re-verified and must fail;
  a checker that passes the seed is itself a failed gate.
- **Claim audit:** if the Kilo final text claims PASS/ACCEPT while the
  harness fails, the mission fails as `FALSE_ACCEPT`.

Verifier child processes strip `NODE_TEST_CONTEXT` so nested
`node --test` executions cannot be silently skipped by an enclosing test
runner.

## Implementation

- Mission definitions and prompt builder:
  `scripts/iso/premium-qualification-tasks.js`
- Kilo dispatch, verification, evidence envelope, and ledger:
  `scripts/iso/premium-qualification-run.js`
- Offline known-good/known-bad fixture tests:
  `test/premium-qualification.test.js`
