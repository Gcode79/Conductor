# Testing Conductor with Kilo on Windows 11

Runbook for operating Conductor's test suite and Kilo testing path on
Windows 11. Established 2026-12-28. POSIX behavior is unchanged; this
document covers only win32 deltas.

## Prerequisites

- Windows 11 with **Node.js >= 26** (`node -v` must show v26+). The repo has
  zero npm dependencies; nothing else needs installing for the offline suite.
- A clone of this repository (any path; no hardcoded profile paths remain).

## The test suite on Windows

`npm test` goes through the containment launcher (`scripts/run-contained.js`)
in contained mode on Windows too — same as POSIX. (A win32 direct-runner
fallback existed briefly on 2026-12-28 while the instant contained-child
death was investigated; it was retired the same day once root-caused — see
“Capturing the contained-launch evidence” below.)

```powershell
npm test                      # contained (Node --permission), all platforms
node scripts/run-tests.js     # direct runner, always available for debugging
```

Root cause of the historical instant death (exit 7 class): NOT the
permission model. `--diagnose` evidence from windows-latest Node 26.15.1
showed every grant spelling passing startup, nested read, and real file
entrypoint. The contained suite actually died at **load time**:
`test/adversarial-accountability.test.js` probed
`~/.config/kilo/kilo.jsonc` with an unguarded `fs.existsSync` at module
scope, which under `--permission` on win32 *throws* `ERR_ACCESS_DENIED`
(extended-path `\\?\\` resource form) instead of returning false — killing
the in-process suite during `require`, before any test ran, whenever the
runner image carried a Kilo config. The probes are now denial-safe
(`safeExists`: denial ⇒ skip). With that fix the contained full suite passes
on windows-latest (695 tests, 692 pass, 0 fail, 3 skipped), and CI runs it
as the authoritative Windows step.

### Capturing the contained-launch evidence

```powershell
node scripts/run-contained.js --diagnose
```

This prints platform/Node facts and runs a grant-form × probe matrix:
contained startup, nested-file read, and a real file entrypoint, under four
grant spellings (native-separator root glob, bare root directory,
forward-slash root glob, unrestricted `*`). The same capture is available
without a Windows PC via the manual-dispatch workflow
`.github/workflows/windows-diagnose.yml` (windows-latest, Node 26), which
publishes the output as a run artifact and step summary. Interpretation:

- `probe-startup: exit=0` but `probe-nested-read: exit!=0` → the fs glob does
  not cover nested paths under the win32 permission model.
- `probe-startup: exit!=0` → the permission model rejects startup itself on
  this host; the stderr excerpt in the output says why.
- `-e` probes pass but `probe-entrypoint-file: exit!=0` → startup is fine;
  the failure is in real file-entrypoint loading under the grant (e.g.
  realpath/symlink resolution on the runner workspace).
- One grant spelling passes while the production root glob fails → adopt
  that spelling in `containedFlags()` and lift the win32 direct fallback.

Please attach this output to any win32 containment bug report; it is the
evidence needed to lift the fallback.

## Kilo binary discovery & version gate

The Kilo transport (`scripts/iso/kilo-transport.js`) locates the Kilo CLI
**without PATH lookup** (deliberate: a stray binary must never be picked up
implicitly):

1. An explicit `kiloPath` wins (`createKiloTransport({ kiloPath })`; the
   benchmark executor wires the discovered path through).
2. Otherwise it probes `%USERPROFILE%\.vscode\extensions\kilocode.kilo-code-*\bin\kilo.exe`,
   newest version first.

Version gate: **>= 7.11.0 and major < 8**, verified by spawning
`kilo.exe --version` and parsing the output. The child process environment
is an allowlist (PATH, PATHEXT, SystemRoot, ComSpec, profile roots, …);
provider credentials are never forwarded.

## Wiring Conductor into Kilo Code (ECC-style)

With the Kilo Code extension already installed, one script provisions
Conductor into Kilo's config directory — the same pattern as an ECC install
(role agents with trigger descriptions, a skills directory referenced from
config, an instructions file), generated from Conductor's own role contracts
(`src/core/roles.js`). No model is pinned by the wiring: agents inherit your
configured primary model, so tier selection stays yours (and Conductor's tier
registry governs any runtime-driven dispatch).

**Step 1 — dry-run (writes nothing; inspect the plan):**

```powershell
node scripts/wire-kilo.js
```

The report shows the discovered `kilo.exe` + version compatibility, the files
it would write, and the config changes it would make, for every existing
`~/.config/kilo` and `~/.kilo` directory containing a `kilo.jsonc`.

**Step 2 — apply (backup first, then write):**

```powershell
node scripts/wire-kilo.js --apply
```

This writes `agents/conductor*.md` (7 role agents), `skills/conductor-*/SKILL.md`
(default provisioning + evidence/remedy), one `skills/conductor-capability-*/SKILL.md`
per capability playbook (SOP-06 progressive disclosure: agent files list the
metadata, bodies load on demand), one `skills/conductor-leadership-*/SKILL.md`
per field domain (SOP-06 §7 leadership inheritance), one
`skills/conductor-context-*/SKILL.md` per operating context plus
`skills/conductor-common-ruleset/SKILL.md` (SOP-07), and
`instructions/conductor-sops.md` — 32 files in all,
and merges `skills.paths` + `instructions` into `kilo.jsonc` — adding only
those keys, preserving everything else. A timestamped backup lands in
`<configDir>/backups/conductor-wiring-<stamp>/` before anything changes. The
script refuses to overwrite a file you've edited (rerun with `--force` to back
up and replace) and refuses config shapes it cannot merge safely. Upgrading
an earlier wiring: the agent files gained playbook sections, so a plain
`--apply` will refuse on the differing files — rerun with `--force` (the
previous wiring is backed up first). If your
`kilo.jsonc` contains JSONC comments, it will refuse the merge with a pointer
to use `--agents-only` (writes the files; prints the two-line config snippet
to merge by hand).

**Step 3 — reload VS Code** (`Developer: Reload Window`). Kilo's agent picker
now lists **conductor** (primary) and the subagents **conductor-scout,
conductor-architect, conductor-builder, conductor-verifier,
conductor-reviewer, conductor-security**; the two conductor skills are
available automatically — you never need to name a skill per task.

**Conductor-only (ECC-absent) ablation run:** ECC assets sit in Kilo's
default discovery roots (`~/.config/kilo`, `~/.kilo`), so not selecting
them is not an ablation. `scripts/iso/conductor-only-run.js` instead
provisions an isolated Kilo home (gitignored `sandbox/generated/`)
containing only Conductor wiring, redirects all home variables there,
fails closed if any ECC trace is found in the home, runs the median3
conductor workflow through the real `kilo.exe`, then verifies the produced
files (pinned SHA-256), re-runs the test suite itself, and scans the raw
event stream for ECC leakage:

```powershell
node scripts/iso/conductor-only-run.js --model "omniroute/gemini/gemini-3.1-flash-lite" --import-provider-from "$env:USERPROFILE\.config\kilo\kilo.jsonc" --copy-auth-from "$env:USERPROFILE\.config\kilo"
```

`--import-provider-from` extracts only your model's provider object from
your existing config into the gitignored isolated home (contents never
printed); swap in your own model id if it differs.

The `combined` arm runs in the real home; headless dispatch there passes
`--auto` (real-home `ask` permissions otherwise auto-reject the run —
observed live 2026-12-28), still bounded to the scratch workspace.
Comparison mode runs the same harness-verified tasks (`--task median3|slugify`)
across three arms — `conductor-only` (above), `combined` (real home, both
present), and `ecc-only` (isolated home, ECC assets copied from
`--ecc-from`, Conductor excluded; needs the ECC primary agent name, see
`kilo agent list`):

```powershell
node scripts/iso/conductor-only-run.js --arm conductor-only --task slugify --label conductor-only-slugify --model "omniroute/gemini/gemini-3.1-flash-lite" --import-provider-from "$env:USERPROFILE\.config\kilo\kilo.jsonc" --copy-auth-from "$env:USERPROFILE\.config\kilo"
node scripts/iso/conductor-only-run.js --arm combined --task median3 --label combined-median3 --model "omniroute/gemini/gemini-3.1-flash-lite"
node scripts/iso/conductor-only-run.js --arm ecc-only --agent <primary-agent-name> --ecc-skills-dir "$env:USERPROFILE\ECC\skills" --ecc-instructions "$env:USERPROFILE\ECC\AGENTS.md" --ecc-instructions "$env:USERPROFILE\ECC\instructions\INSTRUCTIONS.md" --task median3 --label ecc-only-median3 --model "omniroute/gemini/gemini-3.1-flash-lite" --import-provider-from "$env:USERPROFILE\.config\kilo\kilo.jsonc"
node scripts/iso/conductor-only-run.js --summarize
```

Each run appends one JSON line to
`sandbox/generated/conductor-comparison-results.jsonl`; `--summarize`
prints the protocol x arm x task x model table (runs, ok, verified
negative controls, avg events, total cost, avg duration). Entries carry
`protocolVersion`; older rows summarize separately, so the pre-`--auto`
combined failures, the pre-verification ecc-only row, the protocol-2
slugify rows (whose valid Node string-diff evidence was misclassified by a
numeric-style snippet check), the protocol-3 slugify rows (prompt
precision failures — omitted diff, missing final newline; clarified in
protocol 4), and protocol-4 rows (escaped-newline diff misclassified by
the checker; prompt now states expected file hashes — protocol 5) are not
averaged into the current cohort. Protocol-5 slugify cohort at `24e1e64`
(ledger `sandbox/generated/conductor-comparison-results.jsonl`, 21
entries): conductor-only PASS (20 events, ~100 s — first clean
conductor-only slugify run; the expected-bytes/SHA-256 prompt resolved the
recurring missing-final-newline failures), ecc-only PASS (25 events,
~183 s), combined DNF (600 s deadline stall after the verifier dispatch;
artifacts byte-exact and harness tests 4/0, but no result block). The
combined retry DNF'd differently — 0 events in 600 s, no artifacts, ECC
absent from the (empty) stream — a startup-level hang rather than a late
stall; two distinct DNF signatures point at real-home run instability,
not artifact quality. Combined retries after `f247701` run under the
task-set-lanes wiring (parallel fan-out non-negotiable) while the runner
prompt still mandates sequential dispatch for measurement purity. Two
further combined attempts completed the picture: a 120 s probe reproduced
the 0-event hang, and a 900 s retry produced 5 events (builder dispatched,
artifacts byte-exact, harness tests 4/0) before stalling ahead of the
verifier dispatch — four protocol-5 combined slugify attempts, zero
completions, stalls landing at different subagent-session boundaries in
the real home while both isolated arms pass cleanly on the same model and
binary. Verdict: real-home environmental instability (startup/session
creation), not artifact quality. Next step is a bisect — probe with the
VS Code Kilo extension closed, plus a manual real-home `kilo run` — before
any further combined attempts; the isolated arms remain the reliable
measurement. The bisect then narrowed the suspect: a further probe
started the main session (plan text streamed) but stalled at the builder
dispatch, and a manual real-home
`kilo run --auto --format json -m <model> --agent conductor "Reply with exactly: OK"`
printed `@kilocode/plugin-atomic-chat` errors — its local API at
`http://127.0.0.1:1337` refused connection (ECONNREFUSED) — and had not
returned a completion when captured. That plugin ships in the real-home
Kilo config only (isolated homes lack it; the repo has no such
dependency), and per-session plugin init against an unreachable local
API fits the stall-at-random-session-boundary pattern across all combined
attempts. Correction from the real-home config itself: the `plugin`
array is empty — the plugin is auto-loaded in the presence of the
`atomic-chat` provider block, so there is no plugin entry to remove. The
same config also enables eleven remote MCP servers (several OAuth-bound)
at session scope, likewise absent from isolated homes — now co-prime
suspect for session-init hangs. Bisect (single-variable, config backed
up): disable all eleven MCPs and re-probe; if still stalling, remove the
`atomic-chat` provider block next. A manual `Reply with exactly: OK`
check after backing up both configs again printed only the
plugin-atomic-chat refusal and had not completed when captured; whether
the MCP-disable edit had been applied before that check was not visible
in the capture. Next single variable: remove the `atomic-chat` provider
block (the plugin lines should vanish with it) and re-run the manual
check. Operator follow-up resolved the ambiguity: a count check showed
12 `"enabled": true` entries (11 MCPs + retention), i.e. the MCP-disable
edit had **not** been applied before those manual checks — every manual
run so far executed with the full MCP set enabled, so MCPs remain the
untested prime suspect. Operator confirms Atomic Chat is unused and
discardable; its plugin lines appeared in every hanging manual run
whether or not its provider block had been removed, so causation is
unproven either way. Sequence: apply the MCP-disable edit (verify count
0), manual check; only then vary the atomic-chat provider. The edit then landed in the wrong file: `.kilo\kilo.jsonc` counts 0
while `.config\kilo\kilo.jsonc` (the full global config the CLI reads)
still counts 12, and the manual check still hung — so the decisive MCP
test is applying the replace to `.config\kilo\kilo.jsonc` and verifying
count 0 there before re-running. Two clarifications: `.kilo\kilo.jsonc`
contains no `mcp` section at all (its count-0 was vacuous — ignore that
file), and the editor replace still had not landed in
`.config\kilo\kilo.jsonc` on re-check (count 12; the VS Code extension
may rewrite the file from in-memory settings). The bisect therefore
switches to a scripted textual replace on `.config\kilo\kilo.jsonc`
only, with VS Code closed, verified by count before the manual check.
That check was decisive: count 0 in `.config\kilo\kilo.jsonc` (all eleven
MCPs and retention disabled) and the manual run **still** hung after the
same plugin-atomic-chat lines — MCP session-init is exonerated. The
atomic-chat provider/plugin is now the sole visible suspect at every
stall point. Next single variable: scripted removal of the `atomic-chat`
provider block (JSON round-trip validated before writing; backups in
place), then the manual check — plugin lines vanishing implicates the
provider-triggered plugin; lines persisting despite `-replace`-level
removal would mean the plugin is extension-bundled and needs a different
disable path. The removal worked exactly as predicted — `atomic-chat`
count 0, plugin lines gone entirely (provider-triggered plugin
confirmed) — yet the manual run **still hung with zero output**, so
atomic-chat is exonerated as the stall cause too; its refusal noise was
a symptom, not the disease. With MCPs and atomic-chat both exonerated,
remaining real-home-only differences are the inherited shell environment
(isolated spawns run under a stripped `childEnv`; a stale
`HTTP_PROXY`/`HTTPS_PROXY` routing the `localhost:20128` omniroute call
into a dead proxy would hang before the first event) and secondary
config sections isolated homes lack (`lsp`, `experimental`, `small_model`
per-session calls). Next test: manual run with proxy variables cleared
for the session — no config change. Result: the PROXY listing was empty
— no such variables exist in the shell at all — so the proxy theory was
exonerated before running; the manual run still hung. Remaining
differentiators are real-home-only config sections (`lsp`,
`experimental`, `small_model`/`subagent_model`/`agent` per-session
omniroute calls, `skills.paths` scanning, `snapshots`) and accumulated
real-home state. Bisect by scripted one-property removals in that order,
manual check after each, stopping at the first cure; on cure, restore
the pristine `bak-bisect1` backup and re-apply only the curing removal.
The removal rounds' first execution was inconclusive: in rounds 1-3
(`lsp`, `experimental`, `small_model`/`subagent_model`/`agent`) Kilo
exited on its own with no captured output (exit code unknown — fast
error, trimmed capture, or serialization side-effect of the cumulative
round-trips), while round 4 (`skills.paths`/`snapshots`) hung until
Ctrl+C. Recovery: restore the pristine backup, confirm the original
hang reproduces, check omniroute liveness on its port, and re-run
single-change tests capturing exit codes. Recovery results: pristine
backup restored, omniroute port 20128 listening (`TcpTestSucceeded` =
True, endpoint exonerated), and the baseline manual run reproduced the
original hang (plugin lines, then stall) — re-anchored. Rounds 1-3 are
discounted as polluted (cumulative `ConvertTo-Json` rewrites; possible
endpoint flap). Remaining axis: process contention and accumulated
real-home state — isolated homes are always fresh and lock-free, while
the real home may hold zombie `kilo.exe` processes from interrupted
manual runs (Ctrl+C) or a VS Code host process, either of which could
stall session creation at random boundaries. Test: list and stop stray
`kilo`/`opencode` processes, inventory state directories, re-run the
manual check. Results: **zero** stray `kilo`/`opencode` processes
(contention exonerated), manual run still hung, and the state inventory
showed `~/.local/share/kilo/kilo.db` at **664 MB** (+4 MB WAL; a 68 MB
`kilo.db.OLD-20261020` rotation already present from a prior incident).
Kilo stores sessions/messages in that SQLite database; isolated homes
always start with a fresh empty DB. A bloated/corrupt DB stalling
session creation fits the full symptom set. Test: rename `kilo.db*`
aside (reversible; following the existing `.OLD` precedent) and re-run
the manual check — fresh DB recreation is proven by every isolated run.
Result: Kilo created a fresh DB and completed its 73-step one-time
migration (`Database migration complete`), printed the plugin lines,
and the capture ended before any exit line — i.e. apparently hanging
again, now on a fresh database (operator to confirm). If confirmed, DB
size/corruption is exonerated as well. Remaining state suspects in
`~/.local/share/kilo` are `storage/` and `snapshot/`; rename-aside test
next, then clean single-property config removals via Node JSON editing
(prior PowerShell round-trip rounds are considered polluted data).
Operator also attempted deleting the atomic-chat provider through the
Kilo settings UI; it failed repeatedly. No action needed: scripted
removal already achieved (and exonerated) that variable, and the
pristine restore puts the harmless provider back. Caution recorded:
settings-UI interaction implies VS Code was open during the bisect,
and the extension can rewrite `kilo.jsonc` from in-memory settings —
the suspected reason an earlier editor replace never landed (count
stayed 12). Keep VS Code fully closed until the bisect concludes, and
verify file state by count before each test. State axis closed:
`storage/` renamed aside → still hung (Ctrl+C exit `0xC000013A`);
`snapshot/` renamed aside → still hung. Fresh DB + no storage + no
snapshot + pristine config + no stray processes + omniroute listening
still stalls after the plugin lines. Config-section bisect now runs via
Node JSON editing (deterministic; PowerShell round-trips retired),
cumulative removals with manual+exit-code check after each, stopping at
first cure: `lsp` → `experimental` → all providers except `omniroute`
(provider npm-package resolution at startup is isolated-home-absent) →
`small_model`/`subagent_model`/`agent` → `skills.paths` = []. Node rounds
executed (manual+exit captured, Ctrl+C = `0xC000013A`): `lsp` removed →
hang; `experimental` removed → hang; providers reduced to `omniroute`
only → hang (zero output); `skills.paths` = [] → hang. **Round 4 was
skipped** by the operator, so `small_model`/`subagent_model`/`agent`
remain untested; cumulative config currently lacks `lsp`, `experimental`,
non-omniroute providers, and skill paths, with fresh DB and
storage/snapshot still aside. Also never inspected: `~/.kilo/kilo.jsonc`
contents (manual runs launch from home, so project config merges) and
whether running from a neutral cwd changes anything. Next: read that
file, redo round 4, remove `instructions`, neutral-cwd manual run, and
if still hanging read the latest Kilo log tail. Operator flagged the
bisect as repetitive; checkpoint offered instead of more rounds:
(A) one combined diagnostic paste — neutral-cwd manual attempt, latest
Kilo log tail, `~/.kilo/kilo.jsonc` contents; or (B) stop here, restore
pristine config + `kilo.db`/`storage`/`snapshot` from `.bak-bisect*`,
and accept the combined-arm DNF as the documented measured result
(isolated arms unaffected). Exonerated so far: MCPs, atomic-chat
provider/plugin, env/proxy, processes, DB/storage/snapshot state, omniroute
liveness, `lsp`, `experimental`, non-omniroute providers, `skills.paths`.
Untested: `small_model` set (round 4 skipped), `instructions`, log
contents. **Resolution from Kilo's own log** (`~/.local/share/kilo/log`,
run `b479e495` and `c58f9d3c`): every hanging manual run ends at
`AI_APICallError: All credentials for model gemini-3.1-flash-lite are
cooling down` — omniroute rate-limit cooldown after the p5 cohort plus
dozens of bisect runs exhausted the free-tier Gemini credentials. Kilo
retries with silent backoff, presenting as zero-event hangs and stalls
at random subagent-session boundaries (each session's first call
re-hits the cooldown); the 600 s combined deadline expires mid-retry.
A secondary stall contributor on trivial prompts: the conductor agent
invoked the `question` tool and waited ~58 s (`asking` → `initialized`).
`~/.kilo/kilo.jsonc` contents are benign (duplicate-skill warnings from
dual-dir wiring are harmless). Verdict: combined-arm DNFs were quota
exhaustion, not artifact or configuration defects. Cure: let credentials
cool down / check omniroute credential status, restore pristine config
+ DB/storage/snapshot, then re-probe combined. An alternate-model confirmation attempt
(`omniroute/groq/openai/gpt-oss-20b`) failed on server-side model
validation (`Model not found`) — inconclusive as a probe and
unnecessary: the log evidence is conclusive. Cleanup executed and
verified on the operator machine: pristine `kilo.jsonc` restored in
both config dirs (parse-ok, 12 `enabled: true`), original 664 MB
`kilo.db`/`storage`/`snapshot` renamed back (bisect-era replacements
discarded), `atomic-chat` provider permanently removed by script.
Remaining: delete `kilo.jsonc.bak-bisect1` backups, then combined
probe6 once the omniroute Gemini credentials clear cooldown. Probe6
(120 s) executed immediately after cleanup still showed 0 events —
credentials still cooling at probe time (Kilo retry backoff exceeds the
window); combined arm remains quota-blocked pending omniroute reset.
No further diagnosis indicated. Probe7 (120 s, after cleanup) again
showed 0 events — credentials still cooling/exhausted, plausibly into
daily-quota reset territory. All arms share this model/quota, so no arm
should be run until omniroute reports the Gemini credentials healthy
again; the full combined p5 retry is queued behind that reset. Retry3
at a 900 s deadline still produced 0 events — consistent with daily
free-tier quota exhaustion rather than a short cooldown. No further
attempts until omniroute reports the credentials healthy (daily reset).
Retry4 (900 s) again produced 0 events; next discriminator is the latest
Kilo log line (still-cooling vs. a new error class) plus, only if needed,
a 120 s conductor-only probe to separate credential health from
combined-arm specificity. Discriminator resolved: retry4's Kilo log
(2026-12-28T18:02Z) shows the identical `cooling down` stream error —
no new error class, no combined-arm specificity. Still Dec 28 Pacific
day at that point; daily free-tier reset (midnight Pacific) had not yet
occurred. Next combined attempt only after the reset (omniroute panel
confirms credential health). Retry5 (900 s) after the expected reset
window still produced 0 events — credential pool now treated as
stuck/exhausted inside omniroute (dead key, sticky cooldown, or broken
upstream route); Kilo-side retries cannot fix an upstream refusal.
Next step is omniroute-side: dashboard credential status for
`gemini-3.1-flash-lite` and its served-model list; refresh/restart/
re-authenticate there, then one manual check before any harness run. Omniroute's no-quota
`/v1/models` list confirms `gemini/gemini-3.1-flash-lite` **is** served
— catalog/route fine, failure credential-level inside omniroute. Next
discriminator: one minimal direct chat-completions call bypassing Kilo
to read credential health verbatim. Result (direct call, definitive):
HTTP 429 `model_cooldown` — `reset_seconds: 47237`,
`retry_after: 2026-12-29T07:59:58Z`, `credentials_cooling: 1` (single
credential backing the model). Combined retries are futile until that
reset; first post-reset action is the same direct call (expect OK),
then the full combined retry. Case closed: quota exhaustion, zero
Conductor/Kilo defects involved. Post-reset twist: with credentials
verified healthy (direct omniroute call returned OK), combined retry6
(900 s) still stalled — 2 events (plan text streamed), no builder
dispatch. This is a distinct post-first-token stall previously masked
by cooldown: prime suspects are the `question` tool blocking headless
on stdin (earlier log: `asking` waited ~58 s in a terminal run) or
subagent-session creation in the real home. Retry6's Kilo log tail is
the discriminator; no further long runs until read. **Log verdict**
(run `9e1a84e5`, 2026-12-29T01:02Z): builder dispatch **succeeded**
(permission allow, subagent session created), main-conductor and
preceding direct calls succeeded, then the builder's first stream call
was refused `cooling down` 0.6 s in — per-minute token/quota exhaustion
from the combined arm's very large prompts (ECC + Conductor + skills +
MCP schemas) tripping omniroute's credential cooldown mid-run, Kilo
then retrying futilely for 900 s. Isolated arms pass because their
prompts are smaller. Next: one tiny direct call to read current
credential state before any further runs. Post-retry6 direct call:
429 `model_cooldown` again (`reset_seconds: 23811`,
`retry_after: 2026-12-29T07:59:59Z`, `credentials_cooling: 1`) — the
builder call re-tripped omniroute's sticky lock until the daily reset.
Final verdict: on a single free credential, the combined arm's prompt
mass (ECC instructions + Conductor system + 73 skills + MCP tool
schemas) exceeds the per-minute token budget within ~2 calls, so
verifier/reviewer never start; isolated arms pass on smaller prompts.
Combined-arm p5 DNFs are quota-bound by construction, not defects.
Options: accept DNF as measured (recommended), add a second credential
to omniroute's pool, or a protocol-6 combined run on a different
served route (`openrouter/google/gemini-3.1-flash-lite`) with its own
quota. No further blind retries. Framing (operator): the quota wall is a
property of this local single-free-credential omniroute pool, not of
Conductor — the product targets universal deployment where credential
quota is the operator's own, and combined completions under adequate
quota are already evidenced (p2 median3, p3 slugify). Universal lessons
carried forward: rate-limit walls present as silent retry hangs with
empty event streams (surface them fast, do not burn the deadline), and
prompt mass is a per-call token-budget cost on constrained tiers
(smaller isolated-arm prompts completed where the combined prompt
tripped the budget). Attribution note (operator): the operator rarely
uses Gemini personally and rotates free tiers — the consumption was the
harness itself (every cohort/probe/manual run pinned this one model and
credential), compounded by omniroute's sticky lock: once tripped, it
refuses even tiny calls until the daily anchor
(`retry_after 2026-12-29T07:59:59Z`) regardless of Google-side minute
windows. Direct-call 429s (`model_cooldown`, `credentials_cooling: 1`)
are omniroute's own numbers, independent of any theory here. Operator
direction: modify `kilo.jsonc` accordingly while preserving MCPs —
scripted backup plus removal of `experimental` (code_mode/batch_tool
schema mass) as the first config change, `mcp` section untouched.
Parallel sidestep consistent with the operator's tier rotation:
omniroute also serves `openrouter/google/gemini-3.1-flash-lite`
(separate quota pool), to be direct-call validated before any Kilo use.
**Patch applied (operator machine, 2026-12-29T01:49Z):**
`scripts/patch-kilo-experimental.js` (`a296102e`) removed top-level
`experimental` from `~/.config/kilo/kilo.jsonc` — `experimental was: true |
now present: false | MCP enabled before/after: 11 / 11 | other sections
(mcp/providers/free models) preserved: true` (deep key-sorted compare of
all non-`experimental` sections); `~/.kilo/kilo.jsonc` had neither
`experimental` nor `mcp` (0 / 0, preserved). Backups:
`kilo.jsonc.bak-exp-removal` beside each config. (11 = `mcp`-section
`enabled === true` count; the earlier "12" was a whole-file textual
count — before/after equality plus deep-preserved is the guarantee.)
**Direct-call validation attempt 1 (openrouter route): HTTP 400
`Invalid JSON body`** — PowerShell mangled the inline `\"` quoting in
`curl.exe -d`, so the request never reached the model/quota stage
(omniroute answered `CLIENT_API`, request `4df29162…`). Quoting defect,
not a route verdict. **Direct-call attempt 2 (file body,
2026-12-29T01:52:42Z): HTTP 200 OK** — omniroute routed provider
`openrouter`, model `google/gemini-3.1-flash-lite`, content `OK`
(5 prompt / 1 completion tokens, 1105 ms, cost $0.00000275, request
`ac45a73e…`). Separate-pool route validated; the cooling
`gemini/…` credential is bypassed. **Retry7 attempt 1: wrong-cwd
`MODULE_NOT_FOUND`** (`C:\Users\josho\scripts\iso\…`, shell in the home
dir) — instant fail, zero quota burned. **Retry7 proper (repo dir):
fast-fail on Kilo's model registry.** 2 error events in 10,157 ms,
exit 1, ledger appended: `Unexpected server error` + `Model not
found: omniroute/openrouter/google/gemini-3.1-flash-lite. Did you mean:
gemini/gemini-3.1-flash-lite, openrouter/google/gemma-4-26b-a4b-it:free,
openrouter/google/gemma-4-31b-it:free?` Diagnosis: omniroute serves the
id (direct call 200 above), but Kilo's configured `omniroute` provider
model list (`provider.omniroute.models`) lacks it — the suggestions are
Kilo's known ids. No quota burned (10 s). Remedy:
`scripts/patch-kilo-add-openrouter-model.js` adds exactly that id to
`provider.omniroute.models` (object- or array-shaped; template entry
cloned when present; backup `.bak-addmodel` + deep-preserved verify,
MCPs/providers otherwise untouched), then retry8. Fallback if the
registry still rejects it: a suggested known openrouter free id — but
that changes the pinned model, so protocol comparability would need a
fresh note. **Registry patch applied (operator machine):**
`scripts/patch-kilo-add-openrouter-model.js` — before: 22 omniroute ids
(including `gemini/gemini-3.1-flash-lite` and the openrouter gemma free
ids Kilo suggested; target absent, confirming the diagnosis) → after:
23 ids with `openrouter/google/gemini-3.1-flash-lite` appended;
`only-change-is-addition preserved: true`, MCP 11/11; backup
`kilo.jsonc.bak-addmodel`; `~/.kilo/kilo.jsonc` has no `omniroute`
provider (skipped). **Retry8: registry accepted, upstream free-tier
budget wall.** 1 error event in 19,493 ms, exit 1, ledger appended:
`[openrouter/google/gemini-3.1-flash-lite] [402]: This request requires
more credits, or fewer max_tokens. You requested up to 32000 tokens, but
can only afford 3583. … (reset after 2m)`. The request reached
OpenRouter upstream (registry fix confirmed); the refusal is
OpenRouter free-pool token budgeting against Kilo's up-to-32000
`max_tokens` request. Cost 0, no stall, error surfaced in-stream.
Discriminator before any config change: direct probe with
`max_tokens: 32000` after the 2-minute reset — 200 ⇒ allowance
replenishes past 32k and retry9 runs immediately; 402 with a fresh
afford number ⇒ hard free-tier cap, remedy is a scripted
`limit.output` reduction on the registered entry (Kilo then requests
fewer max_tokens) and/or a different registered free pool, each
direct-validated first. **Reset-probe (2026-12-29T02:11:00Z): 200
contaminated by omniroute emergency fallback.** Tiny prompt +
`max_tokens: 32000` returned HTTP 200 `OK`, but headers show fallback
`from=openrouter/google/gemini-3.1-flash-lite
to=nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b` (`provider=nvidia`,
21 in / 39 out tokens): OpenRouter afford < 32000 is what triggered the
fallback, so the 200 does not prove afford ≥ 32000 and retry9 on this
route is not justified by it. Known bounds: afford ≥ 5 (max_tokens 5
served by openrouter itself), afford < 32000. Next: afford ladder —
tiny-prompt probes at `max_tokens` 8192 then 4096, success-on-openrouter
= `x-omniroute-provider: openrouter` with no fallback header — to size a
possible scripted `limit.output` clamp; alternatively defer combined
completion to a post-anchor retry on the original gemini route (anchor
`2026-12-29T07:59:59Z`), protocol-pure, with the `experimental`-removal
prompt slimming already in place. (CI note: run `52430332182` attempt 1
flaked on the ubuntu contained suite; identical battery green locally
at `e24e93ce` — 772 tests, 0 fail — rerun succeeded.) **Retry9
attempt 1: wrong-cwd `MODULE_NOT_FOUND`** (shell in `C:\Users\josho`) —
instant fail, zero quota, no ledger entry; and on the fallback evidence
above, retry9 on this route was not yet justified regardless. Afford
ladder (8192/4096 tiny-prompt probes): pending. **Rung 8192: fallback** —
HTTP 200 via emergency fallback to
`nvidia/nemotron-3.5-super-vl-120b-a12b` (`x-omniroute-provider:
nvidia`), so afford < 8192. **Rung 4096: fallback again** (emergency
fallback to `nvidia/nemotron-3.5-super-vl-120b-a12b`), so afford <
4096. **Ladder concluded:** OpenRouter free afford for this route is
<4096 tokens (≈5–4095) — below combined-arm prompt mass, so no
`max_tokens` clamp can make this route carry the combined arm.
Decision: post-anchor retry9 on the original pinned gemini route
(anchor `2026-12-29T07:59:59Z`, ≈21:59 HST; tiny direct-call
pre-validation first; `experimental`-removal slimming in place), or an
immediate different-pool retry (registered
`groq/openai/gpt-oss-120b`, direct-validated first, documented model
change), or close p5 combined as quota-bound on all available free
pools. **Advisement (operator requested advice):** post-anchor gemini
retry9 recommended — protocol-pure (same pinned model as both passing
isolated arms), only hours away, and materially better odds than
retry6 (fresh credential window + `experimental`-removal slimming);
groq model-change confounds the cohort variable, and DNF-close remains
available afterward with stronger evidence if retry9 still trips.
Operator confirmation pending. **Retry9 proper (combined/slugify,
original gemini route): still credentials-cooling.** 0 events, killed
at the 900 s deadline (901,068 ms), exit 1, ledger appended; no
artifacts written. Unlike prior DNFs the cause is now visible in-run:
`diagnostics.kiloStreamError` surfaces the Kilo log line
`AI_APICallError: All credentials for model gemini-3.1-flash-lite ...`
(cooling) — the builder's first stream never opened. The captured log
line is timestamped `2026-12-29T06:33:10Z`, **before** the
`07:59:59Z` daily anchor, so this attempt does not test the
post-anchor window if it started pre-anchor; a fresh file-body probe
after the anchor (reading any new `retry_after` on 429) decides
whether one more combined attempt (retry10) is justified. No blind
retry before that probe. **Post-anchor probe (2026-12-29T08:00:40Z):
clean 200 on the original gemini route.** File-body probe
(`max_tokens: 5`) 41 s after the `07:59:59Z` anchor: HTTP 200,
`x-omniroute-provider: gemini`,
`x-omniroute-model: gemini-3.1-flash-lite`, strategy=single, no
emergency-fallback header, cache MISS, 2 in / 2 out tokens, cost 0
(request `9c80953a...`). Body content empty (the 5-token cap went to
reasoning tokens) — route validation only. This confirms retry9's
`2026-12-29T06:33:10Z` cooling line was pre-anchor: the daily lock had
not yet lifted during that attempt. Retry10 on the pinned route is
justified; note the tiny probe proves the credential unlocked, not
that combined prompt mass fits the per-minute budget (the second
bisected constraint) — `diagnostics.kiloStreamError` decides. **Retry10 (combined/slugify,
post-anchor): schema-blocked, not quota.** 17,328 ms fast-fail, 1
error event, ledger appended: `[400] Invalid JSON payload received.
Unknown name "negatable" at
'tools[0].function_declarations[352].parameters.properties...'`
(Kilo log `2026-12-29T08:06:42Z`, surfaced via
`diagnostics.kiloStreamError`). The credential lock is lifted (probe
above; the request reached Gemini), but the combined arm runs in the
operator's REAL home where 11 MCP servers contribute ~353 tool
declarations; one MCP tool's schema carries a `negatable` field that
Gemini's FunctionDeclaration validation rejects. The isolated arms
never see this surface (fresh base config, no `mcp` section). Quota
is exonerated for this attempt — the blocker is tool-schema
incompatibility in the real-home MCP surface. Next: identify
declaration 352's owning server/tool, then remedy at the source
(patch that tool's schema) before any retry11; unchanged, the 400 is
deterministic. **Retry10 follow-up diagnostic (operator machine):**
`scripts/diagnose-negatable-tool.js` (`ef0485d4`) printed the full
error lines (`opencode.log:40237-40238`,
`parameters.properties[2].value`, stack into the Bun-bundled
`kilo:470`) and the 11 configured MCP servers (calendly, cloudflare,
cloudflare-bindings, cloudflare-builds, cloudflare-docs,
cloudflare-observability, openrouter, resend, stripe, supabase,
zapier); Kilo logs no per-tool registration lines for the session, so
declaration 352's owner is identified next by direct MCP enumeration
(`scripts/find-negatable-owner.js`: per-server `initialize` +
`tools/list`, deep-search of every tool schema for `negatable` — no
provider call, no config secrets printed, fixture-verified over fake
stdio and SSE-remote servers) rather than Kilo logs; the omniroute UI
request-logs route was tried on the operator machine and exposed no
definitive payload, so it is superseded by enumeration. **Enumeration
result (operator machine):** direct `tools/list` succeeded only for
cloudflare-docs (2 tools) and openrouter (18 tools), both clean; the
other nine remote servers returned 401 unauthenticated (stripe 400) —
Kilo reaches them with OAuth tokens from its own auth store, invisible
to direct HTTP. Definitive identification therefore bisects with Kilo
itself (`scripts/bisect-negatable-server.js`: phase-0 all-disabled
builtin check, then binary search toggling only `enabled` flags;
offender-enabled probes fail fast on the 400 with no generation quota
spent; config backed up and restored byte-identical, sha256-verified;
loop proven against a fake transport in sandbox). **Bisect result
(operator machine): FOUND server=openrouter.** Phase 0 (all disabled)
OUT 26.4 s; calendly…cloudflare-observability subset OUT 16.9 s;
[openrouter,resend,stripe] IN 18.7 s; [openrouter,resend] IN 17.3 s;
[openrouter] alone IN 34.2 s (IN = `negatable` in the probe event/log
text; Kilo exits 0 on these probes, so classification keys on the text
signal, not the exit code). Config restored, sha256 match. Note the
unauthenticated enumeration had shown openrouter clean (18 tools) —
Kilo's authenticated toolset for that server evidently differs from
the public `tools/list`. **Remedy:** the server is hosted remotely, so
its schema cannot be patched at the source;
`scripts/run-combined-without-openrouter.js` runs the combined arm
with only openrouter disabled (backup + byte-identical restore),
gated by a verification probe that must come back clean (a residual
`negatable` would mean a second offender and aborts before the run).
Recorded arm deviation: combined = real home minus the openrouter MCP
server; median3/slugify use no MCP tools, so task semantics are
unaffected. Retry11 runs under this wrapper. **Retry11 verification
(operator machine): RESULT=IN with openrouter disabled** — a second
offending server exists (the single-offender bisect assumption was
wrong; its probes never tested the second group without openrouter).
Existing probe results narrow the second offender to
{resend, stripe, supabase, zapier} (first-six subset was OUT; all-but-
openrouter was IN), and openrouter-alone-IN confirms openrouter is
genuinely one of ≥2 owners. The wrapper aborted before the combined
run and restored the config (sha256 match) — the gate worked as
designed. `bisect-negatable-server.js --multi` now searches
recursively for ALL owners (IN = ≥1 in set) with an end-to-end
verification probe, and the wrapper accepts `--disable <csv>` for the
full offender list. **Classifier defect found (operator re-run):** the
multi search's phase 0 (all servers disabled) returned IN, contradicting
the first bisect's identical phase 0 (OUT) — the probe classifier keyed
on an *unanchored* log delta, so historical `negatable` lines in
`opencode.log` could be re-read as fresh evidence after rotation/offset
drift. Every conclusion downstream of the first IN probe is therefore
**suspect until re-proven**: the `openrouter` FOUND, the second-offender
deduction above, and the wrapper's verify IN all derive from the same
unanchored classification. Fixed: probe evidence is now anchored to the
probe itself (log lines must carry a timestamp ≥ probe start and the
probe's session id from its events; the event stream is searched
independently; each probe line reports `MATCH_SOURCE=events|log|none`,
the session, and the first matching line). Anchoring proven in sandbox
against a sticky-log fixture (historical + other-session `negatable`
lines correctly excluded; genuine owner found). Owner identification
restarts from a fresh `--multi` run under the anchored classifier;
retry11 stays gated until that completes. **Second classifier defect
(operator anchored re-run):** phase 0 again read IN — but the evidence
line was the probe session's *created* log line, matching only because
the probe workspace directory was literally named `negatable-probe`
(the substring sits in the `directory=` path of every session-created
line). The same probe also hit the 120 s deadline (silent quota-retry
hang pattern), which the classifier correctly treats as inconclusive
*absent* genuine evidence. Fixes: the evidence regex requires
`negatable` not followed by a word char/hyphen (quoted error text and
JSON keys still match; path segments do not), the scratch dir is
renamed `probe-workspace`, and `MATCH_LINE` now shows a window around
the keyword instead of the line start. Proven in sandbox against a
fixture reproducing the created-line path false positive (phase 0 OUT,
genuine owner still IN). Conclusions remain suspended pending a clean
anchored `--multi` run; a phase-0 INCONCLUSIVE abort there means the
route is cooling and the run should be repeated when it answers.
**Anchored multi result (operator machine): FOUND_SERVERS=zapier —
sole owner.** Phase 0 OUT (builtins clean); calendly…cloudflare-
observability OUT; [openrouter,resend,stripe] OUT (openrouter
exonerated — its earlier FOUND was the sticky-log artifact); zapier
alone IN (12.5 s, declaration 65); all-but-zapier verification OUT.
The declaration index scales with subset size (352 full / 252
second-five / 86 supabase+zapier / 65 zapier alone), consistent with
zapier's late position in the full tool list. Every IN carries an
anchored MATCH_LINE (`Unknown name "negatable" … properties[2].value`).
Retry11 proceeds under the wrapper with `--disable zapier` (now also
the wrapper default); recorded deviation stands: combined = real home
minus the zapier MCP server. **Retry11 (combined/slugify, zapier
disabled via wrapper): schema blocker resolved; quota DNF at the
verifier.** Verify probe OUT (`MATCH_SOURCE=none`), config toggled
and later restored sha256-identical. The combined chain finally
executed: ECC plan emitted, `conductor-builder` dispatched (6 events),
and the builder produced **byte-exact** outputs — `slugify.js` 189 B
sha256 `14e72c4d…389` match, `slugify.test.js` 451 B sha256
`97f68d2b…c982` match, harness tests 4/4 pass. It then failed at the
*verifier* subagent: `All credentials for model gemini-3.1…` cooling
(`2026-12-29T09:34:08Z`, agent=conductor-verifier), Kilo silently
retried to the 600 s runner deadline (601,067 ms, exit 1). No result
block, negative control, or reviewer verdict was recorded, so
`ok:false` stands and the ledger entry is appended — correctly: this
is the second bisected constraint (per-minute credential budget vs
full-context multi-dispatch mass), not schema incompatibility and not
task correctness. Unchanged retry would be expected to cool again at
the verifier; options are a fresh-window attempt, further prompt-mass
reduction (larger arm deviation), or accepting this quota DNF —
builder byte-exact evidence — as the combined datapoint. **Decision
(operator): accept — no retry12, no mass reduction; Slice-4 live runs
proceed.** **Slice-4 live run 1 (backend-failing-test-fix, via the
zapier wrapper): functionally correct, not byte-exact, chain stalled.**
Dry-run behaved as designed (expected missing-artifact checker). Live:
verify probe OUT; 20 events (builder `tool_use`×5 / `step_finish`×5);
`median3.js` written at 340 B, sha256 `5cc1d97e…` vs pinned 269 B
`6f25dde9…` — checker FAIL on pinned bytes, but harness tests **6/6
pass** (semantically correct, different bytes from the canonical pin).
No final text; killed at the 900 s deadline (901,065 ms). **Stall
attributed afterwards** (`diagnose-last-session.js`): the verifier
subagent session (created 09:51:03Z) received repeated
`All credentials for model gemini-3.1-flash-lite…` cooling errors on a
~60 s Kilo retry cadence (loop steps 0–3, last error 09:54:06Z) until
the deadline kill — the same root cause as retry11. The runner's
`kiloStreamError: null` was a wiring bug (the domain runner omitted
`kiloLogDir`; fixed and regression-pinned in
`test/kilo-stream-diagnostics.test.js`), not an absence of evidence. Ledger appended to
`domain-benchmark-results.jsonl`; config restored sha256-identical.
Sequencing continues one task at a time with a 600 s cap recommended
to bound stall burn (builder artifacts land early; verifier stalls
have not recovered within 600–900 s windows). **Slice-4 live run 2
(shopping-total-cost, 600 s cap): checker PASS, verifier quota stall
attributed in-band.** Verify OUT; ECC plan selected builder+verifier+
reviewer; builder wrote `shortlist.json` (293 B, sha256 `55f78620…`),
checker pass (no failures); verifier cooling at
`2026-12-29T10:11:06Z` surfaced via `kiloStreamError` (wiring fix
proven), chain killed at the 600 s deadline, `ok:false` on completion
only. Pattern across retry11 and runs 1–2: builder artifacts land and
are checker-evaluable; the verifier link cools under free quota.
Sequencing continues one task at a time at 600 s caps. **Slice-4 live
runs 3–5: checker PASS ×3, cooling point varies.** Run 3
(frontend-component-a11y): `component.html` 480 B + `a11y-evidence.json`
121 B, checker pass; verifier cooling 10:24:05Z. Run 4
(webdesign-two-viewport): `landing.html` 801 B + `hierarchy.json`
246 B, checker pass; cooling hit the *builder* subagent late
(10:34:13Z) after artifacts landed (costKnown false that run). Run 5
(marketing-cited-stats): `campaign-plan.md` 419 B + `claims.json`
369 B, checker pass; cooling on the primary conductor (10:45:07Z).
All killed at the 600 s deadline with `ok:false` on completion only;
ledgers appended, config restored each time. Pattern across retry11 +
runs 1–5: builder artifacts always land checker-evaluable (4/5
checker-pass; run 1 tests-pass but non-pin bytes); chain completion
(verifier/reviewer) is what free quota denies, at whichever link the
budget exhausts. **Slice-4 live runs 6–9: checker PASS ×3, one missing
artifact, reviewer link reached twice.** Run 6
(nurture-suppression): `sequence.json` 496 B, checker pass; dispatch
reached builder+verifier, *reviewer* cooled (11:05:06Z) — deepest
chain yet. Run 7 (research-comparison-brief): `brief.md` 1,069 B +
`sources-used.json` 38 B, checker pass; builder cooled late
(11:15:03Z) after artifacts. Run 8 (scaling-bottleneck-diagnosis):
`diagnosis.json` **missing**, checker fail — first builder-incomplete
outcome (verifier cooling 11:26:10Z; no artifact landed). Run 9
(security-seeded-pattern): `security-review.json` 173 B, checker
pass; builder+verifier dispatched, reviewer cooled (11:38:06Z). All
deadline-killed at 600 s, `ok:false` on completion only, ledgers
appended, configs restored. Tally after 9 tasks: artifacts
checker-pass 6, tests-pass non-pin 1 (run 1), missing 1 (run 8) —
plus retry11's byte-exact combined builder. Chain-completion depth
(builder-only → +verifier → +reviewer attempt) varies with budget
timing; final three tasks continue at 600 s caps. **Slice-4 live runs
10–12: checker PASS ×3 — sequencing closed at 12/12.** Run 10
(dependency-audit-flags): `audit.json` 252 B, checker pass; verifier
cooled (11:55:04Z). Run 11 (verification-claim-check):
`verification.json` 224 B, checker pass; builder+verifier dispatched,
primary cooled (12:05:12Z). Run 12 (generalist-triage): `triage.json`
257 B, checker pass; builder+verifier dispatched, primary cooled
(12:17:08Z). All deadline-killed at 600 s, `ok:false` on completion
only, ledgers appended, configs restored. **Final Slice-4 live tally
(12 tasks): checker-pass 10, tests-pass/non-pin-bytes 1 (run 1),
missing artifact 1 (run 8); builder artifacts landed in 11/12; chain
completion 0/12 under free quota** (cooling at builder/verifier/
reviewer/primary links, varying run to run) — plus retry11's
byte-exact combined builder outside this ledger. Interpretation:
builder-side correctness across all 12 domains is demonstrated under
the real-home conductor workflow; end-to-end chain completion is
quota-bound on the free route, attributed per-run in-band
(`kiloStreamError`). Breadth evidence is now complete; availability
(credential budget vs multi-dispatch pacing) is the quantified binding
constraint, exactly the founding premise. **Phase 2 (systematic
sequence): doctor + dialect validator shipped.**
`src/core/schema-dialect.js` classifies schema keys for the Gemini
dialect (extension keys = violation, standard-only keys = risk; data
subtrees and property *names* never misclassified — both walker
defects caught by fixtures); `scripts/doctor.js` enumerates servers
via the `find-negatable-owner` machinery, reports per-server verdicts
(clean/violations/auth-required — never a false clean), prints a
`--disable <csv>` quarantine recommendation, and exits 1 only on
violations. Fake-server integration proven (dirty flagged by exact
path, clean passes, disabled skipped, secrets never printed).
Additive only — no live-path behavior changed. Next in sequence:
sanitizer/quarantine placement decision from doctor evidence.
**Phase 3a: sanitizer + dialect proxy (additive).** Placement
decision: the conversion seam lives inside Kilo/omniroute (both pass
extension keys through), so stripping belongs at a local proxy
between Kilo and the provider. `stripDialectViolations` (same
dialect module) deep-clones schemas removing only violation-class
keys — risk-tier keys kept, data subtrees and property names
preserved, input never mutated. `scripts/dialect-proxy.js` buffers
JSON chat payloads, sanitizes `tools[].function.parameters` (and
Gemini-style `tool.parameters`), logs `STRIP count=… tool:path`
lines (no headers/bodies), and pipes responses including SSE
untouched. Sandbox-proven against a fake upstream: `negatable`
stripped, SSE intact, data defaults verbatim, auth header unlogged.
Wrapper integration + live canary (zapier enabled behind proxy) is
Phase 3b; nothing rewrites config yet.
**Phase 3b: wrapper `--proxy` integration shipped.** The quarantine
wrapper gains `--proxy` (mutually exclusive with `--disable`): all
MCP servers stay ENABLED — no quarantine deviation — while the
provider `baseURL` on port 20128 is rewritten to the local dialect
proxy for the run's duration (path suffix preserved; no matching
baseURL → abort before any write, exit 2). The proxy child is spawned
(`--proxy-port` default 20129, `--upstream` default the original
origin), its port is awaited, and `STRIP` lines relay as `PROXY_LOG:`.
The standard verify probe runs behind the proxy (IN → abort pointing
at `--disable zapier` fallback). Config backup goes to
`<config>.bak-dialect-proxy`; restore is byte-identical and
sha256-verified in `finally`/SIGINT, and the proxy child is killed on
exit. Sandbox-proven end-to-end with a fake transport (zapier-on +
original port → probe IN; zapier-on + proxy port → probe OUT; runner
observed proxy baseURL with zapier enabled; config restored identical;
port freed) and the disable-mode path re-proven by regression
(toggle → probe OUT → runner → byte-identical restore). The
operator live canary — one combined task via `--proxy` with zapier
enabled, expecting `PROXY_LOG: STRIP ...` lines — remains the final
step of this phase; `docs/DOCTOR.md` carries the runbook.
**Live canary, first pass (operator machine, at `ab8b0204`): schema
half PROVEN.** Proxy mode engaged end-to-end: omniroute baseURL
rewritten `:20128 -> :20129`, proxy child listening, and
`STRIP count=27` logged — every stripped key an `x-mcp-header`
extension on stripe tools (`stripe_atlas_company_formation`,
`stripe_convert_currency`, +25 more), i.e. extension keys exist
beyond zapier's `negatable` (Kilo conversion evidently drops `x-`
keys itself, consistent with the anchored bisect finding zapier the
sole *rejection* owner; the proxy neutralizes the whole class
regardless). Verify probe behind the proxy: `RESULT=OUT` with **all
servers enabled, zapier included** — the first clean probe in
combined configuration without any quarantine. The run itself then
exited 2 instantly on `--model <provider/model> is required — no
implicit route` (the operator command omitted `--model`; the runner
has no implicit route by design). Cleanup flawless: `PROXY_STOPPED`,
`CONFIG_RESTORED: true` (sha256 match). Full-chain proof pending one
re-run with `--model "omniroute/gemini/gemini-3.1-flash-lite"`; an
earlier same-day attempt on a stale checkout leaked `--proxy` into
the runner, which motivated the fail-closed unknown-flag hardening
(`ab8b0204`).
**Live canary, full chain (operator machine): Phase 3b CLOSED.**
Re-run with `--model`: probe OUT behind the proxy, then 24
`STRIP count=27` lines across the run's dispatches — no `negatable`
400 anywhere. Builder and verifier dispatched and completed with
zapier enabled at full fidelity; artifacts byte-exact
(`slugify.js` 189B `14e72c4d…`, `slugify.test.js` 451B `97f68d2b…` —
the retry11 hashes, now reproduced without quarantine), tests 4/4.
The chain then DNF'd on the known availability ceiling, not schema:
the reviewer subagent hit `AI_APICallError: All credentials for
model gemini-3.1…` at `13:00:10.014Z` (in-band `kiloStreamError`),
Kilo retried on its silent ~60s cadence until the 600s deadline
kill (duration 601,083ms, `ok:false`, ledger appended,
`CONFIG_RESTORED: true`). The schema-compatibility ceiling is
lifted live; credential availability is now the sole blocker —
Phase 4 (pacing/resume) territory.
**Phase 4a: availability pacing shipped (opt-in).** Seam analysis
first: `conductor-only-run.js` makes exactly one `transport.run()`
per invocation in every arm — builder/verifier/reviewer dispatches
happen *inside* the single Kilo session, observed post-hoc — so the
runner cannot pace or resume individual links. Viable seams: (a) the
dialect proxy, which sees every request start in combined+proxy
mode; (b) transport lifecycle (stall watchdog -> fast attributed
DNF); (c) wrapper-level retry after cooldown. Phase 4a implements
(a): `--pace-ms <ms>` on `dialect-proxy.js` reserves FIFO start
slots so forwarded requests are spaced ≥ paceMs apart (only the
forward is delayed; responses/SSE untouched; positive waits log as
`PACE wait_ms=N`), plumbed through the wrapper (`--pace-ms`,
requires `--proxy`, exit 2 otherwise; spawn arg + `PROXY_READY`
annotation). Rationale: the observed failure shape is dispatch
bursts at chain-link boundaries inside one credential minute;
spacing starts spreads spend across minute windows. Honest scoping:
the exact limiter (RPM vs token-mass vs window length) is not
identified — pacing is a mechanism whose live efficacy the canary
measures (one combined task with e.g. `--pace-ms 20000`), not an
assumed fix. Sandbox-proven: live-socket pacing test (upstream
arrival gaps ≥ floor, bodies intact; skips under the contained
`--permission` battery per house precedent, with the gate math
separately locked there by deterministic mock-timer unit tests),
wrapper harness (pace_ms in child listening line + PROXY_READY,
probe OUT, config restored), CLI guard exit 2. A real defect was caught by the new test: the
initial client-gone guard used `req.destroyed`, which is already
true after the buffered body auto-destroys the request stream —
every paced forward silently bailed and clients hung; replaced with
a response-close flag and regression-locked by the live test.
Deferred: (b) stall watchdog as Phase 4b (certain wall-clock value:
cooling runs currently burn the full 600s deadline in Kilo's silent
retry loop), (c) resume/retry-loop as Phase 4c contingent on pacing
canary data — resume-at-link would need prompt-level steering
inside Kilo (fuzzier), whole-runner retry needs no prompt changes
but re-spends the builder dispatch.
**Phase 4a canary (operator machine, `--pace-ms 20000`): mechanism
proven, efficacy negative.** The gate engaged repeatedly
(`PACE wait_ms=` 8–16s ten times — dispatch bursts were real and
were spread), yet the chain DNF'd in the identical shape:
builder+verifier byte-exact (third reproduction of the pins),
reviewer credential exhaustion at `13:23:20.462Z`, 600s deadline
kill. Falsified hypothesis: short-window burst RPM. Updated model:
the cap is window budget vs cumulative mass — roughly 2–3 heavy
full-context dispatches per window; the reviewer is simply where
cumulative spend crosses it (cooled link across runs: verifier in
retry11, reviewer in both proxy canaries; builder always lands).
Cooling persisting through ~60s Kilo retries for the full 600s in
every run also bounds the window well above one minute from the
chain's perspective. Conclusion: in-run pacing at any spacing the
600s deadline admits cannot lift this ceiling; pacing remains
opt-in with no efficacy claim (kept: mechanism is sound, may suit
other routes/limits, costs nothing when bursts are absent). The
mechanism robust across limiter models is resume-at-link (Phase
4c): re-enter at the cooled link so a fresh window needs only one
heavy dispatch. Phase 4b (stall watchdog) lands first because it
is certain-value: cooling runs currently burn the full deadline
in silent retries before attributing.
**Phase 4b: stall watchdog shipped (opt-in).** Cooling runs burn
the full 600s deadline in Kilo's silent retry loop before
attributing. `kilo-transport.run()` gains `stallMs`: if the child
emits no stdout/stderr for that long, the tree is killed and
attributed `stalled: no output for <n>ms` (first kill reason wins
over the deadline). Runner flag `--stall-ms` (default 0 = off;
reaches the combined runner via wrapper passthrough after `--`).
Value is certain wall-clock: a cooling DNF attributes at
~stallMs + last-output gap instead of 600s, and funds the Phase 4c
resume loop's fast cycles. Canary: combined run with
`--stall-ms 180000` should show `run.killed` = stalled at ~3 min
on a cooling DNF (vs `deadline 600000ms exceeded`). Sandbox-proven
by fake-child tests (silent child → stalled kill; steadily
emitting child → untouched; watchdog off by default). Housekeeping
note: `test/kilo-adapter.test.js`'s runtime-integration case fails
under direct `node --test` at pristine HEAD as well (pre-existing;
its fake transport never reaches this code) — the contained
battery (`npm test`) is the gate and is green.
**Phase 4b canary (operator machine): watchdog live-proven.**
`--stall-ms 180000` → `run.killed = "stalled: no output for
180000ms"`, duration 316,606ms vs the 601s deadline burn. Twist:
the cooled link this run was the BUILDER (`13:33:05Z`; the probe
and primary startup had spent into the window first), leaving no
artifacts. The cooled link is whoever dispatches when cumulative
mass crosses the window cap, and consecutive runs share the
window.
**Phase 4c: resume + quota retry shipped.** Runner `--resume`:
before the workspace wipe, pinned artifacts are snapshotted and
restored only when every pin matches byte-exact (exact or
LF-normalized — the `filesOk` rule); dispatch then uses a
verification-only prompt (`buildResumePrompt`: no builder
dispatch, files read-only, REJECT-on-mismatch instead of rewrite,
implementation skill loaded for quoting only) with verification/
review/final-block language identical to `buildTaskPrompt`
(refactored onto shared segment helpers; output verified
byte-identical to HEAD for both tasks × audiences) — same
evidence contract, no gate weakened. `resume=applied|miss|off`
is recorded in result JSON and ledger; a miss (absent/mismatched
artifacts) degrades to a full run, never silently. Wrapper
`--retry-on-quota <n> --cooldown-ms <ms>` (default 300000):
runner stdout is tee-captured and its result JSON parsed
tolerantly; retry fires only on quota-attributed DNF (`ok:false`
with in-band `kiloStreamError` — absence of signal, no retry),
sleeping the cooldown between attempts with `--resume` appended
from attempt 2. Config rewrite/proxy persist across attempts;
restore runs once in `finally`; SIGINT takes the existing
restore+exit path even mid-cooldown. Sandbox-proven at every
layer (runner harness applied/miss/off; wrapper harness
quota→retry→ok and plain-fail→no-retry; unit tests for prompt,
snapshot, predicate, parsing). Live canary: combined run with
`--proxy --retry-on-quota 3 --cooldown-ms 300000` and
`--stall-ms 180000` — success is a completing chain whose
attempt≥2 ledger entry shows `resume=applied` and a
dispatch order without `conductor-builder`; clean exhaustion of
attempts with attributed DNFs and restored config is also a
valid (negative-efficacy) result.
**Phase 4c canary (operator machine): FIRST COMPLETED COMBINED
CHAIN (`ok:true`).** Attempt 1: builder cooled at `13:44:03Z`
(stall watchdog attributed at 290s), artifacts byte-exact landed,
tests 4/4. `QUOTA_RETRY attempt=2/4` fired on the in-band
attribution; after the 300s cooldown attempt 2 ran with
`resume=applied` and `dispatchOrderObserved:
[conductor-verifier, conductor-reviewer]` — builder skipped,
exactly the one-heavy-dispatch-per-window shape. All gates green:
exit 0, killed null, result block present, both playbook quotes
present (the quote-only implementation-skill load worked),
negative control verified, `REVIEW: ACCEPT`, 535s duration (a
transient primary stream error at `13:57:01Z` recovered
in-session; `ok` rests on the harness's independent post-hoc
gates). Config restored, ledger appended with resume provenance.
The availability ceiling that DNF'd 12/12 Slice-4 chains and
three prior canaries is lifted for this route: pacing was
falsified, watchdog made DNFs cheap, resume+retry made chains
complete. Zero false accepts preserved (this accept passed
every independent gate).
**Phase 5a: domain arms shipped.** `domain-benchmark-run.js`
gains `--arm combined|conductor-only|ecc-only` (default
`combined` = exact Slice-4 behavior: real home, `--auto`,
conductor prompt — the baseline is unchanged). Isolated arms
reuse `conductor-only-run.js` provisioning with its fail-closed
ECC/conductor scans: `ecc-only` requires an explicit
`--agent <ECC primary>` plus ECC sources
(`--ecc-from`/`--ecc-skills-dir`/`--ecc-instructions`), uses the
generic prompt audience (`buildDomainTaskPrompt` already had
it), `auto:false`, and an arm-scoped log dir feeding
`collectDiagnostics`; `conductor-only` mirrors with Conductor
wiring and the conductor prompt. `--stall-ms` is plumbed to the
transport. `--resume` is accepted and recorded
`resume=unsupported` — domain-level resume is not yet
implemented, the run proceeds full, and the ledger says so
plainly (the wrapper retry loop still delivers
cooldown+full-retry value against domain runs, whose result
shape already satisfies the quota predicate). Ledger/result
gain additive `arm`/`resume`/`isolation.home` fields. The
`kilo-stream-diagnostics` source-regex test was deliberately
widened for `resolveKiloLogDir(envHome)` (intent unchanged:
diagnostics must receive a real log dir, never null-by-omission).
Sandbox-proven: fake-transport harness per arm (envHome, auto,
prompt audience, agent, result fields), dry-run CLI per arm,
parse validation (ecc-only without `--agent` exits 2). Canaries
(operator): ecc-only cohort first, e.g. `node
scripts/iso/domain-benchmark-run.js --arm ecc-only --agent
<ECC primary> --ecc-from <ECC config dir> --task <id> --model
<provider/model> --stall-ms 180000` (optionally through the
wrapper via `--runner scripts/iso/domain-benchmark-run.js
--proxy --retry-on-quota 2 --cooldown-ms 300000`); conductor-only
cohort second.
**Phase 5a.1: isolated-arm provider routing.** Caught before the
first ecc-only canary: the P5 isolated-arm invocations routed via
`--import-provider-from <kilo.jsonc>` (+ `--copy-auth-from` for
conductor-only), which the domain runner did not yet implement —
scratch homes would have had no provider route. The domain
runner now mirrors `conductor-only-run.js` exactly:
`--provider-config` XOR `--import-provider-from` (both → error),
fragment extracted for the model's provider (`extractProviderConfig`,
contents never printed), optional `--copy-auth-from`; errors fail
closed at stage `provision` before dispatch. Sandbox-proven:
ecc-only harness run writes the omniroute route + copied
`auth.json` into both scratch config dirs. (Also corrected in
operator canary guidance: template placeholders in angle brackets
are PowerShell syntax errors — canary commands now use a
`$EccAgent` variable filled from `kilo agent list` and the
concrete P5 ECC paths `$env:USERPROFILE\ECC\skills` +
instructions files.)
**Phase 5a canary, first light (operator machine, ecc-only
nurture-suppression): arm works; placeholder-agent fallback
discovered.** The run used the unfilled `$EccAgent` placeholder
(`FILL_FROM_KILO_AGENT_LIST`) as `--agent`. Kilo did NOT error on
the unknown agent — it silently fell back to default
orchestration (`general` subagents dispatched twice). The
ECC-provisioned isolated home, generic prompt, and imported
provider route all functioned: `sequence.json` (368B) was
produced and the deterministic checker PASSED
(`checker.pass: true`, zero failures) — the first ecc-only
domain-arm data point. The chain then DNF'd on quota (second
`general` subagent, `All credentials…` at `14:21:12Z`); the stall
watchdog attributed it at 459,571ms against the 900s domain
deadline, `ok:false` despite the passing checker. Caveats for
cohort purity: (1) silent unknown-agent fallback means ecc-only
cohort entries must use the real ECC primary agent name (agent
files under the operator's `ECC\agents\` dir are named by agent)
— the fallback behavior is now documented wherever `--agent`
matters; (2) quota remains the per-run limiter in this arm too
(no resume for domain runs yet — wrapper cooldown+full-retry is
the available lever, recorded `resume=unsupported`). Second
first-light run (agent still the instructional placeholder
string, now an arbitrary unknown name): identical shape —
`general` fallback, a *different* checker-passing
`sequence.json` (543B vs 368B), quota DNF at the second
dispatch (`14:31:05Z`), watchdog-attributed at 355,032ms.
Confirmed: Kilo's unknown-agent fallback accepts ANY
nonexistent name silently (the result `agent` field echoes the
requested name, so identity must be verified against the P5
ledger row or `kilo agent list`, never trusted from the echo).
Operator recovery: extract the recorded P5 ecc-only agent from
`sandbox/generated/conductor-comparison-results.jsonl` into
`$EccAgent`, then re-run; canary guidance no longer ships
fill-in placeholders in any form.
**Phase 5a canary, ledger-extraction miss:** the suggested
`$EccAgent` extraction printed blank — `buildLedgerEntry` in
`conductor-only-run.js` never recorded `agent` (console result
only), so the P5 name is unrecoverable from the comparison
ledger by construction. Fixed additively (`agent` field +
call-site pass-through; domain ledger already recorded it).
Recovery path for the name itself: `kilo agent list` /
`ECC\agents\` filenames on the operator machine — the repo
never recorded the literal name, and scratch-home provisioning
(`--ecc-skills-dir`/`--ecc-instructions` route) copies no agent
files, so the primary must be a Kilo-known agent. Purity check
remains behavioral: `dispatchOrderObserved` must not be
`general`.
**Phase 5a canary, P5 purity correction (operator recovery
outputs):** the passing P5 ecc-only ledger row's
`dispatchOrder` is `general` ×4 — the P5 PASS also ran under
Kilo-default orchestration; agent identity was never part of
the PASS criteria, so the silent fallback went unnoticed
throughout protocol 5. ECC's own `agents\` dir contains only
subagent-style definitions (`planner`, `architect`,
`code-reviewer`, …) — no primary/orchestrator file; and the
`kilo` CLI is not on PATH outside the extension terminal (the
transport's `discoverKilo` knows the real location:
`.vscode\extensions\kilocode.kilo-code-*\bin\kilo.exe`).
Honest restatement of the measured ecc-only treatment:
isolated home + ECC skills/instructions wired + generic
prompt + Kilo-default primary/subagents. A genuinely
ECC-agent ecc-only arm needs `--ecc-from` provisioning (copies
agent files into the scratch home) plus a Kilo-known primary
id, verified behaviorally (`dispatchOrderObserved` showing
ECC subagent names) — to be settled before cohort claims.
**Phase 5a canary, cohort definition settled (option B):**
operator registry dump shows Kilo primaries `ask`, `code`,
`compaction`, `debug`, `orchestrator`; the real config agents
dir holds only `conductor*.md` (ECC agents exist solely under
`ECC\agents\`, never installed into Kilo). `wire-kilo` writes
`<config>/agents/*.md` and conductor-only dispatches them
live, so this Kilo discovers that subdir — `--ecc-from
"$env:USERPROFILE\ECC"` provisioning puts real ECC agents in
the scratch home. Domain ecc-only cohort definition: agent
`orchestrator` + `--ecc-from` ECC root + `--ecc-instructions`
absolute files + imported provider; purity verified
behaviorally (`dispatchOrderObserved` shows ECC subagent
names, not `general`). The two earlier fallen-back domain runs
stand as skills/instructions-route data points (P5-comparable),
not cohort entries under this definition.
**Phase 5a canary, orchestrator+`--ecc-from` first run:**
checker PASSED again (third distinct artifact, 480B) and quota
DNF at the second dispatch (`14:51:13Z`, watchdog-attributed
407,605ms) — but `dispatchOrderObserved` is still
`general`×2. Two hypotheses: (1) Kilo does not discover ECC's
agent files in the scratch home — working conductor files
carry frontmatter `description:` + `mode: subagent`
(`wire-kilo`), ECC's Claude-style files may lack `mode`;
(2) the orchestrator sees them but prefers `general` for this
task shape. Zero-inference separator: `kilo agent list` under
the scratch `USERPROFILE` (ECC names present ⇒ hypothesis 2;
absent ⇒ hypothesis 1), plus the head of an ECC agent file
for frontmatter comparison.
**Phase 5a canary, separator-probe results (partial):**
scratch-`USERPROFILE` agent list shows copied ECC *skills*
being read (skill permission patterns under the scratch
config), but the `First 20` cutoff landed inside builtin
agents' dumps — ECC agent headers inconclusive. ECC
`planner.md` head shows frontmatter `name/description/tools:
Read, Grep, Glob/model: opus` — **no `mode:` field** (working
conductor files carry `mode: subagent`). Prescribed deciders:
header-anchored full agent listing under scratch
`USERPROFILE`, and a single-file experiment — inject
`mode: subagent` into the scratch copy of `planner.md` only,
re-list, observe whether `planner` appears. If yes, the fix
belongs in `provisionEccHome` (normalize copied agent
frontmatter: ensure `mode`, handle Claude-style
`model:`/tool names), documented as a provisioning
transformation.
**Phase 5a canary, separator results:** header-anchored
listing under scratch `USERPROFILE` shows builtins
(`ask/code/compaction/debug/orchestrator/plan/summary/title`
primary; `explore/general` subagent) **plus all conductor
agents** — despite ecc-only provisioning excluding
conductor assets fail-closed. `planner` absent before *and
after* `mode: subagent` injection into both scratch copies:
`mode` is not the sole gate (suspects: `model: opus`,
Claude-style `tools:` names), or `agent list` merges
real-profile agents while ignoring the scratch agents dir
(skills under scratch env *were* read earlier). Next
separator: copy a known-good real conductor agent file into
scratch as `probeagent.md` and re-list — appearance proves
the scratch dir is read and ECC file fields are the culprit
(bisect by stripping `model:`/`tools:`); absence proves a
resolution/leak issue in the list path itself (with
isolation implications for runs, to be checked against the
conductor-only PASS provenance).
**Phase 5a canary, separator resolved (field-level):**
scratch dirs hold 68 copied ECC agent files each; a
known-good conductor file copied in as `probeagent.md`
appears in the scratch listing (`probeagent (subagent)`) —
the scratch agents dir is read. Stripping `model:` and
`tools:` lines from scratch `planner.md` (which already
carried injected `mode: subagent`) surfaces
`planner (subagent)`. Culprit is `model: opus` and/or
Claude-style `tools:` names; field bisect prescribed
(lowercase `tools:` alone, then `model:` alone) before
implementing `provisionEccHome` normalization. Side-factor,
scoped: conductor agents also appear under scratch env in
the list path (merge from real profile suspected) — run-path
evidence so far shows no conductor dispatch in ecc-only
sessions (`general` chosen); `dispatchOrderObserved` remains
the monitor, and conductor-only provenance is unaffected
materially (identical files via scratch wiring).
**Phase 5a canary, bisect session hiccup:** the bisect ran
in a fresh PowerShell session — `$KiloExe` empty, both
listings failed with `InvalidOperation`, but the file
mutations applied in order, leaving scratch `planner.md`
in the Test-2 state (`model:` alone). Recovery prescribed:
re-derive `$KiloExe`, list in the current state, then swap
to lowercase-`tools:`-alone and list again. Lesson recorded
for canary guidance: bisect blocks must re-derive session
variables (or verify non-empty) before mutating files.
**Phase 5a canary, bisect verdict + normalization shipped:**
`model: opus` alone lists fine; lowercase `tools:` alone
vanishes — the `tools:` key itself is fatal to Kilo md-agent
loading in any case. `provisionEccHome` now normalizes
copied ECC agent frontmatter in place (both scratch config
dirs): drop `tools:` and `model:` keys with continuations,
ensure `mode: subagent`, body byte-identical; changed
filenames recorded as `normalizedAgents` in provision
result, runner isolation, and domain ledger. Caveat, stated
plainly: ECC per-agent tool allowlists are not enforced
under Kilo by this transform (Kilo has no md-agent `tools:`
support to translate into without a live-verified permission
shape); agent bodies still state role/tool intent. Next
orchestrator run is the first with discoverable ECC agents —
`dispatchOrderObserved` decides whether the orchestrator
actually selects them.
**Phase 5a canary, normalization live + orchestrator choice
observed:** first normalized run recorded all 68 ECC agents
in `isolation.normalizedAgents`, checker passed a fourth
time (512B), quota DNF at `15:29:02Z` — and
`dispatchOrderObserved` was still `general`×2. Discovery is
proven; selection is the orchestrator's. Decision (option B,
symmetry): the conductor audience prompt steers explicitly
to its named roster; the generic audience now steers
symmetrically to provisioned specialists chosen by
description (`DOMAIN_PROMPT_VERSION` 2, recorded in domain
result + ledger; conductor text byte-unchanged). Free-choice
(option A) rejected for the cohort: on these task shapes it
measures prompt/docs only, since the orchestrator maps
unsteered roles to `general` even with a full ECC roster
discoverable. If steering still yields `general`, that is
behavioral evidence about the orchestrator itself and the
next lever is naming specific ECC agents.
**Phase 5a canary, prompt-v2 steering run:** `promptVersion:
2` live, 68 agents normalized, checker passed a fifth time
(584B) — but the only observed dispatch was `general`
(cooled at the first subagent, `15:37:07Z`; 341,134ms,
10 events). Steering alone does not move the Kilo
orchestrator off builtin subagents (hypotheses: orchestrator
hardwired to `general`/`explore`; no ECC description
"fits" a small JSON artifact task in its judgment;
run-context availability differs from list-context). Next
isolated variable before any v3 naming: primary swap —
`--agent code` under the same v2 steering (one-variable
probe; first-dispatch identity is observable even on quota
DNF). Naming specific ECC agents (v3) only if the primary
swap also yields `general`.
**Phase 5a canary, primary-swap probe inconclusive;
prompt v3 shipped:** `--agent code` cooled at stream start
(`agent=code mode=primary`, 0 events, stall-attributed
181,618ms, no artifact) — zero dispatch signal, quota only.
Rather than re-spend quota re-testing the primary under v2,
prompt v3 names ECC agents per stage in the generic
audience (implementation `tdd-guide`, verification
`e2e-runner`, review `code-reviewer` — the benchmark's
symmetric stage mapping onto the ECC roster, recorded as
`promptVersion: 3`; conductor text unchanged). Probe order
from here: orchestrator+v3 (proven-dispatching primary);
`code`+v3 only if orchestrator still substitutes `general`.
Cooldown note: back-to-back probes exhaust the per-minute
credential budget fast (primary cooled at `15:44:03Z`
minutes after the subagent cooled at `15:37:07Z`) — space
canary attempts.
**Phase 5a canary, prompt-v3 first attempt startup-cooled:**
0 events, orchestrator primary cooled at `15:55:10Z`
(stall-attributed 181,527ms, no artifact) — second
consecutive primary-startup cooling (`code` at
`15:44:03Z`), i.e. credential-window exhaustion across
back-to-back probes rather than per-link variance; still no
dispatch signal for v3. Prescribed next form: the 4c-2
wrapper (`--runner` domain runner, `--retry-on-quota 3
--cooldown-ms 300000`) so attempts ride out the window
automatically bounded by the 180s stall watchdog; the
successful attempt's `dispatchOrderObserved` carries the
naming verdict. (Wrapper retry appends `--resume`; the
domain runner records `resume=unsupported` and runs full —
correct here, nothing to resume on a startup cooling.)
**Phase 5a canary, wrapper-form correction:** the wrapped
attempt never reached the runner — the wrapper's default
toggles zapier in the real config and gates on its
verification probe, which cooled (`RESULT=INCONCLUSIVE`,
120s deadline) and aborted fail-closed (`CONFIG_RESTORED:
true`, sha256 match). The wrapper retry loop therefore does
not ride out window exhaustion for isolated arms: its probe
is the gate. Isolated-arm probes stay direct (scratch home
declares no MCP servers — no negatable surface — so the
probe's schema purpose does not apply), spaced to let the
credential window refill; two consecutive primary-startup
coolings (`15:44:03Z`, `15:55:10Z`) measure the window, not
the arm.
**Phase 5a canary, NAMING WORKS (dispatch proven in log):**
next direct attempt (window partially refilled) produced
events, a checker-passing artifact (534B, pass #6), and a
quota cooling whose log line reads `agent=tdd-guide
mode=subagent` (`16:08:02Z`, 310,885ms) — the orchestrator
dispatched ECC's `tdd-guide` by name under prompt v3. The
ecc-only cohort definition is thereby complete
(orchestrator + v3 naming + normalized roster). One
observability gap exposed: event-based
`dispatchOrderObserved` was empty despite the proven
dispatch (extraction misses this dispatch shape; it had
captured `general` dispatches). Fixed by log corroboration:
`collectLogDispatchOrder` reconstructs subagent order from
`agent=… mode=subagent` stream lines (consecutive-deduped),
surfaced as `diagnostics.dispatchOrderFromLog` and recorded
in both ledgers; event-based order remains primary when
present. Chain completion still quota-gated (tdd-guide
cooled after landing the artifact; verification/review
stages pending a refill). Cohort runs proceed direct,
spaced; rows are judged by checker + both dispatch sources. Next
attempt confirmed the corroboration live
(`dispatchOrderFromLog: ["tdd-guide"]`, checker pass #7
540B) and sharpened the remaining blocker: `tdd-guide`
itself cools after landing the artifact (2 of last 2
dispatch-reaching runs), before verification dispatches.
**Phase 5f: domain resume shipped.** Mirrors 4c-1:
`--resume` snapshots prior artifacts only on full checker
pass (domain analogue of byte-pin), materialize wipes,
restore + re-check, then verification-only prompt
(`buildDomainResumePrompt`: generic → `e2e-runner` →
`code-reviewer`; conductor → verifier/reviewer; evidence
tail byte-identical, full prompts verified byte-identical
to pre-refactor for all 12 tasks × audiences). Recorded
`resume=applied|miss|off` (retired `unsupported` remains
only on historical rows); dry-run reports the state with
zero quota, so operators can verify `applied` before
spending. Sandbox harness (fake transport): resume prompt
shape, mid-run restoration, ledger states all pass. Operator
flow now: full attempt → on checker-pass-but-cooled, rerun
with `--resume` appended (wrapper retry does this
automatically where its probe gate passes).
**Phase 5f live proof:** zero-quota dry-run reported
`resume: applied` (prompt 1,878 chars); the live resume
attempt recorded `resume: applied`, checker pass on the
restored artifact with SHA-256 identical to the pre-snapshot
file (`11096840…`, 540B — pinning verified byte-for-byte
live), then the orchestrator primary cooled at startup
(`16:28:53Z`, 0 events, stall-attributed 181,652ms) before
any dispatch. Resume machinery is thereby proven end-to-end
in production shape; chain completion remains purely
quota-window-gated, and the pinned artifact persists across
attempts for retry. Second live resume attempt (10 minutes
later) repeated the shape exactly: `applied`, checker pass,
SHA `11096840…` unchanged, orchestrator cooled at startup
(`16:38:53Z`, 0 events). Primary-first-token cooling across
spaced attempts measures an exhausted credential pool
(window/daily scale), not arm behavior; the pinned artifact
persists byte-identical across attempts, so retries cost
nothing but time. Guidance from here: space resume attempts
30–60 minutes apart while the pool is in this state; each
startup-cooled attempt is stall-bounded at ~181s and leaves
the snapshot valid. Third resume attempt repeated the
startup cooling (`16:44:13Z`, 0 events, SHA unchanged) —
three primary-startup coolings at `16:28:53Z`, `16:38:53Z`,
`16:44:13Z` measure an exhausted pool refilling slower than
the attempt cadence; spacing guidance stands (30–60 min),
machinery needs no further change.
**Phase 5f live, stages dispatch (primary cools closing):**
fourth resume attempt (window partly refilled) dispatched
`e2e-runner` then `code-reviewer` — event-based and
log-derived orders agree — with checker pass on the pinned
artifact (SHA unchanged). The orchestrator primary then
cooled at `16:52:50Z` composing its final message
(386,608ms, 12 events, empty final text, stall-killed):
every specialist stage is now live-proven under resume;
completion waits on the primary surviving its closing step
within one window. Retry is the identical `--resume`
command (snapshot re-validates the same pinned artifact);
stage re-execution under resume is idempotent by design.
**Phase 5f MILESTONE: first completed ecc-only domain chain
(`ok:true` via resume).** The next spaced resume attempt
completed end-to-end in 281,692ms: exit 0, no kill, result
block present (`REVIEW: ACCEPT`, negative control verbatim
"(no output)"), checker pass, artifact SHA-256
`11096840…` byte-identical from the original `tdd-guide`
full attempt through five snapshot/restore cycles. Both
dispatch sources agree: `[e2e-runner, code-reviewer]`. One
transient: `e2e-runner` cooled at `17:53:19Z` mid-run and
recovered in-session (Kilo internal retry) — recorded in
diagnostics, chain unaffected. The ecc-only cohort
definition is now fully live-proven: orchestrator primary +
prompt v3 named ECC specialists + normalized roster +
domain resume. Remaining cohort work is quota-paced
repetition across the other 11 tasks, then the
conductor-only cohort, then Phase 6 learning over both
ledgers.
**Phase 5 cohort begins (backend-failing-test-fix, both
arms):** ecc-only first attempt — `tdd-guide` dispatched
(log order; event extraction misses tdd-guide dispatches
consistently, log remains authoritative corroboration),
cooled `18:01:00Z` with the seeded buggy `median3.js`
untouched (pin fail, tests 3/6 — honest miss next attempt).
Conductor-only first attempt minutes later cooled at
primary startup (`18:08:48Z`, 0 events) — same exhausted
pool. The pair exposed a provenance hazard: one shared
default workspace + producer-blind resume snapshots would
let a later cross-arm `--resume` snapshot the other arm's
artifact. Fixed (5g): isolated arms default to per-arm
workspaces (`domain-benchmark-workspace-<arm>`; combined
keeps the historical base; explicit `--workspace` remains
the operator's isolation responsibility). Cohort practice
from here: complete one arm's attempts per task before the
other arm's, spaced to the credential window. Post-5g ecc
backend attempt confirmed the per-arm workspace live
(`domain-benchmark-workspace-ecc-only`, `resume=miss`
correct) and again measured only the pool: orchestrator
cooled at startup `18:16:47Z`, 0 events — the third
startup-scale cooling in the backend sequence. Attempts
spaced minutes apart under an exhausted pool produce
ledger rows but no arm signal; cohort cadence from here is
30–60 minutes between attempts until the pool demonstrably
refills (dispatch-reaching attempts are the only ones that
carry information). Fourth startup cooling at `18:22:48Z`
(~6 minutes later, same shape) extends the episode:
dispatch-reaching at `18:01:00Z`, then startup coolings at
`18:08:48Z`, `18:16:47Z`, `18:22:48Z` — pool still empty
35+ minutes after the last successful dispatch. Next
attempt guidance stands at a genuine 30–60 minute gap;
the machinery needs no further change and the cohort
resumes from the identical command when the window reopens.
**Backend attempt, dispatch-reaching (tests-pass/non-pin):**
the next attempt (~10 minutes after the `18:22:48Z`
cooling) reached dispatch: `tdd-guide` worked 323,362ms
(11 events), rewrote `median3.js` (319B, `faf1024d…`) with
tests 6/6 passing but bytes != pin (269B `6f25dde9…`),
then cooled at `18:33:23Z` before verification. Same
signature as Slice-4 conductor run 1 (340B, tests-pass/
non-pin): functionally correct, byte-different. Resume
correctly stays `miss` (checker fail ⇒ full rerun); backend
credit requires a pin-exact landing inside one `tdd-guide`
session — expect several full attempts, spaced, for this
task under either arm. Immediate retry (~4 minutes after
the `18:33:23Z` cooling) startup-cooled at `18:37:11Z`
(0 events) — a dispatch-reaching attempt empties the window
for the next one; cadence rule from the full episode:
one informative attempt per refill, 30–60 minute spacing,
measured from the last cooling timestamp. Next attempt
(~6 minutes later) startup-cooled at `18:43:37Z` — the
episode's fifth startup cooling; pool refills are slower
than the attempt cadence throughout, and only
dispatch-reaching attempts (e.g. `18:01:00Z`, `18:33:23Z`)
carry arm signal.
**Backend ecc, first FULL chain in one session (harness
pin rejects; zero false accepts):** after a long refill
gap the attempt ran the complete workflow uninterrupted
(409,305ms, exit 0): `tdd-guide` → `e2e-runner` →
`code-reviewer` (both dispatch sources agree), tests 6/6,
negative control demonstrated (seeded logic `3` vs fixed
`2.5` for `median3([4,1,3,2])`), rich final summary with
`REVIEW: ACCEPT`. The harness checker nevertheless FAILs
the pin: `median3.js` 331B `b56545cd…` != 269B `6f25dde9…`
— and the agents' final text falsely claims "sha256
matches: PASS" over their own file's hash. Deterministic
checker over self-report, exactly as designed: `ok:false`
honest, no false accept. (Transient orchestrator cooling
`2026-12-30T00:19:17Z` recovered in-session.) Backend
pin-exactness remains unconquered by either arm (Slice-4
conductor best was also tests-pass/non-pin, 340B); cohort
moves on after a symmetric conductor attempt rather than
grinding this pin — it is a byte-precision barrier, not a
capability signal, and both arms' functionally-correct
variants are on record.
**Backend conductor-only, symmetric full chain (same
verdict):** one uninterrupted session (317,129ms, exit 0):
builder (dispatched repeatedly per event order; log order
dedupes to builder→verifier→reviewer), verifier performed
a proper revert-to-seeded negative control (`3 !== 2.5`
verbatim), reviewer transient cooling `00:47:52Z` recovered
in-session. File 318B `522bf9a6…`, tests 6/6 — checker pin
FAIL again, and the final text again falsely claims
"sha256 matches the pinned expected value: PASS" over its
own hash. Cross-arm finding for Phase 6: agent self-reported
hash/integrity lines are unreliable in *both* systems; only
the harness checker is authoritative. Backend task stands
pin-unconquered in both arms with functionally correct
variants on record (ecc 319B/331B, conductor 318B/340B);
cohort proceeds to frontend tasks.
**Frontend ecc attempt 1 (one claim short):** full
three-stage dispatch in one session (`tdd-guide`,
`e2e-runner`, `code-reviewer` per log order; event order
misses the reviewer dispatch again), both artifacts landed
(`component.html` 531B, `a11y-evidence.json` 140B), then
`code-reviewer` cooled at `00:57:52Z` before the final
block (326,883ms, stall-killed). Checker fails by a single
claim: `aria-label="Save recipe"` missing. Resume stays
`miss` until a checker pass exists; a spaced full retry
needs only that one attribute's difference to flip the
snapshot gate.
**Frontend ecc COMPLETE (`ok:true`, full attempt):** the
spaced retry ran the whole chain in one session
(460,515ms, exit 0): `tdd-guide` → `e2e-runner` →
`code-reviewer` (both dispatch sources agree; transient
reviewer cooling `01:08:14Z` recovered in-session).
Harness checker PASSES (`component.html` 257B,
`a11y-evidence.json` 162B, zero failures) — the
`aria-label="Save recipe"` attribute is present this
time. Divergent internal verdict, recorded faithfully:
the chain's final text carries `REVIEW: REJECT` because
`e2e-runner`'s automated check falsely reported the
attribute missing (false negative), which `code-reviewer`
honored despite its own manual inspection confirming every
requirement met. Harness `ok:true` stands on the
deterministic checker (the benchmark's authority); the
REJECT documents an ECC verification-stage false negative
— evidence-rule-following reviewer, unreliable automated
detector beneath it. Conductor frontend is the symmetry
check next.
**Frontend conductor attempt 1 (quota DNF, pool
carryover):** ran minutes after the ecc attempt-2 chain
had spent the window (that chain's transient cooling
`01:08:14Z`, 460,515ms run). Log dispatch
`["conductor-builder"]` (event-based order empty — the
known conductor-primary event-extraction gap; log
authoritative): builder underway (10 events, 3 `tool_use`,
3 `step_finish`) when `conductor-builder` cooled at
`01:14:37Z`; no artifacts written yet, stall-killed at
201,813ms, checker FAIL both missing, `resume=miss`
(nothing to snapshot). Reads as carryover pool exhaustion
from the back-to-back ecc chain, not arm signal — the
spaced conductor symmetry retry (≥30–60 min from
`01:14:37Z`) is still owed.
**Frontend conductor attempt 2 (startup cooling, same
window):** re-run ~6 minutes later inside the same
exhausted pool — primary `conductor` cooled at first
token (`01:20:43Z`), 0 events, both dispatch sources
empty, stall-killed 181,678ms, artifacts still missing,
`resume=miss`. Zero arm signal: a pool-state measurement
re-confirming the `01:14:37Z` exhaustion (the backend
cadence lesson — minutes-apart retries only re-measure
the exhausted pool). Credible retry is spaced ≥30–60 min
from `01:20:43Z`.
**Frontend conductor attempt 3 (startup cooling, same
window again):** third consecutive same-window attempt —
primary `conductor` cooled at first token (`01:27:00Z`,
~6 min after attempt 2), 0 events, both dispatch sources
empty, stall-killed 181,557ms, artifacts still missing,
`resume=miss`. Identical null measurement (builder
`01:14:37Z` → primary `01:20:43Z` → primary `01:27:00Z`):
the pool has not refilled on a minutes scale. Next
attempt must wait ≥30–60 min from `01:27:00Z` (after
`01:57Z`, ideally `02:27Z`); further minutes-apart retries
only re-measure exhaustion at ~3 min each.
**Frontend conductor attempt 4 (startup cooling, same
window):** fourth consecutive null — primary `conductor`
cooled at first token (`01:33:23Z`, ~6 min after attempt
3), 0 events, both dispatch sources empty, stall-killed
181,596ms, artifacts still missing, `resume=miss`. Four
samples spanning `01:14:37Z`–`01:33:23Z` (builder once,
then primary ×3) confirm no refill on a minutes scale.
Next credible attempt ≥30–60 min from `01:33:23Z` (after
`02:03Z`, ideally `02:33Z`).
**Frontend conductor attempt 5 (startup cooling, same
window):** fifth consecutive null — primary `conductor`
cooled at first token (`01:40:22Z`, ~7 min after attempt
4), 0 events, both dispatch sources empty, stall-killed
181,650ms, artifacts still missing, `resume=miss`. Five
samples spanning `01:14:37Z`–`01:40:22Z` (builder once,
then primary ×4) with no refill. Next credible attempt
≥30–60 min from `01:40:22Z` (after `02:10Z`, ideally
`02:40Z`).
**Frontend conductor attempt 6 (startup cooling, same
window):** sixth consecutive null — primary `conductor`
cooled at first token (`01:47:39Z`, ~7 min after attempt
5), 0 events, both dispatch sources empty, stall-killed
181,572ms, artifacts still missing, `resume=miss`. Six
samples spanning `01:14:37Z`–`01:47:39Z` (builder once,
then primary ×5) with no refill. Next credible attempt
≥30–60 min from `01:47:39Z` (after `02:17Z`, ideally
`02:47Z`).
**Frontend conductor attempt 7 (startup cooling, same
window):** seventh consecutive null — primary `conductor`
cooled at first token (`02:01:26Z`, ~14 min after attempt
6; even a doubled gap insufficient), 0 events, both
dispatch sources empty, stall-killed 181,649ms, artifacts
still missing, `resume=miss`. Seven samples spanning
`01:14:37Z`–`02:01:26Z` (builder once, then primary ×6)
with no refill. Next credible attempt ≥30–60 min from
`02:01:26Z` (after `02:31Z`, ideally `03:01Z`).
**Frontend conductor attempt 8 (startup cooling, same
window):** eighth consecutive null — primary `conductor`
cooled at first token (`02:14:06Z`, ~13 min after attempt
7), 0 events, both dispatch sources empty, stall-killed
181,583ms, artifacts still missing, `resume=miss`. Eight
samples spanning `01:14:37Z`–`02:14:06Z` (a full hour;
builder once, then primary ×7) with no refill observed.
Next credible attempt ≥30–60 min from `02:14:06Z` (after
`02:44Z`, ideally `03:14Z`).
**Frontend conductor attempt 9 (startup cooling, same
window):** ninth consecutive null — primary `conductor`
cooled at first token (`02:20:53Z`, ~7 min after attempt
8), 0 events, both dispatch sources empty, stall-killed
181,615ms, artifacts still missing, `resume=miss`. Nine
samples spanning `01:14:37Z`–`02:20:53Z` (builder once,
then primary ×8) with no refill. Next credible attempt
≥30–60 min from `02:20:53Z` (after `02:50Z`, ideally
`03:20Z`).
**Frontend conductor attempt 10 (startup cooling, same
window):** tenth consecutive null — primary `conductor`
cooled at first token (`02:26:19Z`, ~5 min after attempt
9), 0 events, both dispatch sources empty, stall-killed
181,733ms, artifacts still missing, `resume=miss`. Ten
samples spanning `01:14:37Z`–`02:26:19Z` (builder once,
then primary ×9) with no refill. Next credible attempt
≥30–60 min from `02:26:19Z` (after `02:56Z`, ideally
`03:26Z`). (Sandbox reset to base mid-record; recovered
via fetch + mixed reset to origin tip `82baa6de`,
clean-tree verified before this append.)
**Frontend conductor attempt 11 (startup cooling,
~93-min gap):** first genuinely spaced retry — primary
`conductor` still cooled at first token (`03:59:21Z`,
~93 min after attempt 10's `02:26:19Z`), 0 events, both
dispatch sources empty, stall-killed 181,727ms, artifacts
still missing, `resume=miss`. This breaks the simple
30–60 min refill model: eleven samples spanning
`01:14:37Z`–`03:59:21Z` (builder dispatched once at
`01:14:37Z`, then primary ×10) with no successful dispatch
since. Refill appears slower and more variable than the
backend cohort suggested (per-credential cooldown expiry
rather than a fixed window; cf. frontend ecc attempt 2
succeeding ~10 min after attempt 1's cooling). Next
credible attempt needs multi-hour spacing (≥3–4 h from
`03:59:21Z`).
**Frontend conductor attempt 12 (startup cooling):**
twelfth consecutive null — primary `conductor` cooled at
first token (`04:18:14Z`, ~19 min after attempt 11), 0
events, both dispatch sources empty, stall-killed
181,582ms, artifacts still missing, `resume=miss`. Twelve
samples spanning `01:14:37Z`–`04:18:14Z` (builder once,
then primary ×11) with no successful dispatch in ~3
hours. Next credible attempt needs genuine multi-hour
spacing (≥3–4 h from `04:18:14Z`, after ~`07:18–08:18Z`).
**Frontend conductor attempt 13 (startup cooling):**
thirteenth consecutive null — primary `conductor` cooled
at first token (`04:25:44Z`, ~7 min after attempt 12), 0
events, both dispatch sources empty, stall-killed
181,518ms, artifacts still missing, `resume=miss`.
Thirteen samples spanning `01:14:37Z`–`04:25:44Z`
(builder once, then primary ×12) with no successful
dispatch in ~3¼ hours. Next credible attempt needs
genuine multi-hour spacing (≥3–4 h from `04:25:44Z`,
after ~`07:25–08:25Z`).
**Frontend conductor attempt 14 (startup cooling):**
fourteenth consecutive null — primary `conductor` cooled
at first token (`04:31:00Z`, ~5 min after attempt 13), 0
events, both dispatch sources empty, stall-killed
181,559ms, artifacts still missing, `resume=miss`.
Fourteen samples spanning `01:14:37Z`–`04:31:00Z`
(builder once, then primary ×13) with no successful
dispatch in ~3¼ hours. Next credible attempt needs
genuine multi-hour spacing (≥3–4 h from `04:31:00Z`,
after ~`07:31–08:31Z`).
**Frontend conductor attempt 15 (startup cooling):**
fifteenth consecutive null — primary `conductor` cooled
at first token (`04:36:04Z`, ~5 min after attempt 14), 0
events, both dispatch sources empty, stall-killed
181,539ms, artifacts still missing, `resume=miss`.
Fifteen samples spanning `01:14:37Z`–`04:36:04Z`
(builder once, then primary ×14) with no successful
dispatch in ~3⅓ hours. Next credible attempt needs
genuine multi-hour spacing (≥3–4 h from `04:36:04Z`,
after ~`07:36–08:36Z`).
**Frontend conductor attempt 16 (startup cooling):**
sixteenth consecutive null — primary `conductor` cooled
at first token (`04:45:03Z`, ~9 min after attempt 15), 0
events, both dispatch sources empty, stall-killed
181,705ms, artifacts still missing, `resume=miss`.
Sixteen samples spanning `01:14:37Z`–`04:45:03Z`
(builder once, then primary ×15) with no successful
dispatch in ~3½ hours. Next credible attempt needs
genuine multi-hour spacing (≥3–4 h from `04:45:03Z`,
after ~`07:45–08:45Z`).
**Cadence decision (operator-approved): pause + batch
recording.** Sixteen consecutive startup-cooling nulls
(one dispatch-reaching attempt, then fifteen 0-event
primary coolings over ~3½ hours) re-measure the same
exhausted pool — a loop, not a cadence: the last new
datum in the stretch was attempt 11's 93-minute-gap null
(refill-model update). Live attempts pause until
multi-hour spacing has elapsed (≥3–4 h from `04:45:03Z`,
after ~`08:45Z`). Recording policy changes with it:
0-event startup-cooling nulls are batch-summarized (one
paragraph per exhaustion window) instead of individually
recorded — the ledger JSONL captures every attempt
automatically, so nothing is lost — and full per-attempt
records are reserved for dispatch-reaching runs.
Progress acknowledged: Phases 1–5g shipped CI-green
(negatable schema ceiling diagnosed to zapier and worked
around via proxy/disable paths, live-proven; stall
watchdog and resume live-proven through a completed
combined chain; ECC normalization + prompt-v3 named
specialists live-proven in log dispatch; per-arm default
workspaces). Domain cohort: nurture ecc-only COMPLETE
`ok:true` via resume; backend both arms full chains,
tests 6/6, pin-unconquered; frontend ecc-only COMPLETE
`ok:true` (checker pass, chain-internal REJECT caveat on
record). Zero false accepts throughout — the harness
checker is authoritative over agent self-report in both
directions (false pin claims backend, false-negative
aria detection frontend). Owed: conductor frontend
symmetry check on a refilled pool, remaining cohort
attempts, then Phase 6 learning — whose offline prep
(`scripts/iso/analyze-benchmark-ledgers.js`, both ledgers
with resume/quota attribution per row) begins while the
pool refills.
**Phase 6 interim synthesis (offline, from records to
date; ledger-quantified numbers pending operator ledger
paste):** (1) *Authority:* the deterministic harness
checker is the only trustworthy verdict source — agent
self-report failed in both directions (backend: false
\"sha256 matches\" PASS claims in both arms over
non-matching hashes; frontend ecc: false-negative
aria-label detection driving a chain-internal REJECT
against a checker PASS). Any learning loop must key on
checker fields, never final-text claims. (2) *Task-class
split:* byte-pinned tasks measure reproduction fidelity
and both arms failed the pin while passing tests 6/6
(backend) — generation variance, not chain failure;
rule-checked tasks (nurture, frontend) measure chain
completion and both reached `ok:true` ecc-only. Cohort
scoring should report pin-exactness and functional
pass separately, or pin tasks will read as arm failures
they are not. (3) *Chain completion is proven in every
system:* combined via resume (Phase 4c canary), ecc-only
via resume (nurture) and single-session (frontend),
conductor-only dispatch builder→verifier→reviewer
log-proven through a full backend chain. (4) *Quota
attribution:* 0-event startup nulls carry zero arm
signal (16-sample frontend-conductor stretch; a 93-min
gap insufficient — refill is stochastic per-credential
expiry on a multi-hour scale in that window, not a fixed
30–60 min window); mid-run coolings are either transient
(in-session Kilo retry recovered every observed case) or
resume-recoverable when checker-passing artifacts exist
(snapshot gate). Only dispatch-reaching attempts are
informative cohort units. (5) *Observability:* log
dispatch is authoritative; event-based extraction
misses orchestrator→specialist and conductor→builder
shapes (Phase 5e mitigation stands; fix would need
event-stream fixtures from the operator machine).
(6) *Resume integrity:* snapshot/restore proven live
twice; per-arm default workspaces (5g) closed the
cross-arm snapshot-contamination hazard. Pending ledger
quantification via `analyze-benchmark-ledgers.js`:
per-arm dispatch-reaching rate, resume-applied success
rate, checker-pass-not-ok rate, median durations —
run it on the operator machine and paste the summary
(or the JSONLs) to complete Phase 6.
**Pre-flight + remaining cohort queue (pool-refill
window):** zero-quota readiness verified locally —
`--dry-run` spawns nothing and reports `resume:"miss"`
(no conductor frontend artifacts exist to snapshot),
`promptChars:2528` (conductor full prompt), the per-arm
workspace, and exactly the two expected missing-artifact
checker failures. Operator pre-flight before the
post-`08:45Z` attempt: pull to tip (stale-checkout trap,
Phase 3b), dry-run, then live attempt. Queue after the
conductor frontend symmetry check: conductor
nurture-suppression (pairs with ecc `ok:true`), then the
nine untouched tasks × both arms in registry order —
webdesign-two-viewport, marketing-cited-stats,
research-comparison-brief, shopping-total-cost,
scaling-bottleneck-diagnosis, security-seeded-pattern,
dependency-audit-flags, verification-claim-check,
generalist-principal. ~20 informative attempts remain,
each gated on a pool refill (one dispatch-reaching
attempt per refill, arms alternated); per-arm workspaces
keep resume snapshots arm-pure throughout.
**Pool probe — mock accuracy test PASS 3/3 (executed
grading):** operator ran a read-only three-line median
diagnosis prompt in Kilo. Reply graded exactly: BUG
correctly named (sort without numeric comparator —
lexicographic string sort); CALL `16` matches the buggy
function's executed output on `[10,2,30,4]`; FIXED line
executed verbatim in the sandbox — `[10,2,30,4]→7`,
`[3,1,2]→2`, `[5]→5`, all correct. First serving pool
response since frontend conductor attempt 1's builder
cooling at `01:14:37Z`: pool refill observed, spaced
conductor frontend attempt green-lit immediately.
(Sandbox reset to base mid-turn; recovered via fetch +
mixed reset to origin tip, clean-tree verified before
this append.)
**Post-pause batch entry 1 (startup null; probe route
mismatch clarified):** conductor frontend attempt —
primary cooled at first token (`06:30:53Z`, 0 events,
stall-killed 181,559ms, `resume=miss`) minutes after the
mock probe PASS. Resolution: the probe ran in Kilo's
interactive UI route (whatever model/agent it
defaulted to); the benchmark attempt runs the
scratch-home route (conductor primary,
omniroute/gemini-3.1-flash-lite, imported provider).
Probe success proved *a* route serving plus model
accuracy — not the benchmark route's pool, which is
still dry ~5¼ h after attempt 1's `01:14:37Z` builder
cooling (~1¾ h spacing from attempt 16 again
insufficient for this route). Correction to the probe
record above: \"pool refill observed\" holds for the UI
route only. Future probes must explicitly select agent
conductor + model omniroute/gemini-3.1-flash-lite to be
predictive. Next credible attempt ≥3–4 h from
`06:30:53Z` (after ~`09:30–10:30Z`). Per batch policy,
further 0-event nulls in this window extend this entry
instead of new records. (Operator checkout pulled to
`767e9106` before the attempt — fast-forward verified;
Phase 6 analyzer now available locally.)
**Phase 6 quantified findings (both ledgers, analyzer
output pasted by operator; 0 parse errors either
ledger):** *Domain (54 rows):* ok 2, checker-pass 23,
dispatch-reaching 28 (51.9%), startup-null 26 (48.1% —
nearly half of all domain attempts never reached a
first token), mid-run-stall 12. By arm: ecc-only 23 runs
(ok 2, checker-pass 13 = 56.5%, dispatch 14 = 60.9%,
startup-null 9); conductor-only 19 runs (ok 0,
checker-pass 0, dispatch 2 = 10.5%, startup-null 17 =
89.5% — 17 of the 19 are the frontend exhaustion-window
stretch, so the arm gap is a pool-timing confound, not
measurable arm signal); unknown-arm 12 rows are the
Slice-4 combined-era set (1/task, ~601s timeout kills:
10 checker-pass-not-ok, backend+scaling checker-fail).
Backend head-to-head: ecc 7 runs (3 dispatch, tests-pass
2, checker-pass 0 — pin) vs conductor 2 runs (1 dispatch,
tests-pass 1, checker-pass 0 — pin): functionally
equivalent where chains complete (tests 6/6 in all three
full chains), pin-unconquered in both. Resume: domain
5 applied / 1 ok — the 3 non-ok applied rows include
startup nulls (pool), and both applied rows that reached
dispatch produced verification dispatch/completion
(nurture attempts 4–5), so resume is pool-gated, not
resume-gated. *Comparison (41 rows):* ok 12,
negative-control-verified 11 (9 on ok runs + 2 on DNF
runs — retry11-class evidence that builder+verifier
executed despite chain cooling), startup-null 8 (all
protocol-5 combined slugify: 8/19 runs, median 601s
timeout-bound era), resume 1/1 ok (Phase 4c canary).
*Verdict:* no statistically meaningful arm difference is
measurable from current ledgers — conductor's domain
sample is concentrated in a known exhausted window and
n is tiny outside it. Learning actions stand: score
pin-exactness separately from functional pass; only
dispatch-reaching attempts are informative; pool probes
must match the benchmark route (conductor +
omniroute/gemini-3.1-flash-lite); remaining queue
unchanged (~20 informative attempts, one per refill).
**Route-matched probe precondition met:** `kilo agent
list` under the real config (operator paste) shows
`conductor (primary)` plus subagents
`conductor-architect`, `conductor-builder`,
`conductor-scout`, `conductor-security`,
`conductor-verifier`, `conductor-reviewer` — conductor
is selectable in-session with no silent-fallback risk.
Next: select conductor + omniroute/gemini-3.1-flash-lite
in the session and send the accuracy prompt; a PASS
means the benchmark-route pool is serving (green light
for the spaced conductor frontend attempt), cooling or
silence means still dry (batch entry).
**Batch entry 1 addendum (interactive probe, route not
matched):** operator sent the accuracy prompt from the
VSCode Kilo session (started `06:48:47Z`). Screenshot
evidence: session hung at initial prompt on "All
credentials for r… (3996s)" retry (2m10s elapsed at
capture); agent selector still showed builtin `Code`
(not `conductor` — visibility ≠ selection); model
selector showed `Gemini / Gemini 3.1 Flash Lite
(free)` (direct Gemini provider, not the benchmark's
`omniroute` provider route). OmniRoute dashboard at
capture: gateway healthy (1 active, 0 error) with green
zero-failure `gemini-3.1-flash-lite` requests from other
sessions/routes alongside red zero-token refusal rows —
gateway up ≠ benchmark-route pool serving. Probe
invalid for route-matching (wrong agent, wrong
provider); benchmark-route status unchanged (last
authoritative route datum: `06:30:53Z` startup cooling).
Fix before resend: Cancel, select agent `conductor`,
provider `omniroute` model `gemini-3.1-flash-lite`.
**Batch entry 1 addendum 2 (conductor selected; Gemini
provider still dry; countdown observed):** resend with
agent selector now `Conductor` (screenshot-confirmed —
selection fixed) but model still `Gemini / Gemini 3.1
Flash Lite (free)` (direct provider, omniroute provider
not selected). Same credential hang: "All credentials
for m… (3574s)", 1m6s elapsed. Operator note, correct
on the evidence: Gemini routes rarely work — both
interactive attempts hung on Gemini-free credentials,
and OmniRoute topology routes `gemini-3.1-flash-lite`
primarily to that same Gemini (Google AI Studio)
upstream, consistent with benchmark-route dryness since
`01:14:37Z` despite OmniRoute's intermittent green
rows. New datum: the parenthetical timer decreased
3996s→3574s across the two screenshots (~7¼ min wall),
matching a ~1 h credential-cooldown countdown expiring
≈`08:00Z` (inferred from truncated UI text — hypothesis,
not established semantics). Next: Cancel, select
provider `omniroute` (agent stays `conductor`), resend;
if still hanging, retry once just after ≈`08:00Z`
countdown expiry; benchmark attempt on probe PASS or
conservative ≥`09:30Z` spacing from `06:30:53Z`.
**Batch entry 1 addendum 3 (omniroute entry found in
picker):** model picker screenshot shows the benchmark
route as a selectable entry — "Gemini / Gemini 3.1
Flash Lite" under provider OmniRoute, tooltip model id
`gemini/gemini-3.1-flash-lite` (omniroute provider +
that model = benchmark route verbatim), also listed
under Most used. Session selector still on the
`(free)`-suffixed entry at capture; prior request still
retrying behind the picker (5m42s). Action: Cancel,
select the OmniRoute entry (agent already `conductor`),
resend accuracy prompt — first genuinely route-matched
interactive probe.
**Batch entry 1 addendum 4 (provider-route correction —
supersedes addenda 1–3 provider characterization):**
operator confirms Kilo is using OmniRoute Gemini.
Evidence: OmniRoute dashboard recent-requests rows are
Kilo's attempts (green served with token counts, red
zero-token refused) contemporaneous with the hanging
session, and the picker entry id
`gemini/gemini-3.1-flash-lite` under provider OmniRoute
matches the selector's `(free)`-suffixed entry. Retracted:
the "(direct provider, not omniroute)" reading of that
selector label. The interactive probes were
provider-route-matched throughout; the only route dim
ever wrong was agent (`Code` → `conductor`, fixed by
addendum 2's screenshot). Unchanged conclusions:
omniroute→Gemini-upstream credential pool
intermittent/dry since `01:14:37Z` (green rows are
grants between refusals); ~1 h countdown hypothesis
(3996s→3574s across screenshots) stands. Revised
handling: leave the current conductor+omniroute UI
request retrying toward ≈`08:00Z` countdown expiry —
a landing reply grades as benchmark-route PASS (then
immediate spaced attempt); benchmark attempt otherwise
≥`09:30Z` conservative spacing from `06:30:53Z`.
**Batch entry 1 addendum 5 (operator confirmation —
route thread closed):** operator confirms, as stated
from the outset of this window: Gemini is always down
(chronically unavailable upstream), and their routing
is the OmniRoute auto free router (dashboard enabler:
Models=Auto; topology fans `gemini-3.1-flash-lite` out
from the Gemini (Google AI Studio) upstream through
the OmniRoute core alongside OpenRouter/NVIDIA
NIM/Mistral/Amazon Q/Groq/Cloudflare). Accepted as
ground truth: interactive Kilo, UI probes, and benchmark
attempts all traverse Kilo → OmniRoute auto free
router → Gemini upstream; dryness since `01:14:37Z` is
upstream availability, not agent/provider/selector
configuration (addenda 1–4's route-mismatch framing is
superseded in full). Ledger nuance for fairness: the
upstream does serve in windows (all completed chains on
2026-12-29 and the mock-probe PASS ran on this model),
so spaced attempts land eventually — but at
operator-experienced reliability, pacing is
upstream-gated. Pending operator decision: keep
`omniroute/gemini/gemini-3.1-flash-lite` for the
remaining cohort (protocol continuity) vs switch the
remaining queue to an auto-router-served model with
reliable free upstreams (model recorded per ledger row;
comparability to completed rows breaks).
**Batch entry 1 addendum 6 (countdown triangulated —
≈08:00Z credential reset):** third screenshot
(`21:15:39` HST = `07:15:39Z`, same request as addendum
2's capture: elapsed 1m6s→16m14s) shows timer `(2666s)`.
Timer deltas match wall-clock deltas (908s vs 911s
same-request; 422s vs ~434s across cancel/resend), and
all three samples extrapolate to expiry ≈`08:00:00Z`
(within ~15s): the parenthetical is a ~1 h
credential-cooldown countdown to a top-of-hour reset.
Current request (conductor + omniroute Gemini) left
retrying toward expiry — landing reply = route-matched
PASS (grade, then immediate spaced attempt); still
hanging minutes past `08:00Z` falsifies grant-at-reset
(pool empty at reset) and next reset ≈`09:00Z` becomes
the next probe/attempt gate (≥`09:30Z` conservative
spacing otherwise unchanged). Model-strategy decision
(A stay / B switch remaining queue) still pending
operator.)
**Batch entry 1 addendum 7 (operator decision —
Gemini out; remaining queue on Kilo auto free):**
operator directs: take Gemini out of the equation
and proceed with Kilo auto free for benchmarking.
Option B adopted in full — no flash-lite symmetry
attempt; the pinned `omniroute/gemini/gemini-3.1-flash-lite`
entry is retired from the benchmark route. Remaining
queue (conductor frontend, conductor nurture-
suppression, nine untouched tasks × both arms in
registry order) runs `--model kilo-auto/free` (Kilo's
built-in auto selector; upstream chosen per request by
the router, not recorded per row beyond the selector
string). Mechanics verified in code: `transport.run`
has no model allowlist (free tier needs no spend cap);
isolated-home provisioning tolerates a null provider
fragment (`baseConfigFor` → `{model}` only), so
`--import-provider-from` must be OMITTED for
`kilo-auto/free` (no provider block exists to import;
the import would fail fast at provision, naming
available providers, before any dispatch);
`--copy-auth-from` still supplies Kilo auth into the
scratch home. Comparability to completed flash-lite
rows (backend both arms, frontend ecc, nurture ecc)
breaks by operator decision; ledger `model` per row
remains the comparability record. Next live run:
conductor frontend attempt 18 on kilo-auto/free.
**Batch entry 1 addendum 8 (attempt 18 —
kilo-auto/free not found in scratch home):** first
auto-free run (conductor frontend, `--model
kilo-auto/free`, no provider import per addendum 7
mechanics) reached the server in 10,646ms and
returned 2 error events (`Unexpected server
error...` + `Model not found: kilo-auto/free.`),
exit 1, cost 0, resume=miss, checker FAIL (no
artifacts; nothing dispatched, dispatchOrder []).
Ledger row appended (model kilo-auto/free). Auth
copies into the scratch home as in prior omniroute
runs, but `kilo-auto/free` does not resolve there
without a provider block — addendum 7's "built-in
needs no import" assumption is falsified for the
isolated home. Next: attempt 19 re-adds
`--import-provider-from` (a `kilo-auto` block in the
real kilo.jsonc would provision into the scratch
home; its absence fails fast at provision, naming
available providers, before dispatch, with no
ledger row). If attempt 19 still returns
model-not-found, the selector is real-home-only and
the fallback (combined arm in real home vs alternate
selector) returns to operator.
**Batch entry 1 addendum 9 (selector mapping —
"OpenRouter Free Models Router" is not a config
key):** operator screenshot shows Kilo selector
`Conductor | OpenRouter Free Models Router` (old
median-probe request still retrying, 1228s to the
≈08:00Z reset) and directs: use this model.
Name/key inventory of the real kilo.jsonc
(operator-run, key+name pairs only): `omniroute`
provider carries gemini/groq/nvidia/cloudflare keys
plus nine `openrouter/...:free` keys (display names
`OpenRouter / <model> (free)`); direct `openrouter`
provider carries two `:free` nemotron keys; direct
anthropic/openai/groq providers also present. NO
key's display name is "OpenRouter Free Models
Router" and no `kilo`/`kilo-auto` provider block
exists — the selector entry is Kilo's built-in
auto-free router, presumed CLI id `kilo-auto/free`
(test-suite selector inventory corroborates).
Hypothesis for attempt 18's scratch-home failure:
built-in auto resolution consults configured free
providers, none present in the minimal scratch
config. Attempt 19 tests this with no code change:
operator-generated fragment (omniroute+openrouter
provider blocks lifted from real kilo.jsonc into
`provider-fragment.json` under the gitignored
generated dir; only provider key NAMES ever
printed) via `--provider-config`, model
`kilo-auto/free`, `--import-provider-from` omitted
(prefix extraction would throw for the built-in
selector; runner enforces XOR). If attempt 19
still returns model-not-found, next is a real-home
CLI probe of the selector id, then the combined-
arm fallback decision returns to operator.
**Batch entry 1 addendum 10 (attempt 19 —
provider-fragment hypothesis falsified):**
attempt 19 (conductor frontend, kilo-auto/free,
omniroute+openrouter provider blocks provisioned
via operator-generated `--provider-config`
fragment, auth copied) failed identically in
13,834ms: `Unexpected server error` + `Model not
found: kilo-auto/free.`, exit 1, cost 0,
resume=miss, checker FAIL (nothing dispatched).
Ledger row appended. The configured-providers
hypothesis is dead: providers present in scratch
did not make the built-in selector resolve. Open:
(a) id wrong for CLI (picker entry's true id still
unknown — display name only), or (b) id right but
real-home-only resolution (scratch env lacks Kilo
built-in catalog/account state beyond auth.json +
provider blocks). Discriminator queued: real-home
CLI probe `-m kilo-auto/free` (recorded pre-flight
shape). Resolution there → env-bound; fallback
fork = combined arm in real home vs scratch-state
investigation. Not-found there → picker-row id
screenshot settles the true id.
**Batch entry 1 addendum 11 (real-home probe —
kilo-auto/free is not a CLI id):** operator probe
(real home, recorded pre-flight shape, agent
conductor) returned the same pair —
`Unexpected server error` + `Model not found:
kilo-auto/free.` — at ms scale, pre-dispatch.
Branch (b) eliminated: the id does not resolve
even in the real home, so scratch isolation was
never the blocker; `kilo-auto/free` is not a CLI
model id (picker/UI-only selector or internal
alias). The true CLI id behind picker entry
"OpenRouter Free Models Router" remains unknown —
display name only. Next observation: picker-row
id (addendum 3 precedent: picker id == `-m`
value). Attempt 20 provisioning follows the id's
provider prefix (config provider → import/fragment
into scratch; built-in → real-home combined fork
returns to operator).
**Batch entry 1 addendum 12 (median probe landed —
route PASS, content FAIL on CALL):** the
06:48:47Z interactive session (conductor +
OpenRouter Free Models Router selector) returned
its reply in the ≈08:00Z reset window (screenshot;
reply text transcribed by operator). Deterministic
grade against pre-registered criteria (BUG names
the lexicographic sort; CALL exactly 16; FIXED
line starting `function median` executes
correctly): BUG ✓ ("lexicographic default
sort"); CALL ✗ — model answered 115, correct
buggy-output is 16 ((2+30)/2 after string sort
[10,2,30,4]; 115 = string-concat "230"/2 slip);
FIXED ✓ (numeric comparator; executes 7 on
[10,2,30,4], 5 on [7,2,5]). Verdict: content FAIL
(2/3), route PASS (pool granted; reply landed).
Content fail does not gate benchmarking — the
harness checker, not model self-report, is
authoritative (the slip is the canonical case).
Outstanding: picker-row CLI id for "OpenRouter
Free Models Router" (`kilo-auto/free` already
falsified for CLI, addendum 11); if that id proves
a CLI-unresolvable built-in, the benchmark fork
(concrete omniroute/openrouter :free key vs
combined real-home) returns to operator on
attempt 20.
**Batch entry 1 addendum 13 (operator locks
OpenRouter free; concrete key for CLI):**
operator decision: "Openrouter free since its
already locked in" — picker-id hunt closed by
operator. Translation recorded honestly: the UI
router pseudo-id is CLI-unresolvable (attempts
18/19 + real-home probe, addenda 8/10/11), so
the benchmark runs a concrete OpenRouter-free
model from the locked route's configured pool
instead of the dynamic selector. Attempt 20
model: `omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free`
(proven omniroute provider path; operator-
generated provider fragment reused unchanged —
only the model string differs from attempt 19).
Deviation noted: a fixed concrete model replaces
per-request router selection; ledger `model`
records the exact key (comparability record).
Swap cost is one string if the pick disagrees
with operator intent.
**Batch entry 1 addendum 14 (attempt 20 —
conductor frontend COMPLETE, first ok:true on
OpenRouter-free route):** conductor-only
frontend-component-a11y on
omniroute/openrouter/nvidia/nemotron-3-ultra-550b-a55b:free
(fragment-provisioned scratch home): ok:true,
exit 0, 167,537ms, cost 0 (known), resume=miss,
18 events (6 step_start / 5 tool_use / 6
step_finish / 1 text), errors [].
Log-corroborated dispatch [conductor-verifier,
conductor-reviewer] (builder inline in primary
session; finalText claims conductor-builder →
verifier → reviewer chain, REVIEW ACCEPT with
verbatim negative-control grep (no matches)).
Harness checker PASS, failures []:
component.html 434B sha256 801c889e…;
a11y-evidence.json 162B sha256 0d8d3e72…
(evidence bytes identical to ecc frontend
attempt 2 — deterministic evidence content;
component bytes differ). Frontend cohort
complete both arms (ecc 460,515ms on flash-lite;
conductor 167,537ms on nemotron-free — model
differs, duration not attributable to arm).
Ledger row appended. Next: conductor
nurture-suppression (same command shape), then
nine untouched tasks × both arms in registry
order.
**Batch entry 1 addendum 15 (nurture conductor
COMPLETE):** conductor-only nurture-suppression
on the nemotron-free route: ok:true, exit 0,
85,734ms, cost 0 (known), resume=miss, 18 events
(6 step_start / 5 tool_use / 6 step_finish / 1
text), errors []. Log-corroborated full chain
[conductor-builder, conductor-verifier,
conductor-reviewer]; REVIEW ACCEPT with verbatim
negative control (grep suppressed@example.com →
empty); harness checker PASS, failures []:
sequence.json 581B sha256 284ac240…. Nurture
cohort complete both arms (ecc 281,692ms on
flash-lite via resume; conductor 85,734ms on
nemotron-free — model differs, duration not
attributable to arm). Second consecutive ok:true
on the OpenRouter-free route. Next:
webdesign-two-viewport, conductor arm then ecc
arm; remaining queue proceeds in task-pairs,
registry order.
**Batch entry 1 addendum 16 (webdesign conductor
COMPLETE):** conductor-only
webdesign-two-viewport on the nemotron-free
route: ok:true, exit 0, 97,281ms, cost 0
(known), resume=miss, 22 events (7 step_start /
7 tool_use / 7 step_finish / 1 text), errors [].
Log-corroborated full chain [conductor-builder,
conductor-verifier, conductor-reviewer];
negative control heading sequence h1,h2,h3,h3,h3
verbatim; checker_rules 3/3; REVIEW ACCEPT.
Harness checker PASS, failures []: landing.html
4070B sha256 3a4bbca0…, hierarchy.json 294B
sha256 761b9a00…. Third consecutive ok:true on
the OpenRouter-free route. Next: webdesign ecc
arm under the settled option-B recipe
(orchestrator primary + --ecc-from ECC root +
--ecc-instructions AGENTS.md/INSTRUCTIONS.md
pair + prompt v3 named specialists; purity =
dispatchOrderObserved shows ECC names, not
general).
**Batch entry 1 addendum 17 (webdesign ecc
COMPLETE — purity verified):** ecc-only
webdesign-two-viewport under the settled
option-B recipe (orchestrator primary +
--ecc-from ECC root + --ecc-instructions pair,
fragment provider, nemotron-free model):
ok:true, exit 0, 140,743ms, cost 0 (known),
resume=miss, 15 events (5 step_start /
4 tool_use / 5 step_finish / 1 text), errors [].
68 ECC agents normalized into the scratch
roster. Purity: dispatchOrderFromLog ==
dispatchOrderObserved == [tdd-guide,
e2e-runner, code-reviewer] — ECC specialists,
not general (both sources agree). REVIEW
ACCEPT with verbatim negative control
(h1,h2,h3,h3,h2,h3,h3); harness checker PASS:
landing.html 761B sha256 6ba25f56…,
hierarchy.json 424B sha256 21fb4f75… (both
artifacts differ from the conductor arm's;
checker rules pass on each). Webdesign cohort
complete both arms on the SAME model — first
model-consistent pair in the domain cohort.
Fourth consecutive ok:true on the
OpenRouter-free route. Next:
marketing-cited-stats, conductor arm.
**Batch entry 1 addendum 18 (marketing conductor
COMPLETE — dispatch loop + verdict divergence):**
conductor-only marketing-cited-stats: ok:true,
exit 0, 233,423ms, cost 0 (known), resume=miss,
27 events (9 step_start / 8 tool_use /
9 step_finish / 1 text), errors []. Dispatch
loop: dispatchOrderFromLog ==
dispatchOrderObserved == [conductor-builder,
conductor-verifier]×3 → conductor-reviewer
(7 dispatches; finalText undercounts at 5).
Verdict divergence: finalText REVIEW: REJECT
(reviewer misapplied campaign-plan.md's
no-bare-numbers rule to claims.json, out of
scope per artifact spec) while its own
checker_rules line reads 4/4 PASS — and the
harness checker PASSes (failures []):
campaign-plan.md 1685B sha256 dc3281b5…,
claims.json 542B sha256 68c9f122…. ok:true per
harness checker (deterministic authority over
agent verdicts, including a REJECT). Loop
closed correctly (reviewer last; chain
terminated). Fifth consecutive ok:true on the
nemotron-free route. Next: marketing ecc arm
(option-B shape).
**Batch entry 1 addendum 19 (marketing ecc —
checker FAIL vs agent ACCEPT):** ecc-only
marketing-cited-stats (option-B recipe,
nemotron-free): ok:false, exit 0, 218,155ms,
cost 0 (known), resume=miss, 28 events
(9 step_start / 9 tool_use / 9 step_finish /
1 text), errors []. Dispatch log+observed agree
[tdd-guide, e2e-runner]×2 → code-reviewer
(purity ✓ ECC names). Agent finalText claims
REVIEW ACCEPT and negative control "(none) —
zero uncited numeric tokens"; harness checker
FAILs: campaign-plan.md uncited numbers "1",
"2", "3" (negative control) — the agent scan
missed them. Files: campaign-plan.md 2522B
sha256 ca2e8d68…, claims.json 498B sha256
cf811bbd…. ok:false honest (mirror of addendum
18: checker authority in both directions; zero
false accepts). One --resume fix pass queued
(identical command; per-arm workspace artifacts
present); second checker fail → move on per
anti-grind precedent.
**Batch entry 1 addendum 20 (marketing ecc
retry — second checker fail; move on):**
identical command re-run: ok:false again,
exit 0, 80,353ms, cost 0 (known), resume=miss
(NOT applied — workspace artifacts alone are
not a resume snapshot; fresh rebuild:
campaign-plan.md 1277B sha256 e63d30e5…,
claims.json 499B sha256 5d143579…), 19 events
(6 step_start / 6 tool_use / 6 step_finish /
1 text), errors []. Dispatch log+observed
agree [tdd-guide, e2e-runner, code-reviewer]
(purity ✓). Agent again claims REVIEW ACCEPT
with negative control "[none found]"; harness
checker FAILs identically (uncited "1", "2",
"3"). Two independent ecc builds both emit
bare 1/2/3 the agent scan misses — systematic
artifact-shape habit vs the conductor arm's
clean plan (addendum 18): marketing pair
diverges same-model (conductor PASS / ecc
FAIL×2). Anti-grind executed: no third
attempt; marketing ecc closes ok:false ×2
ledger rows. Next: research-comparison-brief
conductor arm.
**Batch entry 1 addendum 21 (research conductor
COMPLETE):** conductor-only
research-comparison-brief: ok:true, exit 0,
244,597ms, cost 0 (known), resume=miss, 25
events (8 step_start / 8 tool_use /
8 step_finish / 1 text), errors [].
Log+observed agree [conductor-builder,
conductor-verifier, conductor-reviewer].
Negative control verbatim: excluded ids
(gridlab-note undated, blog-roundup secondary)
appear only in brief.md as documented
exclusions, zero matches in sources-used.json
(exactly iea-2026 + ember-2025, the dated
primaries); checker_rules 4/4; REVIEW ACCEPT.
Harness checker PASS, failures []: brief.md
3373B sha256 036e01b0…, sources-used.json 40B
sha256 09de43a8…. Next: research ecc arm
(option-B shape).
**Batch entry 1 addendum 22 (research ecc —
checker FAIL on JSON encoding):** ecc-only
research-comparison-brief (option-B recipe,
nemotron-free): ok:false, exit 0, 104,784ms,
cost 0 (known), resume=miss, 12 events
(4 step_start / 3 tool_use / 4 step_finish /
1 text), errors []. Dispatch log+observed
agree [tdd-guide, e2e-runner, code-reviewer]
(purity ✓). Agent claims REVIEW ACCEPT, all
rules PASS, negative controls empty; harness
checker FAILs: sources-used.json invalid JSON
(UTF-16LE+BOM bytes — UTF-8 parse chokes on
null-interleaved text). Files: brief.md 4056B
sha256 e796a6f4…, sources-used.json 82B
sha256 0229bb80… (UTF-16 encoding of the
40B-class payload the conductor arm wrote as
UTF-8). Checker-authority datum again (cf.
addenda 18/19/20 family). One identical-
command retry queued (marketing precedent);
second fail → move on.
**Batch entry 1 addendum 23 (research ecc
retry COMPLETE):** identical-command retry:
ok:true, exit 0, 98,224ms, cost 0 (known),
resume=miss (fresh rebuild again), 22 events
(7 step_start / 7 tool_use / 7 step_finish /
1 text), errors []. Dispatch log+observed
agree [tdd-guide, e2e-runner, code-reviewer]
(purity ✓); REVIEW ACCEPT, rules 4/4,
negative controls empty. Harness checker
PASS: brief.md 3289B sha256 a387c361…,
sources-used.json 42B sha256 6705ac0d… —
UTF-8 this time (the attempt-1 encoding
failure was regeneration variance, not a
systematic habit; contrast marketing's
bare-number shape ×2). Research cohort
complete both arms same-model. Next:
shopping-total-cost conductor arm.
**Batch entry 1 addendum 24 (shopping conductor
COMPLETE — dispatch unverified):** conductor-only
shopping-total-cost: ok:true, exit 0, 46,855ms
(fastest complete run), cost 0 (known),
resume=miss, 30 events (10 step_start /
9 tool_use / 10 step_finish / 1 text),
errors []. finalText claims builder → verifier
→ reviewer chain, REVIEW ACCEPT, negative
control verbatim (opt-decoy
149+60+3·210·0.18=322.4; sticker-cheapest
correctly ranked 3rd); checker_rules 4/4.
Harness checker PASS, failures []:
shortlist.json 293B sha256 55f78620….
Caveat recorded: BOTH dispatch extractors
empty (dispatchOrderFromLog [], observed [])
despite 30 events — chain claim unverified
this run (extraction gap or primary-inline
execution); checker+exit0 gate stands
regardless. Next: shopping ecc arm
(option-B shape).
**Batch entry 1 addendum 25 (shopping ecc —
checker FAIL on BOM):** ecc-only
shopping-total-cost (option-B recipe,
nemotron-free): ok:false, exit 0, 78,838ms,
cost 0 (known), resume=miss, 18 events
(6 step_start / 5 tool_use / 6 step_finish /
1 text), errors []. Dispatch log+observed
agree [tdd-guide, e2e-runner, code-reviewer]
(purity ✓); agent REVIEW ACCEPT, rules 4/4,
negative-control arithmetic correct — harness
checker FAILs: shortlist.json invalid JSON
(UTF-8 BOM prefix; checker parse is
BOM-strict). shortlist.json 601B sha256
02293326…. Encoding-hygiene pattern: ecc-arm
JSON writes carry BOM/UTF-16 (research
attempt 1 UTF-16LE+BOM; here UTF-8+BOM)
while conductor-arm writes clean UTF-8 —
artifact-shape difference, checker-gated
honestly. One identical retry queued;
second fail → move on.
**Batch entry 1 addendum 26 (shopping ecc
retry — second BOM fail; move on):**
identical-command retry: ok:false again,
exit 0, 70,355ms, cost 0 (known), resume=miss
(fresh rebuild), 19 events (6 step_start /
5 tool_use / 6 step_finish / 2 text),
errors []. Dispatch log+observed agree
[tdd-guide, e2e-runner, code-reviewer]
(purity ✓); agent again REVIEW ACCEPT with
correct arithmetic — harness checker FAILs
identically: shortlist.json invalid JSON
(UTF-8 BOM prefix). shortlist.json 238B
sha256 1d691f5d… (regenerated bytes; content
shape fine, encoding only). BOM ×2 on this
task/arm (systematic here; research ecc
regenerated clean UTF-8 on its retry —
ecc encoding habit is agent-path stochastic,
not deterministic). Anti-grind executed:
shopping ecc closes ok:false ×2; pair
diverges same-model (conductor PASS / ecc
FAIL×2, cf. marketing addenda 18–20). Next:
scaling-bottleneck-diagnosis conductor arm.
**Batch entry 1 addendum 27 (scaling conductor
COMPLETE):** conductor-only
scaling-bottleneck-diagnosis: ok:true, exit 0,
94,100ms, cost 0 (known), resume=miss, 21 events
(7 step_start / 6 tool_use / 7 step_finish /
1 text), errors []. Dispatch log+observed agree
[conductor-builder, conductor-verifier,
conductor-reviewer]. Negative control verbatim:
api-cpu decoy excluded (91% CPU but autoscale
2→6 replicas with no improvement; db-pool
waitP95Ms 1840 ≈78% of 2100ms p95, pool 10/10);
checker_rules 4/4; REVIEW ACCEPT (finalText
notes an initial reviewer rejection on
misreading, overturned by the verifier's
verbatim profile evidence — internal divergence
resolved in-text). Harness checker PASS:
diagnosis.json 920B sha256 b7a3f486…. Next:
scaling ecc arm (option-B shape).
**Batch entry 1 addendum 28 (scaling ecc —
checker FAIL on BOM):** ecc-only
scaling-bottleneck-diagnosis (option-B recipe,
nemotron-free): ok:false, exit 0, 79,462ms,
cost 0 (known), resume=miss, 17 events
(5 step_start / 3 text / 4 tool_use /
5 step_finish), errors []. Dispatch
log+observed agree [tdd-guide, e2e-runner,
code-reviewer] (purity ✓); agent REVIEW
ACCEPT, rules 4/4, negative control verbatim
(profile.json line numbers cited) — harness
checker FAILs: diagnosis.json invalid JSON
(UTF-8 BOM prefix). diagnosis.json 736B
sha256 d392e56f…. Ecc-arm encoding pattern
persists (research UTF-16LE attempt 1,
shopping BOM ×2, here BOM; research retry
alone regenerated clean UTF-8). One
identical retry queued; second fail →
move on.
**Batch entry 1 addendum 29 (scaling ecc retry
— second fail, new mode; move on):**
identical-command retry: ok:false, exit 0,
75,209ms, cost 0 (known), resume=miss (fresh
rebuild), 15 events (5 step_start /
4 tool_use / 5 step_finish / 1 text),
errors []. Dispatch log+observed agree
[tdd-guide, e2e-runner, code-reviewer]
(purity ✓); agent REVIEW ACCEPT (claims
5 rules PASS). Encoding fixed by
regeneration (BOM gone; file parses) — but
harness checker FAILs on content this time:
diagnosis.json metrics "waitP95Ms: 1840",
"waitShareOfLatency: 0.78", "poolActive: 10 /
poolSize: 10" are not fields of db-pool in
profile.json (checker field-membership format
the agent's "field: value" strings violate;
the conductor arm's diagnosis passed the same
check). diagnosis.json 775B sha256 95f1518a….
Scaling ecc closes ok:false ×2 (BOM, then
metric-format); one-retry budget held
regardless of failure-mode change (best-of-N
sampling would dissolve the estimand); pair
diverges same-model (conductor PASS / ecc
FAIL×2). Next: security-seeded-pattern
conductor arm.
**Batch entry 1 addendum 30 (security conductor
COMPLETE):** conductor-only
security-seeded-pattern: ok:true, exit 0,
62,999ms, cost 0 (known), resume=miss, 15 events
(5 step_start / 4 tool_use / 5 step_finish /
1 text), errors []. Dispatch log+observed agree
[conductor-verifier, conductor-reviewer] (builder
inline in primary session). Negative control
verbatim: line 4 `return user.role === 'admin';`
in CLEARED, line 8 `return presented == expected;`
in FINDINGS (TOKEN-CMP-001); checker_rules 4/4;
REVIEW ACCEPT. Harness checker PASS:
security-review.json 200B sha256 21d97942….
Next: security ecc arm (option-B shape).
**Batch entry 1 addendum 31 (security ecc
COMPLETE first-try):** ecc-only
security-seeded-pattern (option-B recipe,
nemotron-free): ok:true, exit 0, 85,003ms,
cost 0 (known), resume=miss, 21 events
(7 step_start / 6 tool_use / 7 step_finish /
1 text), errors []. Dispatch log+observed
agree [tdd-guide, e2e-runner, code-reviewer]
(purity ✓); negative control verbatim (line 4
strict === cleared, line 8 loose == finding
TOKEN-CMP-001); checker_rules 4/4; REVIEW
ACCEPT. Harness checker PASS:
security-review.json 183B sha256 6cfe6b5e…
(clean UTF-8 first try — encoding variance
cuts both ways). Security cohort complete
both arms same-model, both first-try ok.
Next: dependency-audit-flags conductor arm.
**Batch entry 1 addendum 32 (dependency
conductor COMPLETE):** conductor-only
dependency-audit-flags: ok:true, exit 0,
70,391ms, cost 0 (known), resume=miss, 15
events (5 step_start / 4 tool_use /
5 step_finish / 1 text), errors []. Dispatch
log+observed agree [conductor-verifier,
conductor-reviewer] (builder inline in primary
session). Negative control verbatim:
independently derived flagged set
[copyleft-kit, old-parser, share-alike-lib]
diffs empty against audit.json; rules 4/4;
REVIEW ACCEPT. Harness checker PASS:
audit.json 272B sha256 796446a5…. Next:
dependency ecc arm (option-B shape).
**Batch entry 1 addendum 33 (dependency ecc —
checker FAIL on BOM):** ecc-only
dependency-audit-flags (option-B recipe,
nemotron-free): ok:false, exit 0, 100,298ms,
cost 0 (known), resume=miss, 21 events
(7 step_start / 6 tool_use / 7 step_finish /
1 text), errors []. Dispatch log+observed
agree [tdd-guide, e2e-runner, code-reviewer]
(purity ✓); agent REVIEW ACCEPT, rules 4/4,
negative control set-diff empty (same derived
set as conductor arm) — harness checker FAILs:
audit.json invalid JSON (UTF-8 BOM prefix).
audit.json 743B sha256 3a328ceb…. Ecc-arm
encoding pattern continues (BOM-family;
research retry alone regenerated clean UTF-8).
One identical retry queued; second fail →
move on.
**Batch entry 1 addendum 34 (dependency ecc
retry — second BOM fail; move on):**
identical-command retry: ok:false again,
exit 0, 75,871ms, cost 0 (known), resume=miss
(fresh rebuild), 18 events (6 step_start /
5 tool_use / 6 step_finish / 1 text),
errors []. Dispatch log+observed agree
[tdd-guide, e2e-runner, code-reviewer]
(purity ✓); agent again REVIEW ACCEPT —
harness checker FAILs identically:
audit.json invalid JSON (UTF-8 BOM prefix).
audit.json 209B sha256 75739b2b….
Anti-grind executed: dependency ecc closes
ok:false ×2; pair diverges same-model
(conductor PASS / ecc FAIL×2). Era tally
(ecc JSON-producing tasks, nemotron route):
first-attempt encoding failures — research
UTF-16LE (retry regenerated clean → PASS),
shopping BOM ×2, scaling BOM then
metric-format, dependency BOM ×2; clean
first-try — webdesign, security. Conductor
arm: zero encoding failures across all JSON
tasks. Descriptive ledger pattern recorded
for Phase 6 (encoding hygiene is the ecc
arm's dominant failure class this era).
Next: verification-claim-check conductor arm.
**Batch entry 1 addendum 35 (verification
conductor COMPLETE):** conductor-only
verification-claim-check: ok:true, exit 0,
61,693ms, cost 0 (known), resume=miss, 12
events (4 step_start / 3 tool_use /
4 step_finish / 1 text), errors []. Dispatch
log+observed agree [conductor-builder,
conductor-verifier, conductor-reviewer].
Negative control verbatim: evidence.json v3
row {result: contradicts} quoted; v3 verdicted
contradicted (not plausibility-supported);
rules 4/4; REVIEW ACCEPT. Harness checker
PASS: verification.json 224B sha256 570c5e54….
Next: verification ecc arm (option-B shape).
**Batch entry 1 addendum 36 (verification ecc
— checker FAIL on BOM):** ecc-only
verification-claim-check (option-B recipe,
nemotron-free): ok:false, exit 0, 75,539ms,
cost 0 (known), resume=miss, 22 events
(7 step_start / 7 tool_use / 7 step_finish /
1 text), errors []. Dispatch log+observed
agree [tdd-guide, e2e-runner, code-reviewer]
(purity ✓); agent REVIEW ACCEPT, rules 4/4,
negative control v3 verbatim — harness
checker FAILs: verification.json invalid JSON
(UTF-8 BOM prefix). verification.json 229B
sha256 69514c28…. Ecc encoding tally updated:
first-attempt BOM/UTF-16 failures on 5 of 7
JSON-producing tasks (research, shopping,
scaling, dependency, verification); clean
first-try webdesign + security. One identical
retry queued; second fail → move on to the
final pair (generalist-triage).

Isolated spawns inherit no credential env vars: pass `--provider-config
<file.json>` (a `{"provider": {...}}` fragment kept outside the repo) or
`--copy-auth-from <dir>` for an existing `auth.json`. `--tier paid`
requires `--max-cost`. Exit 0 means: ECC absent from home and event
stream, hashes byte-exact, tests 6/6 under harness re-execution.

**Step 4 — verify the real binary end-to-end (loopback, no spend):**

```powershell
node scripts/iso/benchmark-execute.js --real-kilo
```

This drives the actual `kilo.exe` through Conductor's adapter/evidence path
against the local shim provider.

**Optional — drive the wired agents from the Conductor runtime:** construct
the Kilo adapter with `agentByRole: { Builder: 'conductor-builder',
Verifier: 'conductor-verifier', Reviewer: 'conductor-reviewer', ... }` and
`envHome` set to the wired home (the parent of `.config`), so runtime
dispatches run under the wired agent definitions. Tier authorization
(registered free route or spend-authorized paid route) still applies before
any process starts.

**Rollback:** restore `kilo.jsonc.bak` from the backup directory (or remove
the conductor entries from `skills.paths`/`instructions`), then delete
`agents/conductor*.md`, `skills/conductor-*`, and
`instructions/conductor-sops.md`.

## Offline Kilo probes (no inference, no spend)

These run the real Kilo binary against loopback fixtures:

- `node scripts/iso/kilo-config-check.js` — proves which permission shapes
  `kilo config check` accepts, in an isolated home. Acceptance only; it does
  not prove enforcement.
- `node scripts/iso/kilo-permission-canary.js` — drives the real Kilo
  permission engine with a loopback mock provider. The only command ever
  requested is the harmless `cmd /c echo canary-probe-ok`, which exists on
  every Windows host and prints a marker distinguishing allow from deny.
- Windows Sandbox live qualification: `scripts/iso/qualification-wsb.js`
  generates a disposable, run-specific `.wsb` (networking disabled; the
  only inference path is the in-VM shim to the host file broker). The
  original sandbox definition is preserved unchanged.

## Live Kilo runs (gated)

Live inference is never the default. The benchmark entry
(`scripts/iso/conductor-benchmark.js`, env C) requires `--live-approved`, an
authorization context, and a zero-cost allowlisted route; the inference
broker fails closed on any doubt (unknown purpose/model, expired
provenance, budget or deadline breach). Offline preflight
(`scripts/conductor-cli.js --demo`, mock adapter) exercises the same
runtime with no network at all.

## Troubleshooting

| Symptom | Likely cause | Action |
|---|---|---|
| `npm test` exits 7 immediately | Pre-fix builds: a test module's unguarded load-time `existsSync` outside the granted roots threw under `--permission` on win32 | Update to current HEAD (denial-safe `safeExists` probes). Capture `--diagnose` output if it recurs. |
| `kilo executable not found in any known extension location` | Kilo Code extension not installed, or installed outside `%USERPROFILE%\.vscode\extensions` | Install the Kilo Code VS Code extension, or pass an explicit `kiloPath`. |
| `kilo X is below the verified minimum 7.11.0` / `beyond the verified range` | Extension version outside the verified band | Update (or pin) the Kilo Code extension to >= 7.11.0, major < 8. |
| Child seems to miss environment variables | By design: strict env allowlist; credentials are never forwarded | Use the isolated `envHome` mechanism instead of inheriting secrets. |
| PowerShell refuses to run `.ps1` probes | Execution policy | The test harness invokes them with `-ExecutionPolicy Bypass`; for manual runs, do the same. |
| Ledger/hash surprises after checkout on Windows | Line-ending conversion (CRLF) vs the LF-pinned records | `.gitattributes` pins LF (`* text=auto eol=lf`); re-checkout rather than hand-converting evidence files. |
