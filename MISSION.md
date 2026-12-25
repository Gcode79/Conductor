# The Conductor Project — Mission and Product Direction

> **Intelligence is supplied by the model. Reliability is engineered into Conductor.**

## Mission

Make AI-assisted execution dependable, accountable, and resource-efficient across models, providers, and platforms. Conductor aims to turn a user's intent into an independently verified outcome while reducing avoidable prompting, repeated work, wasted tokens, and unnecessary human intervention.

The user should be able to state what they need and trust a governed execution process to select appropriate resources, carry out the authorized work, verify the result, and report honestly what succeeded, failed, or remains incomplete.

## The problem Conductor addresses

A capable model is not, by itself, a guarantee of reliable execution. Users may spend time and money repeating instructions, reminding assistants to use available tools, correcting incomplete work, and reviewing claims that are not supported by evidence. Model intelligence and operational reliability are distinct concerns.

Conductor exists to address that execution gap. It is not another foundation model, a model reseller, or a platform-specific replacement. It is an independent orchestration, accountability, and quality-assurance layer intended to work with the model and platform the user chooses.

## Product principles

1. **Universal compatibility.** Free, paid, subscription, enterprise, BYOK, and local models should be supported where their interfaces and capabilities can be qualified. Financial policy governs permitted expenditure separately from model compatibility; price must never determine the acceptance standard.
2. **Reliable execution.** Convert intent into bounded, dependency-aware work. Authorize operations before execution, detect lack of progress and redundancy, and use controlled recovery rather than unlimited retries.
3. **Intelligent resource invocation.** Select and invoke relevant skills, tools, agents, and approved resources by default when useful and permitted. Avoid requiring repeated reminders or loading unnecessary context. Never infer permission from relevance.
4. **Independent quality assurance.** Verify actual artifacts and task outcomes against explicit acceptance criteria. Apply appropriate standards to software architecture, correctness, security, maintainability, design, accessibility, motion, and performance. Separate evidence from self-reported completion.
5. **Resource accountability.** Measure calls, input/output tokens, execution time, corrections, interventions, and cost per independently verified successful task. Reduce unnecessary consumption without sacrificing correctness or security. Report unknown usage as unknown.
6. **Security and financial governance.** Enforce explicit authorization, containment, credential isolation, scope, budgets, deadlines, and auditable evidence. Fail closed when a mandatory control is not established. Do not silently fall back or substitute providers.
7. **Evidence over claims.** Maintain reproducible tests, independent verification, traceable decisions, and transparent limitations. A failed task is a legitimate finding, not a reason to weaken the acceptance criteria.

## What success looks like

Conductor should demonstrate measurable improvements in independently verified completion, first-attempt reliability, code or artifact quality, redundant operations, token efficiency, and operator effort against a fair native-platform baseline. Equal tasks, model bindings, external containment, evaluation criteria, and comparable budgets are essential. Include failed attempts and orchestration overhead in the accounting.

The goal is superior execution, not more agent activity. No savings, superiority, or perfection guarantee is asserted without appropriate comparative evidence.

## Current development scope

The accepted Beta 0.2B r46 baseline demonstrates a bounded, primary-only Kilo workflow, including broker-mediated model requests, real tool execution, independently checked artifact bytes, and cleanup. That milestone does not establish general production readiness, equivalent behavior across providers, or an independently verified guarantee of provider billing behavior. The comparative benchmark remains a separate qualification objective; live performance and cross-platform benefits have not yet been established.

- Operational acceptance: [r46 acceptance record](docs/OPERATIONAL-ACCEPTANCE-0.2B-r46.md).
- Strategic direction: [Development roadmap v4](docs/CONDUCTOR-STRATEGIC-DEVELOPMENT-ROADMAP-v4.md).
- Engineering governance: [Engineering infrastructure](docs/GITHUB-ENGINEERING-INFRASTRUCTURE.md).

Prioritize the comparative benchmark before expanding the adapter portfolio. Advance default resource selection, context efficiency, duplicate-operation prevention, bounded recovery, and domain-specific verification as testable engineering requirements. Extend to leading AI platforms according to user demand, interface availability, and independently demonstrated compatibility, not commercial preference.

## Suggested repository summary

Provider-agnostic AI execution orchestration, accountability, and independent verification — engineered to reduce wasted prompting, tokens, and rework while preserving user control.

This document states the project's purpose and intended direction. It is not an authorization to dispatch inference, activate production, alter safeguards, or claim unmeasured commercial results.
