# Extension host source contract and lifecycle — offline evidence

Parent: `f04420a657e14a0ca145e5605b9891de247e4332`.

The upstream Kilo release tag v7.11.2 resolves to commit
`162fb5f87d7eae6a20ab92a45e65e8c0d4420633`. The exact source, rather than
a newer documentation example or ECC manifest resemblance, was reviewed:

- [Extension manifest](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/kilo-vscode/package.json):
  extension ID kilocode.kilo-code, version 7.11.2, main ./dist/extension.js.
- [Plugin package](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/plugin/package.json):
  version 7.11.2, explicit ./tool export. The existing Conductor import
  targets this entry. Its availability in the installed runtime is unverified.
- [Plugin interfaces](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/plugin/src/index.ts)
  and [tool interface](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/plugin/src/tool.ts):
  server hook, tool definitions, AbortSignal in the tool context and an
  optional async dispose hook are present.
- [Plugin service](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/opencode/src/plugin/index.ts):
  invokes the server hook and executes dispose on instance finalization.

The candidate now implements the async lifecycle hook. On disposal it closes
admission, aborts the bounded synthetic rehearsal and waits for pending
rehearsal promises to settle. Tool calls after disposal are refused. Individual
host abort signals are combined with the lifecycle cancellation signal;
malformed abort context is refused. There is no provider or host-client call,
configuration mutation, shell invocation, or operational enablement.
Mock tool tests do not verify AbortSignal.any support in the actual installed
extension runtime, SDK module resolution or real host finalization.

## Native activation remains blocked

The exact release source also exposes an important side effect of local
plugin discovery, not controlled by the Conductor plugin itself:

- [Config loading](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/opencode/src/config/config.ts)
  calls the local-plugin dependency installer when applicable.
- [Plugin dependency handling](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/opencode/src/kilocode/config/plugin-deps.ts)
  checks for a file:// plugin spec and requests installation of the Kilo
  plugin SDK in the corresponding config directory.
- [Plugin loader](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/opencode/src/plugin/loader.ts)
  and [entry resolution](https://github.com/Kilo-Org/kilocode/blob/162fb5f87d7eae6a20ab92a45e65e8c0d4420633/packages/opencode/src/plugin/shared.ts):
  local paths can load a package directory or a file; local file plugins do
  not receive the npm compatibility check. A manifest engine declaration
  therefore does not enforce the extension support range.

Do not register or start the candidate in the existing extension/profile.
Absence of a dependency declaration in Conductor does not prove that the
host will avoid dependency installation or file writes. The next native
qualification must use the actual existing VS Code extension in a separately
authorized, disposable, externally offline profile/project, with the
installed SDK provenance checked, and compare before/after config and cache
inventories. It must verify no standalone Kilo CLI, unapproved package
installation, provider requests, or persistent changes to existing ECC or
Kilo configuration. If those constraints cannot be established, refuse
the test; do not turn on operational execution.

## Evidence

Linux Node v24.24.0, restricted dependency-free local diagnostic CI:
202 tests, 202 passed, zero failed/cancelled/skipped/TODO, child exit 0,
CI_DIAGNOSTIC_PASS. Three added tests exercise closed admission, repeat
disposal, per-instance isolation, active mock cancellation, host abort and
malformed abort context. This is source-level compatibility and offline
lifecycle evidence, not native-extension, Windows containment or independent
acceptance. The canonical Node 26 Windows gate was not run.
