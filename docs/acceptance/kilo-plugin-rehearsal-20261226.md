# Kilo plugin workflow rehearsal and handoff privacy — offline evidence

Parent: a58cac8428b83c35c55e858416fc58a49956454d.

The native-shaped tool now invokes the actual existing core runtime with a
fixed deterministic mock adapter, strictly opt-in to an already isolated
test-mode process. It never changes the process environment, accepts a live
transport/model/authorization from the request, calls the host SDK client,
or contacts a provider. It returns actual observed contract digests and
the digest of the local ledger after verifying the ledger's hash chain and
terminal state. It prevents concurrent rehearsal within the plugin process
and bounds simulated dispatches at the adapter boundary including substeps.
It is not operational inference or an independent acceptance result.

During the first positive rehearsal, the ledger was observed to contain a
synthetic raw objective marker in completed_marker.payload.handoff.objective,
despite the runtime's intent-hash-only run metadata. The non-frozen handoff
module was corrected to persist the SHA-256 objective binding. The original
objective continues to reach authorized in-memory dispatch via the runtime.
Existing raw-objective handoffs remain historical evidence; current handoff
validation refuses their reuse, and no prior ledger is rewritten. This fixes
the specific handoff leak, not a general assertion that any possible adapter
output contains no sensitive data.

## Executed verification

Linux Node v24.24.0, partial checkout, repository skill instruction files,
not the Windows installed ECC/Kilo skill environment. Initial RED: module
missing. First execution: 6/7 passed; the raw objective assertion failed.
After correcting the handoff: 7/7 rehearsal tests passed, including end-to-end
mock execution, actual ledger verification, refusal without test-mode opt-in,
missing skill denial, blocked extra request fields, concurrency, and abort.
13 handoff-contract tests pass (11 existing, 2 new).
Combined focused regression: 161 passed, 0 failures, 0 skipped.

From the partial checkout root:

    env -i PATH="$PATH" CONDUCTOR_TEST_MODE=1 CONDUCTOR_SKILL_ROOTS="$PWD/skills" node --permission --allow-fs-read="$PWD" --allow-fs-write="$PWD/evidence" --allow-fs-write="$PWD/test/fixtures" -e 'for(const name of ["controller-issuer","deployment-composition","provisioning-transaction","replay-store-hardening","kilo-plugin-preview","execution-contract-hardening","professional-execution","handoff-contract","kilo-plugin-rehearsal"])require("./test/"+name+".test.js")'

Native host loading/SDK compatibility, genuine Windows containment,
operational authorization, full Node 26 Windows regression, real-model work,
and independent acceptance remain unverified. No existing configuration,
credential, historical pin, or interlock changed. No host deployment, provider
inference, or new package installation occurred. The disposable synthetic
ledger files are not committed.
