# Kilo 7.11.2 permission semantics - canary evidence (2026-12-23)

Binary: `%USERPROFILE%\.vscode\extensions\kilocode.kilo-code-7.11.2-win32-x64\bin\kilo.exe`, version 7.11.2, compatible per the adapter window.
No Graphify invocation. No destructive command executed. No remote inference.

## Result 1 - configuration shape acceptance (`kilo config check`)

| Shape | Verdict | Runtime message |
|---|---|---|
| `permissions` (V2 array) | **REJECTED** | `V2 permissions are not supported by OpenCode V1. Use V1 "permission" rules` |
| `permission` map with pattern deny | ACCEPTED | `No config warnings.` |
| `permission` scalar (`bash: "deny"`) | ACCEPTED | `No config warnings.` |
| `permission` exact-name deny | ACCEPTED | `No config warnings.` |
| `permission` ask rule | ACCEPTED | `No config warnings.` |
| `permission` + `policies` (`tool.use`) | **REJECTED** | `Unrecognized key: policies` |

Evidence: `evidence/kilo-permission-canary-20261223/run-*-config-check.json`.

### Consequence

Kilo 7.11.2 is built on **OpenCode V1**, not V2. Two mechanisms available in OpenCode 2.6.7 are unavailable here:

1. The V2 `permissions` array is rejected outright.
2. The `policies` hard-deny (`tool.use`) is rejected as an unrecognized key.

Therefore a Graphify hard-deny cannot be expressed as a policy in Kilo. The only available form is a V1 `permission` deny rule:

```jsonc
"permission": { "bash": { "*": "allow", "graphify": "deny", "graphify *": "deny" } }
```

This is a permission rule, not a hard policy: it is subject to the same precedence as any other rule and can be overridden by a broader allow placed after it. Ordering matters and must be verified.

## Result 2 - enforcement canary: BLOCKED

The enforcement canary could not run. Kilo 7.11.2 would not register the loopback mock provider, so no tool call could be driven:

```
control: INCONCLUSIVE requests=0 tool=null exit=1
  Error: Model not found: canary-mock/canary
```

Attempts, all read-only and non-billable:

1. `providers` with `package` + `settings.baseURL` -> `Model not found`.
2. Added `canonical` and `modelID` -> `Model not found`.
3. `enabled_providers: ["canary-mock"]` -> still resolved default provider `apertis`.
4. Removed provider filters -> `Model not found`.
5. Deprecated singular `provider` with `npm` + `options.baseURL` -> `Model not found`.
6. Wrote config to both `~/.config/kilo/kilo.jsonc` and `~/.kilo/kilo.jsonc` -> `Model not found`.

Kilo's own log shows it only ever loads `providerID=apertis` and never reads the configured provider block. Stopped after six attempts rather than repeating a deterministic failure.

**Enforcement of V1 permission rules is therefore UNVERIFIED.** Schema acceptance is proven; runtime blocking is not.

## Remaining requirement for enforcement proof

Either:
- a Kilo-supported way to register a local OpenAI-compatible provider (needs Kilo documentation or an operator-supplied working example), or
- one approved zero-cost live dispatch with a `permission` deny rule on a harmless canary command, observing whether the tool call is refused.

The second is cheaper but requires the live-inference hold to be lifted for a single bounded run.
