'use strict';

// Dynamic professional leadership inheritance.
//
// The twelve professional roles are TASK roles, not permanent model identities.
// Each one inherits from exactly one of the seven base execution contracts in
// roles.js, so a leadership assignment can never widen the policy authority that
// governs dispatch: the permitted operations of an inherited role are checked to
// be a subset of its base role's operations, and the policy engine still
// authorizes the base role's action.
//
// Inheritance carries responsibilities, ownership, domain expertise, the
// applicable SOP, required ECC skills, authorized tools, repository context,
// architectural constraints, deliverables, acceptance criteria and correction
// responsibilities. It never carries new permissions.

const roles = require('./roles');

function freezeList(v) {
  return Object.freeze(Array.isArray(v) ? [...v] : []);
}

function leadershipContract(def) {
  const base = roles.ROLES[def.baseRole];
  if (!base) throw new Error(`unknown base role: ${def.baseRole}`);
  const permitted = def.permittedOperations || base.permittedOperations;
  const widened = permitted.filter((op) => !base.permittedOperations.includes(op));
  if (widened.length > 0) {
    throw new Error(`leadership role ${def.id} widens base role ${def.baseRole}: ${widened.join(', ')}`);
  }
  return Object.freeze({
    id: def.id,
    title: def.title,
    baseRole: def.baseRole,
    ownership: def.ownership,
    responsibilities: freezeList(def.responsibilities),
    domainExpertise: freezeList(def.domainExpertise),
    sopId: def.sopId,
    eccSkills: freezeList(def.eccSkills),
    authorizedTools: freezeList(def.authorizedTools),
    repositoryContext: freezeList(def.repositoryContext),
    architecturalConstraints: freezeList(def.architecturalConstraints),
    deliverables: freezeList(def.deliverables),
    acceptanceCriteria: freezeList(def.acceptanceCriteria),
    correctionResponsibilities: freezeList(def.correctionResponsibilities),
    permittedOperations: freezeList(permitted),
    prohibitedOperations: base.prohibitedOperations,
    resourceLimits: base.resourceLimits,
    escalationConditions: base.escalationConditions
  });
}

const LEADERSHIP_ROLES = Object.freeze({
  'lead-product-manager': leadershipContract({
    id: 'lead-product-manager',
    title: 'Lead Product Manager',
    baseRole: 'Architect',
    ownership: 'Intent interpretation, requirements extraction and scope accountability',
    responsibilities: ['Interpret intent', 'Extract measurable requirements', 'Own scope', 'Refuse unmeasurable criteria'],
    domainExpertise: ['product discovery', 'requirements engineering', 'scope control'],
    sopId: 'SOP-PM-001',
    eccSkills: ['requirements-extraction', 'acceptance-criteria'],
    authorizedTools: ['intent-classifier', 'capability-registry'],
    repositoryContext: ['benchmark-workspace/implementation-assignment.json'],
    architecturalConstraints: ['every requirement must be measurable', 'no scope beyond the stated intent'],
    deliverables: ['requirement set', 'acceptance criteria'],
    acceptanceCriteria: ['every requirement traceable to intent', 'every criterion measurable'],
    correctionResponsibilities: ['restate unmeasurable requirements before re-planning']
  }),
  'principal-software-architect': leadershipContract({
    id: 'principal-software-architect',
    title: 'Principal Software Architect',
    baseRole: 'Architect',
    ownership: 'System structure, interface contracts and dependency design',
    responsibilities: ['Define structure', 'Own interface contracts', 'Design dependency graph', 'Enforce separation of concerns'],
    domainExpertise: ['system design', 'interface contracts', 'dependency management'],
    sopId: 'SOP-ARCH-001',
    eccSkills: ['architecture-review', 'contract-design'],
    authorizedTools: ['scheduler', 'capability-registry'],
    repositoryContext: ['src/core/scheduler.js', 'src/harness/engineering-lifecycle.js'],
    architecturalConstraints: ['acyclic dependency graph', 'one owner per interface contract'],
    deliverables: ['step graph', 'interface contracts'],
    acceptanceCriteria: ['graph acyclic', 'every step has measurable criteria'],
    correctionResponsibilities: ['re-plan the graph when a cycle or contract conflict is detected']
  }),
  'lead-product-designer': leadershipContract({
    id: 'lead-product-designer',
    title: 'Lead Product Designer',
    baseRole: 'Architect',
    ownership: 'Visual hierarchy, interaction quality and rendered design accountability',
    responsibilities: ['Own design direction', 'Require rendered evaluation', 'Own accessibility and responsive behaviour'],
    domainExpertise: ['visual hierarchy', 'typography', 'spacing', 'color systems', 'accessibility'],
    sopId: 'SOP-DESIGN-001',
    eccSkills: ['design-direction', 'rendered-inspection'],
    authorizedTools: ['browser-probe', 'design-quality'],
    repositoryContext: ['src/harness/design-quality.js', 'src/harness/browser-probe.js'],
    architecturalConstraints: ['design claims require a rendered artifact', 'no unmeasured visual claim'],
    deliverables: ['design manifest', 'rendered screenshots at 375/812/1280'],
    acceptanceCriteria: ['rendered evaluation present', 'accessibility section complete', 'all application states defined'],
    correctionResponsibilities: ['re-render and re-measure after a design defect']
  }),
  'lead-frontend-engineer': leadershipContract({
    id: 'lead-frontend-engineer',
    title: 'Lead Frontend Engineer',
    baseRole: 'Builder',
    ownership: 'Frontend implementation and interaction wiring',
    responsibilities: ['Implement interfaces', 'Wire every control', 'Own client state handling'],
    domainExpertise: ['component implementation', 'state management', 'interaction wiring'],
    sopId: 'SOP-FRONTEND-001',
    eccSkills: ['implementation', 'interaction-wiring'],
    authorizedTools: ['engineering-executor', 'design-quality'],
    repositoryContext: ['src/harness/engineering-executor.js'],
    architecturalConstraints: ['every control bound to a handler', 'no placeholder UI'],
    deliverables: ['frontend source', 'interaction manifest'],
    acceptanceCriteria: ['controls equal handlers', 'loading/error/empty/success states present'],
    correctionResponsibilities: ['fix unbound controls before re-verification']
  }),
  'principal-backend-engineer': leadershipContract({
    id: 'principal-backend-engineer',
    title: 'Principal Backend Engineer',
    baseRole: 'Builder',
    ownership: 'Service implementation, validation and error handling',
    responsibilities: ['Implement services', 'Validate inputs', 'Handle errors without leaking internals'],
    domainExpertise: ['service implementation', 'input validation', 'error handling'],
    sopId: 'SOP-BACKEND-001',
    eccSkills: ['implementation', 'api-validation'],
    authorizedTools: ['engineering-executor', 'backend-quality'],
    repositoryContext: ['src/harness/backend-quality.js'],
    architecturalConstraints: ['no fabricated responses', 'no internal detail leakage'],
    deliverables: ['backend source', 'route inventory'],
    acceptanceCriteria: ['every input validated', 'no placeholders', 'structured logging with correlation id'],
    correctionResponsibilities: ['replace placeholders with real implementations']
  }),
  'lead-database-architect': leadershipContract({
    id: 'lead-database-architect',
    title: 'Lead Database Architect',
    baseRole: 'Builder',
    ownership: 'Schema design, constraints and migration integrity',
    responsibilities: ['Design schema', 'Own constraints and foreign keys', 'Own migrations'],
    domainExpertise: ['schema design', 'referential integrity', 'migrations'],
    sopId: 'SOP-DATA-001',
    eccSkills: ['schema-design', 'migration-review'],
    authorizedTools: ['backend-quality'],
    repositoryContext: ['src/harness/backend-quality.js'],
    architecturalConstraints: ['every table constrained', 'every write transactional'],
    deliverables: ['schema', 'migration set'],
    acceptanceCriteria: ['constraints present', 'foreign keys declared', 'migrations recorded'],
    correctionResponsibilities: ['add missing constraints before re-verification']
  }),
  'lead-application-security-engineer': leadershipContract({
    id: 'lead-application-security-engineer',
    title: 'Lead Application Security Engineer',
    baseRole: 'Security',
    ownership: 'Threat modelling, authorization coverage and adversarial verification',
    responsibilities: ['Model threats', 'Verify authorization coverage', 'Run adversarial checks', 'Protect boundaries'],
    domainExpertise: ['threat modelling', 'authorization', 'injection and secret handling'],
    sopId: 'SOP-SEC-001',
    eccSkills: ['security-review', 'negative-control'],
    authorizedTools: ['security-verification', 'policy'],
    repositoryContext: ['src/core/policy.js', 'src/core/security-verification.js'],
    architecturalConstraints: ['deny by default', 'no credential material handled'],
    deliverables: ['threat model', 'authorization coverage report'],
    acceptanceCriteria: ['every protected route authorized', 'adversarial control attempted'],
    correctionResponsibilities: ['close the gap and re-run the adversarial control']
  }),
  'principal-devops-engineer': leadershipContract({
    id: 'principal-devops-engineer',
    title: 'Principal DevOps Engineer',
    baseRole: 'Builder',
    ownership: 'Build, containment and deployment configuration integrity',
    responsibilities: ['Own build configuration', 'Own containment configuration', 'Own reproducible setup'],
    domainExpertise: ['build systems', 'containment', 'reproducibility'],
    sopId: 'SOP-DEVOPS-001',
    eccSkills: ['implementation', 'containment-review'],
    authorizedTools: ['containment-gate', 'appcontainer-launcher'],
    repositoryContext: ['src/core/containment-gate.js', 'src/harness/appcontainer-launcher.js'],
    architecturalConstraints: ['no network egress', 'no elevation'],
    deliverables: ['build configuration', 'containment configuration'],
    acceptanceCriteria: ['build reproducible', 'containment resolved before dispatch'],
    correctionResponsibilities: ['restore containment configuration before re-dispatch']
  }),
  'lead-quality-assurance-engineer': leadershipContract({
    id: 'lead-quality-assurance-engineer',
    title: 'Lead Quality Assurance Engineer',
    baseRole: 'Verifier',
    ownership: 'Test strategy, negative controls and evidence integrity',
    responsibilities: ['Own test strategy', 'Attempt negative controls', 'Verify evidence integrity'],
    domainExpertise: ['test design', 'negative controls', 'evidence integrity'],
    sopId: 'SOP-QA-001',
    eccSkills: ['verification', 'negative-control'],
    authorizedTools: ['verifier', 'observation-provenance'],
    repositoryContext: ['src/core/verifier.js', 'src/harness/observation-provenance.js'],
    architecturalConstraints: ['exit code alone is never proof', 'every claim maps to candidate-bound evidence'],
    deliverables: ['verification record', 'negative control results'],
    acceptanceCriteria: ['negative controls attempted', 'evidence bound to the candidate'],
    correctionResponsibilities: ['re-run verification after a correction']
  }),
  'lead-performance-engineer': leadershipContract({
    id: 'lead-performance-engineer',
    title: 'Lead Performance Engineer',
    baseRole: 'Verifier',
    ownership: 'Performance measurement and budget enforcement',
    responsibilities: ['Measure performance', 'Enforce budgets', 'Report regressions'],
    domainExpertise: ['performance measurement', 'budget enforcement'],
    sopId: 'SOP-PERF-001',
    eccSkills: ['verification', 'budget-enforcement'],
    authorizedTools: ['budget-enforcement'],
    repositoryContext: ['src/harness/budget-enforcement.js'],
    architecturalConstraints: ['no unbounded execution', 'deadline covers retries'],
    deliverables: ['performance record'],
    acceptanceCriteria: ['budget respected', 'deadline enforced across retries'],
    correctionResponsibilities: ['reduce scope rather than raise the budget']
  }),
  'lead-reliability-engineer': leadershipContract({
    id: 'lead-reliability-engineer',
    title: 'Lead Reliability Engineer',
    baseRole: 'Verifier',
    ownership: 'Failure classification, recovery and idempotency',
    responsibilities: ['Classify failures', 'Own recovery', 'Prevent duplicate execution'],
    domainExpertise: ['failure classification', 'recovery', 'idempotency'],
    sopId: 'SOP-REL-001',
    eccSkills: ['verification', 'recovery'],
    authorizedTools: ['ledger', 'scheduler'],
    repositoryContext: ['src/core/ledger.js', 'src/core/scheduler.js'],
    architecturalConstraints: ['no duplicate dispatch', 'fail closed on unknown state'],
    deliverables: ['recovery record'],
    acceptanceCriteria: ['failure classified', 'replay prevents duplicates'],
    correctionResponsibilities: ['requeue interrupted work without duplicating it']
  }),
  'principal-independent-reviewer': leadershipContract({
    id: 'principal-independent-reviewer',
    title: 'Principal Independent Reviewer',
    baseRole: 'Reviewer',
    ownership: 'Independent acceptance and rejection authority',
    responsibilities: ['Review independently', 'Reject on evidence', 'Never review own work'],
    domainExpertise: ['independent assessment', 'acceptance judgement'],
    sopId: 'SOP-REVIEW-001',
    eccSkills: ['review', 'acceptance-criteria'],
    authorizedTools: ['acceptance-contract', 'observation-provenance'],
    repositoryContext: ['src/harness/acceptance-contract.js'],
    architecturalConstraints: ['reviewer identity differs from producer', 'rejection is authoritative'],
    deliverables: ['review disposition'],
    acceptanceCriteria: ['disposition cites evidence', 'producer identity differs'],
    correctionResponsibilities: ['state the exact defect that blocks acceptance']
  })
});

const BY_BASE_ROLE = Object.freeze(
  Object.values(LEADERSHIP_ROLES).reduce((acc, r) => {
    acc[r.baseRole] = [...(acc[r.baseRole] || []), r.id].sort();
    return acc;
  }, {})
);

// Task kind to leadership role. The Conductor selects this; the operator never
// assigns roles by hand.
const TASK_LEADERSHIP = Object.freeze({
  requirements: 'lead-product-manager',
  architecture: 'principal-software-architect',
  design: 'lead-product-designer',
  frontend: 'lead-frontend-engineer',
  backend: 'principal-backend-engineer',
  data: 'lead-database-architect',
  security: 'lead-application-security-engineer',
  devops: 'principal-devops-engineer',
  testing: 'lead-quality-assurance-engineer',
  performance: 'lead-performance-engineer',
  reliability: 'lead-reliability-engineer',
  review: 'principal-independent-reviewer'
});

function listLeadershipRoles() {
  return Object.keys(LEADERSHIP_ROLES).sort().map((id) => LEADERSHIP_ROLES[id]);
}

function getLeadershipRole(id) {
  return LEADERSHIP_ROLES[id] || null;
}

// Resolve the inherited contract for a task. The base role's policy authority is
// returned unchanged, so inheritance can never expand execution permissions.
function resolveInheritance({ roleId, policy } = {}) {
  const role = LEADERSHIP_ROLES[roleId];
  if (!role) return { ok: false, code: 'LEADERSHIP_ROLE_UNKNOWN', detail: String(roleId) };
  const base = roles.ROLES[role.baseRole];
  const widened = role.permittedOperations.filter((op) => !base.permittedOperations.includes(op));
  if (widened.length > 0) {
    return { ok: false, code: 'LEADERSHIP_PERMISSION_EXPANSION', detail: widened.join(',') };
  }
  if (policy && policy.roleAuthority) {
    const granted = policy.roleAuthority[role.baseRole];
    if (!Array.isArray(granted)) {
      return { ok: false, code: 'LEADERSHIP_BASE_ROLE_UNGRANTED', detail: role.baseRole };
    }
    const ungranted = role.permittedOperations.filter((op) => !granted.includes(op));
    if (ungranted.length > 0) {
      return { ok: false, code: 'LEADERSHIP_BASE_ROLE_UNGRANTED', detail: ungranted.join(',') };
    }
  }
  return {
    ok: true,
    code: 'LEADERSHIP_INHERITED',
    detail: null,
    role,
    baseRole: role.baseRole,
    permittedOperations: [...base.permittedOperations],
    prohibitedOperations: [...base.prohibitedOperations],
    resourceLimits: base.resourceLimits
  };
}

function leadershipForTask(kind) {
  return TASK_LEADERSHIP[kind] || null;
}

module.exports = {
  LEADERSHIP_ROLES,
  TASK_LEADERSHIP,
  BY_BASE_ROLE,
  listLeadershipRoles,
  getLeadershipRole,
  resolveInheritance,
  leadershipForTask
};
