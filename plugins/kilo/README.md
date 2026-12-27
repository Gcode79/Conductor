# Conductor Kilo plugin — offline rehearsal checkpoint

This is the initial native-shaped Kilo integration, not an installed or
operational plugin. The reported installed host is now Kilo 7.11.3. The exact
7.11.2 and 7.11.3 release sources have been reviewed; neither is native-qualified.
Native loading must be qualified on the actual installed version before installation. The sole authorized host is the existing Kilo Code VS Code
extension inside Abacus. A standalone Kilo CLI is neither required nor
an authorized target. Do not install it, run it, or use its absence as a
qualification failure. Do not broaden the host matrix until the extension
works end to end.

The entry point is `conductor.js` (server export). The exact reviewed release
tool registries accept plain JSON Schema property definitions without the
`@kilocode/plugin/tool` helper. Conductor now returns those definitions directly
and validates arguments itself. It imports no SDK and has no package dependencies
or installation scripts. See the
[SDK-free source reconciliation](../../docs/acceptance/kilo-sdk-free-reconciliation.md).
Host-initiated dependency installation is a separate unresolved loading concern.

## Per-instance options

The source-reviewed host passes plugin options as the second server argument.
Accepted options are `enabled` (boolean, default true), `mode` (offline or
operational, default offline), and `maxDispatches` (integer 1–12, default 12).
Operational requests are explicitly downgraded to offline. This is a limit
on synthetic rehearsal calls only, not permission to dispatch a model.
Invalid or unknown options disable work while leaving diagnostic status
available. A disabled instance refuses preview and rehearsal; settings are
snapshotted at initialization. The host's global configuration is not read
or mutated. No host event or config hook is used as an authority source.
The same fixed/test-only execution and trust restrictions apply.

The legacy Windows plugin source and its disposition
are documented in the
[Windows source reconciliation](../../docs/acceptance/windows-plugin-source-reconciliation-20261227.md).
Keep source handoffs and disposable review artifacts below the project root
in `evidence/reconciliation/`; they are ignored by Git. Do not use external
temporary folders for Conductor artifacts or move existing Kilo/ECC config,
credentials or the separately protected OS trust root.

- `conductor_status` returns explicit offline status.
- `conductor_preview` invokes the existing intent classifier, capability
  matching, runtime planner and dependency scheduler. Each proposed step
  exposes the task-derived professional role and SOP/mandatory skill names where
  classification resolves. No skill activation, model selection, actual work,
  acceptance, or authorization is implied. Ambiguous steps retain the
  classification refusal rather than claiming a completed assignment.

- `conductor_rehearse` runs the actual core workflow with the fixed deterministic
  mock adapter, but only in an explicitly isolated process already started with
  `CONDUCTOR_TEST_MODE=1`. It never sets that flag, invokes the host model, or
  accepts caller-selected transport, credentials, policy, budget, or workspace.
  It returns the observed professional contract digests and a verified,
  local ledger identity bound to the exact offline preview digest (not a source-tree
  attestation). The response distinguishes that synthetic candidate identity
  from the objective digest; ledger metadata is checked against both. The ledger lives in a new child of
  the repository's existing evidence directory. A missing skill blocks the
  actual workflow; a single active run, maximum 12-call ceiling (per-instance options can only reduce it) and abort/deadline
  checks constrain the mock execution. Its verdict is synthetic only.

The server exposes an async disposal hook that closes admission, cancels
active synthetic rehearsal and waits for pending work to settle.
No tool calls the host client, provider or shell. Status and preview do not write
ledger state; rehearsal writes only its new local evidence directory. No tool
changes configuration. No automatic activation or
installation occurs. The server does not register provider, auth, permission,
chat, command or environment hooks. It cannot accept transport, authority,
policy, path, or model inputs. Zero provider contact refers to these tool
implementations, not inference independently performed by the Kilo host to
select a tool.

## Qualification and eventual installation

Do not add the plugin to existing Kilo configuration or invoke `kilo plugin`.
The explicit read-only extension inspection described in
[the extension inspection procedure](../../docs/acceptance/kilo-extension-inspection-20261226.md)
can identify the selected installed extension without executing it or reading
its configuration. It is not a native plugin load or operational authority.
The exact v7.11.2 and v7.11.3 upstream sources confirm the server/tool/dispose interfaces
and also shows that local plugin discovery can request SDK dependency
installation. See [source contract and lifecycle evidence](../../docs/acceptance/kilo-extension-source-contract-20261226.md) and
[7.11.3 source reconciliation](../../docs/acceptance/kilo-extension-7.11.3-reconciliation.md).
A separately authorized, isolated host fixture must first validate the exact
JSON Schema registry path, no implicit package installation/network access, engine compatibility,
tool registration and namespacing, ECC coexistence, and removal without changing
existing configuration. Native host qualification is not possible in the
current Linux partial checkout. A native load is not an operational run.
The pinned host exposes a no-inference tool-ID catalog route; see
[the native catalog qualification procedure](../../docs/acceptance/kilo-native-catalog-verification.md)
for an isolated three-snapshot registration/removal comparison. The offline
comparison checks supplied IDs only and cannot establish their provenance.

The offline rehearsal now invokes the existing core engine. The next functional
increment must connect an independently protected operational invocation
boundary, then independently qualify the full workflow (including actual
premium role contracts, evidence, remediation and safe executor substitution).
It must reuse the existing production runner, protected controller, and broker
rather than execute through the host SDK directly. Operational execution stays
disabled until real host containment and separate zero-cost authorization.
