# Professional contract hardening — offline evidence

Parent: d35b19d69165ea0e6d12c1f1cb317ee30756e11e.

Five adverse controls reproduced against the preceding contract implementation:
substituted/altered SOP; foreign logical-role operations; mutable nested contract;
foreign SOP with recomputed digest; mandatory context overflow. Changes to the
existing non-frozen contract module require the canonical registered SOP,
carry its complete mandatory fields, apply the actual dispatch role's policy
authority, retain architectural constraints as mandatory context, reject invalid
or insufficient context budgets, freeze nested contract data, and verify SOP and
role consistency after checking the digest. Two additional tests cover malformed
budget and narrowed actual dispatch grants. A digest is not a signature; the
checks do not authenticate arbitrary externally fabricated records.

## Executed verification

Linux Node v24.24.0, partial source checkout (source and repository ECC skill
instruction blobs independently checked with git hash-object). No installed
Windows Kilo/ECC settings were read. The hardening tests use explicitly synthetic
skills; the existing professional-execution test uses the repository skill
instruction files, not Windows installed skill qualification.

- RED: 0/5 passed, all 5 intended defect controls failed.
- GREEN: 7/7 hardening controls; existing professional-execution 20/20.
- Combined 141/141, 0 failures/skips in a single Node process under permission
  flags (seven suites: issuer, deployment, provisioning, replay, plugin,
  contract hardening, professional execution).

Command from the partial checkout root:

    env -i PATH="$PATH" CONDUCTOR_TEST_MODE=1 CONDUCTOR_SKILL_ROOTS="$PWD/skills" node --permission --allow-fs-read="$PWD" --allow-fs-write="$PWD/evidence" --allow-fs-write="$PWD/test/fixtures" -e 'for(const name of ["controller-issuer","deployment-composition","provisioning-transaction","replay-store-hardening","kilo-plugin-preview","execution-contract-hardening","professional-execution"])require("./test/"+name+".test.js")'

Not the full canonical regression, real model execution, native Kilo plugin load
or host qualification. Task decomposition and specialized model selection remain
separate work. No historical pins or configurations changed, no live inference,
no credential access, no host provisioning, no independent self-acceptance.
