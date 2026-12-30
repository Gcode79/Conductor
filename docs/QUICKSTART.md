# Quickstart — try Conductor in Kilo

Conductor is a **skill layer first**: an always-on common ruleset and SOP
instructions, plus on-demand capability playbooks, domain leadership, and
operating contexts — all generated deterministically from the registries in
`src/core/`. It is designed to incorporate with *any* agent and *any* model.
The full conductor agent mode (a `conductor` primary plus `conductor-*`
role subagents) is an optional embodiment for role-dispatched execution and
benchmarking; you do not need it to try Conductor.

## Prerequisites

- Node.js >= 26 (zero npm dependencies)
- For the Kilo paths: Kilo Code (VS Code extension) or the `kilo` CLI
- Path 3 (offline) needs only Node

## Path 1 — Skill layer with your current agent/model (recommended try)

Installs only skills + SOP instructions. **No agent files are created** —
keep using whichever Kilo agent (Code, Orchestrator, General, …) and
whatever model/provider you already use.

```
node scripts/wire-kilo.js --skills-only
```
Dry-run: prints the plan, writes nothing. Then:

```
node scripts/wire-kilo.js --apply --skills-only
```
Backs up first, then writes into every existing `~/.config/kilo` and
`~/.kilo` config dir that has a `kilo.jsonc` (use `--config-dir <path>` to
target one directory). The config merge only *adds* Conductor's skills path
and instructions entry; every other key is preserved. Restart Kilo / VS Code
if the skills don't appear immediately.

JSONC config with comments (script cannot parse it)? Add `--agents-only`
as well — files are written, merge is skipped, and a snippet is printed for
you to merge by hand:

```
node scripts/wire-kilo.js --apply --skills-only --agents-only
```

What you get:

- `conductor-common-ruleset` — always-on ruleset skill (SOP-07)
- `conductor-sops.md` instructions — the SOP standards, always in context
- `conductor-capability-*` — one playbook skill per capability (SOP-06)
- `conductor-leadership-*` — one leadership skill per domain (SOP-06 §7)
- `conductor-context-*` — develop / research / review operating contexts (SOP-07)
- Core skills (default provisioning, evidence & remedy, …)

## Path 2 — Full Conductor agent mode

Adds the `conductor` primary agent and `conductor-<role>` subagents on top
of the skill layer, for role-dispatched execution (Builder → Verifier →
Reviewer …) via the Kilo adapter:

```
node scripts/wire-kilo.js --apply
kilo agent list   # verify: conductor (primary) + conductor-* subagents
```

## Path 3 — Offline demo and tests (no Kilo needed)

```
npm run demo
npm test
```

## Undo

Every apply writes a timestamped backup first:
`<configDir>/backups/conductor-wiring-<stamp>/` (`kilo.jsonc.bak` plus any
overwritten files). To undo, restore the config backup and remove the
installed `skills/conductor-*` + `instructions/conductor-sops.md` (and
`agents/conductor*.md` for Path 2). See [rollback.md](rollback.md).

## Notes

- Generated files come from `src/core/` registries — regenerate by re-running
  `wire-kilo.js` rather than hand-editing installed skills.
- The wiring refuses to overwrite differing existing files unless `--force`
  (overwrites are backed up first), and refuses config shapes it cannot
  merge without guessing instead of rewriting your config.
- Design doctrine: [DESIGN-DOCTRINE-AND-SOPS.md](DESIGN-DOCTRINE-AND-SOPS.md).
  Live Kilo integration record: [WINDOWS-KILO-TESTING.md](WINDOWS-KILO-TESTING.md).
