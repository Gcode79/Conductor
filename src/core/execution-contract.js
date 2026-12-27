'use strict';

// Pre-execution professional execution contract.
//
// The contract is assembled BEFORE dispatch and handed to the adapter, so an
// agent receives its professional role, its SOP, the actual ECC skill
// instructions and the optimized task context before it executes. It is bound to
// the run, the step and the dispatch attempt by a digest over its own content, so
// a contract from another run cannot be substituted.
//
// The contract carries no new permissions: the leadership role's permitted
// operations are checked to be a subset of the base role's, and the base role
// remains the authorization boundary the policy engine evaluates.

const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const leadership = require('./leadership');
const roles = require('./roles');
const sopRegistry = require('./sop-registry');
const skillActivation = require('./skill-activation');

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function sopSnapshot(sop) {
  return {
    id: sop.id,
    version: sop.version,
    ...Object.fromEntries(sopRegistry.MANDATORY_FIELDS.map(field =>
      [field, Array.isArray(sop[field]) ? [...sop[field]] : sop[field]]))
  };
}

function digestOf(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value), 'utf8').digest('hex');
}

// Task-kind classification. The Conductor derives the professional discipline
// from the assignment itself; the operator never assigns a role by hand.
const CAPABILITY_KIND = Object.freeze({
  'design-direction': 'design',
  'security-review': 'security',
  'dependency-audit': 'devops',
  'implementation': 'backend',
  'research-discovery': 'requirements',
  'verification': 'testing'
});

const IMPLEMENTATION_HINTS = Object.freeze([
  { kind: 'frontend', words: ['react', 'frontend', 'front-end', 'ui', 'css', 'component', 'dashboard', 'responsive', 'accessibility', 'browser'] },
  { kind: 'data', words: ['postgres', 'postgresql', 'schema', 'migration', 'database', 'sql', 'index', 'normalized', 'table'] },
  { kind: 'devops', words: ['ci', 'pipeline', 'deploy', 'deployment', 'docker', 'container', 'infrastructure', 'release'] },
  { kind: 'performance', words: ['performance', 'latency', 'throughput', 'profil', 'benchmark'] },
  { kind: 'reliability', words: ['reliability', 'retry', 'failover', 'resilience', 'slo', 'observability'] }
]);

function words(text) {
  return new Set(String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1));
}

const BASE_KIND = Object.freeze({
  Conductor: 'requirements',
  Scout: 'requirements',
  Architect: 'architecture',
  Builder: 'backend',
  Verifier: 'testing',
  Reviewer: 'review',
  Security: 'security'
});

// Classify the professional discipline of a step. Ambiguous multidisciplinary
// assignments return a decomposition request rather than silently picking an
// unrelated role.
function classifyTaskKind({ capabilityId, text, kind, baseRole } = {}) {
  if (typeof kind === 'string' && leadership.leadershipForTask(kind)) {
    return { ok: true, code: 'TASK_KIND_DECLARED', kind, detail: null };
  }
  const base = CAPABILITY_KIND[capabilityId] || null;
  // A non-Builder dispatch role carries its own discipline: a Verifier verifies
  // and a Reviewer reviews, whatever generic capability routed the step.
  if (baseRole && baseRole !== 'Builder' && BASE_KIND[baseRole]) {
    return { ok: true, code: 'TASK_KIND_BASE_ROLE', kind: BASE_KIND[baseRole], detail: null };
  }
  if (!base) {
    const fallback = BASE_KIND[baseRole];
    if (fallback) {
      return { ok: true, code: 'TASK_KIND_BASE_ROLE', kind: fallback, detail: null };
    }
    return { ok: false, code: 'TASK_KIND_UNRESOLVED', kind: null, detail: `capability ${capabilityId} has no discipline` };
  }
  if (base !== 'backend') {
    return { ok: true, code: 'TASK_KIND_CLASSIFIED', kind: base, detail: null };
  }
  const w = words(text);
  const matched = IMPLEMENTATION_HINTS.filter((h) => h.words.some((x) => w.has(x)));
  if (matched.length > 1) {
    return {
      ok: false,
      code: 'TASK_DECOMPOSITION_REQUIRED',
      kind: null,
      detail: `implementation spans ${matched.map((m) => m.kind).join(',')}`
    };
  }
  if (matched.length === 1) {
    return { ok: true, code: 'TASK_KIND_CLASSIFIED', kind: matched[0].kind, detail: null };
  }
  return { ok: true, code: 'TASK_KIND_CLASSIFIED', kind: 'backend', detail: null };
}

// Context optimization must never remove a mandatory instruction. Optional
// context is trimmed to the budget; mandatory skill instructions and SOP stages
// are always retained in full.
function optimizeContext({ mandatory, optional, budgetBytes } = {}) {
  const mandatoryList = Array.isArray(mandatory) ? mandatory : [];
  const optionalList = Array.isArray(optional) ? optional : [];
  const kept = [...mandatoryList];
  const dropped = [];
  let used = kept.reduce((a, s) => a + Buffer.byteLength(String(s), 'utf8'), 0);
  if (budgetBytes !== undefined && (!Number.isSafeInteger(budgetBytes) || budgetBytes <= 0)) {
    return { ok: false, code: 'CONTEXT_BUDGET_INVALID', context: kept, dropped: [...optionalList], bytes: used, mandatoryRetained: mandatoryList.length };
  }
  const budget = budgetBytes === undefined ? Infinity : budgetBytes;
  if (used > budget) {
    return { ok: false, code: 'MANDATORY_CONTEXT_BUDGET_EXCEEDED', context: kept, dropped: [...optionalList], bytes: used, mandatoryRetained: mandatoryList.length };
  }
  for (const item of optionalList) {
    const size = Buffer.byteLength(String(item), 'utf8');
    if (used + size > budget) {
      dropped.push(item);
      continue;
    }
    kept.push(item);
    used += size;
  }
  return { ok: true, code: 'CONTEXT_OPTIMIZED', context: kept, dropped, bytes: used, mandatoryRetained: mandatoryList.length };
}

function assembleContract({ runId, stepId, attempt, invocationId, baseRole, kind, sop, policy, text, capabilityId, budgetBytes } = {}) {
  if (typeof runId !== 'string' || runId.length === 0) {
    return { ok: false, code: 'CONTRACT_RUN_ID_REQUIRED', detail: null, contract: null };
  }
  if (typeof stepId !== 'string' || stepId.length === 0) {
    return { ok: false, code: 'CONTRACT_STEP_ID_REQUIRED', detail: null, contract: null };
  }
  const classified = classifyTaskKind({ capabilityId, text, kind, baseRole });
  if (!classified.ok) {
    return { ok: false, code: classified.code, detail: classified.detail, contract: null };
  }
  const leadershipRoleId = leadership.leadershipForTask(classified.kind);
  if (!leadershipRoleId) {
    return { ok: false, code: 'LEADERSHIP_ROLE_UNKNOWN', detail: classified.kind, contract: null };
  }
  const inherited = leadership.resolveInheritance({ roleId: leadershipRoleId });
  if (!inherited.ok) {
    return { ok: false, code: inherited.code, detail: inherited.detail, contract: null };
  }
  // Professional discipline carries expertise, not another logical role's
  // authority. Scout/Conductor may inherit product leadership, for example,
  // without acquiring Architect operations. Use the actual dispatch role and
  // its policy grant, never the specialization's logical authority.
  const dispatchRole = roles.ROLES[baseRole];
  if (!dispatchRole) {
    return { ok: false, code: 'LEADERSHIP_BASE_ROLE_UNKNOWN', detail: String(baseRole), contract: null };
  }
  const granted = policy && policy.roleAuthority ? policy.roleAuthority[baseRole] : dispatchRole.permittedOperations;
  if (!Array.isArray(granted)) {
    return { ok: false, code: 'LEADERSHIP_BASE_ROLE_UNGRANTED', detail: baseRole, contract: null };
  }
  const dispatchOperations = dispatchRole.permittedOperations.filter(op => granted.includes(op));
  if (!dispatchOperations.length) {
    return { ok: false, code: 'LEADERSHIP_BASE_ROLE_UNGRANTED', detail: baseRole, contract: null };
  }
  const prohibited = Array.isArray(policy && policy.prohibitedOperations) ? policy.prohibitedOperations : [];
  const claimedProhibited = dispatchOperations.filter(op => prohibited.includes(op));
  if (claimedProhibited.length > 0) {
    return {
      ok: false,
      code: 'LEADERSHIP_PERMISSION_EXPANSION',
      detail: `${leadershipRoleId} claims prohibited ${claimedProhibited.join(',')}`,
      contract: null
    };
  }
  const registeredSop = sopRegistry.getSop(inherited.role.sopId);
  if (!registeredSop) {
    return { ok: false, code: 'SOP_MISSING', detail: leadershipRoleId, contract: null };
  }
  if (sop !== undefined && !isDeepStrictEqual(sop, registeredSop)) {
    return { ok: false, code: 'SOP_CONTRACT_MISMATCH', detail: leadershipRoleId, contract: null };
  }
  sop = registeredSop;
  const activation = skillActivation.activateSkills(sop.mandatorySkills);
  if (!activation.ok) {
    return { ok: false, code: activation.code, detail: activation.detail, contract: null, missing: activation.missing };
  }
  const mandatoryContext = [
    ...activation.activated.map((s) => `SKILL ${s.requestedAs} [${s.digest}]\n${s.instructions}`),
    ...sop.executionStages.map((s) => `STAGE ${s}`),
    ...sop.qualityRequirements.map((q) => `QUALITY ${q}`),
    ...sop.acceptanceCriteria.map((a) => `ACCEPT ${a}`),
    ...sop.handoffRequirements.map((h) => `HANDOFF ${h}`),
    ...inherited.role.architecturalConstraints.map((c) => `CONSTRAINT ${c}`)
  ];
  const optionalContext = [
    ...inherited.role.repositoryContext.map((r) => `REPO ${r}`)
  ];
  const optimized = optimizeContext({ mandatory: mandatoryContext, optional: optionalContext, budgetBytes });
  if (!optimized.ok) return { ok: false, code: optimized.code, detail: String(optimized.bytes), contract: null };

  const body = {
    runId,
    stepId,
    attempt: Number.isInteger(attempt) ? attempt : 1,
    invocationId: invocationId || `${stepId}-try${attempt || 1}`,
    baseRole,
    taskKind: classified.kind,
    leadershipRole: {
      id: inherited.role.id,
      title: inherited.role.title,
      ownership: inherited.role.ownership,
      responsibilities: [...inherited.role.responsibilities],
      domainExpertise: [...inherited.role.domainExpertise],
      deliverables: [...inherited.role.deliverables],
      acceptanceCriteria: [...inherited.role.acceptanceCriteria],
      correctionResponsibilities: [...inherited.role.correctionResponsibilities],
      authorizedTools: [...inherited.role.authorizedTools],
      permittedOperations: [...dispatchOperations]
    },
    sop: sopSnapshot(sop),
    skills: activation.activated.map((s) => ({ name: s.requestedAs, digest: s.digest, bytes: s.bytes })),
    skillActivationDigest: skillActivation.activationDigest(activation.activated),
    context: optimized.context,
    contextDropped: optimized.dropped.length
  };
  const contract = deepFreeze({ ...body, digest: digestOf(body) });
  return { ok: true, code: 'CONTRACT_ASSEMBLED', detail: null, contract, skills: activation.activated };
}

// Verify a contract handed back by an adapter is the one this runtime issued for
// this run, step and attempt.
function verifyContract({ contract, runId, stepId, attempt } = {}) {
  if (!contract || typeof contract !== 'object') {
    return { ok: false, code: 'CONTRACT_MISSING', detail: null };
  }
  if (contract.runId !== runId || contract.stepId !== stepId) {
    return { ok: false, code: 'CONTRACT_RUN_MISMATCH', detail: `${contract.runId}/${contract.stepId}` };
  }
  if (Number.isInteger(attempt) && contract.attempt !== attempt) {
    return { ok: false, code: 'CONTRACT_ATTEMPT_MISMATCH', detail: String(contract.attempt) };
  }
  const { digest, ...body } = contract;
  if (digestOf(body) !== digest) {
    return { ok: false, code: 'CONTRACT_DIGEST_MISMATCH', detail: null };
  }
  const role = leadership.getLeadershipRole(leadership.leadershipForTask(contract.taskKind));
  const dispatch = roles.ROLES[contract.baseRole];
  if (!role || !dispatch || !contract.leadershipRole || contract.leadershipRole.id !== role.id
      || !Array.isArray(contract.leadershipRole.permittedOperations)
      || contract.leadershipRole.permittedOperations.some(op => !dispatch.permittedOperations.includes(op))) {
    return { ok: false, code: 'CONTRACT_ROLE_MISMATCH', detail: null };
  }
  const registeredSop = sopRegistry.getSop(role.sopId);
  if (!registeredSop || !isDeepStrictEqual(contract.sop, sopSnapshot(registeredSop))) {
    return { ok: false, code: 'SOP_CONTRACT_MISMATCH', detail: null };
  }
  // This is structural integrity and registry consistency, not a signature or
  // authentication of an attacker-generated digest.
  return { ok: true, code: 'CONTRACT_VERIFIED', detail: null };
}

// The disciplines an ambiguous implementation assignment decomposes into, in
// dependency order: data and contract first, then the surfaces that consume them.
const DECOMPOSITION_ORDER = Object.freeze(['data', 'backend', 'frontend', 'devops']);

function decompositionKinds({ text, capabilityId } = {}) {
  const w = words(text);
  const matched = IMPLEMENTATION_HINTS
    .filter((h) => h.words.some((x) => w.has(x)))
    .map((h) => h.kind)
    .filter((k) => DECOMPOSITION_ORDER.includes(k));
  const unique = [...new Set(matched)];
  if (unique.length === 0) return [];
  return DECOMPOSITION_ORDER.filter((k) => unique.includes(k));
}

module.exports = {
  CAPABILITY_KIND,
  IMPLEMENTATION_HINTS,
  DECOMPOSITION_ORDER,
  digestOf,
  classifyTaskKind,
  decompositionKinds,
  optimizeContext,
  assembleContract,
  verifyContract
};
