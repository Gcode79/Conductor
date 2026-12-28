'use strict';

// Orchestration runtime: the coordinator. Owns intent classification, team
// composition, planning, scheduling, authorization, bounded correction,
// recovery, evidence gating and independent acceptance. All enforcement is
// application-level over the adapter boundary - the adapter is the only
// component that "executes" anything, and in Beta 0.2A it is the deterministic
// mock adapter.

const intent = require('./intent');
const capability = require('./capability');
const operatingContext = require('./context');
const domainRegistry = require('./domain');
const policyEngine = require('./policy');
const scheduler = require('./scheduler');
const evidence = require('./evidence');
const verifier = require('./verifier');
const roles = require('./roles');
const { assemblePrompt } = require('./prompt');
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
    maxConcurrentDispatches: 0,
    simulatedResourceConsumption: { calls: 0, tokens: 0, bytes: 0, cost: 0 },
    acceptanceOutcomes: { accepted: 0, rejected: 0, blocked: 0, failed: 0 }
  };
}

const ROLE_ORDER = ['Scout', 'Architect', 'Security', 'Builder', 'Verifier', 'Reviewer'];
const ROLE_STEP_ID = { Scout: 'sc1', Architect: 'ar1', Security: 'sec1', Builder: 's1', Verifier: 'v1', Reviewer: 'r1' };

// Task-set lanes: a set of independent scopes executed as parallel Builder
// lanes in one wave, collected at the barrier, then verified/reviewed as
// one integrated candidate. Speed comes from the set; quality gates are
// unchanged (verifier/reviewer depend on EVERY lane). Lane write scopes
// must be pairwise disjoint - overlapping scopes fail closed, because two
// parallel writers on one path cannot be integrated deterministically.
function normalizeScope(scope) {
  return String(scope || '').replace(/\\/g, '/').replace(/\/\*\*$/, '').replace(/\/$/, '');
}

function scopesOverlap(a, b) {
  const x = normalizeScope(a);
  const y = normalizeScope(b);
  return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
}

function validateLanes(lanes = []) {
  const issues = [];
  if (!Array.isArray(lanes)) return ['lanes must be an array of { id, scope }'];
  const seen = new Set();
  lanes.forEach((lane, i) => {
    if (!lane || typeof lane !== 'object') { issues.push(`lane ${i}: not an object`); return; }
    if (typeof lane.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(lane.id)) {
      issues.push(`lane ${i}: id must be kebab-case`);
    } else if (seen.has(lane.id)) {
      issues.push(`lane ${lane.id}: duplicate lane id`);
    }
    seen.add(lane.id);
    if (typeof lane.scope !== 'string' || !lane.scope.trim()) {
      issues.push(`lane ${lane.id || i}: scope is required (disjoint write scope)`);
    }
  });
  for (let i = 0; i < lanes.length; i++) {
    for (let j = i + 1; j < lanes.length; j++) {
      const a = lanes[i];
      const b = lanes[j];
      if (a && b && a.scope && b.scope && scopesOverlap(a.scope, b.scope)) {
        issues.push(`lanes ${a.id} and ${b.id}: scopes overlap (${a.scope} / ${b.scope}) - parallel lanes need disjoint write scopes`);
      }
    }
  }
  return issues;
}

function planSteps({ classification, capabilities, text = '', lanes = [] }) {
  const laneIssues = validateLanes(lanes);
  if (laneIssues.length) throw new Error(`invalid task-set lanes: ${laneIssues.join('; ')}`);
  const caps = (capabilities || []).filter(Boolean);
  const anyOps = (op) => caps.some((c) => (c.permittedOperations || []).includes(op));
  const cat = classification.category;
  const wanted = new Set();

  // Translate intent requirements into roles.
  if ((cat === 'design' || cat === 'research') && anyOps('discover')) wanted.add('Scout');
  if (cat === 'design' && anyOps('plan')) wanted.add('Architect');
  if (cat === 'security' || ['high', 'critical'].includes(classification.riskLevel)) wanted.add('Security');
  // Conditional security dimension (SOP-01 §4): risk signals in the task
  // text, or a high-risk capability, force the Security consultation step
  // even when classification scored the risk lower. Deterministic
  // word-boundary patterns; a false positive costs one parallel step, a
  // false negative would skip boundary review entirely - err to inclusion.
  const RISK_TEXT_PATTERN = /\b(auth|authentication|authorization|login|password|passwd|secret|secrets|credential|credentials|api[_-]?key|jwt|oauth|session|cookie|crypto|cipher|encrypt|decrypt|hash|hmac|sql|query|eval|exec|child[_-]?process|subprocess|spawn|socket|network|readfile|writefile|fs\.)\b/i;
  const riskTriggered = RISK_TEXT_PATTERN.test(String(text || '')) || caps.some((c) => (c.riskTags || []).some((tag) => tag === 'high' || tag === 'critical'));
  if (riskTriggered) wanted.add('Security');
  // Classification-required roles must participate (NEW-2).
  for (const role of classification.requiredRoles || []) if (ROLE_STEP_ID[role]) wanted.add(role);
  // Every role required by EVERY selected capability must participate (NEW-1).
  for (const cap of caps) for (const role of cap.requiredRoles || []) if (ROLE_STEP_ID[role]) wanted.add(role);

  if (classification.verificationDepth === 'none' && wanted.size === 0 && lanes.length === 0) {
    return [{ id: 's1', role: 'Conductor', direct: true, dependsOn: [] }];
  }
  wanted.add('Builder');
  if (classification.verificationDepth !== 'none') { wanted.add('Verifier'); wanted.add('Reviewer'); }

  const steps = [];
  const bound = new Set();
  // Dependency shape (specialist parallelism): discovery and security
  // review are independent and may run concurrently; the architect builds
  // on discovery; the builder builds on planning (and on discovery/security
  // when present); verification and review both build on the builder and
  // may run concurrently. Scheduler wave barriers preserve every true
  // dependency.
  const depsFor = (role) => {
    const has = (r) => wanted.has(r);
    const ids = (...rs) => rs.filter(has).map((r) => ROLE_STEP_ID[r]);
    switch (role) {
      case 'Scout': return [];
      case 'Security': return [];
      case 'Architect': return ids('Scout');
      case 'Builder': return ids('Architect', 'Scout', 'Security');
      case 'Verifier':
      case 'Reviewer':
        // Task-set barrier: verification/review judge the INTEGRATED
        // candidate, so they depend on every builder lane, not just s1.
        return lanes.length ? lanes.map((l) => `s1-${l.id}`) : ids('Builder');
      default: return [];
    }
  };
  for (const role of ROLE_ORDER.filter((r) => wanted.has(r))) {
    if (role === 'Builder' && lanes.length) {
      for (const lane of lanes) {
        const laneStep = { id: `s1-${lane.id}`, role, dependsOn: depsFor(role), laneId: lane.id, scope: lane.scope };
        const cap = caps.find((c) => !bound.has(c.id) && (c.permittedOperations || []).includes(ROLE_ACTION[role]));
        if (cap) { laneStep.capabilityId = cap.id; bound.add(cap.id); }
        steps.push(laneStep);
      }
      continue;
    }
    const step = { id: ROLE_STEP_ID[role], role, dependsOn: depsFor(role) };
    // Each selected capability is bound to the first not-yet-bound step whose
    // action it authorizes (NEW-1: every capability gets its carrier).
    const cap = caps.find((c) => !bound.has(c.id) && (c.permittedOperations || []).includes(ROLE_ACTION[role]));
    if (cap) { step.capabilityId = cap.id; bound.add(cap.id); }
    steps.push(step);
  }
  return steps;
}

const SUPPORTED_BUDGETS = ['maxAttempts', 'maxCorrections', 'deadlineMs', 'calls', 'steps', 'tokens', 'maxParallel', 'cost'];

// Validate caller-supplied budgets explicitly: unsupported or malformed
// parameters are rejected, never silently ignored.
function validateBudgets(b) {
  if (b === undefined) return null;
  if (b === null || typeof b !== 'object' || Array.isArray(b)) return 'budgets must be an object';
  for (const [k, v] of Object.entries(b)) {
    if (!SUPPORTED_BUDGETS.includes(k)) return `unsupported budget parameter "${k}" (supported: ${SUPPORTED_BUDGETS.join(', ')})`;
    // cost is the paid-tier spend dimension: fractional currency units are
    // legitimate, so it is validated as a finite non-negative number rather
    // than an integer count.
    if (k === 'cost') {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return `budget "cost" must be a finite non-negative number, got ${JSON.stringify(v)}`;
      continue;
    }
    if (!Number.isInteger(v) || v < 0) return `budget "${k}" must be a non-negative integer, got ${JSON.stringify(v)}`;
  }
  if (b.deadlineMs !== undefined && b.deadlineMs === 0) return 'budget "deadlineMs" must be positive when provided';
  if (b.maxParallel !== undefined && b.maxParallel === 0) return 'budget "maxParallel" must be positive when provided';
  return null;
}

const CONSUMPTION_FIELDS = ['calls', 'tokens', 'bytes', 'durationMs', 'cost'];

// The adapter is the untrusted boundary: anything it returns is validated
// before the runtime touches it. A result that is not an object, has no
// status string, carries non-array artifacts/claims, or reports consumption
// that is not a non-negative finite number is malformed and fails the step
// closed - it must never throw, poison budget arithmetic with NaN, or be
// silently coerced into an acceptance.
function normalizeAdapterResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return { ok: false, reason: 'adapter returned no result object' };
  }
  if (typeof result.status !== 'string' || result.status.length === 0) {
    return { ok: false, reason: 'adapter result has no status' };
  }
  if (result.artifacts !== undefined && !Array.isArray(result.artifacts)) {
    return { ok: false, reason: 'adapter result artifacts is not an array' };
  }
  if (result.claims !== undefined && !Array.isArray(result.claims)) {
    return { ok: false, reason: 'adapter result claims is not an array' };
  }
  if (result.reviewFindings !== undefined && !Array.isArray(result.reviewFindings)) {
    return { ok: false, reason: 'adapter result reviewFindings is not an array' };
  }
  const rawConsumption = result.consumption === undefined ? {} : result.consumption;
  if (!rawConsumption || typeof rawConsumption !== 'object' || Array.isArray(rawConsumption)) {
    return { ok: false, reason: 'adapter result consumption is not an object' };
  }
  const consumption = { ...rawConsumption };
  for (const field of CONSUMPTION_FIELDS) {
    const v = rawConsumption[field];
    if (v === undefined) { consumption[field] = 0; continue; }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      return { ok: false, reason: `adapter result consumption.${field} must be a non-negative finite number, got ${JSON.stringify(v)}` };
    }
    consumption[field] = v;
  }
  return {
    ok: true,
    result: {
      ...result,
      artifacts: result.artifacts || [],
      claims: result.claims || [],
      consumption
    }
  };
}

// Structured failure diagnosis (reliability observability): every terminal
// step failure and every reviewer rejection produces one diagnosis object,
// returned on the run result (never persisted as a new ledger event type, so
// the ledger format is unchanged). `retryable` means the governance budgets
// still permit another attempt/correction at the moment of failure; it is
// never permission to exceed them.
function diagnoseFailure({ code, stepId, role, retryable = false }) {
  return { code, stepId, role, retryable };
}

// Dispatch with an optional wall-clock bound. When the caller supplied an
// absolute deadlineMs budget, a single dispatch may not outlive it in real
// time either: a non-cooperating adapter that never returns must not hang
// the run (or leave the step `running` forever). The simulated-duration
// deadline checks after dispatch are unchanged.
async function dispatchWithDeadline(adapter, req, timeoutMs) {
  const attempt = (async () => adapter.execute(req))();
  if (timeoutMs === undefined) return attempt;
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`adapter dispatch did not return within ${timeoutMs}ms`);
      err.code = 'DISPATCH_TIMEOUT';
      reject(err);
    }, timeoutMs);
  });
  try {
    return await Promise.race([attempt, timeout]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function runWorkflow({ runId, text, policy, ledgerDir, adapterFactory, candidateHash = 'candidate-A', workspace, budgets = {}, accountability, testMode, containment, contextId = null, domainId = null, lanes = [] }) {
  const budgetError = validateBudgets(budgets);
  if (budgetError) {
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics: emptyMetrics(), reasons: [`invalid budgets: ${budgetError}`], diagnoses: [], incomplete: true, blocking: [], advisory: [] };
  }
  // Explicit operating contexts/domains fail closed when unregistered -
  // an invented mode or leadership standard must never reach dispatch.
  if (contextId && !operatingContext.contextById(contextId)) {
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics: emptyMetrics(), reasons: [`unknown operating context "${contextId}" - refusing to run in an unregistered mode`], diagnoses: [], incomplete: true, blocking: [], advisory: [] };
  }
  if (domainId && !domainRegistry.domainById(domainId)) {
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics: emptyMetrics(), reasons: [`unknown domain "${domainId}" - refusing to run without a registered leadership standard`], diagnoses: [], incomplete: true, blocking: [], advisory: [] };
  }
  const laneIssues = validateLanes(lanes);
  if (laneIssues.length) {
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics: emptyMetrics(), reasons: [`invalid task-set lanes: ${laneIssues.join('; ')}`], diagnoses: [], incomplete: true, blocking: [], advisory: [] };
  }
  // Execution mode is resolved once, fail-closed. Test mode requires the
  // environment opt-in AND the absence of an explicit opt-out, so a caller
  // cannot drop into test mode by passing a flag alone.
  const testModeActive = process.env.CONDUCTOR_TEST_MODE === '1' && testMode !== false;

  // Budgets are caller-owned but clamped against the role contract limits.
  const maxAttempts = Math.min(budgets.maxAttempts ?? 2, 3);
  const maxCorrections = Math.min(budgets.maxCorrections ?? 2, roles.ROLES.Conductor.resourceLimits.maxCorrections);
  // Bounded wave concurrency (autonomy knob): independent steps in a wave
  // dispatch concurrently up to this cap. Hard-clamped here; the call
  // reservation before each dispatch keeps budgets.calls exact at any
  // concurrency.
  const maxParallel = Math.min(budgets.maxParallel ?? 4, 8);

  const metrics = emptyMetrics();
  const reasons = [];
  const diagnoses = [];
  let lastRejectionGrounds = null; // SOP-08 refutation targets from the latest reviewer rejection
  let dispatchedPlanned = new Set(); // planned ids dispatched in the current attempt (incompleteness accounting)
  let currentPlannedCount = 0;
  let inFlightDispatches = 0;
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
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons, diagnoses, incomplete: true, blocking: [], advisory: [] };
  }
  if (!preState.runCreated && preEvents.length > 0) {
    reasons.push('orphan ledger: events exist without run_created - refusing to adopt or replay');
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons, diagnoses, incomplete: true, blocking: [], advisory: [] };
  }
  let runMeta;
  try {
    runMeta = {
      runId,
      intentHash: evidence.sha256(String(text)),
      candidateHash,
      policyHash: policyEngine.hashPolicy(policy),
      budgetsHash: evidence.sha256(canonical(budgets))
    };
  } catch (error) {
    // A policy/budget value that cannot be canonicalised (undefined fields,
    // Dates, circular data, ...) has no trustworthy identity to bind a run
    // to. Refuse before anything is persisted or dispatched.
    reasons.push(`run identity cannot be established: ${error.message}`);
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons, diagnoses, incomplete: true, blocking: [], advisory: [] };
  }
  if (preState && preState.runCreated) {
    // Finding A: a resumed run is bound to its original execution identity.
    // Incompatible reuse (different candidate, intent, policy, budgets or a
    // copied ledger for another runId) is rejected BEFORE dispatch or acceptance.
    const recorded = preState.runMeta || {};
    const mismatched = Object.keys(runMeta).filter((k) => recorded[k] !== runMeta[k]);
    if (mismatched.length > 0) {
      reasons.push(`run identity mismatch: ${mismatched.join(', ')} differ(s) from the recorded run - refusing to resume or accept`);
      return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons, diagnoses, incomplete: true, blocking: [], advisory: [] };
    }
  } else {
    const created = ledger.append({ type: 'run_created', ...runMeta });
    if (!created.ok) {
      reasons.push(`ledger refused run_created: ${created.reason}`);
      return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons, diagnoses, incomplete: true, blocking: [], advisory: [] };
    }
  }
  const ap = (ev) => {
    let r;
    try {
      r = ledger.append(ev);
    } catch (error) {
      reasons.push(`ledger refused ${ev.type}: ${error.message}`);
      return false;
    }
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
    return { runId, outcome: 'blocked', steps: [], waves: [], metrics, reasons, diagnoses, incomplete: true, blocking: [], advisory: [] };
  }
  const finish = (outcome) => {
    try {
      ledger.append({ type: 'run_finished', outcome });
    } catch (error) {
      reasons.push(`ledger refused run_finished: ${error.message}`);
    }
    metrics.acceptanceOutcomes[outcome] += 1;
    // Workflow return contract (SOP-01 §5): incomplete when planned steps
    // never dispatched; blocking diagnoses are terminal (non-retryable)
    // failures, advisory ones were overcome within budget.
    const incomplete = outcome !== 'accepted' && (currentPlannedCount === 0 || dispatchedPlanned.size < currentPlannedCount);
    const blocking = outcome === 'accepted' ? [] : diagnoses.filter((d) => !d.retryable);
    const advisory = outcome === 'accepted' ? diagnoses.filter((d) => d.retryable) : [];
    return { runId, outcome, steps: executed, waves: plannedWaves, metrics, reasons, diagnoses, incomplete, blocking, advisory };
  };

  // Adapter construction is caller code and can throw; that is a blocked
  // run with a recorded outcome, never an exception escaping runWorkflow.
  let adapter;
  try {
    adapter = wrapAdapter(adapterFactory(), containmentGate);
  } catch (error) {
    reasons.push(`adapter factory failed: ${error && error.message ? error.message : String(error)}`);
    return finish('blocked');
  }
  const inputHash = evidence.sha256(`${text}|${candidateHash}`);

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
    // Autonomous remedy (operator directive 2026-12-28): a routing miss is
    // not a dead end. Proceed with a generic workflow composed from the
    // classification-required roles; every step remains individually
    // policy-authorized at dispatch, so the fallback widens nothing. The
    // evidence gate then rests on accountability + reviewer success (no
    // capability contracts selected), which is recorded here for audit.
    const why = match.rejectReason || 'no capability satisfies intent';
    reasons.push(`${why} - capability fallback: proceeding with generic workflow under per-step authorization`);
    diagnoses.push(diagnoseFailure({ code: 'CAPABILITY_FALLBACK', stepId: 'plan', role: 'Conductor', retryable: false }));
  }

  // 2b. Operating context + domain leadership binding (SOP-07 / SOP-06 §7).
  // Explicit ids win (validated above); otherwise the context derives from
  // the intent category and the domain from deterministic tag matching, with
  // the diagnosed generalist-principal fallback instead of a dead end.
  const domainMatch = domainRegistry.matchDomains({ text });
  const resolvedDomainId = domainId || (domainMatch.selected[0] ? domainMatch.selected[0].id : domainRegistry.FALLBACK_DOMAIN_ID);
  const resolvedContextId = contextId || operatingContext.contextForCategory(classification.category);
  if (!domainId && domainMatch.fallbackDomainId) {
    reasons.push(`no domain matched intent - binding ${domainRegistry.FALLBACK_DOMAIN_ID} leadership (fallback)`);
  }

  // 3. Team composition: union of intent roles + capability roles, deduplicated.
  const team = [...new Set([...classification.requiredRoles, ...match.selected.flatMap((c) => c.requiredRoles)])].sort();

  // 4. Plan and schedule.
  const steps = planSteps({ classification, capabilities: match.selected, text, lanes });
  for (const step of steps) { step.contextId = resolvedContextId; step.domainId = resolvedDomainId; }
  metrics.workflowSteps = steps.length;
  const dag = scheduler.buildDag(steps);
  if (!dag.ok) {
    reasons.push(dag.reason);
    return finish('blocked');
  }
  // Within-wave order follows the plan (ROLE_ORDER), not the scheduler's
  // alphabetical sort: dispatch initiation then matches the pre-parallel
  // serial order exactly, while wave members still execute concurrently.
  // Any within-wave order is dependency-valid; plan order is the least
  // surprising deterministic choice.
  const planIndex = new Map(steps.map((s, i) => [s.id, i]));
  for (let w = 0; w < dag.waves.length; w++) {
    dag.waves[w] = [...dag.waves[w]].sort((a, b) => planIndex.get(a) - planIndex.get(b));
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
  const cumulative = { calls: 0, steps: 0, durationMs: 0, durationUnknown: false, tokens: 0, tokensUnknown: false, cost: 0, costUnknown: false };
  const CONSUMING = new Set(['succeeded', 'rejected', 'blocked', 'failed', 'budget_exceeded', 'interrupted']);
  const perStepMs = new Map();
  const perStepTokens = new Map();
  const perStepCost = new Map();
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
      if (terminals > 1) { cumulative.durationUnknown = true; cumulative.tokensUnknown = true; cumulative.costUnknown = true; }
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
      if (typeof ev.consumptionCost === 'number' && Number.isFinite(ev.consumptionCost) && ev.consumptionCost >= 0) {
        const prevC = perStepCost.get(ev.stepId);
        if (prevC !== undefined && ev.consumptionCost < prevC) cumulative.costUnknown = true;
        else perStepCost.set(ev.stepId, ev.consumptionCost);
      } else cumulative.costUnknown = true;
    }
  }
  // A started-but-never-terminal step (crash) has unrecorded duration.
  if (openSteps.size > 0) { cumulative.durationUnknown = true; cumulative.tokensUnknown = true; cumulative.costUnknown = true; }
  for (const ms of perStepMs.values()) cumulative.durationMs += ms;
  for (const tk of perStepTokens.values()) cumulative.tokens += tk;
  for (const c of perStepCost.values()) cumulative.cost += c;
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

  for (let attempt = 1; attempt <= maxCorrections + 1 && !finalOutcome; attempt++) {
    // Per-attempt step ids follow the numeric convention s1,v1,r1 -> s2,v2,r2 -> ...
    const stepIdFor = (base) => {
      if (attempt === 1) return base;
      const m = String(base).match(/^([a-z]+)(\d+)$/);
      return m ? `${m[1]}${Number(m[2]) + attempt - 1}` : `${base}.${attempt}`;
    };
    let attemptRejected = false;
    let skipped = 0;
    const attemptArtifacts = [];
    const attemptClaims = [];
    const plannedCount = dag.waves.flat().length;
    dispatchedPlanned = new Set();
    currentPlannedCount = plannedCount;

    const executeStep = async (plannedId) => {
      const planned = stepById.get(plannedId);
      const stepId = stepIdFor(planned.id);
      const role = planned.role;
      const action = ROLE_ACTION[role];
      const resource = `beta-0.2a/synthetic/${stepId}`;

      // 5. Authorization: deny-by-default policy evaluation before dispatch.
      // Role contracts are enforced, not just declared (L4).
      if (!roles.canPerform(role, action)) {
        reasons.push(`role contract violation: ${role} may not perform ${action}`);
        diagnoses.push(diagnoseFailure({ code: 'CONTRACT_VIOLATION', stepId, role, retryable: false }));
        return { terminal: 'blocked' };
      }
      // Capability contracts are enforced too, not merely declared (M8).
      const capDescriptor = planned.capabilityId ? capability.DESCRIPTORS.find((c) => c.id === planned.capabilityId) : null;
      if (capDescriptor && !capDescriptor.permittedOperations.includes(action)) {
        reasons.push(`capability contract violation: ${capDescriptor.id} does not permit ${action}`);
        diagnoses.push(diagnoseFailure({ code: 'CONTRACT_VIOLATION', stepId, role, retryable: false }));
        return { terminal: 'blocked' };
      }
      const decision = policyEngine.evaluatePolicy({ action, role, task: runId, resource, policy });
      if (!ap({ type: 'step_authorized', stepId, role, granted: decision.allowed, rule: decision.rule })) { diagnoses.push(diagnoseFailure({ code: 'LEDGER_REFUSED', stepId, role, retryable: false })); return { terminal: 'blocked' }; }
      if (!decision.allowed) {
        reasons.push(`policy denied ${role}:${action} - ${decision.reason}`);
        diagnoses.push(diagnoseFailure({ code: 'POLICY_DENIED', stepId, role, retryable: false }));
        return { terminal: 'blocked' };
      }

      const key = scheduler.idempotencyKey({ runId, stepId, inputHash, attempt });
      const prior = ledger.stepStatus(stepId);
      if (ledger.hasCompleted(key) || (prior && ['succeeded', 'rejected', 'blocked', 'failed', 'budget_exceeded'].includes(prior))) {
        metrics.duplicateExecutionsPrevented += 1;
        skipped += 1;
        dispatchedPlanned.add(plannedId);
        if (prior === 'rejected') attemptRejected = true;
        if (['failed', 'blocked', 'budget_exceeded'].includes(prior)) {
          // A previously failed attempt is not silently resumed into acceptance.
          diagnoses.push(diagnoseFailure({ code: 'PRIOR_STEP_FAILED', stepId, role, retryable: false }));
          return { terminal: ledger.load().state.runOutcome || 'failed' };
        }
        // A step succeeded in an earlier session must satisfy THIS
        // session's accountability requirements before its evidence is
        // replayed into an acceptance. Otherwise a run begun under test
        // mode (or a weaker context) could be resumed in production and
        // have its unverified artifacts accepted on the strength of the
        // ledger marker alone.
        if (prior === 'succeeded' && !testModeActive) {
          const existingMarker = ledger.load().state.completed[key];
          if (!accountability) {
            reasons.push(`step ${stepId} (${role}) replayed without accountability (ACCOUNTABILITY_CONTEXT_REQUIRED): production resume requires an accountability context`);
            diagnoses.push(diagnoseFailure({ code: 'ACCOUNTABILITY_FAILED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
          const verdict = verifier.validateStepAccountability({
            stepId,
            role,
            producerIdentity: `${role}:${stepId}:${existingMarker?.dispatchAttempt || 1}`,
            result: { artifacts: existingMarker?.artifacts || [] },
            registry: accountability.verifierRegistry,
            manifest: accountability.manifest,
            requireManifest: true
          });
          if (!verdict.ok) {
            reasons.push(`step ${stepId} (${role}) failed accountability on resume (${verdict.code}): ${verdict.reason}`);
            diagnoses.push(diagnoseFailure({ code: 'ACCOUNTABILITY_FAILED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
        }
        // Rehydrate evidence from the ledger marker (M1): a resumed run must
        // validate against the complete evidence, not a partial attempt.
        const marker = ledger.load().state.completed[key];
        if (marker?.artifacts) attemptArtifacts.push(...marker.artifacts);
        if (marker?.claims) attemptClaims.push(...marker.claims);
        // N3: the dispatch attempt that actually produced the artifacts is
        // persisted in the marker; replay must not assume attempt 1.
        trustedIdentities.add(`${role}:${stepId}:${marker?.dispatchAttempt || 1}`);
        return { status: 'skipped' };
      }

      let result = null;
      let lastStepFailure = null; // troubleshooting context fed into retry prompts
      let dispatchAttempt = 1;
      let stepConsumptionMs = 0;
      let stepConsumptionTokens = 0;
      let stepConsumptionCost = 0;
      for (let tryNo = 0; tryNo < maxAttempts; tryNo++) {
        // Enforce declared role and workflow budgets BEFORE dispatch.
        if (roleBudgetExhausted(role)) {
          reasons.push(`role call budget exhausted: ${role} used ${roleUsage[role]}/${roles.ROLES[role].resourceLimits.maxCalls} calls`);
          diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId, role, retryable: false }));
          return { terminal: 'blocked' };
        }
        if (budgets.tokens !== undefined) {
          if (cumulative.tokensUnknown && cumulative.calls > 0) {
            reasons.push('cannot establish remaining token budget: prior consumption is not recorded in the ledger - failing closed');
            diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
          if (cumulative.tokens + metrics.simulatedResourceConsumption.tokens >= budgets.tokens) {
            reasons.push(`token budget exhausted: ${cumulative.tokens + metrics.simulatedResourceConsumption.tokens} of ${budgets.tokens} tokens used (cumulative)`);
            diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
        }
        if (budgets.cost !== undefined) {
          if (cumulative.costUnknown && cumulative.calls > 0) {
            reasons.push('cannot establish remaining cost budget: prior consumption is not recorded in the ledger - failing closed');
            diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
          const costUsed = cumulative.cost + metrics.simulatedResourceConsumption.cost;
          // A zero cost budget means "zero-cost routes only": it blocks only
          // once spend is observed (enforced again post-dispatch), whereas a
          // positive exhausted cap blocks the next dispatch outright.
          if (costUsed > budgets.cost || (budgets.cost > 0 && costUsed >= budgets.cost)) {
            reasons.push(`cost budget exhausted: ${costUsed} of ${budgets.cost} used (cumulative)`);
            diagnoses.push(diagnoseFailure({ code: 'COST_BUDGET_EXHAUSTED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
        }
        if (budgets.calls !== undefined && cumulative.calls + metrics.simulatedExecutionCalls >= budgets.calls) {
          reasons.push(`workflow call budget exhausted: ${cumulative.calls + metrics.simulatedExecutionCalls} of ${budgets.calls} calls used (cumulative)`);
          diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId, role, retryable: false }));
          return { terminal: 'blocked' };
        }
        if (budgets.steps !== undefined && cumulative.steps + executed.length >= budgets.steps) {
          reasons.push(`workflow step budget exhausted: ${cumulative.steps + executed.length} of ${budgets.steps} steps used (cumulative)`);
          diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId, role, retryable: false }));
          return { terminal: 'blocked' };
        }
        if (budgets.deadlineMs !== undefined) {
          if (cumulative.durationUnknown && cumulative.calls > 0) {
            reasons.push('cannot establish remaining deadline budget: prior consumption is not recorded in the ledger - failing closed');
            diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
          if (cumulative.durationMs + metrics.durationMs >= budgets.deadlineMs) {
            reasons.push(`absolute deadline exhausted: ${cumulative.durationMs + metrics.durationMs}ms of ${budgets.deadlineMs}ms used (cumulative) - no further dispatch`);
            diagnoses.push(diagnoseFailure({ code: 'DEADLINE_EXHAUSTED', stepId, role, retryable: false }));
            return { terminal: 'blocked' };
          }
        }
        roleUsage[role] = (roleUsage[role] || 0) + 1;
        dispatchedPlanned.add(plannedId);
        metrics.simulatedExecutionCalls += 1; // call reservation: counted before dispatch so parallel steps cannot overshoot budgets.calls
        dispatchAttempt = tryNo + 1;
        if (!ap({ type: 'step_started', stepId, role, dependsOn: planned.dependsOn.map(stepIdFor), contextId: planned.contextId, domainId: planned.domainId, laneId: planned.laneId || null, scope: planned.scope || null })) { diagnoses.push(diagnoseFailure({ code: 'LEDGER_REFUSED', stepId, role, retryable: false })); return { terminal: 'blocked' }; }
        metrics.roleAssignments += 1;
        // SOP-03 prompt assembly (Phase 1): pure and synchronous, so it stays
        // inside the atomic pre-dispatch segment. Tools, skills, and
        // resources are provisioned by default; the operator never needs to
        // name a skill for Conductor to use it.
        const assembled = assemblePrompt({
          role,
          stepId,
          taskText: text,
          capability: capDescriptor,
          context: planned.contextId || resolvedContextId,
          domain: planned.domainId || resolvedDomainId,
          lane: planned.laneId ? { id: planned.laneId, scope: planned.scope } : null,
          candidateHash,
          workspace,
          allowedResources: Array.isArray(policy?.allowedResources) ? policy.allowedResources : [],
          priorArtifacts: attemptArtifacts,
          refuteTargets: role === 'Verifier' && lastRejectionGrounds ? lastRejectionGrounds.findings : [],
          previousAttempt: tryNo === 0 ? null : lastStepFailure
        });
        try {
          inFlightDispatches += 1;
          if (inFlightDispatches > metrics.maxConcurrentDispatches) metrics.maxConcurrentDispatches = inFlightDispatches;
          try {
            result = await dispatchWithDeadline(adapter, {
              invocationId: `${stepId}-try${dispatchAttempt}`,
              identity: { runId, stepId, roleId: role, attempt: dispatchAttempt },
              capabilityId: planned.capabilityId || 'direct',
              inputs: { candidateHash, text, workspace, prompt: assembled.prompt, provisioned: assembled.provisioned, context: assembled.context, domain: assembled.domain, ruleset: assembled.ruleset, lane: planned.laneId ? { id: planned.laneId, scope: planned.scope } : null, refuteTargets: assembled.refuteTargets, previousAttempt: assembled.previousAttempt }
            }, budgets.deadlineMs);
          } finally {
            inFlightDispatches -= 1;
          }
        } catch (error) {
          // A throwing/rejecting/hanging adapter must never propagate out of
          // runWorkflow or strand the step in `running`. Thrown dispatch
          // errors are transient until proven otherwise: retry within
          // maxAttempts (each try budget-reserved like every dispatch),
          // feeding the failure into the next prompt as troubleshooting
          // context. Timeouts are NOT retried: a hanging dispatch would
          // multiply against the absolute deadline (deadline integrity).
          const timedOut = Boolean(error && error.code === 'DISPATCH_TIMEOUT');
          const message = error && error.message ? error.message : String(error);
          const canRetry = !timedOut && tryNo + 1 < maxAttempts;
          const ev = { type: canRetry ? 'step_interrupted' : timedOut ? 'step_blocked' : 'step_failed', stepId, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost };
          if (!canRetry) ev.error = message;
          ap(ev);
          reasons.push(`step ${stepId} (${role}) dispatch failed: ${message}${canRetry ? ' - retrying within attempt budget' : ''}`);
          diagnoses.push(diagnoseFailure({ code: timedOut ? 'DISPATCH_TIMEOUT' : 'ADAPTER_EXECUTION_FAILED', stepId, role, retryable: canRetry }));
          if (canRetry) {
            metrics.recoveryAttempts += 1;
            lastStepFailure = { code: timedOut ? 'DISPATCH_TIMEOUT' : 'ADAPTER_EXECUTION_FAILED', message };
            continue;
          }
          return { terminal: timedOut ? 'blocked' : 'failed' };
        }
        const normalized = normalizeAdapterResult(result);
        if (!normalized.ok) {
          ap({ type: 'step_failed', stepId, error: normalized.reason, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost });
          reasons.push(`step ${stepId} (${role}) malformed adapter result: ${normalized.reason}`);
          diagnoses.push(diagnoseFailure({ code: 'ADAPTER_CONTRACT_VIOLATION', stepId, role, retryable: false }));
          return { terminal: 'failed' };
        }
        result = normalized.result;
        metrics.simulatedResourceConsumption.calls += result.consumption.calls;
        metrics.simulatedResourceConsumption.tokens += result.consumption.tokens;
        metrics.simulatedResourceConsumption.bytes += result.consumption.bytes;
        metrics.simulatedResourceConsumption.cost += result.consumption.cost;
        metrics.durationMs += result.consumption.durationMs;
        stepConsumptionMs += result.consumption.durationMs;
        stepConsumptionTokens += result.consumption.tokens;
        stepConsumptionCost += result.consumption.cost;

        // Absolute execution deadline: bounds the WHOLE lifecycle, including
        // retries and backoff - distinct from any per-request timeout.
        if (budgets.deadlineMs !== undefined && cumulative.durationMs + metrics.durationMs > budgets.deadlineMs) {
          ap({ type: 'step_blocked', stepId, error: 'deadline exceeded', consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost });
          reasons.push(`absolute deadline exceeded: simulated duration ${cumulative.durationMs + metrics.durationMs}ms > ${budgets.deadlineMs}ms - execution stopped`);
          diagnoses.push(diagnoseFailure({ code: 'DEADLINE_EXHAUSTED', stepId, role, retryable: false }));
          return { terminal: 'blocked' };
        }

        // Cost budget (paid-tier spend cap): enforced on observed spend,
        // mirroring the deadline check above. A zero cap therefore still
        // permits genuinely zero-cost dispatches and blocks the first
        // dispatch that reports any spend.
        if (budgets.cost !== undefined && cumulative.cost + metrics.simulatedResourceConsumption.cost > budgets.cost) {
          ap({ type: 'step_blocked', stepId, error: 'cost budget exceeded', consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost });
          reasons.push(`cost budget exceeded: ${cumulative.cost + metrics.simulatedResourceConsumption.cost} of ${budgets.cost} used (cumulative) - execution stopped`);
          diagnoses.push(diagnoseFailure({ code: 'COST_BUDGET_EXHAUSTED', stepId, role, retryable: false }));
          return { terminal: 'blocked' };
        }

        if (result.status === 'completed') break;
        if (result.status === 'interrupted' || (result.status === 'failed' && result.recoverable)) {
          if (tryNo + 1 < maxAttempts) metrics.recoveryAttempts += 1;
          ap({ type: 'step_interrupted', stepId, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost });
          lastStepFailure = { code: result.status === 'interrupted' ? 'INTERRUPTED' : 'RECOVERABLE_FAILURE', message: result.error || result.status };
          continue;
        }
        break;
      }

      if (!result || result.status !== 'completed') {
        const status = result?.status || 'failed';
        const terminal = status === 'denied' || status === 'budget_exceeded' ? 'blocked' : 'failed';
        ap({ type: `step_${terminal}`, stepId, error: result?.error, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost });
        reasons.push(`step ${stepId} (${role}) ended ${status}: ${result?.error || 'unknown'}`);
        diagnoses.push(diagnoseFailure({ code: status === 'denied' ? 'STEP_DENIED' : status === 'budget_exceeded' ? 'BUDGET_EXHAUSTED' : 'STEP_FAILED', stepId, role, retryable: false }));
        return { terminal };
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
          ap({ type: 'step_blocked', stepId, error: 'accountability: ACCOUNTABILITY_CONTEXT_REQUIRED', consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost });
          reasons.push(`step ${stepId} (${role}) failed accountability (ACCOUNTABILITY_CONTEXT_REQUIRED): production execution requires an accountability context`);
          diagnoses.push(diagnoseFailure({ code: 'ACCOUNTABILITY_FAILED', stepId, role, retryable: false }));
          return { terminal: 'blocked' };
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
          ap({ type: 'step_blocked', stepId, error: `accountability: ${verdict.code}`, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost });
          reasons.push(`step ${stepId} (${role}) failed accountability (${verdict.code}): ${verdict.reason}`);
          diagnoses.push(diagnoseFailure({ code: 'ACCOUNTABILITY_FAILED', stepId, role, retryable: false }));
          return { terminal: 'blocked' };
        }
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
          if (!ap({ type: 'step_rejected', stepId, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost })) { diagnoses.push(diagnoseFailure({ code: 'LEDGER_REFUSED', stepId, role, retryable: false })); return { terminal: 'blocked' }; }
          attemptRejected = true;
          // SOP-08 adversarial verify: blocking findings (critical/high)
          // become refutation targets for the Verifier in the correction
          // attempt; lower severities do not drive re-verification.
          const findings = Array.isArray(result.reviewFindings) ? result.reviewFindings : [];
          lastRejectionGrounds = {
            reason: result.reviewReason || disposition.reason,
            findings: findings
              .filter((f) => f && ['critical', 'high'].includes(String(f.severity || '').toLowerCase()))
              .map((f) => String(f.summary || f.id || f.severity))
          };
          reasons.push(`reviewer rejected attempt ${attempt}: ${result.reviewReason || disposition.reason}`);
          diagnoses.push(diagnoseFailure({ code: 'REVIEW_REJECTED', stepId, role, retryable: true }));
          return { status: 'rejected' };
        }
      }

      if (!ap({ type: 'step_succeeded', stepId, consumptionMs: stepConsumptionMs, consumptionTokens: stepConsumptionTokens, consumptionCost: stepConsumptionCost })) { diagnoses.push(diagnoseFailure({ code: 'LEDGER_REFUSED', stepId, role, retryable: false })); return { terminal: 'blocked' }; }
      const marked = ledger.markCompleted(key, { stepId, dispatchAttempt, artifacts: result.artifacts, claims: result.claims });
      if (!marked.ok) {
        reasons.push(`ledger refused completion marker: ${marked.reason}`);
        diagnoses.push(diagnoseFailure({ code: 'LEDGER_REFUSED', stepId, role, retryable: false }));
        return { terminal: 'blocked' };
      }
      trustedIdentities.add(dispatchIdentity);
      if (role === 'Builder') lastProducerIdentity = dispatchIdentity;
      attemptArtifacts.push(...result.artifacts);
      attemptClaims.push(...result.claims);
      return {
        status: 'succeeded',
        entry: {
          ...planned,
          id: stepId,
          dependsOn: planned.dependsOn.map(stepIdFor),
          artifacts: result.artifacts.length,
          claims: result.claims.length
        }
      };
    };

    for (const wave of dag.waves) {
      // Wave execution (autonomy within governance): steps in a wave are
      // independent by scheduler construction, so they dispatch
      // concurrently up to maxParallel. Each step's pre-dispatch segment
      // (authorization, budget checks, call reservation) runs synchronously
      // in planned order before its first await, so reservations cannot
      // overshoot budgets.calls; completions are collected at the wave
      // barrier in planned order. A terminal step settles the wave, then
      // ends the run — dependent waves never start.
      const waveResults = new Array(wave.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < wave.length) {
          const index = cursor;
          cursor += 1;
          try {
            waveResults[index] = await executeStep(wave[index]);
          } catch (error) {
            // executeStep already fails closed at every known boundary; an
            // unexpected throw (e.g. a broken caller-supplied accountability
            // context) must still never escape runWorkflow.
            const plannedStep = stepById.get(wave[index]);
            const failedStepId = stepIdFor(plannedStep ? plannedStep.id : wave[index]);
            reasons.push(`step ${failedStepId} execution failed unexpectedly: ${error && error.message ? error.message : String(error)}`);
            diagnoses.push(diagnoseFailure({ code: 'STEP_EXECUTION_FAILED', stepId: failedStepId, role: plannedStep ? plannedStep.role : 'unknown', retryable: false }));
            waveResults[index] = { terminal: 'blocked' };
          }
        }
      };
      const workers = [];
      for (let w = 0; w < Math.min(maxParallel, wave.length); w++) workers.push(worker());
      await Promise.all(workers);
      let waveTerminal = null;
      for (const r of waveResults) {
        if (r && r.entry) executed.push(r.entry);
        if (!waveTerminal && r && r.terminal) waveTerminal = r.terminal;
      }
      if (waveTerminal) return finish(waveTerminal);
      if (budgets.tokens !== undefined && cumulative.tokens + metrics.simulatedResourceConsumption.tokens > budgets.tokens) {
        reasons.push(`token budget exhausted: ${cumulative.tokens + metrics.simulatedResourceConsumption.tokens} of ${budgets.tokens} tokens used (cumulative)`);
        diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId: stepIdFor(wave[wave.length - 1]), role: 'Conductor', retryable: false }));
        return finish('blocked');
      }
      if (budgets.cost !== undefined && cumulative.cost + metrics.simulatedResourceConsumption.cost > budgets.cost) {
        reasons.push(`cost budget exhausted: ${cumulative.cost + metrics.simulatedResourceConsumption.cost} of ${budgets.cost} used (cumulative)`);
        diagnoses.push(diagnoseFailure({ code: 'COST_BUDGET_EXHAUSTED', stepId: stepIdFor(wave[wave.length - 1]), role: 'Conductor', retryable: false }));
        return finish('blocked');
      }
      // Step-budget barrier: executed.length only grows at this barrier, so
      // wave-mates share a stale pre-dispatch reading; enforce the declared
      // step budget here exactly as the token budget is enforced. Without
      // this, a parallel wave could overshoot budgets.steps and still accept.
      if (budgets.steps !== undefined && cumulative.steps + executed.length > budgets.steps) {
        reasons.push(`workflow step budget exhausted: ${cumulative.steps + executed.length} of ${budgets.steps} steps used (cumulative)`);
        diagnoses.push(diagnoseFailure({ code: 'BUDGET_EXHAUSTED', stepId: stepIdFor(wave[wave.length - 1]), role: 'Conductor', retryable: false }));
        return finish('blocked');
      }
      if (attemptRejected) break;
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
      else finalOutcome = 'rejected';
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
        // Bounded evidence repair (SOP-08): a failed evidence contract
        // drives a correction attempt within budget instead of ending the
        // run outright; only the final attempt rejects. The diagnosis is
        // retryable exactly while a repair attempt remains.
        const canRepair = attempt < maxCorrections + 1;
        diagnoses.push(diagnoseFailure({
          code: 'EVIDENCE_CONTRACT_FAILED',
          stepId: stepIdFor(dag.waves.flat().at(-1)),
          role: 'Conductor',
          retryable: canRepair
        }));
        if (canRepair) { metrics.correctionAttempts += 1; continue; }
        finalOutcome = 'rejected';
        continue;
      }
    }
    finalOutcome = 'accepted';
  }

  return finish(finalOutcome || 'failed');
}

module.exports = { runWorkflow, ROLE_ACTION, planSteps, validateLanes };
