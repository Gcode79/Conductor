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

Acceptance: contained battery 0 failures; config-check clean;
`--real-kilo` drives the real `kilo.exe` through the adapter/evidence
path against the loopback shim (no inference spend) and passes;
dry-run negative control discriminates. Any failure here stops the
sequence — do not proceed to live steps.

## Step 3 — MCP re-authentication (manual, operator)

Re-authenticate the Kilo MCP `openrouter` server in the Kilo UI
(last known state: `needs_auth`), then verify in a **fresh** Kilo
session that it reports connected. No credential is handled by this
repo or its scripts.

## Step 4 — first controlled live qualification (single run)

Per `docs/LIVE-QUALIFICATION-PLAN.md`: one disposable Windows Sandbox
run, networking disabled, sole inference path in-VM shim → host file
broker, free-tier approved model only, call budget 5
(`CONDUCTOR_MAX_CALLS_PER_RUN=5`), deadline 120 s, paid fallback
prohibited (`FALLBACK_FORBIDDEN`).

```powershell
cd C:\Users\josho\Conductor-new
$env:CONDUCTOR_MAX_CALLS_PER_RUN = "5"
node scripts/iso/qualification-wsb.js --run-id <uuid-v4>
# launch the generated sandbox\generated\conductor-live-qualification-<run-id>.wsb
```

Acceptance (all seven from the plan): genuine Kilo request traverses
shim → broker; structured tool call returns and one harmless tool
executes; normal completion within budget; every auxiliary request
broker-mediated with compaction refused; host `proof.txt` SHA-256
matches; no provider contact / credential exposure / external network;
graceful cleanup (sandbox/vmwp/vmmem = 0). Record any deviation
explicitly — an ordinary failure is a measured outcome, not a reason
to quietly rerun. Return `sandbox\results\run-<run-id>\` outputs.

## Step 5 — first intent-pinned live dispatch (Round 11 specimen)

Execute the dispatch brief in `evidence/rapidfix-hero-remedy/README.md`
(Round 11): `--hero-archetype local-service --intent booking` pinned
at dispatch, probe expectations locked, `--baseline-captures` pairs
declared (the V7 hard gate now fails pixel-identical captures whose
section carries a mapped visual hunk). This is the first genuine live
exercise of the `conductor-claims` path (V15) and of photographic-
direction v2 automatic sourcing. Acceptance keys on the rendered
result at target widths, not probe compliance alone.

## Step 6 — record, then decide

- Record Step 4/5 outcomes in `docs/ROADMAP-BACKLOG.md` (C-010 stays
  OPEN until the comparative benchmark runs; a qualification run is
  not a benchmark) and the remedy README round record.
- Any new public claim requires a `CLAIMS-EVIDENCE-REGISTER.md` row
  in the same commit.
- Separate explicit decisions afterwards: merge branch → `main`;
  C-010 live benchmark (authorizations per arm); C-101 licensing;
  C-082 prototype approval; Tier 3. None are authorized by this runbook.

## Rollback

- Code: `git checkout <previous-known-good>` on the operator PC;
  `main` is untouched by activation.
- Kilo config: restore `kilo.jsonc.bak` per
  `docs/WINDOWS-KILO-TESTING.md` rollback (backup dir), remove the
  conductor entries from `skills.paths`/`instructions`, delete
  `agents/conductor*.md`, `skills/conductor-*`,
  `instructions/conductor-sops.md`.
