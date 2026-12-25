# Conductor 0.2B checkpoint r2 - 2026-12-22 23:36 HST (supersedes CHECKPOINT-0.2B.md, which is preserved)

## Readiness

| Item | Status | Confidence |
|---|---|---|
| Graphify / permission isolation | Cause reproduced. V2 rules block in isolation. PRODUCTION RULES DO NOT BLOCK; fix needs approval | 0.95 |
| A. Config B routing | PARTIAL - cause reproduced at runtime with mock provider; no live Ollama run | 0.9 |
| B. Financial containment | PARTIAL - benchmark entry only; transport passes all env keys to child | 0.9 |
| Billing reconciliation | PARTIAL - local records reconciled; no provider-side statement | 0.75 |
| Ollama recovery | BLOCKED on approval - runtime present, live model store empty, intact copy in backup | 0.95 |
| C. Model qualification / D. ECC / operational acceptance | BLOCKED | 0.95 |

## Permission canary (`scripts/iso/permission-canary.js`, `evidence/permission-canary-20261222/`)

control EXECUTED; `shell` deny rule BLOCKED; `tool.use` `shell:` policy BLOCKED; legacy `tool.use`/`bash:` permission EXECUTED; copy of production rules EXECUTED; provider without allow rule -> `provider.no-route`, 0 requests.

Proposed production change (NOT applied): replace the 5 `tool.use` `bash:*` rules with `action: "shell"` rules, resources `git push *` (ask), `git reset --hard *` (ask), `rm -rf *` (ask), `graphify` (deny), `graphify *` (deny), placed after any broad allow. Name patterns do not cover full paths or `python -m graphify`.

## subq-savant-1.5

Two requests (08:21:04Z, 08:21:12Z), `opencode run` -> direct OpenRouter. Probe config set `omniroute/gemini-3.1-flash-lite` but declared no providers. Likely default-model fallback using inherited `OPENROUTER_API_KEY`. Both 402 `provider.quota`; OpenCode recorded cost 0, tokens 0. OpenRouter account activity not checked.
Real profile DB records historical estimated cost: gemini-3.8-flash $10.66 (Sept 22-23), gpt-6.1-sol $3.35 and muse-spark-1.3 $0.94 (Dec 16). Not invoices.

## Ollama

- Runtime: `%LOCALAPPDATA%\Ollama-Local\runtime\0.40.25\ollama.exe`, hash matches `Start-OllamaLocal.ps1`, signature valid. Launcher binds 127.0.0.1 and sets OLLAMA_NO_CLOUD=1.
- `%USERPROFILE%\.ollama\models`: 0 files.
- Intact copy: `.omniroute\recovery-backup-20261221-085046\ollama-config\models` (llama3.2:3b, qwen2.5-coder:7b, qwen3:4b; 19/19 blob hashes OK; 8.57 GB).
- Recovery (needs approval): COPY that folder into `.ollama\models`, then run the launcher. Never serve from the backup itself (server may prune blobs).

## Other

- `config/conductor-beta.restricted.opencode.json` = `null` + CRLFs, modified 22:36, writer unknown. Invalid; left untouched.
- Groq: not assessed; local models not yet retested.
- Temp: 3 `%TEMP%\cdb-*` copies of probe/iso test DBs; deletion was refused by the permission gate.
- Holds unchanged: A/B/C preflights, 27-trial benchmark, production release. Do not invoke Graphify.
- `npm test` 219/219; 11/11 snapshot hashes unchanged.
