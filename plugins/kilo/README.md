# Conductor Kilo plugin — offline preview checkpoint

This is the initial native-shaped Kilo integration, not an installed or
operational plugin. The target is the previously identified Kilo 7.11.2 host;
its plugin SDK and native loading must be qualified on that version before
installation. Do not broaden the host matrix until Kilo works end to end.

The entry point is `conductor.js` (server export). It uses the host-provided
`@kilocode/plugin/tool` helper if available; absence is an explicit refusal.
There are no package dependencies or installation scripts. The adapter follows
the documented local JavaScript server plugin and custom tool interfaces:
https://kilo.ai/docs/automate/extending/plugins (reviewed 2026-12-26).
The documentation is current, not evidence for the installed version.

- `conductor_status` returns explicit offline status.
- `conductor_preview` invokes the existing intent classifier, capability
  matching, runtime planner and dependency scheduler. Each proposed step
  exposes the task-derived professional role and SOP/mandatory skill names where
  classification resolves. No skill activation, model selection, actual work,
  acceptance, or authorization is implied. Ambiguous steps retain the
  classification refusal rather than claiming a completed assignment.

Neither tool calls the host client, provider, shell or execution adapter;
neither writes configuration or ledger state. No automatic activation or
installation occurs. The server does not register provider, auth, permission,
chat, command or environment hooks. It cannot accept transport, authority,
policy, path, or model inputs. Zero provider contact refers to these tool
implementations, not inference independently performed by the Kilo host to
select a tool.

## Qualification and eventual installation

Do not add the plugin to existing Kilo configuration or run `kilo plugin` yet.
A separately authorized, isolated host fixture must first validate the exact
SDK API, no implicit package installation/network access, engine compatibility,
tool registration and namespacing, ECC coexistence, and removal without changing
existing configuration. Native host qualification is not possible in the
current Linux partial checkout. A native load is not an operational run.

The next functional increment must connect a verified engine invocation
boundary, then independently qualify the full workflow (including actual
premium role contracts, evidence, remediation and safe executor substitution).
It must reuse the existing production runner, protected controller, and broker
rather than execute through the host SDK directly. Operational execution stays
disabled until real host containment and separate zero-cost authorization.
