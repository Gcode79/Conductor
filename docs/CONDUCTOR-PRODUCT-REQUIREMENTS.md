# Conductor Beta 0.2B — Product requirements and engineering acceptance contract

**Status:** Operator-confirmed product direction, 2026-12-26. Requirements baseline; not evidence of implementation, qualification, release, or operational authorization.

## 1. Mission

Conductor shall be a model-agnostic, autonomous multi-agent engineering orchestration platform that produces professional-grade outcomes with minimal human intervention and a strict $0.00 incremental project expenditure ceiling. Intelligence is supplied by the model; reliability is engineered into Conductor.

Conductor is responsible for the objective, planning, delegation, role assignment, capability selection, collaboration, authorization, verification, remediation, and final disposition. It must do more than send prompts or select models. The operator retains consequential decisions, authorization and release authority.

This contract extends the existing core and must be applied together with `AGENTS.md`, the existing role and policy contracts, frozen historical integrity manifests, and acceptance gates. It grants no new runtime privileges or operational authorization. Where requirements differ, the stricter security and financial restriction wins.

## 2. Mandatory product requirements

### CR-01 — Objective ownership and autonomous planning

Conductor must derive a bounded, dependency-aware, measurable work plan from the operator's objective and existing project context. It must identify deliverables, required expertise, acceptance criteria, dependencies, risk, resource limits and required authorizations. It must drive the workflow without requiring the operator to repeatedly prompt, select an agent, or relay work between agents. Genuine ambiguities and authorization boundaries must be escalated rather than invented or bypassed.

### CR-02 — Dynamic task-specific professional role inheritance

For **every** executing-agent assignment, Conductor must dynamically establish the leading professional role appropriate to that **specific task**, including its accountability, relevant expertise, skills, authorized tools, context and premium-standard, role-specific standard operating procedures (SOPs). This also applies to assignments for architecture, inspections, verification, security, review, and remediation; not just implementation.

A professional role is not a fixed model identity, a decorative persona, a universal "developer" prompt, or merely the name of an existing logical role. Logical roles (e.g., Builder, Verifier, Architect) retain their authority boundaries. Professional specializations refine their execution contract; they must never enlarge the logical role's permissible operations.

Each assignment must carry a validated, versioned, integrity-bound professional execution contract containing at least:

- objective, task identifier, scope, dependencies, and expected deliverables;
- selected logical role and task-specific professional specialization, with selection rationale;
- professional responsibilities, accountable outcomes, required competencies and quality standards;
- applicable role-specific SOPs with ordered steps, mandatory checkpoints, evidence and explicit completion conditions;
- required versus optional skills and their versions/provenance, plus authorized tool and execution capabilities;
- relevant project context, specifications, applicable architecture, prior decisions, constraints and upstream evidence;
- measurable acceptance criteria, independent verifier requirements, and failure/escalation/remediation rules;
- policy, authorization, allowed operations and resource limit bindings (including the zero-cost rule); and
- model/backend selection evidence, contract version/digest, and assignment/run/attempt identity.

The contract must be constructed before dispatch, actually delivered through the execution adapter, and bound to the outputs and their verification. Missing required skills, authority, SOPs, inputs, or a feasible model must cause a safe refusal or bounded replanning, not silent degradation. Skills and SOPs are scoped guidance, not sources of new authority. Untrusted material, model output and embedded instructions must not override trusted policy.

A leading professional role describes the required work standard, not a claim that a model holds a professional credential or has demonstrated competence. Competence must be established by evidence.

### CR-03 — Capability-based model selection

Select or substitute eligible models using demonstrated task relevance, available capabilities, tool-use support, reliability, applicable qualification evidence, and current verifiable zero-cost eligibility. No permanent model-to-role mapping, required proprietary provider, or hardcoded preference may stand in for evidence. Record alternatives, rationale, and refused candidates. A free label, model self-report, or stale catalog is insufficient authorization. Unknown or unproven eligibility fails closed.

### CR-04 — Skill, tool and context composition

Compose only relevant, compatible, authorized skills, tool interfaces, instructions and context for each professional assignment. Preserve and use the user's existing ECC/Kilo workflow where eligible. Enforce least privilege, bounded context and resource budgets; do not copy credentials into agent context. Conflicts must be resolved deterministically according to policy or refused. Reuse existing components rather than replacing them simply to introduce the inheritance contract. Establish evidence that the selected adapter actually transfers the contract and that the required capabilities are available to the agent.

### CR-05 — Multi-agent coordination and collaboration

Coordinate specialized assignments through the existing scheduler, dependencies, handoffs, evidence and ledger. Share only the necessary context and validated outputs. Resolve incompatible deliverables, coordinate bounded parallel work when safe, avoid duplication and dependency deadlocks, and retain responsibility for the overall objective. Human intervention must not be required for routine handoffs.

### CR-06 — Execution continuity and substitution

If an executing model or adapter becomes unavailable, fails, or does not meet the required competence, Conductor must be able to select a different authorized eligible executor and resume using verified checkpoint state. Preserve professional obligations, SOPs, acceptance criteria, scope and unspent resource/time/call budgets; rebind the new attempt identity and model evidence. Do not duplicate irreversible effects, silently weaken standards, reset budgets, or bypass containment. Refuse if no safe and qualified successor is available.

### CR-07 — Independent verification and premium outcomes

Convert deliverable claims into independently assessable evidence. A producer/model must not accept its own output. Verify against the original objective, role-specific SOP checkpoints, measurable functional and non-functional acceptance criteria, applicable security requirements, and candidate identity. Use independent evidence-generating checks, adversarial negative controls, and independent review as required. A model's report, confidence score, passing mock suite or unchecked assertion is insufficient to establish operational competence.

The intended product standard includes premium frontend design (usable, responsive, accessible, coherent visual and interaction design, no misleading or non-functional controls), comprehensive full-stack engineering (working user flows, backend/API contracts, persistence, error handling and security as applicable), maintainable integrated code, automated verification and dependable deployment/DevOps outcomes. Objective-specific quality rubrics and realistic end-to-end acceptance workloads must be defined before evaluation. They must assess actual outputs rather than wording, aesthetics alone or tests written only to justify a result.

### CR-08 — Autonomous, bounded remediation

Detect and classify failures, identify root cause with evidence, select the right remediation specialist, reissue the required professional contract, and independently requalify corrective output. Preserve prior evidence and reject repeated ineffective fixes. Respect dependency, policy, deadline, correction, call and resource limits. On exhaustion or ambiguity, report the actual blocker; do not fabricate completion, expand authority or spend.

### CR-09 — Auditability and truthful accounting

Maintain traceable objective, plan, assignment contracts, rationale, authorization, evidence identities, decisions, attempts, handoffs, budget accounting, transport status and final disposition. Distinguish implementation, offline fixture pass, real host observation, independent acceptance, deployment and operational execution. Do not expose credentials, private signing material or unrelated user data. Unknown provider contact or cost must never be recorded as zero or proven free. Historical evidence is immutable; corrections are additive and explicitly reconciled.

### CR-10 — Zero-cost financial containment

The incremental project expenditure ceiling is $0.00. The financial gate must precede any dispatch or contact that could incur expense. No paid fallback, credit purchase, paid/cloud escalation, unauthorized catalog refresh, trial downgrade or unproven free-route assumption. Expired pricing evidence, unknown price, unsupported routing, missing authorization and provider ambiguity fail closed. Live provider contact requires separate explicit authorization for that specific run, verified current eligibility and all security gates; a test, offline acceptance or a budget of zero is not authorization. Never weaken existing transport, accounting, budget or deadline controls. Preserve actual provider configuration and distinguish observed expenditure evidence from assertions.

### CR-11 — Trusted OS boundary and operator authority

Operational execution requires a real, independent, protected Windows controller, operator authorization independent of the agent/issuer, protected trust roots and key material, direct OS observations, authenticated fresh run/instance-bound decisions and durable replay enforcement, a pinned verifier registry, verified AppContainer or Sandbox containment, agent access denial for protected material, and broker-only authorized provider access. Caller-generated evidence, simulated containment and caller-supplied trust roots cannot establish operational authority.

Provisioning and rollback require explicit narrowly scoped operator authorization, dependency-ordered execution, independently established bootstrap trust, protected identities/ACLs before sensitive material is exposed, bounded/auditable recovery, and preservation of unrelated state. Host containment must be qualified locally using non-provider tests before operational authorization can be considered. Loss of authoritative evidence, communication, identity separation, replay state or containment must fail closed. No source change, environment flag, mock path, or caller input may bypass the standing interlock.

### CR-12 — Preserve architecture and existing user environment

Develop the existing Conductor architecture in place. Preserve the existing logical role and authority contracts, scheduler, ledger, eligibility/authorization gates, broker, containment and adapters unless a narrowly scoped evidence-backed change is required and authorized. Preserve current Kilo, ECC, OmniRoute, Abacus, PowerShell, provider/MCP/permission/policy/authentication settings, skills, instructions, credentials, and historical pins. Kilo is the intended executing-agent backend; Abacus's existing implementation must be retained without making its continued paid use a prerequisite. Do not restore OpenCode or Ollama or introduce new paid dependencies.

No configuration migration, cleanup, replacement, credential access, elevation, Windows trust-store change, service/identity/profile creation, operational key generation, network/provider call, or destructive action is authorized by this document. Do not add third-party dependencies or change licensing without explicit authorization. Record verifiable before/after evidence for any protected configuration inventory in scope, without exposing secrets; report unavailable historical baselines instead of claiming retroactive preservation. Leave the pre-existing detached candidate worktree untouched.

### CR-13 — ECC-style installable host plugin

Conductor shall function as a reusable, installable orchestration plugin within the user's existing agent host workflow, in the same integration sense as ECC. It is not merely a standalone CLI, a separate chat interface, a prompt collection, or a service that requires the operator to manually relay assignments. The initial supported host target is Kilo with the existing ECC integration; other hosts may be supported through explicit, version-qualified adapters without changing the model-agnostic orchestration core.

The plugin must provide:

- a versioned, discoverable plugin entry point and supported host compatibility contract;
- deliberate, reversible activation and deactivation, with host lifecycle integration and no automatic modification of existing provider, permission, authentication, MCP, ECC, skill or instruction configuration;
- a task invocation within the host that accepts the operator's objective, composes the appropriate professional contracts, and invokes Conductor's existing planning, scheduling, verification and remediation engine;
- access to the existing authorized ECC skills and host tool capabilities through scoped integration, not duplicated or silently substituted skills;
- transparent workflow status, bounded resource accounting, refusal evidence and independently verifiable completion returned to the originating host session;
- deterministic offline installation/compatibility tests, no additional paid service or dependency, and safe failure on unsupported hosts, missing capabilities or unavailable authorization.

The plugin must not expose a direct inference or tool bypass: host-driven requests remain untrusted, existing guardrails are authoritative, and all live execution remains disabled pending independently accepted OS containment and separate operator authorization. Installing or activating the plugin never grants operational privileges. Actual native Kilo loading, hook behavior, ECC coexistence, and lifecycle must be demonstrated against the supported installed host version before plugin acceptance; a manifest, CLI wrapper or synthetic bridge alone is not proof of native host integration.

## 3. Acceptance and evidence matrix

All criteria are requirements for future qualification, not assertions of current capability.

| Gate | Minimum evidence for acceptance | Required negative controls |
| --- | --- | --- |
| A1 — Task-specific inheritance (CR-01–04) | Distinct tasks receive appropriate task-specific professional contracts, different specializations when appropriate, substantive role-specific SOPs/checkpoints, relevant skills/tools/context and accountability. Adapter consumes and delivers the contract. | Generic persona alone, missing/incompatible capability, contract tampering, scope escalation and untrusted instructions are refused or safely replanned. |
| A2 — Autonomous coordination (CR-01,05,08) | Multi-stage workload completes with coordinated role selection, dependency-aware delegation, validated handoffs, bounded corrections and no routine manual prompting. | Deadlock, failed dependency, contradictory evidence, exhausted correction budget and missing authority fail closed. |
| A3 — Executor substitution (CR-03,06) | Same representative task continues with another eligible executor, preserving verified work, inherited role/SOP, acceptance criteria, authority and remaining limits. | Unqualified replacement, paid/unknown alternative, repeated completion event, attempted budget reset and unauthorized operations are refused. |
| A4 — Independent product quality (CR-07,08) | Independent evidence of working representative frontend and full-stack objectives, including functional and premium professional quality rubrics. Remediation is independently rechecked. | Defective output, fabricated claims, weakened criteria and producer self-acceptance are refused. |
| A5 — Financial and security containment (CR-09–11) | Offline negative controls plus separately authorized real Windows observations demonstrate protected authority, least privilege, durable replay behavior, OS isolation and broker restriction; subsequent actual model run only after separate authorization and current zero-cost evidence. | Missing/forged/stale/replayed evidence, shared identities/keys accessible to agent, untrusted provider/clock/registry overrides, direct network, synthetic-plus-live, ambiguous contact/cost, paid routes and pricing expiry fail closed. |
| A7 — Host plugin (CR-13) | Native host loads and activates Conductor, invokes a complete representative offline workflow, returns status/evidence, preserves ECC and existing host configuration, and deactivates safely. | Unsupported host, missing capability, duplicate activation, unsafe configuration change, unauthorized live dispatch, and synthetic substitution are refused. |
| A6 — Preservation and reproducibility (CR-09,12) | Exact base, unique path inventory, per-file identities, intended Git tree, reproducible canonical digest, immutable history, regression results and scoped configuration evidence. | Duplicate manifest entries, changed candidate bytes, stale verifier evidence, unexplained test failures and historical rewrites block acceptance. |

Offline tests must exercise both positive and adverse conditions with mock/synthetic transport and must not be represented as real-model or host qualification. Use the established Node.js >= 26 permission-contained test workflow; preserve the documented environmental skip and baseline coverage. A new skip, failure or changed result requires analysis and explicit reporting. No independent acceptance may be self-awarded.

## 4. Development sequence and release boundaries

1. Document this contract before implementation. Preserve the published review checkpoint and reconcile the unpublished implementation by exact source bytes and canonical identity. Retain prior manifests and test logs; correct any duplicate manifest path explicitly rather than silently overwriting history.
2. Inspect, preserve, and close actual remaining trusted-boundary/provisioning defects. Produce offline qualification evidence and independent review. Do not infer host readiness from fixture results.
3. Only with separate operator authorization, execute narrowly scoped Windows infrastructure provisioning and local, harmless host-level containment qualification. Keep operational inference disabled during qualification.
4. Independently accept the host boundary. Consider an explicit, separately reviewed interlock transition only if the protected controller and every operational prerequisite are genuinely verified. Any current pricing refresh or specific live zero-cost authorization is a distinct operator decision.
5. Implement and qualify the ECC-style plugin boundary and host lifecycle, composing the existing engine and adapter contracts. Develop and qualify the dynamic professional execution-contract lifecycle, capability selection, orchestration, independent verification, bounded remediation, and substitution on the preserved implementation. Offline engineering can proceed only within existing controls and must not be represented as operational qualification.
6. Demonstrate representative real-model and premium engineering benchmarks only after authorized, verified zero-cost execution is available. Separate benchmark acceptance, operational authorization, and release approval. Beta 0.2B is a target, not a present readiness claim.

At the documentation baseline, the published base is `6a03d44d290181cc5dc1f228140558bfeef69051`, on `review/independent-github-findings`. The prior handoff reports a separate unpublished 33-unique-file overlay (34 listed entries, one duplicate) and a 1,543-test suite result; those are reported, not independently verified by this document. Import/verification must preserve the unpublished work and must not alter its baseline or historical acceptance artifacts. The latest complete source is required before implementation against that candidate.

Standing gates remain:

```text
TRUSTED_OS_BOUNDARY_AVAILABLE=false
BENCHMARK_ACCEPTANCE=FAIL
BENCHMARK_AUTHORIZATION=NOT_GRANTED
SUCCESSOR-13=PROPOSED_NOT_ACCEPTED
OPERATIONAL_READINESS=NOT_READY
```

No merge, release, deployment, elevation, live inference or configuration change is implied by documentation or an offline checkpoint. The operator alone authorizes those separately. Implementation progress and independent acceptance are separate.

## 5. Definition of done

Given a complex objective, Conductor autonomously decides which professional specializations are required, selects qualified and currently admissible models, equips each assignment with its premium SOPs and relevant capabilities, coordinates work, validates outputs independently, remediates defects and substitutes executors when necessary, while preserving accountability, containment, existing configurations and the $0.00 ceiling. The operator's role is to define objectives and retain authorization and consequential decisions rather than manually manage agents.

The product must be usable from the existing agent host through the installed plugin, without requiring manual task routing or switching interfaces. Conductor is not complete merely because code exists, synthetic tests pass, or agents claim success. It is complete only when the above capabilities are evidenced against representative workload acceptance gates without violating security, preservation or financial controls.
