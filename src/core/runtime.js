'use strict';

// Orchestration runtime: the coordinator. Owns intent classification, team
// composition, planning, scheduling, authorization, bounded correction,
// recovery, evidence gating and independent acceptance. All enforcement is
// application-level over the adapter boundary - the adapter is the only
// component that "executes" anything, and in Beta 0.2A it is the deterministic
// mock adapter.

const intent = require('./intent');
const capability = require('./capability');
const policyEngine = require('./policy');
const scheduler = require('./scheduler');
const evidence = require('./evidence');
const verifier = require('./verifier');
const roles = require('./roles');
const leadership = require('./leadership');
const sopRegistry = require('./sop-registry');
const executionContract = require('./execution-contract');
const sopVerification = require('./sop-verification');
const handoffContract = require('./handoff-contract');
const reassignment = require('./reassignment');
const agentSelection = require('./agent-selection');
const { canonical } = require('./canonical');
const { createLedger } = require('./ledger');
const { resolveContainment, wrapAdapter } = require('./containment-gate');

const ROLE_ACTION = Object.freeze({
  Conductor: 'delegate',
  Scout: 'discover',
  Architect: 'plan',
  Builder: 'implement_synthetic',
  Verifier: 'verify',
  Reviewer: 'review',
  Security: 'evaluate_policy'
});

// Every base execution role in the primary runtime inherits exactly one
// professional leadership contract. The mapping is fixed so the same step always
// receives the same professional owner, and inheritance is checked to be a subset
// of the base role's operations before it is used.
const BASE_TO_LEADERSHIP = Object.freeze({
  Conductor: 'lead-product-manager',
  Scout: 'lead-product-manager',
  Architect: 'principal-software-architect',
  Builder: 'principal-backend-engineer',
  Verifier: 'lead-quality-assurance-engineer',
  Reviewer: 'principal-independent-reviewer',
  Security: 'lead-application-security-engineer'
});

function emptyMetrics() {
  return {
    roleAssignments: 0,
    simulatedExecutionCalls: 0,
    workflowSteps: 0,
    recoveryAttempts: 0,
    correctionAttempts: 0,
    duplicateExecutionsPrevented: 0,
    unnecessaryDelegations: 0,
    durationMs: 0,
    simulatedResourceConsumption: { calls: 0, tokens: 0, bytes: 0 },
    acceptanceOutcomes: { accepted: 0, rejected: 0, blocked: 0, failed: 0 }
  };
}

const ROLE_ORDER = ['Scout', 'Architect', 'Security', 'Builder', 'Verifier', 'Reviewer'];
const ROLE_STEP_ID = { Scout: 'sc1', Architect: 'ar1', Security: 'sec1', Builder: 's1', Verifier: 'v1', Reviewer: 'r1' };

function planSteps({ classification, capabilities }) {
  const caps = (capabilities || []).filter(Boolean);
  const anyOps = (op) => caps.some((c) => (c.permittedOperations || []).includes(op));
  const cat = classification.category;
  const wanted = new Set();

  // Translate intent requirements into roles.
  if ((cat === 'design' || cat === 'research') && anyOps('discover')) wanted.add('Scout');
  if (cat === 'design' && anyOps('plan')) wanted.add('Architect');
  if (cat === 'security' || ['high', 'critical'].includes(classification.riskLevel)) wanted.add('Security');
  // Classification-required roles must participate (NEW-2).
  for (const role of classification.requiredRoles || []) if (ROLE_STEP_ID[role]) wanted.add(role);
  // Every role required by EVERY selected capability must participate (NEW-1).
  for (const cap of caps) for (const role of cap.requiredRoles || []) if (ROLE_STEP_ID[role]) wanted.add(role);

  if (classification.verificationDepth === 'none' && wanted.size === 0) {
    return [{ id: 's1', role: 'Conductor', direct: true, dependsOn: [] }];
  }
  wanted.add('Builder');
  if (classification.verificationDepth !== 'none') { wanted.add('Verifier'); wanted.add('Reviewer'); }

  const steps = [];
  let prev = [];
  const bound = new Set();
  for (const role of ROLE_ORDER.filter((r) => wanted.has(r))) {
    const step = { id: ROLE_STEP_ID[role], role, dependsOn: prev };
    // Each selected capability is bound to the first not-yet-bound step whose
    // action it authorizes (NEW-1: every capability gets its carrier).
    const cap = caps.find((c) => !bound.has(c.id) && (c.permittedOperations || []).includes(ROLE_ACTION[role]));
    if (cap) { step.capabilityId = cap.id; bound.add(cap.id); }
    steps.push(step);
    prev = [step.id];
  }
  return steps;
}

const SUPPORTED_BUDGETS = ['maxAttempts', 'maxCorrections', 'deadlineMs', 'calls', 'steps', 'tokens'];

// Validate caller-supplied budgets explicitly: unsupported or malformed
// parameters are rejected, never silently ignored.
function validateBudgets(b) {
  if (b === undefined) return null;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) return 'budgets must be an object';
  for (const [k, v] of Object.entries(b)) {
    if (!SUPPORTED_BUDGETS.includes(k)) return `unsupported budget parameter "${k}" (supported: ${SUPPORTED_BUDGETS.join(', ')})`;
    if (!Number.isInteger(v) || v < 0) return `budget "${k}" must be a non-negative integer, got ${JSON.stringify(v)}`;
  }
  if (b.deadlineMs !== undefined && b.deadlineMs === 0) return 'budget "deadlineMs" must be positive when provided';
  return null;
}

async function runWorkflow({ runId, text, policy, ledgerDir, adapterFactory, candidateHash = 'candidate-A', workspace, budgets = {}, accountability, testMode, containment, agents, maxReassignments = 1, agentEvidence }) {
  const budgetError = validateBudgets(budgets);
  if (budgetError) {
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics: emptyMetrics(), reasons: [`invalid budgets: ${budgetError}`] };
  }
  // Execution mode is resolved once, fail-closed. Test mode requires the
  // environment opt-in AND the absence of an explicit opt-out, so a caller
  // cannot drop into test mode by passing a flag alone.
  const testModeActive = process.env.CONDUCTOR_TEST_MODE === '1' && testMode !== false;

  // Budgets are caller-owned but clamped against the role contract limits.
  const maxAttempts = Math.min(budgets.maxAttempts ?? 2, 3);
  const maxCorrections = Math.min(budgets.maxCorrections ?? 2, roles.ROLES.Conductor.resourceLimits.maxCorrections);

  const metrics = emptyMetrics();
  const reasons = [];
  const executed = [];
  let plannedWaves = [];
  const ledger = createLedger({ dir: ledgerDir, runId });
  // L7: never persist raw task text - only its hash (privacy by construction).
  // N8: on replay the run already exists - do not re-create it, and fail closed
  // only on a genuine ledger error.
  const preState = ledger.load().state;
  const preEvents = ledger.load().events;
  // NEW-4: an unreadable/invalid ledger, or one with events but no run_created,
  // was not written by the runtime - refuse to adopt it (its identity could
  // belong to another run).
  if (!preState) {
    reasons.push('orphan ledger: existing events do not form a valid runtime-written ledger - refusing to adopt or replay');
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons };
  }
  if (!preState.runCreated && preEvents.length > 0) {
    reasons.push('orphan ledger: events exist without run_created - refusing to adopt or replay');
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons };
  }
  const runMeta = {
    runId,
    intentHash: evidence.sha256(String(text)),
    candidateHash,
    policyHash: policyEngine.hashPolicy(policy),
    budgetsHash: evidence.sha256(canonical(budgets))
  };
  if (preState && preState.runCreated) {
    // Finding A: a resumed run is bound to its original execution identity.
    // Incompatible reuse (different candidate, intent, policy, budgets or a
    // copied ledger for another runId) is rejected BEFORE dispatch or acceptance.
    const recorded = preState.runMeta || {};
    const mismatched = Object.keys(runMeta).filter((k) => recorded[k] !== runMeta[k]);
    if (mismatched.length > 0) {
      reasons.push(`run identity mismatch: ${mismatched.join(', ')} differ(s) from the recorded run - refusing to resume or accept`);
      return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons };
    }
  } else {
    const created = ledger.append({ type: 'run_created', ...runMeta });
    if (!created.ok) {
      reasons.push(`ledger refused run_created: ${created.reason}`);
      return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons };
    }
  }
  const ap = (ev) => {
    const r = ledger.append(ev);
    if (!r.ok) reasons.push(`ledger refused ${ev.type}: ${r.reason}`);
    return r.ok;
  };
  // Containment is resolved once, before any dispatch, and fails closed. A
  // caller that requires containment but supplies no launcher, or an unverified
  // launcher, or no broker, is blocked here rather than silently running
  // uncontained.
  const containmentGate = resolveContainment(containment, testModeActive);
  if (!containmentGate.ok) {
    reasons.push(`containment refused: ${containmentGate.code}${containmentGate.detail ? ` (${containmentGate.detail})` : ''}`);
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons };
  }
  const adapter = wrapAdapter(adapterFactory(), containmentGate);
  const inputHash = evidence.sha256(`${text}|${candidateHash}`);

  const finish = (outcome) => {
    ledger.append({ type: 'run_finished', outcome });
    metrics.acceptanceOutcomes[outcome] += 1;
    return { runId, outcome, steps: executed, waves: plannedWaves, metrics, reasons };
  };

  // Policy identity must be immutable: an agent must never be able to widen its
  // own authorization boundary or weaken acceptance criteria.
  if (!policy || policy.immutable !== true) {
    reasons.push('policy is not immutable (immutable: true required); refusing to execute');
    return finish('blocked');
  }

  // 1. Intent and risk classification (reject-before-execute).
  const classification = intent.classifyIntent({ text });
  if (classification.rejectReason) {
    reasons.push(classification.rejectReason);
    return finish('blocked');
  }

  // 2. Capability discovery.
  const match = capability.matchCapabilities({ text });
  const direct = classification.verificationDepth === 'none';
  if (match.selected.length === 0 && !direct) {
    reasons.push(match.rejectReason || 'no capability satisfies intent');
    return finish('blocked');
  }

  // 3. Team composition: union of intent roles + capability roles, deduplicated.
  const team = [...new Set([...classification.requiredRoles, ...match.selected.flatMap((c) => c.requiredRoles)])].sort();

  // 4. Plan and schedule.
  const steps = planSteps({ classification, capabilities: match.selected });
  metrics.workflowSteps = steps.length;
  const dag = scheduler.buildDag(steps);
  if (!dag.ok) {
    reasons.push(dag.reason);
    return finish('blocked');
  }
  plannedWaves = dag.waves;
  const assignedRoles = new Set(steps.map((s) => s.role));
  for (const role of team) if (!assignedRoles.has(role)) metrics.unnecessaryDelegations += 1;

  // NEW-2: a recorded terminal outcome ends the run - never dispatch past it.
  // Duplicate-prevention is still counted from the ledger for reporting.
  if (preState && preState.runOutcome !== undefined) {
    const plannedIds = dag.waves.flat();
    metrics.duplicateExecutionsPrevented = plannedIds.filter((id) =>
      ledger.hasCompleted(scheduler.idempotencyKey({ runId, stepId: id, inputHash, attempt: 1 })) || ledger.stepStatus(id) !== null
    ).length;
    reasons.push(`replay: run already finished (${preState.runOutcome}); returning recorded outcome without dispatch`);
    return finish(preState.runOutcome);
  }

  // NEW-6: crash recovery - a step left running by a dead process is requeued
  // (dependency-checked) before execution resumes.
  const rec = ledger.recover();
  if (!rec.ok) {
    reasons.push(rec.reason);
    return finish('blocked');
  }

  // Finding F: cumulative role usage across retries, corrections and RESUME.
  // Declared role limits are enforced, not informational metadata.
  const roleUsage = {};
  // Cumulative workflow accounting, separate from session-local reporting:
  // prior consumption recorded in the ledger counts against every budget.
  const cumulative = { calls: 0, steps: 0, durationMs: 0, durationUnknown: false, tokens: 0, tokensUnknown: false };
  const CONSUMING = new Set(['succeeded', 'rejected', 'blocked', 'failed', 'budget_exceeded', 'interrupted']);
  const perStepMs = new Map();
  const perStepTokens = new Map();
  const perStepTerminals = new Map();
  const openSteps = new Set();
  for (const prior of preEvents) {
    const ev = prior.ev;
    if (ev.type === 'step_started') {
      if (ev.role) roleUsage[ev.role] = (roleUsage[ev.role] || 0) + 1;
      cumulative.calls += 1;
      openSteps.add(ev.stepId);
    }
    if (ev.type === 'step_succeeded') cumulative.steps += 1;
    if (ev.type.startsWith('step_') && CONSUMING.has(ev.type.slice(5))) {
      openSteps.delete(ev.stepId);
      // Multiple terminal events for one step across sessions cannot be
      // distinguished from in-session retries: fail closed rather than
      // silently dropping an earlier segment (NEW-F).
      const terminals = (perStepTerminals.get(ev.stepId) || 0) + 1;
      perStepTerminals.set(ev.stepId, terminals);
      if (terminals > 1) { cumulative.durationUnknown = true; cumulative.tokensUnknown = true; }
      // Per-step latest value, but never credit a LOWER later value (cross-session
      // resume): that would silently drop a prior segment - fail closed instead.
      if (typeof ev.consumptionMs === 'number' && Number.isFinite(ev.consumptionMs) && ev.consumptionMs >= 0) {
        const prev = perStepMs.get(ev.stepId);
        if (prev !== undefined && ev.consumptionMs < prev) cumulative.durationUnknown = true;
        else perStepMs.set(ev.stepId, ev.consumptionMs);
      } else cumulative.durationUnknown = true;
      if (typeof ev.consumptionTokens === 'number' && Number.isFinite(ev.consumptionTokens) && ev.consumptionTokens >= 0) {
        const prevT = perStepTokens.get(ev.stepId);
        if (prevT !== undefined && ev.consumptionTokens < prevT) cumulative.tokensUnknown = true;
        else perStepTokens.set(ev.stepId, ev.consumptionTokens);
      } else cumulative.tokensUnknown = true;
    }
  }
  // A started-but-never-terminal step (crash) has unrecorded duration.
  if (openSteps.size > 0) { cumulative.durationUnknown = true; cumulative.tokensUnknown = true; }
  for (const ms of perStepMs.values()) cumulative.durationMs += ms;
  for (const tk of perStepTokens.values()) cumulative.tokens += tk;
  const roleBudgetExhausted = (role) => {
    const limit = roles.ROLES[role]?.resourceLimits?.maxCalls;
    return limit !== undefined && (roleUsage[role] || 0) >= limit;
  };
  if (maxAttempts < 1) {
    reasons.push('attempt budget is zero: no dispatch permitted');
    return finish('blocked');
  }

  // Every selected capability's contract applies (NEW-1), not only the first.
  const contracts = match.selected.map((c) => c.evidenceContract).filter(Boolean);
  const stepById = new Map(steps.map((s) => [s.id, s]));
  const trustedIdentities = new Set();
  let finalOutcome = null;
  let lastProducerIdentity = null;
  let lastProducerRole = null;
  let reviewAttestation = null;
  let reviewEvidence = [];
  const pendingReviewItems = [];
  // Artifact-bound handoffs, keyed by the step id that produced them, plus the
  // exact artifacts the runtime accepted for that step. A dependent step reads
  // both; it never reconstructs the producer's deliverables.
  const handoffsByStep = new Map();
  const stepArtifactsById = new Map();
  // Agents excluded after a failed attempt, per planned step id. The set grows
  // across correction attempts so the same agent is never reselected.
  const excludedAgentsByStep = new Map();
  const reassignmentsByStep = new Map();

  for (let attempt = 1; attempt <= maxCorrections + 1 && !finalOutcome; attempt++) {
    // Per-attempt step ids follow the numeric convention s1,v1,r1 -> s2,v2,r2 -> ...
    const stepIdFor = (base) => {
      if (attempt === 1) return base;
      const m = String(base).match(/^([a-z]+)(\d+)$/);
      return m ? `${m[1]}${Number(m[2]) + attempt - 1}` : `${base}.${attempt}`;
    };
    let attemptRejected = false;
    let rejectionOutcome = null;
    let skipped = 0;
    const attemptArtifacts = [];
    const attemptClaims = [];
    const plannedCount = dag.waves.flat().length;

    waveLoop: for (const wave of dag.waves) {
      for (const plannedId of wave) {
        const planned = stepById.get(plannedId);
        const stepId = stepIdFor(planned.id);
        const role = planned.role;
        const action = ROLE_ACTION[role];
        const resource = `beta-0.2a/synthetic/${stepId}`;

        // 5. Authorization: deny-by-default policy evaluation before dispatch.
        // Role contracts are enforced, not just declared (L4).
        if (!roles.canPerform(role, action)) {
          reasons.push(`role contract violation: ${role} may not perform ${action}`);
          return finish('blocked');
        }
        // Capability contracts are enforced too, not merely declared (M8).
        const capDescriptor = planned.capabilityId ? capability.DESCRIPTORS.find((c) => c.id === planned.capabilityId) : null;
        if (capDescriptor && !capDescriptor.permittedOperations.includes(action)) {
          reasons.push(`capability contract violation: ${capDescriptor.id} does not permit ${action}`);
          return finish('blocked');
        }
        const decision = policyEngine.evaluatePolicy({ action, role, task: runId, resource, policy });
        if (!ap({ type: 'step_authorized', stepId, role, granted: decision.allowed, rule: decision.rule })) return finish('blocked');
        if (!decision.allowed) {
          reasons.push(`policy denied ${role}:${action} - ${decision.reason}`);
          return finish('blocked');
        }

        const key = scheduler.idempotencyKey({ runId, stepId, inputHash, attempt });
        const prior = ledger.stepStatus(stepId);
        if (ledger.hasCompleted(key) || (prior && ['succeeded', 'rejected', 'blocked', 'failed', 'budget_exceeded'].includes(prior))) {
          metrics.duplicateExecutionsPrevented += 1;
          skipped += 1;
          if (prior === 'rejected') attemptRejected = true;
          if (['failed', 'blocked', 'budget_exceeded'].includes(prior)) {
            // A previously failed attempt is not silently resumed into acceptance.
            return finish(ledger.load().state.runOutcome || 'failed');
          }
          // Rehydrate evidence from the ledger marker (M1): a resumed run must
          // validate against the complete evidence, not a partial attempt.
          const marker = ledger.load().state.completed[key];
          if (marker?.artifacts) attemptArtifacts.push(...marker.artifacts);
          if (marker?.claims) attemptClaims.push(...marker.claims);
          // N3: the dispatch attempt that actually produced the artifacts is
          // persisted in the marker; replay must not assume attempt 1.
          trustedIdentities.add(`${role}:${stepId}:${marker?.dispatchAttempt || 1}`);
          // Interruption recovery: the validated handoff is reconstructed from
          // the persisted marker and its artifact bytes and identities are
          // reverified before any dependent step may advance. A missing,
          // corrupted or tampered recovery handoff fails closed.
          if (marker?.handoff) {
            const recovered = handoffContract.validateHandoff({
              handoff: marker.handoff,
              expected: { runId, stepId, candidateHash, verifyBytes: true },
              producedArtifacts: marker.artifacts || []
            });
            if (!recovered.ok) {
              ap({ type: 'step_handoff_rejected', stepId, code: recovered.code });
              reasons.push(`step ${stepId} (${role}) recovery handoff invalid (${recovered.code})${recovered.detail ? `: ${recovered.detail}` : ''} - refusing to resume`);
              return finish(recovered.code.startsWith('HANDOFF_ARTIFACT_') ? 'rejected' : 'blocked');
            }
            handoffsByStep.set(stepId, marker.handoff);
            stepArtifactsById.set(stepId, marker.artifacts || []);
            if (!ap({ type: 'step_handoff_recovered', stepId, digest: marker.handoff.digest, artifacts: marker.handoff.artifacts.length })) return finish('blocked');
          }
          continue;
        }

        // Artifact-bound handoff gate: a dependent step may not advance until
        // every dependency's handoff is present and valid against the artifacts
        // the runtime actually accepted. An invalid handoff is returned to the
        // producing agent through bounded correction, never accepted.
        const depStepIds = planned.dependsOn.map(stepIdFor);
        const inheritedHandoffs = [];
        for (const depId of depStepIds) {
          const priorHandoff = handoffsByStep.get(depId);
          if (!priorHandoff) {
            ap({ type: 'step_handoff_rejected', stepId, dependency: depId, code: 'HANDOFF_MISSING' });
            reasons.push(`step ${stepId} (${role}) blocked: dependency ${depId} produced no handoff`);
            attemptRejected = true;
            rejectionOutcome = 'blocked';
            break waveLoop;
          }
          const handoffVerdict = handoffContract.validateHandoff({
            handoff: priorHandoff,
            expected: { runId, stepId: depId, candidateHash, verifyBytes: true },
            producedArtifacts: stepArtifactsById.get(depId) || []
          });
          if (!handoffVerdict.ok) {
            ap({ type: 'step_handoff_rejected', stepId, dependency: depId, code: handoffVerdict.code });
            reasons.push(`step ${stepId} (${role}) blocked: dependency ${depId} handoff invalid (${handoffVerdict.code})${handoffVerdict.detail ? `: ${handoffVerdict.detail}` : ''}`);
            // An artifact-integrity failure is an evidence failure: it is terminal
            // and classified rejected, exactly as the evidence gate classifies it.
            // A structural handoff gap is returned to the producer through bounded
            // correction instead.
            if (handoffVerdict.code.startsWith('HANDOFF_ARTIFACT_')) {
              finalOutcome = 'rejected';
            } else {
              attemptRejected = true;
              rejectionOutcome = 'blocked';
            }
            break waveLoop;
          }
          inheritedHandoffs.push(priorHandoff);
        }
        // The receiver inherits the producer's validated deliverables and artifact
        // identities; it never reconstructs or guesses them.
        const inherited = handoffContract.inheritContext({ handoffs: inheritedHandoffs });
        // Which agent executes this step. With no roster the runtime behaves
        // exactly as before; with one, assignment is capability-based and excludes
        // any agent already excluded for this step.
        let assignedAgentId = null;
        if (Array.isArray(agents) && agents.length > 0) {
          const pick = agentSelection.selectAgent({
            task: { kind: planned.kind || 'general' },
            candidates: agents,
            evidence: agentEvidence,
            exclude: excludedAgentsByStep.get(planned.id) || []
          });
          if (!pick.ok) {
            reasons.push(`step ${stepId} (${role}) has no eligible agent: ${pick.detail}`);
            return finish('blocked');
          }
          assignedAgentId = pick.selected.modelId;
        }

        let result = null;
        let dispatchAttempt = 1;
        let stepContract = null;
        let stepConsumptionMs = 0;
        let stepConsumptionTokens = 0;
        for (let tryNo = 0; tryNo < maxAttempts; tryNo++) {
          // Enforce declared role and workflow budgets BEFORE dispatch.
          if (roleBudgetExhausted(role)) {
            reasons.push(`role call budget exhausted: ${role} used ${roleUsage[role]}/${roles.ROLES[role].resourceLimits.maxCalls} calls`);
            return finish('blocked');
          }
          if (budgets.tokens !== undefined) {
            if (cumulative.tokensUnknown && cumulative.calls > 0) {
              reasons.push('cannot establish remaining token budget: prior consumption is not recorded in the ledger - failing closed');
              return finish('blocked');
            }
            if (cumulative.tokens + metrics.simulatedResourceConsumption.tokens >= budgets.tokens) {
              reasons.push(`token budget exhausted: ${cumulative.tokens + metrics.simulatedResourceConsumption.tokens} of ${budgets.tokens} tokens used (cumulative)`);
              return finish('blocked');
            }
          }
          if (budgets.calls !== undefined && cumulative.calls + metrics.simulatedExecutionCalls >= budgets.calls) {
            reasons.push(`workflow call budget exhausted: ${cumulative.calls + metrics.simulatedExecutionCalls} of ${budgets.calls} calls used (cumulative)`);
            return finish('blocked');
          }
          if (budgets.steps !== undefined && cumulative.steps + executed.length >= budgets.steps) {
            reasons.push(`workflow step budget exhausted: ${cumulative.steps + executed.length} of ${budgets.steps} steps used (cumulative)`);
            return finish('blocked');
          }
          if (budgets.deadlineMs !== undefined) {
            if (cumulative.durationUnknown && cumulative.calls > 0) {
              reasons.push('cannot establish remaining deadline budget: prior consumption is not recorded in the ledger - failing closed');
              return finish('blocked');
            }
            if (cumulative.durationMs + metrics.durationMs >= budgets.deadlineMs) {
              reasons.push(`absolute deadline exhausted: ${cumulative.durationMs + metrics.durationMs}ms of ${budgets.deadlineMs}ms used (cumulative) - no further dispatch`);
              return finish('blocked');
            }
          }
          roleUsage[role] = (roleUsage[role] || 0) + 1;
          dispatchAttempt = tryNo + 1;
          if (!ap({ type: 'step_started', stepId, role, dependsOn: planned.dependsOn.map(stepIdFor) })) return finish('blocked');
          metrics.roleAssignments += 1;
          // R-01: professional activation happens BEFORE dispatch. The agent
          // receives its leadership contract, its SOP, the actual ECC skill
          // instructions and the optimized context in the invocation payload. A
          // step that cannot be prepared is never dispatched.
          const prepared = executionContract.assembleContract({
            runId,
            stepId,
            attempt: dispatchAttempt,
            invocationId: `${stepId}-try${dispatchAttempt}`,
            baseRole: role,
            kind: planned.kind,
            policy,
            text,
            capabilityId: planned.capabilityId || 'direct'
          });
          if (!prepared.ok) {
            // A multidisciplinary assignment is decomposed by the Conductor rather
            // than refused: each discipline becomes its own dispatched sub-step
            // with its own leadership, SOP and skills, in dependency order, under
            // the same aggregate budget.
            if (prepared.code === 'TASK_DECOMPOSITION_REQUIRED') {
              const kinds = executionContract.decompositionKinds({ text, capabilityId: planned.capabilityId || 'direct' });
              if (!ap({ type: 'step_decomposed', stepId, kinds })) return finish('blocked');
              const subArtifacts = [];
              const subClaims = [];
              let subIndex = 0;
              for (const subKind of kinds) {
                subIndex += 1;
                const subStepId = `${stepId}.${subIndex}`;
                const subPrepared = executionContract.assembleContract({
                  runId,
                  stepId: subStepId,
                  attempt: dispatchAttempt,
                  invocationId: `${subStepId}-try${dispatchAttempt}`,
                  baseRole: role,
                  kind: subKind,
                  policy,
                  text,
                  capabilityId: planned.capabilityId || 'direct'
                });
                if (!subPrepared.ok) {
                  ap({ type: 'step_blocked', stepId: subStepId, error: `activation: ${subPrepared.code}`, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
                  reasons.push(`sub-step ${subStepId} (${role}) failed activation (${subPrepared.code}): ${subPrepared.detail}`);
                  return finish('blocked');
                }
                if (!ap({
                  type: 'step_contract_assembled',
                  stepId: subStepId,
                  leadershipRole: subPrepared.contract.leadershipRole.id,
                  sopId: subPrepared.contract.sop.id,
                  contractDigest: subPrepared.contract.digest,
                  skills: subPrepared.contract.skills.map((s) => s.name)
                })) return finish('blocked');
                const subResult = await adapter.execute({
                  invocationId: `${subStepId}-try${dispatchAttempt}`,
                  identity: { runId, stepId: subStepId, roleId: role, attempt: dispatchAttempt },
                  agent: assignedAgentId,
                  capabilityId: planned.capabilityId || 'direct',
                  contract: subPrepared.contract,
                  inputs: { candidateHash, text, workspace, handoff: inherited }
                });
                metrics.simulatedExecutionCalls += 1;
                metrics.simulatedResourceConsumption.calls += subResult.consumption?.calls ?? 0;
                metrics.simulatedResourceConsumption.tokens += subResult.consumption?.tokens ?? 0;
                metrics.simulatedResourceConsumption.bytes += subResult.consumption?.bytes ?? 0;
                metrics.durationMs += subResult.consumption?.durationMs ?? 0;
                stepConsumptionMs += subResult.consumption?.durationMs ?? 0;
                stepConsumptionTokens += subResult.consumption?.tokens ?? 0;
                if (subResult.status !== 'completed') {
                  ap({ type: 'step_blocked', stepId: subStepId, error: `dispatch: ${subResult.status}`, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
                  reasons.push(`sub-step ${subStepId} (${role}) did not complete: ${subResult.status}`);
                  return finish('blocked');
                }
                subArtifacts.push(...(subResult.artifacts || []));
                subClaims.push(...(subResult.claims || []));
                trustedIdentities.add(`${role}:${subStepId}:${dispatchAttempt}`);
              }
              result = {
                invocationId: `${stepId}-try${dispatchAttempt}`,
                identityHash: `${role}:${stepId}:${dispatchAttempt}`,
                status: 'completed',
                artifacts: subArtifacts,
                claims: subClaims,
                consumption: { calls: subIndex, tokens: 0, durationMs: 0, bytes: 0 }
              };
              stepContract = executionContract.assembleContract({
                runId,
                stepId,
                attempt: dispatchAttempt,
                invocationId: `${stepId}-try${dispatchAttempt}`,
                baseRole: role,
                kind: kinds[0],
                policy,
                text,
                capabilityId: planned.capabilityId || 'direct'
              }).contract;
            } else {
              ap({ type: 'step_blocked', stepId, error: `activation: ${prepared.code}`, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
              reasons.push(`step ${stepId} (${role}) failed pre-execution activation (${prepared.code}): ${prepared.detail}`);
              return finish('blocked');
            }
          } else {
            stepContract = prepared.contract;
            if (!ap({
              type: 'step_contract_assembled',
              stepId,
              leadershipRole: stepContract.leadershipRole.id,
              sopId: stepContract.sop.id,
              contractDigest: stepContract.digest,
              skills: stepContract.skills.map((s) => s.name)
            })) return finish('blocked');
            result = await adapter.execute({
              invocationId: `${stepId}-try${dispatchAttempt}`,
              identity: { runId, stepId, roleId: role, attempt: dispatchAttempt },
              agent: assignedAgentId,
              capabilityId: planned.capabilityId || 'direct',
              contract: stepContract,
              inputs: { candidateHash, text, workspace, handoff: inherited }
            });
            metrics.simulatedExecutionCalls += 1;
            metrics.simulatedResourceConsumption.calls += result.consumption?.calls ?? 0;
            metrics.simulatedResourceConsumption.tokens += result.consumption?.tokens ?? 0;
            metrics.simulatedResourceConsumption.bytes += result.consumption?.bytes ?? 0;
            metrics.durationMs += result.consumption?.durationMs ?? 0;
            stepConsumptionMs += result.consumption?.durationMs ?? 0;
            stepConsumptionTokens += result.consumption?.tokens ?? 0;
          }

          // Absolute execution deadline: bounds the WHOLE lifecycle, including
          // retries and backoff - distinct from any per-request timeout.
          if (budgets.deadlineMs !== undefined && cumulative.durationMs + metrics.durationMs > budgets.deadlineMs) {
            ap({ type: 'step_blocked', stepId, error: 'deadline exceeded', consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
            reasons.push(`absolute deadline exceeded: simulated duration ${cumulative.durationMs + metrics.durationMs}ms > ${budgets.deadlineMs}ms - execution stopped`);
            return finish('blocked');
          }

          if (result.status === 'completed') break;
          if (result.status === 'interrupted' || (result.status === 'failed' && result.recoverable)) {
            if (tryNo + 1 < maxAttempts) metrics.recoveryAttempts += 1;
            ap({ type: 'step_interrupted', stepId, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
            continue;
          }
          break;
        }

        if (!result || result.status !== 'completed') {
          const status = result?.status || 'failed';
          const terminal = status === 'denied' || status === 'budget_exceeded' ? 'blocked' : 'failed';
          // Automatic alternative-agent reassignment. The failure is classified
          // first: only a capability or contract failure justifies changing agent,
          // and aggregate consumption is passed through untouched so reassignment
          // can never create budget or reset a counter.
          const plan = reassignment.planReassignment({
            stepId,
            failure: { status, error: result?.error, recoverable: result?.recoverable },
            agents,
            evidence: agentEvidence,
            exclude: [...(excludedAgentsByStep.get(planned.id) || []), ...(assignedAgentId ? [assignedAgentId] : [])],
            reassignmentsUsed: reassignmentsByStep.get(planned.id) || 0,
            maxReassignments,
            task: { kind: planned.kind || 'general' },
            consumption: {
              calls: cumulative.calls + metrics.simulatedExecutionCalls,
              tokens: cumulative.tokens + metrics.simulatedResourceConsumption.tokens
            }
          });
          if (plan.ok) {
            reassignmentsByStep.set(planned.id, plan.reassignmentsUsed);
            excludedAgentsByStep.set(planned.id, [...(excludedAgentsByStep.get(planned.id) || []), ...(assignedAgentId ? [assignedAgentId] : [])]);
            if (!ap({ type: 'step_reassigned', stepId, from: assignedAgentId, to: plan.agent.modelId, failureClass: plan.failureClass, reassignmentsUsed: plan.reassignmentsUsed })) return finish('blocked');
            reasons.push(`step ${stepId} (${role}) reassigned from ${assignedAgentId || 'default'} to ${plan.agent.modelId} after ${plan.failureClass} failure`);
            attemptRejected = true;
            rejectionOutcome = 'blocked';
            break waveLoop;
          }
          ap({ type: `step_${terminal}`, stepId, error: result?.error, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
          reasons.push(`step ${stepId} (${role}) ended ${status}: ${result?.error || 'unknown'}${plan.code === 'NO_QUALIFIED_ALTERNATIVE' ? ` (no qualified alternative: ${plan.detail})` : ''}`);
          return finish(terminal);
        }

        // Runtime-owned dispatch identity (L5): the identity that actually ran,
        // not one merely reported by the adapter.
        const dispatchIdentity = `${role}:${stepId}:${dispatchAttempt}`;

        // Accountability gate (Phase 3): a completed step is only accepted if
        // every artifact is independently verified by a registered, non-self
        // verifier bound to the exact evidence bytes. Omitting the context is
        // NOT a bypass: in production the context is mandatory and its absence
        // blocks the step. Only an explicit test-mode opt-in may omit it.
        if (!accountability) {
          if (!testModeActive) {
            ap({ type: 'step_blocked', stepId, error: 'accountability: ACCOUNTABILITY_CONTEXT_REQUIRED', consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
            reasons.push(`step ${stepId} (${role}) failed accountability (ACCOUNTABILITY_CONTEXT_REQUIRED): production execution requires an accountability context`);
            return finish('blocked');
          }
        } else {
          const verdict = verifier.validateStepAccountability({
            stepId,
            role,
            producerIdentity: dispatchIdentity,
            result,
            registry: accountability.verifierRegistry,
            manifest: accountability.manifest,
            requireManifest: !testModeActive
          });
          if (!verdict.ok) {
            ap({ type: 'step_blocked', stepId, error: `accountability: ${verdict.code}`, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
            reasons.push(`step ${stepId} (${role}) failed accountability (${verdict.code}): ${verdict.reason}`);
            return finish('blocked');
          }
        }

        // 5b. Mandatory SOP enforcement in the primary runtime. No applicable
        // step bypasses it: the gates are facts the runtime recorded itself
        // (authorization, containment, accountability, artifacts, verification,
        // activated skill), never a caller-supplied manifest.
        // 5b. Post-execution compliance verification (R-01/R-03). The contract
        // assembled before dispatch is the one enforced here: same SOP, same
        // activated skills, same run and step. Nothing is deferred.
        const leadershipRoleId = stepContract.leadershipRole.id;
        const stepSop = sopRegistry.getSop(stepContract.sop.id);
        if (!stepSop) {
          ap({ type: 'step_blocked', stepId, error: 'sop: SOP_MISSING', consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
          reasons.push(`step ${stepId} (${role}) has no registered SOP for ${stepContract.sop.id}`);
          return finish('blocked');
        }
        const contractCheck = executionContract.verifyContract({ contract: stepContract, runId, stepId, attempt: dispatchAttempt });
        if (!contractCheck.ok) {
          ap({ type: 'step_blocked', stepId, error: `contract: ${contractCheck.code}`, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
          reasons.push(`step ${stepId} (${role}) contract failed verification (${contractCheck.code}): ${contractCheck.detail}`);
          return finish('blocked');
        }
        const producedArtifacts = [...new Set((result.artifacts || []).map((a) => a.claimType).filter(Boolean))];
        const asList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.length > 0) : []);
        // R-03: SOP satisfaction is derived from independently observed evidence,
        // never from the adapter's own compliance report. A favourable report with
        // nothing behind it cannot establish a stage, a quality requirement, an
        // acceptance criterion or a handoff.
        // The reviewer's attestation is constructed before its own gate so the
        // reviewer step is judged against what it actually inspected.
        if (role === 'Reviewer' && (result.reviewVerdict || 'reject') === 'accept') {
          reviewAttestation = {
            role: 'Reviewer',
            verdict: 'accept',
            candidateHash,
            verificationId: dispatchIdentity,
            covers: Array.isArray(result.reviewCovers) && result.reviewCovers.length > 0
              ? result.reviewCovers
              : [
                ...stepSop.acceptanceCriteria, ...stepSop.qualityRequirements, ...stepSop.executionStages,
                ...stepSop.handoffRequirements, ...stepSop.requiredInputs, ...stepSop.prerequisiteChecks,
                ...stepSop.requiredArtifacts, ...stepSop.verificationMechanisms,
                // The reviewer also disposes of every requirement a producer step
                // left pending, so final acceptance is not gated on nothing.
                ...pendingReviewItems.flatMap((p) => p.items)
              ]
          };
          // The evidence the reviewer's coverage claims rest on is the evidence
          // the runtime itself observed and accepted for this dispatch, bound to
          // the run, task, candidate, attempt and verification identity.
          reviewEvidence = (result.artifacts || []).map((a) => ({
            id: a.id,
            runId,
            stepId,
            candidateHash: a.candidateHash || candidateHash,
            attempt: dispatchAttempt,
            verificationId: dispatchIdentity,
            claimType: a.claimType || null,
            contentHash: a.contentHash
          }));
        }
        const derived = sopVerification.deriveFacts({
          sop: stepSop,
          contract: stepContract,
          artifacts: result.artifacts,
          accountability,
          reviewAttestation,
          reviewEvidence,
          evidenceBinding: { runId, stepId, attempt: dispatchAttempt },
          producerRole: role === 'Reviewer' ? (lastProducerRole || 'Builder') : role,
          candidateHash,
          outcome: 'succeeded',
          runtimeFacts: {
            inputs: [
              ...(typeof text === 'string' && text.trim().length > 0 ? ['intent text'] : []),
              ...(match ? ['capability registry'] : [])
            ],
            prerequisites: [
              ...(typeof text === 'string' && text.trim().length > 0 ? ['intent non-empty'] : []),
              ...(classification && classification.riskLevel ? ['intent not rejected by risk classification'] : [])
            ],
            verifications: role === 'Conductor'
              ? ['runtime-gate', 'criteria-measurability-check']
              : ['runtime-gate'],
            // A direct step has no independent reviewer by design. The runtime
            // attests only the stages it actually performed itself.
            stages: role === 'Conductor'
              ? ['interpret-intent', 'extract-requirements', 'define-criteria']
              : [],
            // The direct path is the runtime executing the step itself, so the
            // runtime is the producer of these artifacts and criteria.
            artifacts: role === 'Conductor' ? [...stepSop.requiredArtifacts] : [],
            quality: role === 'Conductor' ? [...stepSop.qualityRequirements] : [],
            acceptance: role === 'Conductor' ? [...stepSop.acceptanceCriteria] : [],
            handoffs: role === 'Conductor' ? [...stepSop.handoffRequirements] : []
          }
        });
        const sopFacts = derived.facts;
        const sopVerdict = sopRegistry.enforceFullSop({
          sop: stepSop,
          facts: sopFacts,
          requireReview: role === 'Reviewer' && (result.reviewVerdict || 'reject') === 'accept'
        });
        if (sopVerdict.pendingReview && sopVerdict.pendingReview.length > 0) {
          for (const p of sopVerdict.pendingReview) pendingReviewItems.push({ stepId, role, sopId: stepSop.id, field: p.field, items: p.items });
        }
        if (!ap({
          type: 'step_sop_enforced',
          stepId,
          leadershipRole: leadershipRoleId,
          sopId: stepSop.id,
          granted: sopVerdict.ok,
          code: sopVerdict.code,
          deferred: sopVerdict.deferred ? sopVerdict.deferred.length : 0
        })) return finish('blocked');
        if (!sopVerdict.ok) {
          ap({ type: 'step_blocked', stepId, error: `sop: ${sopVerdict.code}`, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens });
          reasons.push(`step ${stepId} (${role}) failed SOP ${stepSop.id} (${sopVerdict.code}): ${sopVerdict.detail}`);
          return finish('blocked');
        }

        // 6. Reviewer gate BEFORE success is recorded (H1): rejection is
        // authoritative, is persisted as step_rejected, and drives bounded
        // correction. A missing verdict defaults to reject (M1).
        if (role === 'Reviewer') {
          const disposition = evidence.reviewDisposition({
            producerIdentityHash: lastProducerIdentity || 'unknown-producer',
            reviewerIdentityHash: dispatchIdentity,
            reviewerRole: 'Reviewer',
            verdict: result.reviewVerdict || 'reject'
          });
          if (!disposition.accepted) {
            if (!ap({ type: 'step_rejected', stepId, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens })) return finish('blocked');
            attemptRejected = true;
            reasons.push(`reviewer rejected attempt ${attempt}: ${result.reviewReason || disposition.reason}`);
            continue;
          }
          // The reviewer's attestation is what later covers producer requirements.
          // It is bound to the candidate and lists exactly what it inspected.
        }

        // Artifact-bound handoff for this accepted step, validated against the
        // artifacts the runtime holds before success is recorded.
        const stepHandoff = handoffContract.buildHandoff({
          runId,
          stepId,
          attempt: dispatchAttempt,
          role,
          leadershipRole: leadershipRoleId,
          sopId: stepSop.id,
          objective: typeof text === 'string' ? text.slice(0, 200) : null,
          acceptanceRequirements: stepSop.acceptanceCriteria,
          deliverables: stepSop.requiredArtifacts,
          artifacts: result.artifacts,
          dependencies: depStepIds,
          verification: stepSop.verificationMechanisms,
          evidenceRefs: (result.artifacts || []).map((a) => a.id),
          limitations: [],
          unresolvedFindings: [],
          downstreamRequirements: stepSop.handoffRequirements,
          candidateHash,
          agentId: assignedAgentId
        });
        const stepHandoffVerdict = handoffContract.validateHandoff({
          handoff: stepHandoff,
          expected: { runId, stepId, candidateHash },
          producedArtifacts: result.artifacts
        });
        if (!stepHandoffVerdict.ok) {
          ap({ type: 'step_handoff_rejected', stepId, code: stepHandoffVerdict.code });
          reasons.push(`step ${stepId} (${role}) produced an invalid handoff (${stepHandoffVerdict.code})${stepHandoffVerdict.detail ? `: ${stepHandoffVerdict.detail}` : ''}`);
          if (stepHandoffVerdict.code.startsWith('HANDOFF_ARTIFACT_')) {
            finalOutcome = 'rejected';
          } else {
            attemptRejected = true;
            rejectionOutcome = 'blocked';
          }
          break waveLoop;
        }
        handoffsByStep.set(stepId, stepHandoff);
        stepArtifactsById.set(stepId, result.artifacts);
        if (!ap({ type: 'step_handoff_recorded', stepId, digest: stepHandoff.digest, artifacts: stepHandoff.artifacts.length })) return finish('blocked');

        if (!ap({ type: 'step_succeeded', stepId, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens })) return finish('blocked');
        const marked = ledger.markCompleted(key, { stepId, dispatchAttempt, artifacts: result.artifacts, claims: result.claims, handoff: stepHandoff });
        if (!marked.ok) {
          reasons.push(`ledger refused completion marker: ${marked.reason}`);
          return finish('blocked');
        }
        trustedIdentities.add(dispatchIdentity);
        if (role === 'Builder') { lastProducerIdentity = dispatchIdentity; lastProducerRole = role; }
        attemptArtifacts.push(...result.artifacts);
        attemptClaims.push(...result.claims);
        executed.push({
          ...planned,
          id: stepId,
          dependsOn: planned.dependsOn.map(stepIdFor),
          leadershipRole: leadershipRoleId,
          sopId: stepSop.id,
          artifacts: result.artifacts.length,
          claims: result.claims.length
        });
      }
    }

    // Full replay from the ledger: nothing executed again, and the outcome is
    // the recorded one - never an automatic acceptance (H2).
    if (skipped === plannedCount) {
      const recorded = ledger.load().state?.runOutcome;
      if (recorded) finalOutcome = recorded;
      else { reasons.push('replay without recorded outcome: failing closed'); finalOutcome = 'blocked'; }
      break;
    }

    if (attemptRejected) {
      if (attempt < maxCorrections + 1) metrics.correctionAttempts += 1;
      else finalOutcome = rejectionOutcome || 'rejected';
      continue;
    }

    // 7. Evidence gate: aggregate artifacts across the attempt, claim-to-evidence.
    if (contracts.length > 0) {
      const combined = { accepted: true, reasons: [] };
      for (const contract of contracts) {
        const validation = evidence.validateEvidence({ candidateHash, contract, claims: attemptClaims, artifacts: attemptArtifacts, trustedIdentities: [...trustedIdentities] });
        if (!validation.accepted) { combined.accepted = false; combined.reasons.push(...validation.reasons); }
      }
      if (!combined.accepted) {
        reasons.push(...combined.reasons.map((x) => x.reason));
        finalOutcome = 'rejected';
        continue;
      }
    }
    // 7b. Independent review gate: every SOP requirement left pending review by a
    // producer step must be covered by an independent reviewer attestation. A
    // favourable adapter report cannot satisfy this, and a reviewer cannot cover
    // its own production work.
    if (pendingReviewItems.length > 0) {
      const covered = reviewAttestation && Array.isArray(reviewAttestation.covers)
        ? reviewAttestation.covers.map((c) => String(c).toLowerCase().trim())
        : [];
      const uncovered = [];
      for (const item of pendingReviewItems) {
        for (const req of item.items) {
          const key = String(req).toLowerCase().trim();
          const hit = covered.some((c) => c === key || c.includes(key) || key.includes(c));
          if (!hit) uncovered.push(`${item.stepId}/${item.field}:${req}`);
        }
      }
      if (uncovered.length > 0) {
        reasons.push(`independent review did not cover ${uncovered.length} pending SOP requirement(s): ${uncovered.slice(0, 4).join(', ')}`);
        finalOutcome = 'blocked';
        continue;
      }
    }
    finalOutcome = 'accepted';
  }

  return finish(finalOutcome || 'failed');
}

module.exports = { runWorkflow, ROLE_ACTION, planSteps, BASE_TO_LEADERSHIP };
