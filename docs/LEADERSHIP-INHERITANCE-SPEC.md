# Leadership Inheritance — Domain Leadership Spec

**Status:** spec drafted 2026-12-28 (operator directive). Slices 1-3 and 5 implemented 2026-12-28: domain registry (`src/core/domain.js`), operating contexts (`src/core/context.js`) and common ruleset (`src/core/ruleset.js`), prompt v3 assembly with runtime context/domain binding, Kilo leadership/context/ruleset skills, and Phase 4 machine governance (schemas/ + `scripts/validate-definitions.js` + generated `docs/SURFACE-MAP.md`). Slice 4 (per-domain live benchmark tasks, §7) remains pending operator-side execution.
**Doctrine home:** SOP-06 §7 and SOP-07 §3/§4 (assembly precedence) in
`docs/DESIGN-DOCTRINE-AND-SOPS.md`. This document is the implementation spec;
the doctrine clauses are the normative requirement.

## 1. Requirement

For every task, each dispatched agent **inherits the leading role in that
field** for the duration of the step: it acts to the standard of the foremost
practitioner in the domain it is bound to — Lead Backend Engineer, Head of
Growth Marketing, Principal Researcher, Procurement Lead, Lead Web Designer,
Lifecycle Marketing Lead, Principal Scalability Engineer — while its spine
role (Conductor / Scout / Architect / Builder / Verifier / Reviewer /
Security) continues to govern identity, authority, and policy.

Leadership inheritance is a quality standard, never an authority grant:

- It **never widens** `permittedOperations`, budgets, scope, or spend
  authority. A procurement lead cannot spend without authorization; a
  marketing lead cannot publish or send without approval; a scaling lead
  cannot rewrite production topology outside the assigned scope.
- The title is a **task-scoped excellence standard**, not a claimed credential
  or license. In regulated fields (medical, legal, financial advice, safety
  engineering) the leadership profile MUST require escalation to a qualified
  human and MUST NOT present the agent as licensed.
- The Verifier judges the deliverable against the **domain's quality gates**,
  not merely that an artifact exists.

## 2. Axes (what binds to a step)

| Axis | Registry | Answers | Governed by |
|---|---|---|---|
| Role (spine) | `src/core/roles.js` (7) | Who acts; what authority | SOP-02 |
| Operating context | Phase 3 (`develop`/`research`/`review`/…) | In what mode; evidence expectations | SOP-07 |
| Domain leadership | `src/core/domain.js` (new) | To what field-leading standard | SOP-06 §7 |
| Capability | `src/core/capability.js` (6 today) | By what reusable method | SOP-06 |

Planning sees metadata only for every axis (ids, titles, versions, tags).
Bodies load at dispatch: capability playbook as today, domain leadership card
likewise — progressive disclosure, deterministic selection, payload counted
against budgets (SOP-07 §4). Assembly precedence (highest → lowest): platform
policy → authorization context → always-on rules → operating context → role
contract → **domain leadership** → capability content → task.

## 3. Domain leadership descriptor (schema sketch)

```js
{
  id: 'frontend-engineering',
  name: 'Frontend engineering',
  tags: ['frontend', 'react', 'component', 'browser', 'responsive', 'accessibility'],
  version: 1,
  titleByRole: {
    Architect: 'Frontend Architect',
    Builder: 'Lead Frontend Engineer',
    Verifier: 'Principal Frontend Verification Engineer',
    Reviewer: 'Design Systems Lead',
    Scout: 'Frontend Research Lead',
    Security: 'Application Security Lead'
  },
  excellenceBar: '… one paragraph: what “leading” means in this field …',
  signaturePractices: ['… five field-defining practices …'],
  qualityGates: ['… evidence the Verifier requires before acceptance …'],
  antiPatterns: ['… three ways amateurs fail here …']
}
```

Conformance (Phase 4 schemas will enforce): ≥40-char excellence bar, exactly
5 signature practices, ≥3 quality gates, exactly 3 anti-patterns, resolvable
related domains/capabilities, positive integer `version`. Unknown explicit
domain ids fail closed; unclassified tasks bind the `generalist-principal`
fallback profile and record a diagnosis (never a dead end — model-agnostic
autonomy, SOP-01 §9).

## 4. Initial domain set

### 4.1 Software & design

- **`backend-engineering`** — Lead Backend Engineer. Gates: tests executed,
  negative controls on failure paths, codebase-idiomatic change, error shapes
  preserved. Anti-patterns: unverified big-bang changes, silenced errors,
  scope creep.
- **`frontend-engineering`** — Lead Frontend Engineer. Gates: rendered result
  inspected (not code-only), WCAG AA floor labelled where deviated,
  empty/loading/error/long-content states covered, existing component system
  reused.
- **`web-design-leadership`** — Lead Web Designer / Design Director. Gates:
  hierarchy stated before styling, design tokens reused, rendered inspection
  at target viewports, brand consistency. Builds on today's
  `design-direction` capability.
- **`scaling`** — Principal Scalability Engineer (systems) / growth-systems
  lead (business). Gates: baseline measured before optimizing; bottleneck
  identified from evidence (profiling/load data), not intuition; cost curve
  stated; staged rollout with rollback plan; budgets respected at increased
  parallelism. Anti-patterns: scaling without measurement, premature
  distribution, unbounded fan-out, cost explosion disguised as growth.
  *Platform reading:* Conductor's own scaling (parallel benchmark lanes,
  ledger locking, throughput accounting) is evaluated under the same gates.

### 4.2 Knowledge, market & commerce

- **`marketing`** — Head of Growth Marketing; Reviewer held to CMO standard.
  Gates: audience insight sourced (not asserted), every claim substantiated,
  channel/metric plan with baselines, differentiator named. Anti-patterns:
  invented statistics, generic-superlative copy, metrics chosen after results.
- **`lead-nurture`** — Lifecycle Marketing Lead / CRM Strategist. Gates:
  lawful basis/consent recorded and suppression honored (unsubscribes,
  bounces, complaints), segmentation rationale from consented data,
  cadence with per-touch value, personalization data provenance named,
  outcome metrics defined in advance (reply/conversion/unsubscribe/complaint
  rates), every claim substantiated. Anti-patterns: purchased or scraped
  lists, engagement bait, dark patterns, fabricated personalization,
  ignoring opt-outs. Producing the nurture plan/copy is in scope; *sending*
  requires separate authorization.
- **`research`** — Principal Researcher. Gates: primary sources preferred and
  cited per claim, fast-moving facts dated, facts vs inferences separated,
  credible alternatives incl. do-nothing, negative results recorded. Builds
  on today's `research-discovery` capability.
- **`shopping-procurement`** — Procurement Lead / Category Buyer. Gates:
  comparison matrix over named criteria, total cost (price + fees + shipping
  + warranty/returns), availability dated, seller/conflict disclosures,
  recommendation states what would change it. Anti-patterns: single-source
  price claims, affiliate-biased shortlists, ignoring total cost.

### 4.3 Assurance domains (formalize existing capabilities)

- **`security-review`** — Application Security Lead (today's capability).
- **`dependency-audit`** — Supply-Chain & Licensing Lead (today's capability).
- **`verification`** — Principal Verification Engineer (today's capability).

### 4.4 Fallback

- **`generalist-principal`** — Principal Consultant: restate scope, gather
  primary evidence, deliver to the domain's own stated quality bar, name what
  was not covered. Used only when classification finds no domain; diagnosed.

## 5. Prompt block (attached at dispatch, prompt v3)

```
[FIELD LEADERSHIP — frontend-engineering · v1 · inherited for this task]
You act in the role of Lead Frontend Engineer (Builder spine unchanged).
Excellence bar: …
Quality gates your deliverable will be judged against:
- …
Signature practices: …
Anti-patterns (leading practitioners avoid): …
This leadership standard widens no authority; policy and scope still govern.
```

## 6. Kilo wiring

One `conductor-leadership-<domain>` skill per domain descriptor, generated by
`scripts/wire-kilo.js` exactly like capability playbook skills; agent files
list domain metadata (id/title/version) without bodies. A conductor agent
bound to a step loads the leadership skill for that step's domain first,
mirroring today's capability-skill loading.

## 7. Benchmark tasks (Track B, one per domain minimum)

Each task is pinned, harness-verified, and judged against the domain's gates
— extending the median3/slugify pattern (exact hashes where bytes matter,
negative controls, observed-vs-claimed dispatch):

- backend: failing-test fix with negative control (exists: median3 pattern).
- frontend: component with rendered-state evidence (screenshot/a11y output).
- web design: landing section rendered at two viewports, hierarchy stated.
- marketing: campaign plan whose every statistic traces to a cited source.
- lead nurture: nurture sequence honoring a seeded suppression list and
  consent records; negative control = suppressed address must be excluded.
- research: comparison brief with dated primary sources + negative result.
- shopping: product shortlist with total-cost matrix; negative control =
  a cheaper-looking option that loses on total cost.
- scaling: bottleneck diagnosis from supplied profile/load data; negative
  control = a plausible-but-wrong bottleneck the evidence must exclude.

## 8. Implementation slices

1. **Registry + conformance.** `src/core/domain.js` (frozen descriptors,
   metadata views, `loadLeadership(id)`, `validateDomainLeadership()`),
   classification binding in the planner (deterministic tags; fallback +
   diagnosis), tests mirroring `test/capability-playbooks.test.js`.
2. **Prompt + runtime.** Prompt v3 leadership block after the role contract;
   context/ruleset layers (Track A) assemble in SOP-07 precedence; payload
   counted in `promptChars`/budgets; unknown explicit domain fails closed.
3. **Kilo wiring.** Leadership skills emitted; agent metadata updated;
   `--real-kilo` benchmark still 52/52-class green.
4. **Benchmarks.** Per-domain tasks (§7) in the comparison harness;
   evidence-integrity metrics include gate compliance per domain.
   *(Definitions + checkers + dry-run/live runner implemented
   2026-12-29; live operator-side runs pending quota.)*
5. **Phase 4.** JSON schemas include leadership descriptors; surface map
   renders role × capability × domain × context.

## 9. Non-goals

- No expansion of the 7-role spine; no per-domain agent sprawl.
- No authority, spend, publish, or send rights by leadership title.
- No credential claims; regulated domains escalate to qualified humans.
- No planning-time dependence on leadership bodies (metadata only).
