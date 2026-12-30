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
  const bound = new Set();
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

module.exports = { planSteps, validateLanes, normalizeScope, scopesOverlap, ROLE_ACTION, ROLE_ORDER, ROLE_STEP_ID };
