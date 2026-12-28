# AGENTS.md — Conductor

Operating instructions for any AI agent or assistant working in this repository. These rules bind
automation exactly as they bind a human contributor. There is no exception for autonomy.

## Project shape

- Node.js >= 26, zero npm dependencies. `npm test` runs the suite in-process under the Node
  permission containment via `scripts/run-contained.js`, which launches
  `scripts/run-tests.js` in-process.
- `src/core/` is the orchestration engine; `src/adapters/` the execution adapters;
  `src/harness/` the benchmark and qualification harnesses.
- `scripts/iso/` holds isolation, broker and qualification tooling.
- `sandbox/` holds sandbox fixtures and harnesses; `evidence/` holds verification evidence;
  `baseline/freeze/` holds the frozen integrity manifest.

## Commands

```bash
npm test          # full suite, in-process, under containment
npm run demo      # six deterministic scenarios
npm run benchmark # synthetic ORC benchmark, simulated results only
npm run containment # runtime containment self-check
npm run cli -- --demo # CLI demo (also: npm run cli -- --help)
```

Integrity check:

```bash
sha256sum -c baseline/freeze/r10-successor-immutable.sha256
```

The r10 manifest is a frozen historical record: after the GitHub migration many
entries no longer verify on a fresh clone. `docs/INTEGRITY-SUCCESSOR.md` records the
deviation and the successor evidence chain for the current tree. Never regenerate the manifest to
make the check pass.

## Hard prohibitions

1. Do not dispatch live model inference, consume a qualification authorization, or contact a
   provider unless the operator has explicitly authorized that specific run.
2. Do not commit, print, stage or transmit a secret: keys, tokens, authorization artifacts,
   `.env` contents, connection strings.
3. Do not weaken containment, the financial ceiling, the call budget, the deadline, or the
   `TASK_NOT_AUTHORIZED` refusal.
4. Do not regenerate frozen manifests, modify the protected trust store under
   `C:\ProgramData\Conductor`, or alter ACLs outside an explicitly authorized operation.
5. Do not fabricate evidence, backdate commits, or mark an unexecuted test as passed.
6. Do not approve your own pull request or self-certify independent acceptance.
7. Do not introduce a license or a third-party dependency without explicit authorization.

## Reporting rules

- Report only what a tool result in the current session confirms. "Written but not verified" is
  the correct status for a file that was written and not exercised.
- Name the exact state reached: code written ≠ tests passing ≠ running locally ≠ deployed.
- When a check fails, report the failure first, with the command and its output.
- Never present a partial result as complete. Enumerate what remains outstanding.
- A reported `$0.00` is a reported figure. Do not restate it as proof that no charge occurred.

## Working style

- Minimal, focused changes in the existing style. No unrequested refactors or reformatting.
- Preserve exact formatting of files you edit.
- Read a file before patching it; never patch from a remembered version.
- If two attempts at the same fix fail, stop and re-diagnose rather than repatching.

## Escalation

Stop and ask the operator for: a genuine authorization boundary, a financial decision, a security
violation, a repository identity conflict, or an operation outside the authorized scope. Do not
ask for routine in-scope operations that the current directive already authorizes.
