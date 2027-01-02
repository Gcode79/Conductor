# Kilo / ECC Integration Qualification — 2026-12-23

Runtime: Kilo 7.11.2 (`C:\Users\josho\.vscode\extensions\kilocode.kilo-code-7.11.2-win32-x64\bin\kilo.exe`).
Scope: non-billable. No live inference dispatched. No Graphify invocation. No OpenCode/Ollama restore.

## 1. Curated six-skill subset — PASS

- Subset: `config/kilo-skills/` (copies, ECC untouched at 293 skills).
- Profile: `config/kilo/conductor.kilo.jsonc` (isolated; production `~/.kilo/kilo.jsonc` untouched).
- Verifier: `scripts/iso/verify-kilo-subset.js` → `pass: true`.
  - `config check`: exit 0, "No config warnings."
  - resolved `skills.paths`: subset only.
  - file-backed skills: 6, names match, all from subset, `eccLeak: []`.
  - builtin skill: `kilo-config` (runtime-shipped, unavoidable, not ECC).
  - catalog: 1,873 chars vs 90,118 global (97.9% reduction).
  - production sha256 before/after: `867b97ce…` unchanged.

### Why the proposed global insertion was rejected

- `skills.paths` is documented as **additive** ("Additional paths to discover skills from").
- `kilo debug config` shows `~/.config/kilo/kilo.jsonc` (line 599) already declares
  `C:\Users\josho\ECC\skills`; global discovery resolves 350 skills, 293 from ECC.
- Inserting the ECC path into `~/.kilo/kilo.jsonc` would therefore duplicate 293 skills
  and add zero capability. `rollbacks/kilo-ecc-skills-20261223/proposed.diff` is
  superseded and must not be applied.

## 2. Mock provider registration — root cause isolated

Probes: `scripts/iso/kilo-provider-resolution.js` (4 variants, isolated homes, no dispatch).

| Layer | Result |
|---|---|
| config merge | `provider.canary-mock` survives into `kilo debug config` in all 4 probes |
| provider enablement | `enabled_providers: ["canary-mock"]` discarded → forced to `["omniroute","openrouter"]` |
| model selection | `model: canary-mock/canary` discarded → `omniroute/gemini/gemini-3.1-flash-lite` |
| registry lookup | `kilo models canary-mock` → `Provider not found: canary-mock` |
| dependency | `@ai-sdk/openai-compatible` absent from `~/.cache/kilo/packages` |

Decisive control probe (isolated home, config = `{model: canary-mock/canary, enabled_providers:[canary-mock]}`):
resolved `model` = `omniroute/gemini/gemini-3.1-flash-lite`, `enabled_providers` = `["omniroute","openrouter"]`,
`provider` keys empty, `skills.paths` undefined, `skill_path_origins` `[]`, `instruction_origins` `[]`.

Conclusion: no external config leaks into the isolated home; the omniroute values are built-in
defaults. A config-only custom provider cannot become active because its `npm` package is not
installed, so it never enters the runtime provider registry and `enabled_providers` validation
drops it. Registration requires installing the provider package (`kilo plugin …`) — a network
dependency install that is **not authorized**.

## 3. Preventive execution isolation — PASS (kernel-enforced)

`scripts/iso/job-object-runner.ps1` creates a Job Object, assigns the child with
`CREATE_SUSPENDED`, then resumes. Limits: `ACTIVE_PROCESS`, `PROCESS_MEMORY`, `JOB_MEMORY`,
`KILL_ON_JOB_CLOSE`, `DIE_ON_UNHANDLED_EXCEPTION`.

Canaries (`scripts/iso/job-object-canary.js`):

| Canary | Result |
|---|---|
| baseline, no job | grandchild spawn allowed (`blocked:false`) |
| job, `MaxProcesses=1` | grandchild spawn **blocked** (`blocked:true`, `error:UNKNOWN`) |
| job, `MaxProcesses=4` | grandchild spawn allowed (`blocked:false`) |
| job, 256 MB process ceiling | allocation failed at 192 MB (`blocked:true`) |
| job, `TimeoutMs=2000` | `timedOut=True`, job terminated, exit 124 |

This is preventive (kernel refuses the operation), not post-execution monitoring.
Not covered: network egress. Blocking egress needs a firewall/WFP rule (admin, system change)
and remains unauthorized.

## 4. Regression suite — PASS

`npm test` → `tests 260`, `pass 260`, `fail 0`, exit 0.

## 5. Remaining gates before one controlled live dispatch

1. **Financial**: no route passes the eligibility gate. Free labels, model listings and
   rate-limit headers are not financial authorization. Requires a zero-cost route with live
   provenance (`source: live-audit`, fresh `verifiedAt`).
2. **Provider registration**: install `@ai-sdk/openai-compatible` (or an equivalent local
   provider package) — network install, founder authorization required.
3. **Permission enforcement**: V1 `permission` shape is accepted by `config check` but runtime
   enforcement is still unproven. Job Object containment is a separate, demonstrated control.
4. **Network containment**: not implemented; requires an authorized firewall/WFP change.
5. **Operator authorization**: bounded dispatch (agent `build`, 120 s deadline, call budget 5,
   named provider/model) must be approved explicitly.

## Holds in force

Live inference, A/B/C comparative preflights, 27-trial benchmark, production release.
