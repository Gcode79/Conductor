'use strict';

// Task-specific acceptance contract (Phase 6).
//
// The contract is created before implementation and is immutable. Scoring is
// deterministic: each dimension is computed from counted observations, never from
// a subjective assertion. A critical functional, security or requirement failure
// blocks acceptance at any aggregate score, and the implementing model can never
// accept its own work.

const PREMIUM_TARGET = 95;

const DIMENSIONS = Object.freeze([
  Object.freeze({ id: 'visual', weight: 20, label: 'Visual design and user experience' }),
  Object.freeze({ id: 'frontend', weight: 15, label: 'Frontend engineering' }),
  Object.freeze({ id: 'backend', weight: 15, label: 'Backend engineering' }),
  Object.freeze({ id: 'functional', weight: 15, label: 'Functional completeness' }),
  Object.freeze({ id: 'architecture', weight: 10, label: 'Architecture and maintainability' }),
  Object.freeze({ id: 'security', weight: 10, label: 'Security and data integrity' }),
  Object.freeze({ id: 'performance', weight: 5, label: 'Performance and reliability' }),
  Object.freeze({ id: 'testing', weight: 5, label: 'Testing and verification' }),
  Object.freeze({ id: 'accessibility', weight: 5, label: 'Accessibility and responsiveness' })
]);

const BLOCKING_DIMENSIONS = Object.freeze(['functional', 'security']);

function createContract({ taskId, requirements } = {}) {
  if (!Array.isArray(requirements) || requirements.length === 0) {
    return { ok: false, code: 'CONTRACT_NO_REQUIREMENTS', detail: 'a contract needs at least one requirement' };
  }
  return Object.freeze({
    ok: true,
    code: 'CONTRACT_CREATED',
    taskId: typeof taskId === 'string' ? taskId : null,
    requirements: Object.freeze([...requirements]),
    dimensions: DIMENSIONS,
    target: PREMIUM_TARGET,
    blockingDimensions: BLOCKING_DIMENSIONS
  });
}

function scoreDimension(def, observed) {
  if (!observed || typeof observed !== 'object') {
    return { id: def.id, weight: def.weight, measured: false, score: null, weighted: 0, met: 0, total: 0 };
  }
  const met = observed.criteriaMet;
  const total = observed.criteriaTotal;
  if (!Number.isInteger(met) || !Number.isInteger(total) || met < 0 || total < 0 || met > total) {
    return { id: def.id, weight: def.weight, measured: false, score: null, weighted: 0, met: 0, total: 0, invalid: true };
  }
  if (total === 0) {
    return { id: def.id, weight: def.weight, measured: false, score: null, weighted: 0, met: 0, total: 0 };
  }
  const score = (met / total) * 100;
  return { id: def.id, weight: def.weight, measured: true, score, weighted: (score * def.weight) / 100, met, total };
}

function score(observed = {}, options = {}) {
  const dimensions = {};
  let invalid = false;
  let unmeasured = false;
  let total = 0;

  for (const def of DIMENSIONS) {
    const d = scoreDimension(def, observed[def.id]);
    if (d.invalid) invalid = true;
    if (!d.measured) unmeasured = true;
    dimensions[def.id] = d;
    total += d.weighted;
  }

  const aggregate = Math.round(total * 100) / 100;
  const criticalFailures = Array.isArray(options.criticalFailures) ? options.criticalFailures : [];
  const blockers = criticalFailures.map((f) => ({
    id: f.id,
    dimension: f.dimension,
    detail: f.detail,
    blocking: true
  }));

  const base = { score: aggregate, target: PREMIUM_TARGET, dimensions, blockers, criticalFailures: blockers.length };

  if (invalid) return { ...base, accepted: false, code: 'ACCEPTANCE_INPUT_INVALID' };
  if (unmeasured) return { ...base, accepted: false, code: 'ACCEPTANCE_UNMEASURED' };
  if (blockers.length > 0) return { ...base, accepted: false, code: 'ACCEPTANCE_BLOCKED' };

  // Independence: the producer may never accept its own work, and only a
  // Reviewer identity carries acceptance authority.
  const producer = options.producerIdentityHash;
  const reviewer = options.reviewerIdentityHash;
  if (producer !== undefined || reviewer !== undefined) {
    if (!producer || !reviewer) return { ...base, accepted: false, code: 'ACCEPTANCE_SELF_REVIEW' };
    if (producer === reviewer) return { ...base, accepted: false, code: 'ACCEPTANCE_SELF_REVIEW' };
    if (options.reviewerRole !== 'Reviewer') {
      return { ...base, accepted: false, code: 'ACCEPTANCE_REVIEWER_UNAUTHORIZED' };
    }
  }

  if (aggregate < PREMIUM_TARGET) return { ...base, accepted: false, code: 'ACCEPTANCE_BELOW_TARGET' };
  return { ...base, accepted: true, code: 'ACCEPTANCE_ACCEPTED' };
}

module.exports = {
  DIMENSIONS,
  BLOCKING_DIMENSIONS,
  PREMIUM_TARGET,
  createContract,
  score
};
