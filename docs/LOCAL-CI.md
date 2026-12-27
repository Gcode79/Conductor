# Local CI quality gate (Conductor Beta 0.2B)

Use the checked-in dependency-free Node runner on development checkpoints. No
GitHub Actions workflow, hosted runner, cloud service, background task, package
installation, hook registration, or changes to existing Kilo/ECC/provider
configuration are necessary or authorized by this implementation. It is
manual/opt-in and exits nonzero on refusal or failed checks; a separately
authorized local CI scheduler may invoke the same entry point in the future.

## Commands

From the checkout root:

    node scripts/ci/local-quality.js --plan
    node scripts/ci/local-quality.js --diagnostic

The plan is read-only. Diagnostic mode runs thirteen fixed offline suites under the
Node permission model, with writable paths limited to checkout-local evidence
and test fixtures. The tests use repository skill instructions rather than the
installed Kilo/ECC environment. It excludes the Windows-dependent production
and trust-boundary suites and does not evaluate Git integrity. A diagnostic
pass is not a full regression, independent acceptance, or native host test.

For the canonical gate, use a clean, disposable Windows checkout, Node >= 26,
local Git with the immutable checkpoint commit
`accfce3fc8f0d714238d591a6cc2fca628b99b45`, the approved existing Kilo
configuration read scope, and actual externally established network isolation.
Do not use the production checkout or enable a provider to run CI.

    node scripts/ci/local-quality.js --canonical --confirm-isolated

The confirmation flag is an operator assertion, not proof of OS containment.
The runner will not establish that isolation, edit firewall or ACL policy,
create identities, retrieve credentials, provision keys, or install software.
Node's child-process permission is necessary for existing regression fixtures;
it is not a security sandbox for arbitrary child processes. Keep the entire
test host offline; never pass production authorization artifacts into tests.

## Canonical checks

1. Require Windows and supported Node, Git checkout root, local checkpoint
   commit, clean index/worktree, and no assume-unchanged/skip-worktree entries.
2. Verify the frozen inventory's Git blob, compare changed paths against the
   immutable checkpoint including deletion/rename, and refuse new pinned-path
   changes. This preserves the recorded baseline rather than erasing known
   historical deviations; it does not requalify those deviations. No manifest
   regeneration or source rewrite. Check the new diff for whitespace errors
   and syntax-check changed JavaScript files with Node.
3. Execute the existing, unchanged in-process test runner, in permission mode,
   with the existing Windows repository and Kilo read scopes. No allow-net,
   shell interpolation, npm download, inherited provider secrets, NODE_OPTIONS,
   or trust overrides. The subprocess receives an allowlisted environment.
4. Require a complete, consistent test summary, exit zero, at least the 1,543
   historically observed tests, zero failures/cancellations/TODOs, and exactly
   the one documented permission-mode shim skip. New unexplained skips fail.
5. Verify HEAD and tracked checkout remain unchanged; disposable test evidence
   may remain in the checkout. Output structured counts and result codes, not
   raw test output (which might contain sensitive data). Preserve raw logs
   separately using the existing canonical procedure if needed for review.

No new third-party lint/coverage tool has been installed. Syntax checking,
whitespace checking, frozen-path checking and test outcomes are the current
gates. Coverage and type-check gates are not claimed. The runner does not
grant benchmark or operational authorization, toggle the trust interlock,
approve a checkpoint, publish, or contact a model.

## Historical verification of the initial implementation

Linux Node v24.24.0, partial checkout: eight CI control tests passed, ten
focused suites reported **176/176 passed**, zero failed/skipped, exit 0.
The canonical command refused Linux before running Git or tests
(`CI_WINDOWS_REQUIRED`, exit 1). The actual repository frozen inventory
was inspected separately: 9,870 parsed entries, no malformed or duplicate
paths, and no pin for the three new CI files. The canonical Windows gate and
its real Git checkout inspection have not yet been executed. No hosted runner
was registered. This is an offline quality-tooling checkpoint, not a host or
operational acceptance result.
