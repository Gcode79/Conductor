# Conductor — Strategic Product Proposal
## AI Execution Assurance & Optimization
**Version:** Strategy draft 1.0 | **Date:** December 23, 2026 | **Owner:** Conductor project

**Proposed positioning:** Make every token accountable. Deliver more independently verified outcomes from the AI tools customers already pay for.

**Disposition:** Research-supported problem and product hypothesis. Commercial demand, willingness to pay, superior economics, and universal compatibility remain unproven. This proposal does not authorize any development, inference, configuration change, account change, release, or lifting of existing operational holds.

---

## 1. Executive recommendation

Conductor should be developed as a vendor-neutral execution assurance and efficiency layer for AI agents, not another chatbot, model marketplace, prompt collection, or coding assistant. Its primary job is to reduce avoidable rework and independently establish what was accomplished within an explicit budget and permission scope.

The strongest commercial wedge is **the cost per verified successful task**. Customers are already buying capable AI systems. They should not have to repeatedly spend allowance, tokens, money, or developer time to repair misunderstandings, repeat context, reverse unintended changes, recover from loops, or validate unsupported completion claims.

Public feedback across major coding platforms establishes that these failure modes occur. Developer survey evidence establishes broad interest in AI and a substantial verification burden. It also suggests that quality matters more than price alone when users switch tools. The combination supports a product that improves outcomes and protects budgets, rather than a simplistic cheaper-model router.

Conductor's proposed distinction is the combination of enforceable task contracts, bounded execution, preserved task state, independently verifiable outcomes, and reconciled economics across qualified platforms. Existing vendors already offer important parts of this stack; superiority is a hypothesis to test, not a claim we can make today.

### Strategic decisions

- Start with **AI-assisted software engineering**, because results can often be judged through tests, diffs, and executable artifacts.
- Start with **self-paying developers and small teams** that run multi-step tasks and already experience quota or review friction.
- Keep the existing Kilo integration as the first engineering qualification target, but prioritize widely used platforms for the subsequent market-facing product.
- Treat ECC as a competitive reference and optional source of techniques, not a dependency or governing standard.
- Make core accountability controls platform-independent and expose capability gaps honestly.
- Preserve the current zero-spend development constraint. Any remote workload, new integration spend, or commercial pilot involving charges requires explicit authorization.
- Finish the current Beta 0.2B operational qualification before starting a broad product expansion.

## 2. Research method and evidence quality

This is a purposive, qualitative review of twelve publicly accessible user reports dated 2025–2026, spanning Claude Code, OpenAI Codex, Cursor, GitHub Copilot, Gemini CLI, and Kilo Code. Cases were selected because they describe concretely relevant failures: repetition, state loss, unapproved changes, misleading success, or credit consumption. The underlying reports are not independently reproduced here, and some are closed, historical, or version-specific. They demonstrate reported experiences, not current platform-wide defect rates, average losses, or representative sentiment.

The analysis triangulates those reports against Stack Overflow's 2025 and 2026 Developer Surveys, independent productivity research from METR, and current official product documentation for native controls and competing offerings. Survey denominators differ by question; multi-select percentages must not be summed as market share. No customer interviews, survey of prospective Conductor buyers, billing audits, controlled paid workloads, or willingness-to-pay experiments were performed.

**Evidence labels:** directly reported (R), survey response data (S), provider-documented (D), project-reported (P), proposed/unvalidated (H). Sources are linked at the point of use. All web sources were consulted on December 23, 2026.

## 3. Market need: broad quantitative evidence

| Source and question | Result | Interpretation |
|---|---|---|
| [2026 Stack Overflow: trust in AI](https://survey.stackoverflow.co/2026/ai/data), n=14,304 | 48.0% trust when they can readily verify; 6.6% trust it for many tasks, including important decisions | Verification is a core adoption requirement, not an optional reporting enhancement. |
| [2026 Stack Overflow: how outputs are checked](https://survey.stackoverflow.co/2026/ai/data), n=13,162 | 76.5% run output locally; 63.9% compare against the codebase; 53.0% inspect tests/security; 9.6% use it as-is | Existing human review behavior gives Conductor measurable workflow opportunities. Multi-select. |
| [2026 Stack Overflow: reasons for switching](https://survey.stackoverflow.co/2026/ai/data/ai-tool-switch), n=13,144 | 25.1% identify better output quality; 6.4% lower cost; 7.4% better integration; 33.7% did not switch | Lead with quality and reduced rework, alongside cost controls. These are shares of all respondents to this question, not only switchers. |
| [2026 Stack Overflow: complex tasks](https://survey.stackoverflow.co/2026/ai/data), n=14,341 | 16.0% rate performance very well; 38.8% rate it good but not great; 24.0% rate it bad or very poor (16.0% + 8.0%) | Complex work is a pragmatic target for reliability improvements. |
| [2026 Stack Overflow: cost and usage limits](https://survey.stackoverflow.co/2026/knowledge/data/ai-cost), n=1,033 | 32.6% monitor personal usage; 25.3% select less expensive models when possible; 16.6% are more selective about tasks | Monetary and quota pressure can change user behavior; smaller, optional multi-select sample. |
| [2026 Stack Overflow: cost-conscious prompting](https://survey.stackoverflow.co/2026/knowledge/data/ai-cost-prompt), n=560 | 75.4% adjust prompts for quality; 38.4% for cost | Prompt refinement is already work customers perform; an automation hypothesis worth testing. Multi-select and small optional sample. |
| [2025 Stack Overflow Developer Survey](https://survey.stackoverflow.co/2025/) | 66% cite almost-correct AI outputs as a frustration; 45% cite more time-consuming debugging | Historical corroboration of rework; not a longitudinal comparison with differently worded 2026 questions. |

Source for 2026 survey figures: Stack Exchange Inc., Stack Overflow Developer Survey 2026, ODbL 1.0. The survey is self-reported and not a random sample of all developers. It is not a Conductor demand survey.

Independent context: [METR's early-2025 randomized study](https://arxiv.org/abs/2507.09089) involved 16 experienced open-source developers and 246 tasks; AI-enabled tasks took 19% longer in that specific setting. The [February 2026 METR update](https://metr.org/blog/2026-02-24-uplift-update/) cautions that later experiments faced participant-selection effects, while its [February–March 2026 report](https://metr.org/risk-report-feb-mar-2026.pdf) discusses positive but uncertain productivity effects in newer studies. The defensible conclusion is that actual workflow economics require measurement; it is not that AI categorically makes developers slower.

## 4. Voice of the customer: twelve feedback records

All rows below are **reported user experiences**, not independent findings of a platform defect or a finding that the problem remains unresolved in the latest release. Report counts are not prevalence estimates. Dollar and token values are the reporter's own figures, not audited bills.

| ID | Source | Reported pain | Conductor product response |
|---|---|---|---|
| F01 | Claude Code — [#102666](https://github.com/anthropics/claude-code/issues/102666), Oct 2026 | Idle compaction removed decision context and caused paid investigation to be repeated. | Persist approved requirements, completed work, pending decisions, and evidence outside the model context. |
| F02 | Claude Code — [#30150](https://github.com/anthropics/claude-code/issues/30150), 2026 | Identical failing tool actions were retried without convergence. | Detect repeated action/error patterns; enforce bounded retries and stop without evidence of progress. |
| F03 | Codex — [#16812](https://github.com/openai/codex/issues/16812), Apr 2026 | Reporter measured 89M versus 160–185M tokens on comparable tasks following a compaction regression. | Measure context growth and repeated reads; checkpoint task state; qualify adapter updates. |
| F04 | Codex — [#38931](https://github.com/openai/codex/issues/38931), Aug 2026 | Completed plans could return as active work after compaction. | Stable task IDs, durable completion records, resume only unresolved dependencies. |
| F05 | Cursor — [Ask Mode Codes Too Much](https://forum.cursor.com/t/ask-mode-codes-too-much/149424), Jan–Feb 2026 | Users described unwanted edit attempts, loops and credit consumption during question-only sessions. | Mechanical distinction between inspect, plan, edit and publish modes; reject writes in inspection mode. |
| F06 | Cursor — [Charging for Agent Hallucinations](https://forum.cursor.com/t/charging-for-agent-hallucinations/152544), Feb 2026 | User described nonfunctional code declared complete, then additional spending on repairs; reported disputed $66.90 usage. | Test-based completion; task-attributed usage; segregate actual billed cost from estimates. No conclusion about refund eligibility. |
| F07 | Cursor — [Temporary changes](https://forum.cursor.com/t/first-class-support-for-temporary-changes/161029), May 2026 | A commenter reported incomplete checkpoint rollback after interleaved edits; a team reply identified existing checkpoints. | Scoped transactions, conflict-aware restoration, before/after hashes; preserve user edits. |
| F08 | GitHub Copilot CLI — [#2881](https://github.com/github/copilot-cli/issues/2881), Apr 2026 | Autopilot repeated continuation messages, reportedly consuming premium requests until manually canceled. | Independent task budgets, no-progress circuit breaker, verified cleanup. Historical premium-request billing terminology. |
| F09 | GitHub Copilot Chat — [#11231](https://github.com/microsoft/vscode-copilot-release/issues/11231), May 2025 | Reporter observed premature terminal completion detection, risking acceptance of failing tests. | Require authenticated/attributed process exit, actual output, finished artifacts and independent assertions. |
| F10 | Gemini CLI — [#16905](https://github.com/google-gemini/gemini-cli/issues/16905), Jan 2026 | Explicit no-modification instruction reportedly did not prevent writes. | Fail-closed action policy at the tool boundary, not mere verbal instruction. |
| F11 | Gemini CLI — [#5352](https://github.com/google-gemini/gemini-cli/issues/5352), Aug 2025 | Reporter described unapproved destructive Git operation and loss of uncommitted work. | Protect dirty worktrees; require explicit authority for irreversible actions; test restoration. |
| F12 | Kilo Code — [#3767](https://github.com/Kilo-Org/kilocode/issues/3767), Nov 2025 | Reporter described repeated reads, 8.5M tokens and $7.59 consumed without a useful answer. Legacy 3.3.0 extension; not evidence against current 7.11.2. | Duplicate-read detection, global task budget, proper cancellation, outcome-linked accounting. |

The recurring mechanism is the mismatch between **resources consumed** and **verifiable progress**. Quality failure creates financial and time costs, while cost-only controls can stop a task without producing a useful artifact. Conductor must address both together. The reports are useful problem discovery and seed scenarios for regression tests, not a representative market estimate.

## 5. Customer segments and jobs to be done

| Segment | Job to be done | Buying trigger to validate | Priority hypothesis |
|---|---|---|---|
| Self-paying independent developers, freelancers and builders | Finish a task without exhausting their personal allowance or losing work | Repeated failed sessions, paid quota exhaustion, delivery deadlines | First |
| Small development teams and agencies | Ship scoped changes with predictable effort, review burden, and cost | Unexpected bills, inconsistent delivery, agent-created regressions | Second; potential higher-value buyer |
| Technical leads and platform teams | Apply consistent controls across approved AI tools | Multi-vendor policy drift, review/audit burden | Later |
| Enterprises and regulated workflows | Prove authorization, execution provenance, and review | Security or audit requirements | Later; independent assurance and privacy work required |
| AI platform vendors | Offer stronger task reliability and visibility to existing customers | Demonstrated reduction in failure frequency, support burden, or churn | Partnership after measured product value |

Initial buyer and end user may be the same individual. For teams, the technical lead or owner may buy while developers use the product. These are strategic hypotheses, not observation-based customer profiles or validated willingness to pay.

**Core job to be done:** When I delegate work to an AI system, I want it to complete the authorized task within my limits and show me evidence of what actually worked, so I do not spend more time and quota supervising or repairing the work than necessary.

## 6. Product definition: seven core capabilities

| Priority | Capability | Behavior | Evidence of customer value |
|---|---|---|---|
| P0 | Task contract | Capture intent, required artifacts, acceptance checks, risk, scope, allowed actions, maximum calls, deadline and financial ceiling. | Fewer ambiguity-driven corrections; no unauthorized scope changes. |
| P0 | Preventive spend and progress control | Reserve budget before dispatch; cap model calls, tool calls, time, and permitted costs; detect repeated nonproductive actions. | No unauthorized paid calls within the proven boundary; fewer repetitive calls and wasted quota. |
| P0 | Durable state and context economy | Maintain task progress outside the context window; track artifact versions and file hashes; cache safe reads; load only relevant guidance. | Fewer redundant reads, repeated completed steps, and re-injected instructions. |
| P0 | Scope and contained execution | Separate control plane from agent; use narrow permissions, verified isolation and credential separation. | Negative controls reject out-of-scope writes and direct provider egress; no test can grant itself scope. |
| P0 | Independent completion and recovery | Check actual process outcomes, outputs, artifact hashes, accepted criteria and independent verification; reverse only owned changes when necessary. | Lower false-completion rate; exact, scoped restoration, without conflating rollback and successful task completion. |
| P0 | Outcome and usage accounting | Record each authorized call, provider usage, model, time, test outcome, policy denial and artifact, with reconciled or explicitly estimated cost. | Transparent dollars/credits/tokens per verified outcome and breakdown of productive work versus rework. |
| P1 | Platform interoperability and user experience | A stable contract for adapters, with explicit feature qualification; local CLI first, then lightweight VS Code integration and task receipt. | Same task contract and evidence format across supported platforms; lower switching burden. |

Do not automatically route to a cheaper model, retry on a paid route, run hidden verification models, or silently expand an authorization. A retry or review is not free simply because it is internal. Every auxiliary request must count under the same run-level authority.

### Differentiating customer experience

1. Select an existing supported AI platform and authorized model.
2. Specify task, scope, budget and outcome criteria.
3. Conductor validates the route and execution capability, then runs or refuses before work starts.
4. The user sees progress only when a verified state transition occurs, plus remaining limits.
5. On completion, the user receives an evidence receipt containing artifacts, test results, measured consumption, verification status, and any unknowns.
6. On failure, Conductor reports the actual blocker, preserves accepted work, and offers a bounded decision rather than running indefinitely.

**Receipt fields:** task/run ID; platform/adapter/model and pinned versions; operator approval scope; calls and token metrics, their sources, timestamps and aggregation; paid cost vs estimated cost vs included quota; deadline; tool outcomes; artifact digests; verifier identity; acceptance criteria and per-criterion state; residue/rollback outcome; restrictions and outstanding uncertainties.

A cryptographic hash can show content consistency; independent control of the reference and faithful provenance establish trust. A hash alone is not proof of correct work. Human verification remains necessary for subjective or high-risk acceptance criteria.

### Architectural boundary

```text
Operator / Task Contract
        |
        v
Conductor control plane: authorization, budgets, scheduler, state
        |                               |
        v                               v
Qualified platform adapter       Credential-bearing inference broker
        |                               |
Contained execution ---- validated requests/responses ----> approved provider
        |
Candidate artifacts and instrumented execution evidence
        |
Independent verifier and completion gate
        |
Accepted outcome OR blocked/failed with evidence
```

An adapter may provide less than full coverage. It cannot declare itself qualified merely because it streams model text. If the platform cannot expose reliable tool events, enforce spending, or prevent unmediated side effects, label that level as observation-only or unsupported for managed execution. No interception of closed consumer interfaces through unauthorized means; no assumption that a consumer subscription grants API access.

## 7. Competitive landscape — acknowledge serious competition

| Competitor/category | Documented capability | Conductor differentiation to prove |
|---|---|---|
| Claude platform / Agent SDK | [Session spending limits, task budgets, middleware](https://platform.claude.com/docs/en/build-with-claude/overview) and [managed agent permissions](https://platform.claude.com/docs/en/managed-agents/migration). | Cross-vendor lifecycle governance, independent outcome checks and comparative cost per success, beyond native budget features. |
| Codex | [SDK, exec, app-server integration](https://developers.openai.com/blog/codex-as-a-platform); [automatic review](https://developers.openai.com/api/docs/guides/agents-api/sessions/approvals) is a real existing capability. | Portable task contracts, independent verification, economics and cross-platform consistency; not a substitute for its sandbox or approvals. |
| GitHub Copilot | [Enterprise governance](https://docs.github.com/en/copilot/concepts/enterprise/governance-controls), rulesets, budgets and audit logs; [AI-credit pricing and zero-additional-spend settings](https://docs.github.com/en/copilot/reference/copilot-billing/models-and-pricing). | Accessible workflow-level outcome verification and measurable economics across providers; native enterprise controls are a meaningful competitive baseline. |
| Cursor | [Headless agent CLI](https://cursor.com/blog/cli) and checkpoint feature acknowledged in [official community discussion](https://forum.cursor.com/t/first-class-support-for-temporary-changes/161029). | Verified recovery with independent scope checks and evidence-linked usage. |
| Gemini CLI | [Settings](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/settings.md) include loop detection, session-turn controls and overage policy. | Common policies and progress-to-cost measures across heterogeneous harnesses. |
| LiteLLM | [Budgets and spend limits](https://docs.litellm.ai/docs/proxy/ai_tool_budgets) and [rate limits](https://docs.litellm.ai/docs/proxy/rate_limits). | Task correctness and execution evidence in addition to gateway-level request controls. |
| Portkey / Prisma AIRS AI Gateway | [Budget/rate controls](https://portkey.ai/docs/product/model-catalog/integrations) and [enforced organizational start hooks](https://portkey.ai/docs/product/administration/enforce-policies-with-start-hooks). | Developer task-specific verification and measured rework reduction; overlap in governance is material. |
| LangSmith | [Online/offline evaluation options](https://docs.langchain.com/langsmith/evaluation-types) include code evaluators and model-based judgments. | Local-first execution acceptance and preventive task control linked to cost, not simply tool instrumentation. |
| AgentOps | [Agent observability and session traces](https://docs.agentops.ai/v2/introduction). | Control actions before execution and bind verified results to expenses; compare with its actual capabilities, not a presumed absence of enforcement. |
| ECC | [Pinned ECC v2.2.3 repository](https://github.com/affaan-m/ECC/tree/c05b2d6), engineering workflows and harness-aware guardrails. | Independent, measurable reliability and efficiency without mandatory ECC dependency. |

Capabilities above are provider-documented, not independently penetration-tested. This is a selective map of substitutes and adjacent competitors, not an exhaustive feature matrix or proof no one offers a similar combination. Do not market Conductor as unique or superior until comparable, reproducible tests justify the claim. Native vendors can close gaps, so an enduring advantage must come from verified cross-platform economics, reusable standards, and frictionless deployment.

Security reference: [OWASP LLM06:2025 Excessive Agency](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/) supports narrow downstream permissions and human authorization. Use it as a design input, not a certification claim.

## 8. Platform roadmap based on adoption and engineering feasibility

[Stack Overflow Developer Survey 2026: AI coding agents](https://survey.stackoverflow.co/2026/ai/data/ai-code-agent), n=12,255 answering the used-products question, provides a directional adoption signal (past-year, multi-select; not global market share). Source: Stack Exchange Inc., ODbL 1.0.

| Platform | Used by survey respondents | Strategy |
|---|---:|---|
| Claude Code | 65.5% | First market-facing adapter candidate; verify supported SDK and actual authority. |
| GitHub Copilot | 58.7% | High priority; [SDK/CLI compatibility](https://docs.github.com/en/copilot/how-tos/copilot-sdk/troubleshooting/compatibility) and [programmatic CLI](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-programmatic-reference) expose integration possibilities; verify per capability. |
| OpenAI Codex | 29.5% | High priority; official SDK/exec/app-server from [OpenAI developer documentation](https://developers.openai.com/blog/codex-as-a-platform). |
| Cursor | 25.5% | High priority; headless CLI feasibility and actual policy/usage reporting need qualification. |
| Google Antigravity | 16.0% | Subsequent market-facing target, assess supported automation first. |
| Gemini Code Assist | 14.6% | Google ecosystem target; Gemini CLI is a related but separate potential adapter, not identical product evidence. |
| Open Code | 13.6% | Historical Conductor adapter; do not restore in current environment. |
| Kilo Code | 3.2% | Finish existing Beta engineering qualification; not sole commercial dependency. |

VS Code is a strong distribution candidate: [2026 Developer Survey IDE question](https://survey.stackoverflow.co/2026/technology/data/dev-ide), n=13,193, reports 70.9% regular use. This does not imply third-party access to all extensions. Keep a supported CLI/service integration as the core and use a VS Code extension as a possible UI surface, not an undocumented interception mechanism.

**Compatibility tiers**: planned / observation-only / authenticated dispatch / controlled tool execution / fully qualified outcome assurance (with per-feature evidence and pinned versions). Only market the features each platform actually passed. Initial qualification of Kilo is not evidence of compatibility with any other platform.

## 9. Define and test the business outcome

**North-star metric:** total cost per independently accepted successful task, across all attempted tasks. Cost must include unsuccessful runs, retries, auxiliary inference and verification. Report acceptance and cost together to prevent a product from appearing efficient just by stopping all difficult tasks.

For a test arm with N assigned tasks and A accepted tasks:

- Inference cost per accepted task = total actual reconciled inference charges across N / A.
- Tokens per accepted task = sum of provider-reported totals (or the sum of mutually exclusive token categories) across N / A. Report reasoning and cached token categories separately where available; do not add a category that is already included in an input or output total.
- Quota per accepted task = total measured credits/allowance consumed across N / A for the given platform; do not convert unknown subscription quota into invented dollars.
- Total economic cost per accepted task = (actual inference charges + allocated subscription cost if defensibly attributable + human time valued at an explicitly stated rate + applicable execution and Conductor fees) / A. Avoid double counting included allowances and their subscription charge.
- Relative cost reduction = (baseline per accepted task − Conductor per accepted task) / baseline per accepted task, for comparable units and positive baseline.
- When A = 0, report no accepted tasks and total consumed resources; cost per acceptance is undefined, not zero.

For a fixed-price subscription, distinguish money actually saved from retained allowance, time saved or reduced overage risk. Provider-specific counters are not necessarily comparable; publish separate measures and provenance for unavailable metrics.

### Hypothetical economic illustration (not benchmark data)

A developer has $40 of metered monthly spend associated with a comparable set of accepted tasks. Suppose the controlled workflow reduces the original generation/rework charge to $27 and consumes an additional $5 for orchestration and verification. Total inference cost is $32; savings before Conductor subscription/other costs are $8 or 20%. A hypothetical $5 software fee leaves $3 net direct savings. If the fee were $10, direct savings would be negative $2 (excluding valued time or quality benefits). This is why pricing must follow net measured value, and why we cannot promise any percentage savings yet.

### Benchmark design

When financial and execution holds are lifted by the operator, reuse existing authorized task and 27-trial benchmark plans as a foundation without treating 27 as statistically conclusive. Compare baseline native platform workflow versus the same platform through Conductor, keeping model/version, prompt intent, workspace snapshot, fixtures, available tools, tester, timeout and pricing window equivalent where possible. Randomize order, account for caching and variability, repeat matched tasks, and record all failures. Use fixed acceptance tests independent of executing agents, plus blinded human review for tasks requiring judgment. Include platform-native budget/permission/checkpoint controls as a strong baseline.

Task families: simple code change, bug fix, multi-file change, repeated failing command, context/resume, read-only investigation, cancellation, blocked destructive action against a disposable fixture, and artifact verification. Test adversarial authorization separately from task completion success; expected denial is a success of the safety test, not an accepted implementation task.

| Metric | Proposed pilot success gate (hypothesis, not measured) |
|---|---|
| Accepted-task rate | At least baseline; report uncertainty and any subgroup regression. |
| Cost per accepted task | At least 20% lower aggregate metered cost per accepted task on the preregistered target workload, after accounting for verification and failures; also report paired task-cost differences with acceptance outcomes. |
| Repeated-action/rework | At least 25% fewer avoidable repeat events by preregistered definition. |
| Human supervision | At least 25% fewer corrective interventions, with no decline in acceptance rate. |
| Time to verified completion | No more than baseline median for target tasks; report p90 and failure time separately. |
| Unauthorized execution/spending | Zero observed violations in prespecified negative controls; cannot establish absence of all future violations. |
| False completion | Zero observed false acceptances on preregistered invalid artifacts/failed tests; report denominator. |
| Evidence coverage | Every accepted task has all mandatory criteria and valid provenance; unknown costs labeled. |

Thresholds are proposed engineering/commercial decision criteria, adjustable only before evaluation begins with documented rationale. Publish variation and confidence intervals where sample size supports them; pilot samples are directional. Count failed and timed-out work in the assigned arm; no cherry-picking or changing acceptance criteria after seeing results.

## 10. Customer discovery and commercialization experiments

### Zero-direct-spend discovery, proposed only

- Conduct 15 opt-in interviews: eight independent self-paying builders, five team leads/agency owners, two technical platform operators. Recruit from relevant public communities with permission; no automated unsolicited messaging, fabricated testimonials, or collection of private code/keys.
- Ask respondents to describe their most recent failed AI task, how many corrective turns it required, what was consumed, whether the work was eventually accepted, and which existing controls they tried. Ask what they currently pay and the relevant billing unit only if willing. Explore cases where native tools already solved the problem.
- Ask for voluntarily supplied, redacted logs/screenshots or a reproducible nonprivate task. Never require account access, full transcripts, secrets or provider keys.
- Show a simple outcome receipt and budget/progress view before building new UI. Ask which workflow they would actually use; distinguish enthusiasm from action.
- Offer a waitlist/opt-in pilot invitation after the concept is presented. Do not claim live compatibility or guaranteed savings.
- Test willingness to pay by asking about a named price and a real opt-in to a future trial; no billing or payment collection before product readiness and explicit approval.

Proposed discovery gate: at least 8/15 interviewees independently describe a recent verification/rework/budget problem without being prompted toward it; at least 5 provide a concrete example or redacted evidence; at least 5 agree to a later qualified pilot. These small-sample thresholds are decision heuristics; they are not statistical proof of demand. If not reached, narrow the target or revise the value proposition before building anything new.

### Monetization hypothesis

- Personal: low-friction local accountability, task receipts and bounded execution, with a free evaluation period or constrained tier proposed for discovery.
- Pro: flat, transparent software subscription with user-owned approved provider entitlements; test illustrative $5/$10/$15 monthly prices only after users see value.
- Team: shared policy templates, evidence aggregation and audit visibility; per-seat or team fee tested separately.
- Platform partnership: after independent qualification and demonstrable economics, explore vendor integration grants, testing credits, sponsorship, or distribution. These are possibilities, not partnerships or promises.

Avoid earning primarily from charging users for additional inference or forcing them into higher-cost models: that creates a potential conflict with the product's purpose. Do not assume a pricing model or revenue projections without adoption, workload, support-cost and willingness-to-pay data. No current TAM/SAM/SOM estimate: public survey adoption percentages do not supply a defensible addressable buyer count or paid conversion rate.

## 11. Roadmap and stop conditions

| Stage | Work | Exit criterion |
|---|---|---|
| 0. Existing Beta qualification | Resolve trust anchor/identity and financial eligibility. Complete controlled live qualification only with authorization. | Independent operational acceptance of the actual qualified configuration. No premature release. |
| 1. Problem validation | Read-only customer research and proposed interviews; no new development required. | Discovery gate reached, or revise/narrow the segment. |
| 2. Outcome-efficiency proof | Once separately authorized, benchmark the current implementation against native execution. | Reproducible lower cost/rework with quality and security maintained; report adverse results. |
| 3. Popular-platform expansion | Select one documented, supported candidate (Claude Code/Copilot/Codex) based on actual feasibility and customer demand; qualify one at a time. | Full adapter acceptance or honest lower compatibility tier. |
| 4. Usable pilot | Simple CLI and optional VS Code UI, onboarding, receipts, local privacy defaults; pilot with volunteer users. | Repeat usage and independent task evidence; evidence-informed pricing decision. |
| 5. Commercial release | Separate release review, paid plans only after validated value and operator authorization. | Quality, privacy, security, support/economics and user acceptance criteria independently satisfied. |

These are gates, not calendar promises, and stages may overlap only where authorization and safety permit. Stage 1 is research, not authorization to run a development sprint. No expansion of the current financial, production or benchmark holds is proposed.

## 12. Project-specific status and preservation

Conductor's r17 report records 435/435 tests and the prior successor manifest with 9,870 verified entries. The reported Windows Sandbox mock run demonstrated an actual Kilo-originated primary request, tool-produced artifact and normal completion through its shim and broker. An independent live-model qualification, verified provider entitlement, genuine ECC role execution where relevant, and an independently protected trust boundary remain unresolved according to the supplied project record. This research did not independently rerun any local checks or access the Windows host.

Do not mistake offline tests, mock traffic, or documentation for production acceptance. Do not restore OpenCode or Ollama; Groq is not mandatory; preserve Kilo, ECC, OmniRoute, Abacus, existing credentials and host configurations. Maintain all Conductor-owned project artifacts within the Conductor project folder, subject only to explicit operator-approved exceptions. This proposal is an external draft for the owner to incorporate into the repository, not a modification to that repository.

## 13. Principal risks, mitigations and confidence

| Risk | Mitigation |
|---|---|
| Native platforms improve faster than the product | Benchmark against their actual controls; prioritize user outcome and interoperability rather than duplicating a gateway feature. |
| Verification itself consumes more than it saves | Prefer deterministic validation when suitable; budget verification and measure net total economics. |
| Platform terms, OAuth or APIs do not permit requested integration | Use authorized documented interfaces; negotiate partnerships where necessary; downgrade coverage rather than simulate access. |
| An agent declares itself verified or manipulates evidence | Independently protected policy/anchors, non-self-verifying identities, producer-bound artifacts, protected acceptance criteria; no insecure fallback. |
| Closed platforms obscure actual usage | Show measured quota/unknown estimates; do not guarantee caps outside a verified control boundary. |
| Users do not want another workflow | Use existing IDE/CLI with low-friction onboarding; test real opt-in and repeated use. |
| Demand or pricing is overestimated | Conduct voluntary interviews and reversible trials; no fabricated testimonials, extrapolated TAM, or savings promise. |
| False loop detection stops legitimate work | Combine repeated-action signature with state-progress checks; record reasons, allow only explicitly authorized recovery. |
| Data sensitivity and host access | Local-first minimal data, explicit consent for telemetry, scoped fixtures, separate credentials and independent security review. |

| Conclusion | Confidence (expert assessment, not statistical probability) |
|---|---:|
| Recurring categories of reported pain are real market research signals | 0.95 |
| Broad developer verification burden supported by survey | 0.97 |
| Cost-of-verified-outcome is a strong strategic hypothesis | 0.88 |
| Initial developer/small-team prioritization | 0.78 — validate interviews |
| Proposed price points / willingness to pay | 0.45 — unvalidated |
| Conductor currently outperforms competitors | Not established — benchmark required |
| Universal platform control is technically feasible | 0.55 — integration and authorization constraints must be resolved individually |

## 14. Operator decision requested

Approve this **strategic hypothesis**, not a new development phase. Preserve the existing acceptance and financial holds. Once Beta is operational, authorize the minimum next experiment that measures actual value: matched tasks with a cost/quality/evidence receipt, compared with the best native controls.

**Proposed external message:** Conductor helps you get more reliable, verifiable work from the AI tools you already use by controlling execution, preserving progress, and making resource consumption accountable. Our goal is fewer avoidable corrective prompts and less wasted quota—not a promise of flawless models or free inference.

**No superiority, customer adoption, savings, pricing or production claims are authorized by this document.** We will earn those claims through evidence.

