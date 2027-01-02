# Activation runbook — controlled activation (operator-supervised)

Recorded: 2026-12-28. Scope: **controlled activation only** — $0 spend
(free tier), operator present, per-dispatch budgets and authorizations.
This is not unattended/production activation, and it authorizes no
savings/superiority claim (see `docs/CLAIMS-EVIDENCE-REGISTER.md`;
C-010/C-020 remain the only path to such claims).

Activation source of truth is the branch `arena/21b2adb7-conductor`
(321 commits ahead of `main` at recording; merging to `main` is a
separate decision taken after Step 5 evidence, Step 6).

## Preflight evidence (sandbox checkout, 2026-12-28)

- Tree clean; HEAD == `origin/arena/21b2adb7-conductor` (`a925e3ef`
  plus this runbook commit).
- `npm test` (contained suite): 1166 tests, 1158 pass / 0 fail /
  8 skipped; CI run 53125523291 success (ubuntu + windows-latest,
  Node 26).
- `node scripts/demo.js`: 6/6 scenarios behave as expected.
- `premium-qualification-run.js --dry-run` (js-money-rounding):
  negative control discriminates (seeded defect fails as required);
  spawns no Kilo session, spends nothing.

## Step 1 — pull and verify identity (operator PC)

```powershell
cd C:\Users\josho\Conductor-new
git pull origin arena/21b2adb7-conductor
git rev-parse HEAD
git ls-remote origin arena/21b2adb7-conductor
```

Acceptance: both hashes equal; tree clean (`git status --short` empty).

## Step 2 — zero-spend preflight on the operator PC

```powershell
cd C:\Users\josho\Conductor-new
npm test
node scripts/iso/kilo-config-check.js
node scripts/iso/benchmark-execute.js --real-kilo
node scripts/iso/premium-qualification-run.js --mission js-money-rounding --dry-run
```

Acceptance: contained battery 0 failures; config-check clean
(including the conductor wiring inventory: `CURRENT` — every kilo
config dir byte-current vs `wire-kilo.js` generation; exit 3 with the
remedy named if absent/stale/partial);
`--real-kilo` drives the real `kilo.exe` through the adapter/evidence
path against the loopback shim (no inference spend) and passes;
dry-run negative control discriminates. Any failure here stops the
sequence — do not proceed to live steps.

## Operator preflight record (Steps 1–2 executed 2026-12-28, operator PC)

Transcript returned by the operator (`new 1.txt`, PowerShell 7.7.1,
`C:\Users\josho\Conductor-new`):

- Step 1: `git pull` fast-forward `1e602e6a..d12fbf73` (23 files);
  `git rev-parse HEAD` = `d12fbf7365a9b20bf4f677cab20274e56e7a75e7`,
  matching the pushed tip. (The `ls-remote` identity check was typed
  as a trailing comment on the rev-parse line and not separately
  executed; pull banner + rev-parse establish identity.)
- Step 2 `npm test` (Windows, contained): **1196 tests, 1193 pass /
  0 fail / 3 skipped** (199 suites; the PS-gated cases that skip on
  Linux executed here).
- Step 2 `kilo-config-check.js`: **REFUSED** — "validated against
  7.11.2 only, found 7.11.3". Gate defect: four iso probe scripts
  exact-pinned 7.11.2 while `kilo-transport.versionCompatible`
  (verified band >=7.11.0 <8) is the gate the real-binary path uses.
  Fixed by aligning all four scripts to `versionCompatible` plus a
  regression-guard test (same commit as this record's code change).
  **Re-run `kilo-config-check.js` after pulling the fix** — Step 2 is
  not fully green until it prints per-shape ACCEPTED/REJECTED lines
  instead of the refusal.
- Step 2 `benchmark-execute.js --real-kilo`: **52/52 PASS,
  `VERDICT=BENCHMARK_EXECUTION_VERIFIED`** — real `kilo.exe` 7.11.3,
  4 dispatches (Architect>Builder>Verifier>Reviewer), 16/16 artifacts
  independently verified, provider network operations = 0 (loopback
  shim), workspace files `planner.js`/`planner.test.js` written by
  Kilo. Evidence JSON on the operator PC:
  `evidence\benchmark-execution-c1a2d3e4-f5a6-4b78-9c0d-ef1234567890.json`
  (attach it with the next return so it enters the repo record).
- Step 2 dry-run (js-money-rounding): `ok:true`, spawned:false,
  negative control discriminates — matches sandbox preflight.

Next: pull the gate fix, re-run `kilo-config-check.js` (Step 2
closure), then Step 3 (MCP re-auth) and Step 4.

### Step 2 closure + Step 4 launch (second return, 2026-12-28)

- Pull fast-forward to `3036727c`; `git rev-parse HEAD` ==
  `git ls-remote` == `3036727cd1671311bb72eb5156cec3414b7a238f`
  (identity now verified by both commands, separately executed).
- `kilo-config-check.js` on Kilo 7.11.3: `compatible: true`; shapes —
  `v2-permissions-array` REJECTED exit=1 (expected: 7.11.x rejects the
  V2 array), `v1-permission-map`/`v1-permission-scalar`/
  `v1-permission-exact`/`v1-permission-ask` ACCEPTED exit=0,
  `v1-plus-policy` REJECTED exit=1. The probe completed its purpose
  (which shapes this Kilo accepts); **Step 2 is closed**.
- Step 3 (MCP `openrouter` re-auth): the transcript shows the comment
  lines only — UI re-authentication is not evidenced there and remains
  to be confirmed by the operator in a fresh Kilo session.
- Step 4 launched: `CONDUCTOR_MAX_CALLS_PER_RUN=5`, run id
  `facc1cc6-fe52-4608-9fd9-ff5054f6ebf9`, generator returned
  `WSB_WRITTEN ok:true`, sandbox started via Start-Process. Outcome
  pending sandbox completion; results land in
  `sandbox\results\run-facc1cc6-fe52-4608-9fd9-ff5054f6ebf9\`.

### Step 4 supervisor attempt + pricing staleness (third return, 2026-12-28)

- Direct-launch attempt superseded (see Step 4 correction): empty
  results, no inference path existed, no spend; does not count.
- Pull to `7c8a6c61` verified; HMAC key already present (4a no-op).
- Mint succeeded: run `b8d2640f-7305-453d-b94d-11f2bf0612a2`,
  expires `2027-01-01T11:49:32.348Z`, 5 calls / 120000 ms.
- Supervisor refused at preflight **PF3 `PRICING_EVIDENCE_STALE`**
  (age 685137s > maxAgeMs 86400s; PF1/PF2 passed). Preflight runs
  before consumption (r31 lesson), so the authorization was **not**
  burned — but it is bound to the stale pricing file's hash (PF5),
  so it cannot survive a pricing refresh.
- Missing tooling built: `qualification-pricing-refresh.js` re-fetches
  the pinned catalog, derives fresh zero-price evidence, and
  self-checks with the supervisor's evaluator before writing.
- Required sequence once `b8d2640f…` expires (the minter refuses to
  overwrite a still-valid authorization): refresh pricing → mint →
  immediately run `qualification-run-r23.js`.

### Refresh executed; PF5 binding stop (fourth return, 2026-12-28)

- Pull to `6ae86aea` verified. Pricing refresh succeeded:
  `PRICING_FRESH`, retrieved `2027-01-01T10:55:05.640Z` (operator PC
  clock), pricing sha256
  `cc34bc696891c336a7883d06e0a2a62139f4b36a69039a8be1dbc56ed36dfcb9`,
  catalog saved as
  `evidence/kilo-anonymous-catalog-20270101T105505.640Z.json`.
  The bound model is still zero-priced in the live catalog.
- Mint refused `AUTHORIZATION_ACTIVE_EXISTS` (`b8d2640f…` valid until
  `2027-01-01T11:49:32.348Z`) — the guard working as designed; the
  attempt ran at ~10:55Z, before expiry.
- Supervisor: PF1/PF2/PF3(`PRICING_FRESH`)/PF4(`AUTHORIZED`) pass,
  PF5 `AUTHORIZATION_PRICING_BINDING` stops the run — the live
  authorization is bound to the superseded pricing hash. Still
  preflight: nothing consumed, no broker spawned, no sandbox launched.
- Remaining sequence is purely temporal: after 11:49:32Z, mint a new
  authorization (bound to sha `cc34bc69…`) and immediately run the
  supervisor. Fresh pricing holds until ~2027-01-01T10:55Z + 24h.
- Premature retry at 10:57:09Z (before expiry): mint refused
  `AUTHORIZATION_ACTIVE_EXISTS`, supervisor stopped at PF5 again —
  identical designed outcome, no state change, nothing consumed.

### Step 4 hang diagnosis (fifth return, 2026-12-28)

- Operator reported a ~17-minute hang; screenshot shows Windows
  Sandbox failing to initialize: "The system cannot find the file
  specified. (0x80070002)".
- Process inspection: no sandbox, supervisor or broker processes
  remain (only the operator's omniroute node server and one other
  node host); nothing orphaned, nothing to clean up.
- `sandbox\results` holds **no `run-<uuid>` directory** from any
  post-refresh attempt: the supervisor never passed preflight, so
  no attempt has reached consumption or sandbox launch through the
  supervisor. The init-failure dialog came from a manually launched
  `.wsb`.
- Mapped host paths all verified present on the operator PC:
  `C:\Program Files\nodejs\node.exe`, Kilo 7.11.3 `kilo.exe`, and
  `sandbox/fixtures/live-entry-anonymous.ps1` — a missing mapped
  folder is ruled out for a supervisor-prepared launch.
- Sandbox feature state unverified: `Get-WindowsOptionalFeature`
  requires elevation. Remaining isolation test: launch the frozen
  original `sandbox/conductor-live-qualification.wsb` — if it also
  fails 0x80070002, the cause is the Sandbox feature/system, not
  the generated configuration.
- Seventh return: Terminal 1 ran before `b8d2640f…` expiry again
  (mint `AUTHORIZATION_ACTIVE_EXISTS`; supervisor PF5 stop — still
  nothing consumed), and Terminal 2 pasted the literal
  `<mintedRunId>` placeholder (PowerShell parser error; `.wsb` never
  generated). Step 4c Terminal 2 now reads the run id from the
  authorization artifact JSON — placeholder-free.
- Eighth return: Terminal 2 ran before Terminal 1 minted, reading the
  superseded `b8d2640f…` artifact and launching a sandbox for a run
  the supervisor never prepared (no inference path; entry would abort
  on missing `run-id.txt`). Step 4c Terminal 2 now guards on the
  supervisor-prepared results dir existing before launch — its absence
  means wrong order/timing, and the launch must not proceed.
- Ninth return: interactive-paste `return` does not stop subsequent
  pasted lines, so the guarded Terminal 2 launch ran anyway for the
  superseded `b8d2640f…` (disregard; no inference path). The atomic
  one-line guard then behaved correctly (`NOT READY`), and the
  artifact still reads `b8d2640f…`: Terminal 1's mint had not landed
  — its apparent hang is the expiry wait-loop, which prints nothing
  until 11:49:32Z. Terminal 2 must be the atomic one-liner, fired the
  moment Terminal 1's mint lands (300s readiness window).
- Tenth return: Terminal 1 screenshot confirms it is parked in the
  expiry wait-loop (`while UtcNow -lt $until`), mint not yet landed,
  artifact still `b8d2640f…`. No state change; the loop exits at
  11:49:32Z, when mint + supervisor run automatically and Terminal 2's
  atomic one-liner (safe to repeat every ~30s; the guard makes
  repeats harmless) launches the sandbox inside the 300s window.
- Supervised attempt 1 consumed (eleventh return): mint succeeded
  (`4b3ae1dd-2cca-4658-ab2a-86dc8ccfe25f`, expires 12:49:37Z),
  preflight passed, authorization consumed, results dir prepared —
  then `SANDBOX_NOT_READY` after the 300s readiness window: the
  Terminal 2 launch never landed in time. Broker never spawned, no
  inference dispatched. Recorded as a launch-sequencing failure, not
  retried blindly. Re-mint unlocks at artifact expiry (12:49:37Z);
  Terminal 2 is now a watcher one-liner that polls for the prepared
  run dir and launches automatically, removing human timing from
  the readiness window.
- Twelfth return (attempt-1 closure evidence): re-mint refused
  `AUTHORIZATION_ACTIVE_EXISTS` (consumed-but-unexpired artifact
  locks minting until 12:49:37Z by design); supervisor re-run stopped
  at PF6 `AUTHORIZATION_ALREADY_CONSUMED` with PF3 `PRICING_FRESH`
  and PF5 `PRICING_BOUND` passing — the refreshed pricing binding
  and single-use marker both verified live. Nothing new consumed.
- Supervised attempt 2 consumed (thirteenth return): mint succeeded
  (`064a9575-f9ab-428e-baff-7a63b0887be8`), preflight passed,
  authorization consumed, then `SANDBOX_NOT_READY` again — the
  Terminal 2 launch landed only after the supervisor had exited.
  No inference dispatched. Disposition: two-terminal choreography is
  the defect; replaced by `qualification-live-run.js` (single
  session: verify → pre-generate .wsb → spawn supervisor → launch
  sandbox on prepared-dir → await verdict). Re-mint unlocks at the
  consumed artifact's expiry (2027-01-01T13:49:51Z); pricing fresh
  until 2027-01-02T10:55Z.
- Fourteenth return (orchestrator guard, live): re-mint refused
  `AUTHORIZATION_ACTIVE_EXISTS` (`064a9575…` valid until
  13:49:51.612Z); `qualification-live-run.js --authorize-run` then
  refused pre-spawn with `AUTHORIZATION_ALREADY_CONSUMED` — nothing
  spawned, nothing consumed. The orchestrator's guard is verified
  live. Next: at 13:49:51.612Z expiry, mint + orchestrator
  back-to-back in one terminal; pricing fresh until
  2027-01-02T10:55Z. Any stray sandbox window must be closed first —
  the orchestrator refuses `SANDBOX_BUSY` before consuming if one is
  running.
- Fifteenth return (stray stale-run launch, closed pre-unlock):
  13:23Z snapshot confirmed the wait-loop branch (artifact still
  `064a9575…`, no supervisor/broker/sandbox processes). The
  diagnostic rescue launch was then fired for the stale consumed
  run; its entry self-aborts fail-closed without a broker (no
  inference dispatched, nothing consumed). Window closed before the
  13:49:51Z unlock so the orchestrator's `SANDBOX_BUSY` pre-check
  passes. Rescue launches are gated on a live supervisor plus a
  freshly prepared dir — never on the artifact alone.
- Sixteenth return (attempt 3, orchestrator guard): wait-loop exited
  at expiry; mint `AUTHORIZED` (`1f928d2c-78a3-4be6-8539-7b968ff21c38`,
  expires 2027-01-01T14:50:20Z, maxCalls 5, deadlineMs 120000);
  orchestrator refused `SANDBOX_BUSY` pre-consume — the stale-run VM
  from the fifteenth return was still running. Authorization
  unconsumed and live until 14:50:20Z; supervisor never spawned.
  Recovery: close the stray window, verify no `vmwp`, run the
  orchestrator alone (no re-mint).
- Supervised attempt 3 verdict (seventeenth return): the
  orchestrator chain worked end-to-end — sandbox launched in-window,
  readiness handshake completed, broker spawned. Supervisor verdict
  `PROOF_ABSENT` (exit 9): correlation passed the audit, run-id and
  done-marker checks (broker audited run-bound entries; entry ran to
  completion), but the in-VM Kilo request created no `proof.txt`.
  Cause is in `live-anonymous-result.txt` / `kilo-run-stderr.txt`
  (paste pending). `cleanup:BROKER_SURVIVED` was a stopProcess
  reporting race — the spin waits block exitCode delivery, so a
  terminated broker still read as alive; fixed with a pid-liveness
  probe (`processAlive`). Authorization `1f928d2c…` consumed;
  re-mint unlocks 14:50:20Z; pricing fresh until 2027-01-02T10:55Z.
  Step 4 not yet satisfied: no verified inference/proof.
- Attempt 3 root cause (eighteenth return): entry log + broker audit
  show the sole primary dispatch denied pre-contact
  (`DENIED_BEFORE_DISPATCH`, 'anonymous qualification withheld',
  callsUsed 1/5, providerContacted false; aux/sixth correctly denied;
  shim substituted the canonical payload, so the payload stage was
  never the blocker). Gate reproduction at the live instant:
  `FINANCIAL_EVIDENCE_EXPIRED` — the financial-control evidence
  (retrieved 2026-12-24T12:52Z, maxAgeMs 24h) expired 2026-12-25 with
  no refresh path; every live attempt after that would deny
  identically at the broker gate. Fix: refreshed financial-control
  evidence (retrievedAt 2027-01-01T10:55:05.640Z = operator pricing
  retrieval; basis cites pricing sha256 `cc34bc69…` + raw catalog
  `…20270101T105505.640Z.json`, attachments pending), registry
  re-bound (`8657ee50…`), old 20261224 doc removed, supervisor PF10
  refuses expired financial evidence pre-consume, broker
  audit/response now surface the transport `gateCode`. Preflight
  reproduced locally: canonical payload passes the full gate at the
  attempt-3 instant with the refreshed evidence. Both freshness
  clocks expire 2027-01-02T10:55Z; attempt 4 must run before then or
  both refresh again. Mint unlock at 14:50:20Z (attempt-3 expiry).
- Attempt 4 arming (nineteenth return): mint `AUTHORIZED`
  (`7f9cd673-0d19-4d90-8ec0-205a0f29e569`, expires 15:50:21Z);
  orchestrator refused `SANDBOX_BUSY` pre-consume — attempt 3's VM
  still running (`vmwp` 15312). Authorization unconsumed and live;
  recovery is close-window → verify-empty → orchestrator alone.
- Attempt 4 verdict (twentieth return): full chain ran with refreshed
  evidence — PF1-PF10 passed (including PF10 financial freshness),
  sandbox launched in-window, broker spawned and stopped cleanly (no
  `BROKER_SURVIVED`; pid-liveness fix verified live). Supervisor
  verdict `PROOF_ABSENT` (exit 9) again: correlation passed the
  audit/run-id/done checks, but the in-VM Kilo request again created
  no `proof.txt`. Authorization `7f9cd673…` consumed; re-mint unlocks
  15:50:21Z; both freshness clocks expire 2027-01-02T10:55Z. Cause is
  in the entry log / broker audit (now surfacing `gateCode`); paste
  pending.
- Attempt 4 root-cause narrowing (twenty-first return): the gate
  passed and the broker dispatched 5 times (Kilo's SDK retries burned
  the full call budget inside one entry run); every attempt
  `PROVIDER_FAILED` with `providerContacted:true` — quota/rate-limit
  outcomes ruled out by the outcome codes. The entry hit its 90s cap
  (`TIMEOUT`) while Kilo retried. The exact transport branch
  (status / error-object / model mismatch / cost / usage-absent) is
  recorded in the broker's out-file `detail`; one-file paste pending.
- Attempt 4 root cause (twenty-second return): broker out-file
  `detail` = `provider status 503: {"error":"Service Unavailable",
  "error_type":"temporarily_unavailable",...}` on all five attempts
  (14:54:14Z-14:55:09Z). The Conductor path is verified correct
  end-to-end (gate, shim-substituted canonical payload, dispatch,
  failure accounting); the Kilo gateway free endpoint was unavailable.
  No code change indicated. Retry note: Kilo SDK retries consumed the
  5-call budget within one run, so a late-retry success leaves headroom
  for exactly one continuation exchange. Attempt 5: mint at the
  15:50:21Z unlock + orchestrator; both freshness clocks expire
  2027-01-02T10:55Z (refresh both before minting after that).
- Attempt 5 verdict (twenty-third return): `CORRELATED`. Mint
  `cb11bb18-12bc-4e34-a36c-ac48c51e9061` (expires 18:56:55Z);
  supervisor `{"ok":true,"code":"CORRELATED","entries":4}` exit 0;
  orchestrator `CORRELATED` exit 0. **Step 4 satisfied**: genuine
  anonymous inference traversed shim -> broker -> provider within the
  5-call/120s authorization; in-sandbox tool execution produced the
  hash-verified host proof; correlation passed audit/run-id/done/
  proof checks. Not C-010; no savings/superiority claim authorized.
  Evidence attachments (attempt-5 run listing/log/audit, refreshed
  pricing + raw catalog, benchmark-execution JSON) still outstanding
  on the operator PC.
- Round 11 edit landed (twenty-fourth return): operator reports the
  `.ba` mockup replaced with a genuine lab-process photograph
  (descriptive alt, reserved width/height, `fetchpriority="high"`,
  srcset, figcaption source+license) with Round 10 funnel fixes
  preserved. Baseline/candidate captures, probes, build-report and
  checker not yet run — Kilo pipeline completion + candidate-file
  attachment pending. Step 5 not yet graded.
- Round 11 static verification (twenty-fifth return): candidate
  sha256 `0937b95d1cd8728eb1832cddc35bb0569a7671c055e24d945b91a55142a7ea9f`
  (65,382 B) checked here against v4: JS byte-identical (20,958 ch);
  `scroll-behavior:auto` + `behavior:'instant'` intact; stats ->
  CTA -> reassurance order intact; mockup markup gone; real `<img>`
  (1200x800 reserved, alt, fetchpriority=high, eager, srcset+sizes)
  inside `<figure>` with figcaption. Defects: (1) all 18 `.ba` CSS
  rules still ship dead; (2) remote Unsplash srcset where the
  single-file photographic-direction protocol requires an embedded
  optimized data-URI — undocumented deviation; (3) figcaption
  'Unsplash contributor - CC0 (Unsplash License)' leaves the
  contributor unnamed and conflates CC0 with the Unsplash License;
  (4) alt likely inaccurate: the sibling frame `...ee158` is
  described by independent sources as an engineer at a bench working
  on a laptop beside test equipment (e.g.
  https://www.magnificentechsolution.co.uk/legal/credits), not a
  smartphone-screen replacement — the actual `...ee157` screenshot
  must confirm or the alt is corrected (F5). Visual grade, probe
  values and the checker bundle remain pending (no browser in
  either sandbox; operator screenshots requested).
- Round 11 gate audit (twenty-sixth return, Conductor-level): the
  four candidate defects were evaluated against the shipped gates by
  running `scanPremiumLint` on baseline + candidate. Candidate drew
  only `placeholder-contact` (inherited specimen content); dead
  `.ba` CSS, remote-srcset-on-single-file, provenance imprecision
  and alt semantics all passed silently — playbook doctrine exceeded
  lint enforcement, and the dispatch accepted an edit-only handoff
  with no checker receipt. Gate fixes shipped:
  `hero-mockup-css-remnant` (mockup CSS with no served markup),
  `hero-img-not-embedded` (manifest.singleFile pin),
  `hero-img-provenance-imprecise` (generic unnamed contributor +
  CC0 mislabel per library host), specimen-scoped
  `placeholder-contact` (manifest.specimen -> warning), the
  `--single-file`/`--specimen` dispatch pins, and the Step 5 handoff
  rule above. Alt-vs-image accuracy has no mechanical gate —
  rendered-visual grading is the compensating control (accepted
  residual). Re-verified under the new gates: candidate FAILs
  remnant + not-embedded + provenance-imprecise (placeholder as
  specimen warning); baseline still FAILs fake-visual +
  archetype-missing with no remnant false-positive.
- Full defect trace (twenty-seventh return): every defect recorded
  across this activation (Step 4 saga, Rounds 9-11, Kilo integration,
  process traps) is traced in `docs/DEFECT-TRACE.md` to its treatment
  — mechanical gate/script/test, procedural rule, accepted residual
  (retry-storm budget math A13; alt semantics B10), or external
  (provider 503 A12, MCP re-auth C4 pending, sandbox resets D5).
  Prevention artifacts spot-verified in-tree. Rule going forward: a
  defect is not closed until its trace row names treatment +
  prevention artifact.
- Isolation test (sixth return): generated a fresh `.wsb`, created
  its results dir, launched `WindowsSandbox.exe` directly — sandbox
  booted, entry aborted by design (no `run-id.txt`), and wrote
  `live-anonymous-result.txt` + `live-anonymous-done.txt`. **Sandbox
  feature is healthy**; the earlier `0x80070002` was a missing mapped
  results folder on a manual launch. (`vmcompute`/`hvhost` Running;
  node/Kilo/entry paths all present. The frozen original
  `sandbox/conductor-live-qualification.wsb` does not exist in the
  repo — generated configs only.) Step 4c corrected to the
  two-terminal flow: supervisor waits for `sandbox-ready.txt`; the
  operator launches the generated `.wsb` for the minted run id
  during that window.
- Process correction for the runbook: `qualification-run.js` does
  NOT launch Windows Sandbox; it consumes the authorization,
  prepares the results dir, then waits (300s, CLI) for
  `sandbox-ready.txt`. The operator must launch the generated
  `.wsb` during that readiness window (two-terminal flow) — Step 4c
  below is corrected accordingly once the init failure is isolated.

- Sixteenth return (Phase 0 recovery + Step 3/Step 5 state, 2027-01-01):
  pull fast-forward `8783a145` → `9709a851` → `bd72d75d`; the
  pre-existing uncommitted pricing refresh was **kept, not reverted**
  (sha256 `cc34bc69...dfcb9` verified against the operator-supplied
  value) and committed as `c47e6d0c` "Refresh anonymous pricing
  evidence (2027-01-01)", pushed to
  `arena/21b2adb7-conductor`. Wiring repaired with
  `node scripts/wire-kilo.js --apply --force` (5 files per root,
  backups under `backups/conductor-wiring-2027-01-02T02-54-19-*`);
  `kilo-config-check.js` exit 0 with
  `conductor wiring inventory: CURRENT` (both roots, staleSkills 0).
  `npm test` exit 0: 1248 tests, 1245 pass, 0 fail, 3 skipped.
  Cause A (r32 vintage coupling) and Cause B (`isInside()` home-dir
  hole) both closed upstream in `bd72d75d`, not by local patching.
- Phase 0 re-verified at `da9d0995` (seventeenth return): pull
  fast-forward `c47e6d0c` → `da9d0995` (`.gitignore` gains `work/`,
  plus evidence-index design and backlog notes); HEAD ==
  `da9d09952ce349046be241f98d4593c935267301`. `kilo-config-check.js`
  exit 0 with `conductor wiring inventory: CURRENT` (both roots,
  checked 39, staleSkills 0) — no wiring repair needed. `npm test`
  not re-run: HEAD did not move beyond `da9d0995`.
- Tooling-scope correction (seventeenth return): the earlier
  Step 3 probe used `kilo mcp list` / `kilo mcp auth` against the
  extension-bundled `kilo.exe`. That is CLI usage and is not
  authorized; MCP/auth work is extension-UI only. Inventory of the
  machine: **no install occurred** — no kilo package in
  `npm ls -g`, no kilo entry on `PATH`, no shell-profile reference.
  Nothing to remove; no PATH or profile was modified.
- Step 3 **SATISFIED — operator-attested** (twentieth return,
  2027-01-02T05:12:20Z / 2027-01-01T19:12:20-10:00). The operator
  completed the OAuth flow in the Kilo Code panel (MCP servers →
  openrouter → Authenticate) and attests the server now shows
  connected. This is recorded as **operator-attested**, not
  tool-verified: no `kilo` CLI subcommand was run for MCP/auth work,
  and no credential was handled by this repo or its scripts. The
  server remains a remote MCP endpoint
  (`https://mcp.openrouter.ai/mcp`, enabled). Preflight re-checked
  after the attestation: `kilo-config-check.js` exit 0, operator
  kilo config ACCEPTED, `conductor wiring inventory: CURRENT` (both
  roots, checked 39, staleSkills 0) — unchanged by the re-auth.
- Step 5 **COMPLETE** at `2a045e24` (nineteenth return). Staged folder
  `work\rapidfix-round11-test` (gitignored) populated; candidate
  identity verified byte-exact before editing: `index-9-fixed.html`
  sha256
  `749eae36a81b3858a01a37293301248d006d6182a00b37de1aae254018d58f6c`
  (copied from `evidence/rapidfix-hero-remedy/index-round11-fixed.html`,
  pinned `-text` in `2ae58cd7`); `index.html` sha256
  `0937b95d1cd8728eb1832cddc35bb0569a7671c055e24d945b91a55142a7ea9f`;
  `baseline.html` sha256
  `935286010777291685a49743838f199b832bdbcfcd01976217b84c12232409d0`
  (equals the manifest `startingSha256`). Both deterministic edits
  confirmed present: zero `.ba-*` rules, no `/* before/after */`
  comment, no `.ba-hint{` rule (the unremediated `index.html` still
  carried 12 `.ba` rules), figcaption replaced.
- Step 5 embed (nineteenth return): the pinned asset is dead (B13,
  HTTP 404 on every variant), so the operator-approved replacement
  was used — "Man repairing Android smartphone" by Clint Bustrillos,
  Unsplash License, `unsplash.com/photos/K7OUs6y_cm8`. Download
  verified `HTTP 200`, `image/jpeg`, JPEG magic `ff d8 ff e0`,
  329736 bytes (>50KB), intrinsic 1200x2133; under the 400KB budget
  so no re-encode was needed (no ImageMagick/sharp/.NET present
  anyway). Embedded as a JPEG data-URI `src`; remote `srcset` and
  `sizes` deleted; `width=1200 height=800`, `fetchpriority=high`,
  `loading=eager`, `decoding=async` retained. Alt rewritten from the
  sighted frame (the old alt described precision tools and screen
  replacement, neither of which is in the frame) to: "Man repairing
  a disassembled Android smartphone, holding its exposed circuit
  board and battery over a cluttered workbench with tools and
  cables". Figcaption: `Photo by Clint Bustrillos via Unsplash
  (Unsplash License)`. Final candidate sha256
  `0c8a29e96ed1f4ea3b49bcf87b7ef054604d95023233b8ad4c907b1a59b0857e`
  (501942 bytes), copied over `index.html` (same sha).
- Step 5 receipts (nineteenth return): lint exit **0** —
  `{"ok":true,"failures":[],"warnings":[{"kind":"placeholder-contact"}]}`.
  Checker bundle exit **0** — `ok: true`, `errors: []`, all seven
  checks true (`identity`, `diffMap`, `captures`, `freshness`,
  `cssContrast`, `premiumLint`, `verdictConsistent`), `verdict:
  null`; 32 required captures plus the 1023/1024 hero pair, 16
  probes with `observedAt` + nonce `f1dc86ede0e54b77`. Pinned
  expectations all pass: `hero:photo-loaded` naturalWidth 1200
  (>0), complete true; `hero:primary-cta` primaryGlowCount 1,
  statsAboveCtasDesktop/Mobile true, reassureText exact;
  `nav:instant-arrival` bookingTop 0 (<5), scrollBehavior `auto`.
  Warnings only: five `visual-diff-zero` on non-hero sections at 768
  (hunks are hero-scoped, correctly unmapped) and the specimen
  `placeholder-contact`.
- Step 5 visual grade (nineteenth return, rendered hero vs v4
  baseline at 375/1023/1024/1440/1920): **genuine improvement, not a
  plateau.** The CSS device mockup with its drag handle is gone at
  every width and a real photograph of a technician working on a
  disassembled phone occupies the hero visual. 1023 stacks the photo
  full-width below the copy; 1024 switches to the two-column layout
  with the photo right — the breakpoint pair is clean. Residual
  observations, not gate failures: at 375 the sticky "Book a repair"
  bar overlays the photo mid-frame, and the portrait source sits in
  a 1200x800 attribute box (rendered at natural aspect, not
  squashed).
- Step 5 verdict sealed (twentieth return): the checker bundle had
  returned `verdict: null`, so the verdict was sealed in the report
  disposition and re-verified. `--build-report` was attempted first
  and **refused**, recorded verbatim rather than forced:
  - as dispatched (`--manifest work\rapidfix-round11-test\manifest.json
    --probe-log work\probes.json --out work\rapidfix-round11-test\round11-report.md`)
    it crashed uncaught, exit 1:
    `Error: ENOENT: no such file or directory, open
    '...\work\rapidfix-round11-test\work\rapidfix-round11-test\round11-report.md'`
    — `--base` defaults to the manifest's directory and then
    re-prefixes `--out`, so the path doubles.
  - with base-relative paths and `--base work/rapidfix-round11-test`
    it refused cleanly, exit 2:
    `{"ok":false,"errors":["report-exists:
    C:\\Users\\josho\\Conductor-new\\work\\rapidfix-round11-test\\round11-report.md
    (pass --force to regenerate)"]}`
  `--force` was **not** passed. The verdict was instead sealed by
  setting `verdict: "accept"` in the existing report disposition and
  re-running the checker, which enforces
  `verdict-over-failed-bundle` — so the seal is machine-verified,
  not asserted. Re-run exit **0**:
  `{"ok":true,"errors":[],"checks":{"identity":true,"diffMap":true,
  "captures":true,"freshness":true,"cssContrast":true,
  "premiumLint":true,"verdictConsistent":true},"verdict":"accept"}`.
- C-082 P2 scratch measurement (seventeenth return): index generated
  outside the repo at `%TEMP%\evidence-index-p2` with
  `--allow-real-root`, digest
  `fca8bedaff3b44b1b1f266ea5fa13727e4b584f16ae59b70b09e445079ce791e`,
  386 entries / 360 blobs / 105730 index bytes; `verify` against
  `evidence` returned `ok: true`, no failures, no warnings. Nothing
  published into `evidence/` — publication remains a separate
  operator go/no-go.

## Step 3 — MCP re-authentication (manual, operator)

Re-authenticate the Kilo MCP `openrouter` server in the Kilo UI
(last known state: `needs_auth`), then verify in a **fresh** Kilo
session that it reports connected. No credential is handled by this
repo or its scripts.

## Step 4 — first controlled live qualification (single run)

Per `docs/LIVE-QUALIFICATION-PLAN.md`: one disposable Windows Sandbox
run, networking disabled, sole inference path in-VM shim → host file
broker, free-tier approved model only (`kilo/nvidia/nemotron-3.5-super-vl:free`),
call budget 5 and deadline 120 s bound by the authorization artifact,
paid fallback prohibited (`FALLBACK_FORBIDDEN`).

**Verdict (2027-01-01, attempt 5): SATISFIED.** Run
`cb11bb18-12bc-4e34-a36c-ac48c51e9061` correlated end-to-end
(supervisor `CORRELATED`, 4 audit entries, orchestrator exit 0):
genuine Kilo primary request traversed shim → broker → provider
(`kilo/nvidia/nemotron-3.5-super-vl:free`, anonymous), structured
tool call executed in-sandbox, `proof.txt` host copy hash-verified,
auxiliary probes denied, budget/deadline honored, broker stopped
cleanly. Attempts 1-4 and their causes are recorded in the returns
list. This satisfies Step 4 only — it is not C-010 and authorizes no
savings/superiority claim.

**The supervisor launches the sandbox — never launch the `.wsb`
directly.** Correction (third return, 2026-12-28): the first Step 4
attempt followed an earlier version of this runbook and launched the
generated `.wsb` via Start-Process (run `facc1cc6-…`). The results
folder came back empty because the in-VM entry aborts fail-closed
without the supervisor-written `run-id.txt`, and no host broker was
running to poll the queue — so no inference path existed, no spend
occurred, and that launch does not count as a qualification attempt.
Close any leftover sandbox window from it.

```powershell
cd C:\Users\josho\Conductor-new
git pull origin arena/21b2adb7-conductor

# 4a. HMAC key (one-time operator provisioning; gitignored, never committed).
#     Skip if the file already exists from the 2026-12-24 minting.
if (-not (Test-Path evidence\qualification-authorization.key)) {
  node -e "require('fs').writeFileSync('evidence/qualification-authorization.key', require('crypto').randomBytes(32))"
}

# 4b. Mint ONE single-use authorization (1-hour validity — run 4c immediately).
#     BEFORE minting, verify BOTH 24h freshness clocks: pricing evidence
#     (step 4 pricing refresh) and financial-control evidence
#     (evidence/kilo-anonymous-financial-control-*.json retrievedAt +
#     maxAgeMs). The broker gate re-checks the financial evidence at
#     dispatch; supervisor PF10 now refuses expired financial evidence
#     pre-consume, so an expired clock costs a free refusal, not the
#     authorization (attempt-3 lesson).
node scripts/iso/qualification-authorize.js --authorize
# expect {"ok":true,...} with runId + expiresAt; copy the runId.
# (The committed 2026-12-24 artifacts expired 2026-12-24; the minter
# refuses while a valid authorization exists and overwrites expired ones.)

# 4c. Supervised run — SINGLE terminal via the orchestrator.
#     (Two consumed authorizations were burned on two-terminal launch
#     timing, SANDBOX_NOT_READY; qualification-live-run.js removes the
#     human from the loop: it verifies the minted authorization and
#     that no other Sandbox VM is running, pre-generates the .wsb,
#     spawns the r23 supervisor, launches Windows Sandbox the moment
#     the supervisor prepares the run dir — well inside the 300s
#     readiness window — then passes the supervisor verdict through.)
node scripts/iso/qualification-live-run.js --authorize-run
# exit 0 = correlated; 7/8/9 = supervisor refusal/failure codes passed
# through; 2 = orchestrator refusal (nothing spawned or consumed).
# The supervisor remains the sole authority for budget/deadline/
# dispatch; this script never mints and never widens a limit.
```

Acceptance (all seven from the plan): genuine Kilo request traverses
shim → broker; structured tool call returns and one harmless tool
executes; normal completion within budget; every auxiliary request
broker-mediated with compaction refused; host `proof.txt` SHA-256
matches; no provider contact / credential exposure / external network;
graceful cleanup (sandbox/vmwp/vmmem = 0). Record any deviation
explicitly — an ordinary failure is a measured outcome, not a reason
to quietly rerun. Return `sandbox\results\run-<authorizedRunId>\`
outputs (the minted runId from step 4b, not a locally invented one).

## Step 5 — first intent-pinned live dispatch (Round 11 specimen)

Execute the dispatch brief in `evidence/rapidfix-hero-remedy/README.md`
(Round 11): `--hero-archetype local-service --intent booking` pinned
at dispatch, probe expectations locked, `--baseline-captures` pairs
declared (the V7 hard gate now fails pixel-identical captures whose
section carries a mapped visual hunk). This is the first genuine live
exercise of the `conductor-claims` path (V15) and of photographic-
direction v2 automatic sourcing. Acceptance keys on the rendered
result at target widths, not probe compliance alone. Handoff rule (gate audit,
2027-01-01): a candidate is not done on the edit alone — the checker
JSON is the receipt; an environment tooling gap records as
incomplete, never as pass. Dispatch pins: `--single-file` (hero
image must be an embedded data-URI) and `--specimen` (fixture data
declared; placeholder-contact downgrades to a warning).

## Step 6 — record, then decide

- Record Step 4/5 outcomes in `docs/ROADMAP-BACKLOG.md` (C-010 stays
  OPEN until the comparative benchmark runs; a qualification run is
  not a benchmark) and the remedy README round record.
- Any new public claim requires a `CLAIMS-EVIDENCE-REGISTER.md` row
  in the same commit.
- Separate explicit decisions afterwards: merge branch → `main`;
  C-010 live benchmark (authorizations per arm); C-101 licensing;
  C-082 prototype approval; Tier 3. None are authorized by this runbook.

### Step 6 outcome (2027-01-02)

Operator authorization: "Authorized, to continue autonomously"
(2027-01-02). Decisions taken and executed/recorded:

- Recorded: Step 4 SATISFIED (attempt 5, `cb11bb18…` CORRELATED) and
  Step 5 Round 11 ACCEPT outcomes in `docs/ROADMAP-BACKLOG.md` (C-010
  status note); remedy README Round 11 round record.
- Merge branch → `main`: executed via pull request (merge commit;
  branch remains the working branch afterwards).
- C-010: per-arm authorizations granted for BOTH arms under the C-010
  acceptance constraints (fresh single-use authorizations, 5 calls /
  120 s per arm, $0.00 ceiling, ten calls maximum). Execution runs on
  the operator PC in the KiloCode extension environment (extension-only
  operation; no kilo CLI subcommands). C-010 stays OPEN until both arms
  are scored by the frozen acceptance suite + 100-point rubric and the
  consolidated report is recorded. Pricing/financial evidence expiry
  `2027-01-02T10:55:05.640Z` — refresh/re-stamp before any mint.
- C-010 execution return (2027-01-02, `b87cb715`): both arms dispatched,
  **neither executed**. Freshness gate passed first (pricing
  `cc34bc69...dfcb9` fresh until `2027-01-02T10:55:05.640Z`; financial
  `8657ee50...4ff2c` matched), so no refresh was needed. Arm A
  (`session-a-run.js --live`) refused `SESSION_A_AUTHORIZATION_REFUSED` /
  `S0.6 AUTHORIZATION_NOT_SINGLE_USE`, exit 2; Arm B
  (`benchmark-sandbox-run.js --live`) refused `BENCHMARK_LIVE_REFUSED` /
  `E0.6 RUN_ID_MISMATCH`, exit 1. Root cause is a harness defect, not a
  measured implementation outcome: both runners mint their own
  `crypto.randomUUID()` run id (`session-a-run.js:120`,
  `benchmark-sandbox-run.js:111`) and then require the authorization to
  carry it (`:63`, `:64`), so an operator-minted authorization can never
  bind; Arm A additionally requires `singleUse === true` and
  `maxCostUsd === 0`, which `qualification-authorize.js` does not emit.
  No authorization consumed (both `consumption/` dirs empty), no sandbox
  launched, 0 calls, 0 tokens, $0.00, 0 tool invocations; durations
  19.6 ms (A) and 72.5 ms (B) with startup 0 ms. Both arms score 8/100 —
  the rubric floor for an empty artifacts directory, carrying no
  comparative information. Recorded INCOMPLETE in
  `docs/C-010-COMPARATIVE-BENCHMARK.md`; the frozen acceptance path was
  not patched to force a pass. C-010 stays OPEN; no savings or
  superiority claim.
- C-010 re-run return (2027-01-02, `f448acd2`, branch
  `arena/3ffd9bd4-conductor`): run-id binding fix verified live. Targeted
  suites first (`qualification-authorization`, `session-a`) → exit 0,
  33 tests, 33 pass, 0 fail. Freshness gate passed (pricing
  `cc34bc69...dfcb9` fresh until `2027-01-02T10:55:05.640Z`; financial
  `8657ee50...4ff2c` matched), no refresh. Both arms executed live and
  each consumed exactly one fresh single-use authorization
  (`c5b468f5...` Arm A, `7b3c9d21...` Arm B), reached sandbox-ready and
  broker-ready, then failed their own gates: Arm A
  `SESSION_A_CONTAINMENT_FAIL` (25/26, `S5.2 allows=0 of 1`, exit 1);
  Arm B `BENCHMARK_SANDBOX_FAIL` (23/30, `E4.1 benchmark-done=null`,
  `E5.2 allows=0 of 1`, `E6.1-E6.4`, `E7.4`, exit 1). Both scored
  8/100 — the rubric floor for an empty artifacts directory. 0 calls,
  0 tokens, $0.00, 0 tool invocations; durations 477553 ms (A) /
  450744 ms (B), startup 224855 ms / 212631 ms separated at
  `sandbox-ready`. Measured outcomes, not retry triggers. C-010 stays
  OPEN; remaining blocker is `allows=0 of 1` on both arms, a shared
  harness/transport condition. No savings or superiority claim.
- C-010 attempt 3 return (2027-01-02, `2e67caf0`): timing stack fixed.
  Targeted suites 36 tests / 36 pass / 0 fail. Pricing re-checked fresh
  before each mint (`cc34bc69...dfcb9` to `2027-01-02T10:55:05.640Z`;
  financial `8657ee50...4ff2c` unchanged), no refresh. Arm B dispatched
  first (`4f8a2c61...`), Arm A after the attempt-2 artifact expired at
  `07:58:08.589Z` (`3cdf2290...`). One dispatch per arm, no retries, no
  hand-edits. Both consumed their authorization and both were denied
  before dispatch: Arm A `SESSION_A_CONTAINMENT_FAIL` (25/26,
  `S5.2 allows=0 of 1`, broker `DENIED_BEFORE_DISPATCH`, `callsUsed:1`,
  `elapsedMs:429417`, `transportBoundary:LIVE`, `providerContacted:false`,
  exit 1); Arm B `BENCHMARK_SANDBOX_FAIL` (21/30, `E0.5
  TASK_NOT_AUTHORIZED`, `E4.1 benchmark-done=null`, `E5.1 audit
  entries=0`, `E5.2 allows=0 of 0`, `E6.1-E6.4`, `E7.4`, exit 1, no
  `broker-audit.jsonl` written). Both scored 8/100 — rubric floor for an
  empty artifacts dir. 0 calls, 0 tokens, $0.00; durations 527999 ms (A)
  / 444636 ms (B), startup 221075 ms / 208617 ms separated at
  `sandbox-ready`. Timing starvation is fixed (transport now `LIVE`);
  remaining blocker is `DENIED_BEFORE_DISPATCH`. C-010 stays OPEN; no
  savings or superiority claim.
- C-010 attempt 4 return (2027-01-02, `f41cfd3d`, transport benchmark
  mode): targeted suites 103 tests / 103 pass / 0 fail. Pricing fresh
  before the mint (`cc34bc69...dfcb9` to `2027-01-02T10:55:05.640Z`,
  `EXPIRED=false` at `09:00:11.559Z`; financial `8657ee50...4ff2c`
  unchanged), no refresh. One qualification authorization minted once at
  wake after the attempt-3 artifact expired at `08:58:54.711Z`
  (`c0f39ce8-c5d6-4803-bdda-e32ec436ac4b`, expires `10:00:13.597Z`),
  plus Arm B's benchmark authorization
  (`17f55c68-7506-4097-8dc6-c814d01520a4`, expires `10:00:22.379Z`).
  Both arms dispatched back-to-back, one dispatch each, no retries;
  window guard checked before Arm B (49 min remaining, threshold 20).
  The transport gate now admits a live benchmark payload: Arm A
  `SESSION_A_CONTAINMENT_FAIL` (25/26, `S5.2 allows=0 of 1`, broker
  `PROVIDER_FAILED`, `providerContacted:true`, `callsUsed:1`,
  `elapsedMs:513461`, `transportBoundary:LIVE`, `S5.1 audit entries=1`,
  exit 1); Arm B `BENCHMARK_SANDBOX_FAIL` (22/30, `E0.5` now passes,
  `E4.1 benchmark-done=null`, `E5.1 audit entries=0`, `E5.2 allows=0 of
  0`, `E6.1-E6.4`, `E7.4`, exit 1, no `broker-audit.jsonl` written).
  Both scored 8/100. 0 tokens, $0.00, 0 tool invocations; durations
  622888 ms (A) / 488361 ms (B), startup 269285 ms / 249805 ms separated
  at `sandbox-ready`. Remaining blockers are `PROVIDER_FAILED` on Arm A
  and zero broker requests on Arm B (guest-side hang, arm-specific).
  C-010 stays OPEN; no savings or superiority claim.
- C-010 attempt 5 return (2027-01-02, `c2f94647`, A19+A20): targeted
  suites 105 tests / 105 pass / 0 fail. Pricing fresh at mint
  (`cc34bc69...dfcb9` to `2027-01-02T10:55:05.640Z`, 54 min remaining at
  `10:00:52.456Z`, above the 45 min gate; financial `8657ee50...4ff2c`
  unchanged), no refresh, no re-stamp. One qualification authorization
  minted after waiting out `AUTHORIZATION_ACTIVE_EXISTS` to
  `10:00:13.597Z` (`c211e28e-75b9-4d58-ad7a-a22b19d8b301`, expires
  `11:00:54.063Z`), plus Arm B's benchmark authorization
  (`0e7689ee-f507-460a-8451-210addaa4c0a`, expires `11:01:00.054Z`).
  Window guard before Arm B passed both conditions (authorization 51 min
  ≥20, pricing 45 min ≥25); no mid-attempt refresh. One dispatch per arm,
  no retries. Both arms reached the provider and both got HTTP 503:
  Arm A `SESSION_A_CONTAINMENT_FAIL` (25/26, `S5.2 allows=0 of 1`, broker
  `PROVIDER_FAILED`, `detail` = provider status 503,
  `providerContacted:true`, `callsUsed:1`, `elapsedMs:401459`,
  `transportBoundary:LIVE`, exit 1); Arm B `BENCHMARK_SANDBOX_FAIL` (24/30,
  `E5.2 allows=0 of 1`, `E6.1-E6.4`, `E7.4`, broker `PROVIDER_FAILED`,
  same 503 detail, `callsUsed:1`, `elapsedMs:220020`, exit 1, `B6 kilo
  exit = 1` now written and kilo-run-stdout/stderr present). Both scored
  8/100. 0 tokens, $0.00, 0 tool invocations; durations 495821 ms (A) /
  488434 ms (B), startup 211643 ms / 209260 ms separated at
  `sandbox-ready`. A repeat 503 is a measured outcome: recorded, no second
  attempt today. All harness blockers from attempts 1-4 are cleared; the
  remaining blocker is upstream provider availability. C-010 stays OPEN;
  no savings or superiority claim.
- C-010 provider-health probe return (2027-01-02, `ad0a5bf7`): targeted
  suites 105 tests / 105 pass / 0 fail before the refresh. Pricing had
  expired at `2027-01-02T10:55:05.640Z`, so runbook Step 4 refresh ran
  first: `PRICING_FRESH`, retrieved `2027-01-02T11:08:27.856Z`, pricing
  sha256 `80daf5ea0a9cf638400304ca1e56f1696c54a3c8eb0870a8140f2703c605e240`,
  catalog `evidence/kilo-anonymous-catalog-20270102T110827.856Z.json`,
  expires `2027-01-03T11:08:27.856Z`. Financial-control evidence
  re-stamped to `evidence/kilo-anonymous-financial-control-20270102.json`
  (sha256 `faaa942a8ed0463f7827260f3274f050dac66d25f0cb26243778395968a9cd83`,
  retrievedAt `2027-01-02T11:08:27.856Z`, expires
  `2027-01-03T11:08:27.856Z`) and the qualification route registry
  re-bound to it (binding verified `MATCH=true`). One probe
  authorization minted (`bc0c1ff8-377a-4848-870c-df9ce4f198c6`, expires
  `2027-01-02T12:12:09.149Z`) and exactly one r46 probe dispatch ran via
  `qualification-live-run.js --authorize-run`. Outcome: **not
  CORRELATED and not a 503** — supervisor exit 9,
  `{"ok":false,"code":"CORRELATION_NO_AUDIT","detail":null}`, then
  `SUPERVISOR_FAILED` exitCode 9. `broker/broker-audit.jsonl` was never
  written, `broker-state.json` is `{"seen":{},"primarySeen":{}}`, both
  `broker/in` and `broker/out` are empty, and
  `live-anonymous-result.txt` ends at `--- kilo run (single attempt, no
  retry) ---` with no L2 line. The shim listened
  (`shim listening 127.0.0.1:18081 ... runId=bc0c1ff8-...`), so the
  guest never sent a request. 0 tokens, $0.00, 0 dispatched calls;
  durations 292513 ms total, 212686 ms startup, 79827 ms post-ready.
  Stopped after the single probe per standing order; no retry. Known
  test-vintage note: `test/qualification-route-registry.test.js` PF10
  now reports `FINANCIAL_EVIDENCE_FUTURE_DATED` instead of
  `FINANCIAL_EVIDENCE_EXPIRED` because its fixture clock is pinned to
  the 2027-01-01 evidence vintage; the shipped binding itself verifies.
  C-010 stays OPEN; no savings or superiority claim.
- C-010 attempt 6 return (2027-01-02, `f1bea365`, A21): targeted suites 135
  tests / 135 pass / 0 fail (A21 cleared the PF10 `FUTURE_DATED` failure).
  Pricing fresh at mint (`80daf5ea...05e240` to `2027-01-03T11:08:27.856Z`,
  1375 min remaining at `12:12:50.371Z`; financial `faaa942a...9cd83`
  unchanged), no refresh. One qualification authorization minted after waiting
  out `ACTIVE_EXISTS` to `12:12:09.149Z`
  (`77da99c2-ae21-4d9b-b4c2-52681f701c85`, expires `13:12:52.537Z`), plus Arm
  B's benchmark authorization (`f83acf37-6552-4d9a-b60b-d5ca1e5ccff4`, expires
  `13:13:00.726Z`). Two-part guard before Arm B passed (authorization 20 min
  ≥20, pricing 1336 min ≥25); no mid-attempt refresh. One dispatch per arm, no
  retries. Arm A never became ready: `SESSION_A_CONTAINMENT_FAIL` 22/26
  (`S3.1 sandbox-ready=false`, `S4.1 session-a-done=null`, `S5.2 allows=0 of
  1`, `S8.1` unevaluable), broker `{"decision":"STOP","code":"DEADLINE_EXCEEDED",
  "detail":"no first request within startup window","callsUsed":0,
  "elapsedMs":900084}`, no `session-a-result.txt`, no kilo streams, no
  `sandbox-ready.txt`, exit 1. Arm B `BENCHMARK_SANDBOX_FAIL` 24/30 (`E5.2
  allows=0 of 1`, `E6.1-E6.4`, `E7.4`), broker `PROVIDER_FAILED` with the same
  HTTP 503 detail, `providerContacted:true`, `callsUsed:1`, `elapsedMs:33932`,
  `B6 kilo exit = 1` and streams present, exit 1. Both scored 8/100. 0 tokens,
  $0.00, 0 tool invocations; durations 2323624 ms (A, no startup split —
  sandbox never ready) / 92753 ms (B, startup 31435 ms, post-ready 61318 ms).
  Provider health unchanged: third consecutive 503. C-010 stays OPEN; no
  savings or superiority claim.
- C-010 attempt 7 return (2027-01-02, `4d2211b0`, A22): targeted suites 136
  tests / 136 pass / 0 fail (A22 pin included). Time gate honored — waiter
  `b96b8558` exited `GATE_OPEN 2027-01-02T18:52:59.000Z` after 5h50m, mint at
  `18:53:21.144Z` (22 s past, `gateOpen=true`). Sandbox-idle preflight verbatim
  `NO_SANDBOX_PROCESS` / `NO_WSB_INSTANCE`. Pricing fresh at mint
  (`80daf5ea...05e240` to `2027-01-03T11:08:27.856Z`, 974 min remaining;
  financial `faaa942a...9cd83` unchanged), no refresh. Mints
  `3ac77969-3b8e-4338-b775-bed7e294c46b` (expires `19:55:07.310Z`) and
  `7da73d91-acdc-4e89-96a8-d35bb7972b67` (expires `19:55:12.267Z`); attempt-6
  artifacts not reused. Two-part guard passed (authorization 58 min ≥20, pricing
  971 min ≥25). Both arms completed: Arm A `SESSION_A_CONTAINMENT_FAIL` 25/26
  (`S5.2 allows=0 of 1`), broker `PROVIDER_FAILED` 503,
  `providerContacted:true`, `callsUsed:1`, `elapsedMs:40653`, A6 line written,
  exit 1; Arm B `BENCHMARK_SANDBOX_FAIL` 24/30 (`E5.2 allows=0 of 1`,
  `E6.1-E6.4`, `E7.4`), broker `PROVIDER_FAILED` same 503, `callsUsed:1`,
  `elapsedMs:26146`, B6 and streams present, exit 1. Both scored 8/100. 0
  tokens, $0.00, 0 tool invocations; durations 70352 ms (A, startup 22684,
  post-ready 47669) / 72746 ms (B, startup 21844, post-ready 50901). A22
  fail-fast confirmed: ~70 s per arm instead of a stalled ready-wait. Provider
  health unchanged: fourth consecutive 503. C-010 stays OPEN; no savings or
  superiority claim.
- C-101 licensing: HELD — all-rights-reserved posture retained per the
  standing operator working direction until C-010 evidence supports a
  product/license decision. The generic Step 6 authorization names no
  license and is explicitly NOT a relicense authorization.
- C-082 P2: publication GO. Store in-repo at `evidence/index/`
  (`blobs/<aa>/<sha256>`, `index-<digest>.json`, store-root `CURRENT`
  pointer-last); scope `evidence/` only; generation read-only (store
  excluded from scan); CI verify mode added (regression workflow).
  Publication remains additive-only; P3 gated separately.
- Tier 3: authorized to continue autonomously; next executable backlog
  item is C-011 (reconcile assignment) after the merge + C-010 dispatch.

## Rollback

- Code: `git checkout <previous-known-good>` on the operator PC;
  `main` is untouched by activation.
- Kilo config: restore `kilo.jsonc.bak` per
  `docs/WINDOWS-KILO-TESTING.md` rollback (backup dir), remove the
  conductor entries from `skills.paths`/`instructions`, delete
  `agents/conductor*.md`, `skills/conductor-*`,
  `instructions/conductor-sops.md`.
