# Docs Index

Curated map of `docs/`. Living documents first; archival series are
grouped, not enumerated line-by-line. Housekeeping program:
[HOUSEKEEPING.md](HOUSEKEEPING.md).

## Living documents (start here)

| Document | What it is |
|---|---|
| [DESIGN-DOCTRINE-AND-SOPS.md](DESIGN-DOCTRINE-AND-SOPS.md) | Normative doctrine + SOPs (incl. SOP-06 capability/leadership, SOP-07 assembly) |
| [LEADERSHIP-INHERITANCE-SPEC.md](LEADERSHIP-INHERITANCE-SPEC.md) | Domain leadership spec; implementation status header (slices 1–5) |
| [WINDOWS-KILO-TESTING.md](WINDOWS-KILO-TESTING.md) | Living Kilo/Windows test record, comparison cohorts, quota verdicts |
| [SURFACE-MAP.md](SURFACE-MAP.md) | Generated role × capability × domain × context map — **do not hand-edit** (regenerate via `scripts/validate-definitions.js`) |
| [EXECUTION-LEDGER.md](EXECUTION-LEDGER.md) | Execution ledger / session provenance |
| [VERIFICATION-METHODOLOGY.md](VERIFICATION-METHODOLOGY.md) | Independent-acceptance methodology (defect classes A–E) |
| [HOUSEKEEPING.md](HOUSEKEEPING.md) | Repository housekeeping spec of record + item status |
| [CODE-REVIEW-2026-12-29.md](CODE-REVIEW-2026-12-29.md) | Formal code review: findings F-01–F-12 + prioritized roadmap |
| [architecture.md](architecture.md) | Architecture overview |
| [licensing-and-provenance.md](licensing-and-provenance.md) | Licensing and provenance |
| [rollback.md](rollback.md) | Rollback procedure |

## Strategy and roadmaps

- `CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP.md` (+ `-v2`, `-v3`, `-v4` successors)
- `CONDUCTOR-STRATEGIC-PROPOSAL-20261223.md`
- `ROADMAP-BACKLOG.md` — milestone backlog (C-001…C-101)
- `CONDUCTOR-THREAD-BOOTSTRAP.md`

## Status, freezes, acceptance

- `BETA-0.1-STATUS.md`, `TRANSITION-REPORT-0.2B.md`
- `FREEZE-0.2B-r10.md`, `OPERATIONAL-ACCEPTANCE-0.2B-r46.md`
- `INFRA-ACCEPTANCE-2026-12-22.md`, `INCIDENT-RECOVERY-20261223.md`
- **Checkpoint series:** `CHECKPOINT-0.2B.md` + `CHECKPOINT-0.2B-r2…r49b`
  (50 files) — chronological 0.2B session checkpoints; archival,
  preserved deliberately (see HOUSEKEEPING H5).

## Benchmarks and qualification

- `BENCHMARK-RECONCILIATION.md`, `THREE-CONFIG-BENCHMARK.md`
- `LIVE-QUALIFICATION-PLAN.md`
- `ANCHOR-MINIMAL-FEASIBILITY.md`, `LOCAL-INFERENCE-FEASIBILITY.md`
- `KILO-ANONYMOUS-ROUTE-ELIGIBILITY-PROPOSAL.md`

## Phase 3, containment, contracts

- `PHASE3-BASELINE-RECONCILIATION.md`, `PHASE3-CONTAINMENT-DESIGN.md`,
  `PHASE3-READINESS-20261223.md`
- `CONTRACT-RECONCILIATION.md`, `RECONCILIATION-V5-V6.md`
- `PREVENTIVE-QA-ORC-020-024.md`
- `R10-*` (contained integration, canaries/routes, TCP/qualification),
  `R11-SPAWN-INTEGRATION.md`, `R12-ACCEPTANCE.md`,
  `R13-ACL-ROLLBACK-AND-FEASIBILITY.md`

## Governance and process

- `GITHUB-ENGINEERING-INFRASTRUCTURE.md` (+ 2026-12-28 addendum),
  `GITHUB-MIGRATION-REPORT.md`
- `RELEASE-PROCESS.md`, `FINANCIAL-PROTECTION.md`, `INTEGRITY-SUCCESSOR.md`
- `OPTION-B-OPERATOR-PROCEDURE*.md` (base + r21–r23 revisions)

## Subdirectories

- `adr/` — architecture decisions 0001–0004 (provider independence,
  deny-by-default authorization, mechanical containment, independent
  acceptance)
- `accountability/` — accountability protocol, implementation
  proposal, Phase 2 reports/compilation
