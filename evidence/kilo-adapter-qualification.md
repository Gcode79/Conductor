# Kilo adapter - offline qualification evidence (2026-12-23)

Backend: `CONDUCTOR_BACKEND=kilo`. No remote inference dispatched. No process spawned against a provider.

## Suite

`npm test` 260/260 (220 pre-existing + 40 Kilo). `node --test test/kilo-adapter.test.js` 40/40.

## Live discovery (read-only, no dispatch)

```
discovery: {"ok":true,"source":"discovered","candidates":["kilocode.kilo-code-7.11.2-win32-x64","kilocode.kilo-code-7.10.0-win32-x64"]}
verify:    {"ok":true,"path":"...\\kilocode.kilo-code-7.11.2-win32-x64\\bin\\kilo.exe","version":[7,11,2],"source":"discovered"}
activePid: null
```

Version window: >= 7.11.0 and < 8.0.0. 7.10.0 and 6.x are refused as below minimum; 8.x as beyond the verified range.

## Requirement coverage

| Requirement | Test | Result |
|---|---|---|
| Executable discovery | `discoverKilo` explicit/discovered, missing path | PASS |
| Version compatibility | `versionCompatible` boundaries | PASS |
| Structured event parsing | JSONL parse, non-JSON diagnostics ignored | PASS |
| Named agent selection | `--agent` passed; defaults to role name | PASS |
| Genuine tool-use handling | `tool_use` -> test_executed / tool_executed | PASS |
| Artifact attribution and hashing | `producedByIdentityHash`, 64-char `contentHash`, `candidateHash` | PASS |
| Credential isolation | child env allowlist; `leakedSecrets` empty | PASS |
| Financial gate before process | denied route -> transport never called | PASS |
| Strict call budget | second dispatch refused, transport called once | PASS |
| Deadline | expired deadline refused pre-dispatch; mid-run kill | PASS |
| Cancellation / orphan prevention | `taskkill /T /F`, `cancelled` flag, `activePid` null | PASS |
| Error propagation | non-zero exit, typed stream error, transport rejection | PASS |
| Recovery classification | rate-limit and cancel recoverable; paid fallback failed | PASS |
| No implicit fallback | unset/unknown backend refused; backend mismatch throws | PASS |
| Synthetic approvals barred from production | `CONDUCTOR_ENV=production` denies `test-snapshot` | PASS |
| Runtime integration | full workflow accepted; financial refusal blocks | PASS |

## Architecture note

`src/` may not import `child_process` (enforced by `test/benchmarks.test.js`). The transport therefore lives at `scripts/iso/kilo-transport.js`, matching the existing OpenCode transport. `src/adapters/kilo-adapter.js` holds policy and evidence only.

## Not verified

- Live dispatch through Kilo (held: no approved zero-cost route).
- Kilo permission semantics equivalent to the OpenCode canary.
- ECC skills wiring into `kilo.jsonc` (config change not authorised).
