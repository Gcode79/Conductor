'use strict';

// Planner: intent/capability/lane inputs -> ordered step graph.
// Extracted from runtime.js (formal review F-01, 2026-12-29); pure
// functions over registry metadata — no IO, no dispatch. runtime.js
// re-exports planSteps/validateLanes/ROLE_ACTION for compatibility.

const ROLE_ACTION = Object.freeze({
  Conductor: 'delegate',
  Scout: 'discover',
  Architect: 'plan',
  Builder: 'implement_synthetic',
  Verifier: 'verify',
  Reviewer: 'review',
  Security: 'evaluate_policy'
});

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

// QA phase gates (SOP-01 §4b): structural phase-transition integrity of
// the step graph, checked at plan time before any spend. G0 plan gate:
// every Builder step sits downstream of the Architect step (no build
// without an authorized plan). G1 build-ready gate + G3 review ordering:
// Verifier/Reviewer steps sit downstream of EVERY Builder step — with
// task-set lanes the integrated candidate is the unit of verification, so
// depending on one lane would judge a partial candidate. G2 (evidence) is
// enforced post-dispatch by the accountability + evidence gates. planSteps
// satisfies these by construction; validatePhaseGates guards regressions
// and any future plan source. Depth-tiered by role presence: the direct
// Conductor-only plan carries no gated steps and passes vacuously.
const PHASE_GATE_PREDECESSORS = Object.freeze({
  Builder: Object.freeze(['Architect']),
  Verifier: Object.freeze(['Builder']),
  Reviewer: Object.freeze(['Builder'])
});

function phaseGateLabel(role) {
  return role === 'Builder' ? 'G0' : role === 'Verifier' ? 'G1' : 'G3';
}

function validatePhaseGates(steps = []) {
  const issues = [];
  if (!Array.isArray(steps)) return ['steps must be an array of { id, role, dependsOn }'];
  const byRole = {};
  for (const s of steps) { if (s && s.role) (byRole[s.role] ||= []).push(s); }
  for (const s of steps) {
    if (!s || !s.role) continue;
    const preds = PHASE_GATE_PREDECESSORS[s.role];
    if (!preds) continue;
    const deps = new Set(s.dependsOn || []);
    const gate = phaseGateLabel(s.role);
    for (const predRole of preds) {
      const predSteps = byRole[predRole] || [];
      if (predSteps.length === 0) {
        issues.push(`phase gate ${gate}: step ${s.id} (${s.role}) has no ${predRole} predecessor step`);
      }
      for (const p of predSteps) {
        if (!deps.has(p.id)) {
          issues.push(`phase gate ${gate}: step ${s.id} (${s.role}) is missing dependency on ${predRole} step ${p.id}`);
        }
      }
    }
  }
  return issues;
}

// Dispatch-time phase gate (SOP-01 §4b): a gated step may dispatch only
// after its predecessor phase has EXITED in this run — an authorized plan
// exists before build (G0), the builder exited before verify (G1), the
// builder exited before review (G3). Pure: the runtime supplies the run's
// exit state. Returns a violation string, or null when the transition is
// authorized.
//
// Artifact completeness has exactly one owner. Where evidence contracts
// govern the run, G2 (accountability + evidence gate) judges completeness
// claim-by-claim and drives bounded repair with EVIDENCE_CONTRACT_FAILED
// diagnoses — a zero-artifact Builder exit fails THERE, so the dispatch
// gate must not preempt it. Where no contract was selected (capability
// fallback, evidence gate vacuous), the caller sets requireArtifacts and
// G1 itself refuses verify dispatch on a zero-artifact exit, so an empty
// candidate cannot be accepted on reviewer authority alone.
function dispatchGateViolation(step, phaseState = {}) {
  if (!step || !step.role) return null;
  const done = phaseState.completedRoles instanceof Set
    ? phaseState.completedRoles
    : new Set(phaseState.completedRoles || []);
  const builderArtifacts = phaseState.builderArtifacts || 0;
  const requireArtifacts = phaseState.requireArtifacts === true;
  if (step.role === 'Builder' && !done.has('Architect')) {
    return `phase gate G0: Builder step ${step.id} dispatch refused - no authorized Architect plan has exited this run`;
  }
  if (step.role === 'Verifier') {
    if (!done.has('Builder')) {
      return `phase gate G1: Verifier step ${step.id} dispatch refused - no Builder phase exit (candidate artifact) in this run`;
    }
    if (requireArtifacts && builderArtifacts < 1) {
      return `phase gate G1: Verifier step ${step.id} dispatch refused - Builder exited with zero candidate-bound artifacts`;
    }
  }
  if (step.role === 'Reviewer' && !done.has('Builder')) {
    return `phase gate G3: Reviewer step ${step.id} dispatch refused - no Builder phase exit in this run`;
  }
  return null;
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
  // Planning-first (operator directive 2026-12-30): every non-direct plan
  // carries an Architect step, and the Builder depends on it — fail to
  // plan is planning to fail. The direct Conductor return above is the
  // only unplanned path, reserved for trivial questions with no required
  // roles, no capabilities, and no verification depth.
  wanted.add('Architect');
  wanted.add('Builder');
  if (classification.verificationDepth !== 'none') { wanted.add('Verifier'); wanted.add('Reviewer'); }

  const steps = [];
  // Dependency shape (specialist parallelism): discovery and security
  // review are independent and may run concurrently; the architect builds
  // on discovery AND on security constraints when present, so the plan
  // already encodes the boundaries the builder must respect; the builder
  // builds on planning (and on discovery/security when present);
  // verification and review both build on the builder and may run
  // concurrently. Scheduler wave barriers preserve every true dependency.
  const depsFor = (role) => {
    const has = (r) => wanted.has(r);
    const ids = (...rs) => rs.filter(has).map((r) => ROLE_STEP_ID[r]);
    switch (role) {
      case 'Scout': return [];
      case 'Security': return [];
      case 'Architect': return ids('Scout', 'Security');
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
        steps.push({ id: `s1-${lane.id}`, role, dependsOn: depsFor(role), laneId: lane.id, scope: lane.scope });
      }
      continue;
    }
    steps.push({ id: ROLE_STEP_ID[role], role, dependsOn: depsFor(role) });
  }
  // Skill evaluation + binding (operator directive 2027-01-02, SOP-06 §6):
  // planning evaluates every selected skill against the steps it could
  // carry. Caps bind in relevance order (NEW-1: every capability gets
  // its carrier); the carrier prefers a step whose role the capability
  // requires — the best-fit step, not merely the first authorizing one.
  // The per-step skillEvaluation record (candidates ranked by role fit,
  // then relevance, then id; disposition + reason each) rides the plan
  // into dispatch and is integrity-checked by the premium gate.
  const boundTo = new Map();
  for (const cap of caps) {
    const carriers = steps.filter((s) => !s.capabilityId && (cap.permittedOperations || []).includes(ROLE_ACTION[s.role]));
    if (!carriers.length) continue;
    const carrier = carriers.find((s) => (cap.requiredRoles || []).includes(s.role)) || carriers[0];
    carrier.capabilityId = cap.id;
    boundTo.set(cap.id, carrier.id);
  }
  const byFit = (role) => (a, b) => {
    const fit = (c) => ((c.requiredRoles || []).includes(role) ? 1 : 0);
    return fit(b) - fit(a)
      || ((b.relevance || 0) - (a.relevance || 0))
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  };
  for (const step of steps) {
    const action = ROLE_ACTION[step.role];
    const candidates = caps.filter((c) => (c.permittedOperations || []).includes(action));
    if (!candidates.length) continue;
    step.skillEvaluation = {
      selected: step.capabilityId || null,
      candidates: [...candidates].sort(byFit(step.role)).map((c) => {
        const roleFit = (c.requiredRoles || []).includes(step.role);
        const here = c.id === step.capabilityId;
        // No relevance in the record: planning must not depend on
        // unloaded content, and relevance rides only on matched
        // metadata — recording it would make metadata and full-
        // descriptor plans differ (progressive disclosure invariant).
        return {
          id: c.id,
          roleFit,
          disposition: here ? 'selected' : (boundTo.has(c.id) ? 'bound-elsewhere' : 'unbound'),
          reason: here
            ? (roleFit
              ? `selected: authorizes ${action}; ${step.role} is a required role`
              : `selected as carrier: authorizes ${action}; no role-fit step remained`)
            : boundTo.has(c.id) ? `bound to step ${boundTo.get(c.id)}`
            : `no carrier step remained for ${action}`
        };
      })
    };
  }
  return steps;
}

// Premium-gate integrity for the planning skill evaluation: a bound
// step must carry its evaluation record, the record must name the
// bound capability as selected, and the bound capability must be
// among the evaluated candidates. Necessary conditions only — the
// planner guarantees them by construction; this guards future plan
// sources (same posture as validatePhaseGates).
function validateSkillEvaluation(steps = []) {
  const issues = [];
  for (const s of steps) {
    if (!s || !s.role || !s.capabilityId) continue;
    if (!s.skillEvaluation) {
      issues.push(`step ${s.id} binds capability ${s.capabilityId} without a planning skill evaluation`);
      continue;
    }
    if (s.skillEvaluation.selected !== s.capabilityId) {
      issues.push(`step ${s.id} evaluation selects ${s.skillEvaluation.selected} but binds ${s.capabilityId}`);
    }
    const win = (s.skillEvaluation.candidates || []).find((c) => c.id === s.capabilityId);
    if (!win) {
      issues.push(`step ${s.id} bound capability ${s.capabilityId} was not among evaluated candidates`);
    } else if (win.disposition !== 'selected') {
      issues.push(`step ${s.id} bound capability ${s.capabilityId} evaluation disposition is ${win.disposition}, not selected`);
    }
  }
  return issues;
}

module.exports = { planSteps, validateLanes, validatePhaseGates, validateSkillEvaluation, dispatchGateViolation, PHASE_GATE_PREDECESSORS, normalizeScope, scopesOverlap, ROLE_ACTION, ROLE_ORDER, ROLE_STEP_ID };
