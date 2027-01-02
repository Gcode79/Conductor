# Claims-to-evidence register (C-100)

Recorded: 2027-01-01. Rule: every public claim in this repository traces to
a recorded measurement or artifact; no claim of universal compatibility,
production readiness, or demonstrated token savings is made beyond
available evidence. The live comparative benchmark (C-010) and overhead
measurement (C-020) remain operator-gated — until they close, any savings
or superiority wording is prohibited, and the README says so explicitly.

Scope of inventory: the public entry surfaces `README.md`, `docs/INDEX.md`,
`docs/QUICKSTART.md` (the latter two carry no product claims). Normative
standards (`docs/PREMIUM-STANDARD.md`, doctrine SOPs) are gates the checker
enforces, not marketing claims, and are out of scope here. Candidate
artifacts under `evidence/` (e.g. the RapidFix remedy page copy) are test
subjects, not repository claims.

| Claim (source) | Evidence | Disposition |
|---|---|---|
| "platform-agnostic orchestration core" (`README.md`) | Contained suite green on ubuntu-latest and windows-latest across repeated hosted runs (e.g. runs 53096816725, 53102940879, 53103343404, 53103637542); portable runner `scripts/run-contained.js` | SUPPORTED — tested on Linux + Windows |
| "deterministic mock execution adapter" (`README.md`) | `src/adapters/mock-adapter.js`; determinism asserted in `test/mock-adapter.test.js` and `test/adapter-conformance.test.js` | SUPPORTED |
| "Offline by default: core, demo and test suite run with no live agents, no external inference and no credentials" (`README.md`, tightened 2027-01-01) | `npm run demo` / `npm test` execute under Node `--permission` containment with injected/mock adapters only; live adapters run solely via operator qualification entry points (`docs/PREMIUM-QUALIFICATION.md`) | SUPPORTED as worded |
| "Node.js >= 26", "Zero npm dependencies" (`README.md` Requirements) | `package.json` engines + empty `dependencies`/`devDependencies`; asserted in-suite by `test/claims-register.test.js` and in CI by `.github/workflows/security.yml` | SUPPORTED |
| Kilo skills install keeps "your current Kilo agent and model" (`README.md`, heading tightened 2027-01-01) | `scripts/wire-kilo.js --skills-only` installs prompt/skill files (model-independent mechanism); `test/wire-kilo.test.js`; exercised on the operator's Kilo models during qualification runs | QUALIFIED — mechanism is model-independent; exercised only on models actually run, never "any model" |
| Demo "Runs six deterministic scenarios under the Node permission containment" (`README.md`) | `scripts/demo.js`; demo coverage in `test/` battery | SUPPORTED |
| "counts vary by platform" for the suite (`README.md`) | Battery summaries report pass/fail/skip per platform (host-only suites skip off the operator PC — see `docs/PHASE3-CONTAINMENT-DESIGN.md` §6) | SUPPORTED |
| Benchmarks: "**Simulated results only** — not evidence of real-model-token savings, live-agent superiority or commercial effectiveness" (`README.md`) | `src/harness/benchmark.js` is synthetic/deterministic; C-010 live benchmark not yet executed (operator-gated) | SUPPORTED — anti-claim retained verbatim; guarded by `test/claims-register.test.js` |
| "seven immutable role contracts" (`README.md` architecture summary) | `src/core/roles.js` (Conductor, Scout, Architect, Builder, Verifier, Reviewer, Security) | SUPPORTED |
| Limitations: policy "is not OS security against real agents"; "no real-agent performance claim is made" (`README.md`) | Consistent with `docs/PHASE3-CONTAINMENT-DESIGN.md` (runtime-level boundary only) | SUPPORTED |

Excluded by the 2027-01-01 tightening: the former absolutes "any agent, any
model" and "no live agents, no external inference, no network, no
credentials" (unqualified) — replaced with the qualified wordings above
because live adapters now exist behind operator gates. The guard test
fails if "any agent, any model" returns.

Maintenance: any new or edited public claim lands with a register row in
the same commit. C-091's secret-scanning capability record lives in
`docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md`; its guard assertions share
`test/claims-register.test.js`.
