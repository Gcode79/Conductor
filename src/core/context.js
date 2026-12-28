'use strict';

// Operating contexts (SOP-07 §2): named run modes - develop (build &
// verify), research (discover & cite), review (adversarial audit). A context
// selects priorities, favored operations, and evidence expectations; it
// never widens authority. Registry is data; selection is explicit
// (caller-supplied contextId) or derived deterministically from the intent
// category. No network, no model calls - fully offline.
//
// Progressive disclosure (same pattern as capabilities/domains): planning
// views carry metadata (priorities, favored operations, evidence
// expectations) plus contextVersion; the guidance body loads via
// loadContext only for the context bound to a dispatching step.

const CONTEXT_DESCRIPTORS = Object.freeze([
  {
    id: 'develop',
    name: 'Develop (build & verify)',
    version: 1,
    guidance: 'Build the change in the smallest verifiable increments, prove it with executed tests and negative controls, and review the exact candidate bytes before acceptance.',
    priorities: [
      'Correctness proven by executed tests over producer assertions',
      'Smallest verifiable change; no unrelated refactors',
      'Failure paths handled deliberately alongside the happy path'
    ],
    favoredOperations: ['plan', 'implement_synthetic', 'verify', 'negative_control', 'review'],
    evidenceExpectations: ['artifact_produced', 'test_executed', 'negative_control_attempted']
  },
  {
    id: 'research',
    name: 'Research (discover & cite)',
    version: 1,
    guidance: 'Discover evidence before deciding: prefer primary sources, date fast-moving facts, separate facts from inferences, and report negative results instead of hiding them.',
    priorities: [
      'Primary-source quality over summary convenience',
      'Every material claim retraceable to an opened source',
      'Alternatives considered, including the do-nothing option'
    ],
    favoredOperations: ['discover', 'plan', 'review'],
    evidenceExpectations: ['source_cited', 'direction_rationale']
  },
  {
    id: 'review',
    name: 'Review (adversarial audit)',
    version: 1,
    guidance: 'Audit adversarially: try to falsify claims with negative controls and refutation attempts, report findings with locations and severity rationale, and let unverifiable findings remain blocking.',
    priorities: [
      'Falsification attempted before acceptance is recommended',
      'Findings located, severity-rated, and refutation-tested',
      'Independent re-derivation over producer assertions'
    ],
    favoredOperations: ['evaluate_policy', 'verify', 'negative_control', 'review'],
    evidenceExpectations: ['finding_with_location', 'negative_control_attempted', 'verification_methodology']
  }
]);

// Deterministic intent-category -> operating-context mapping. Categories not
// listed (implementation/design/question) run in develop, the default mode.
const CONTEXT_FOR_CATEGORY = Object.freeze({
  research: 'research',
  verification: 'review',
  security: 'review'
});
const DEFAULT_CONTEXT_ID = 'develop';

const KNOWN_OPERATIONS = Object.freeze(new Set([
  'delegate', 'authorize', 'recover', 'compose_team', 'accept',
  'discover', 'read_synthetic', 'plan', 'define_criteria',
  'implement_synthetic', 'verify', 'negative_control', 'review', 'reject',
  'evaluate_policy', 'protect_boundary'
]));

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}
for (const d of CONTEXT_DESCRIPTORS) deepFreeze(d);

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function contextMetadata(descriptor) {
  const meta = structuredClone(descriptor);
  meta.contextVersion = meta.version;
  delete meta.guidance;
  return meta;
}

function listContexts() {
  return CONTEXT_DESCRIPTORS.map(contextMetadata).sort(byId);
}

function contextById(contextId) {
  const d = CONTEXT_DESCRIPTORS.find((x) => x.id === contextId);
  return d ? contextMetadata(d) : null;
}

// Full context body for a bound step; deep copy, null for unknown ids.
function loadContext(contextId) {
  const d = CONTEXT_DESCRIPTORS.find((x) => x.id === contextId);
  return d ? structuredClone(d) : null;
}

function contextForCategory(category) {
  return CONTEXT_FOR_CATEGORY[category] || DEFAULT_CONTEXT_ID;
}

function nonEmptyStrings(value) {
  return Array.isArray(value) && value.every((v) => typeof v === 'string' && v.trim().length > 0);
}

// SOP-07 conformance for one descriptor. Returns issue strings.
function validateContext(descriptor) {
  const issues = [];
  if (!descriptor || typeof descriptor !== 'object') return ['descriptor: not an object'];
  const id = descriptor.id;
  const at = (msg) => issues.push(`${id || '(missing id)'}: ${msg}`);
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) at('id must be a kebab-case string');
  if (typeof descriptor.name !== 'string' || !descriptor.name.trim()) at('name is required');
  if (!Number.isInteger(descriptor.version) || descriptor.version < 1) {
    at('version must be a positive integer');
  }
  if (typeof descriptor.guidance !== 'string' || descriptor.guidance.trim().length < 40) {
    at('guidance must be at least 40 characters');
  }
  if (!nonEmptyStrings(descriptor.priorities) || descriptor.priorities.length < 3) {
    at('priorities must be at least 3 non-empty strings');
  }
  if (!Array.isArray(descriptor.favoredOperations) || descriptor.favoredOperations.length === 0) {
    at('favoredOperations must be a non-empty array');
  } else {
    for (const op of descriptor.favoredOperations) {
      if (!KNOWN_OPERATIONS.has(op)) at(`favoredOperations contains unknown operation "${op}"`);
    }
  }
  if (!nonEmptyStrings(descriptor.evidenceExpectations) || descriptor.evidenceExpectations.length < 2) {
    at('evidenceExpectations must be at least 2 non-empty strings');
  }
  return issues;
}

function validateContexts() {
  const issues = [];
  const ids = new Set();
  for (const d of CONTEXT_DESCRIPTORS) {
    issues.push(...validateContext(d));
    if (ids.has(d.id)) issues.push(`${d.id}: duplicate context id`);
    ids.add(d.id);
  }
  for (const required of ['develop', 'research', 'review']) {
    if (!ids.has(required)) issues.push(`registry: required context "${required}" missing`);
  }
  for (const [category, contextId] of Object.entries(CONTEXT_FOR_CATEGORY)) {
    if (!ids.has(contextId)) issues.push(`category map: "${category}" -> unknown context "${contextId}"`);
  }
  if (!ids.has(DEFAULT_CONTEXT_ID)) issues.push(`registry: default context "${DEFAULT_CONTEXT_ID}" missing`);
  return { ok: issues.length === 0, issues };
}

module.exports = {
  CONTEXT_DESCRIPTORS,
  CONTEXT_FOR_CATEGORY,
  DEFAULT_CONTEXT_ID,
  listContexts,
  contextById,
  contextMetadata,
  loadContext,
  contextForCategory,
  validateContext,
  validateContexts
};
