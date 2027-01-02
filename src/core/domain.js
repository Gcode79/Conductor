'use strict';

// Domain leadership registry: Leadership Inheritance (SOP-06 §7).
// Registry is data; matching is deterministic keyword scoring over declared
// domain tags. No network, no model calls - fully offline.
//
// A domain binds a step to the leading-role standard for its field: per
// spine role, the lead title (e.g. Lead Frontend Engineer, Head of Growth
// Marketing, Principal Researcher, Procurement Lead, Lead Web Designer,
// Lifecycle Marketing Lead, Principal Scalability Engineer), an excellence
// bar, signature practices, quality gates, and anti-patterns. Leadership
// raises the quality bar within existing authority; it never widens
// permitted operations, budgets, or spend/publish/send rights, and titles
// are task-scoped standards, not claimed credentials.
//
// Progressive disclosure (same pattern as capability playbooks): planning
// views (listDomains/matchDomains) return metadata only - id, name, tags,
// titles, related ids, leadershipVersion - never body fields. The body
// loads via loadLeadership only for a domain bound to a dispatching step.
// This slice is registry + validation only; prompt/runtime binding and Kilo
// wiring land in later slices. Spec: docs/LEADERSHIP-INHERITANCE-SPEC.md.

const { DESCRIPTORS: CAPABILITY_DESCRIPTORS } = require('./capability');

const FALLBACK_DOMAIN_ID = 'generalist-principal';
const ROLE_IDS = Object.freeze([
  'Conductor', 'Scout', 'Architect', 'Builder', 'Verifier', 'Reviewer', 'Security'
]);
const REQUIRED_TITLE_ROLES = Object.freeze(['Builder', 'Verifier', 'Reviewer']);
const AUTHORITY_NOTE = 'Leadership raises the quality bar within existing authority; '
  + 'it widens no permitted operations, budgets, or spend/publish/send rights '
  + 'and claims no credential.';

// F-07 single source: descriptor data lives in domain-descriptors.json
// (JSON-only values, loaded directly); this module freezes and serves
// it. Shape conformance against schemas/domain-leadership.schema.json
// is enforced in CI by scripts/validate-definitions.js.
const DOMAIN_DESCRIPTORS = Object.freeze(
  structuredClone(require('./domain-descriptors.json'))
);

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}
for (const d of DOMAIN_DESCRIPTORS) deepFreeze(d);

function tokenize(text) {
  return String(text || '').toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean);
}

function tagMatches(tag, token) {
  if (wordMatches(tag, token)) return true;
  return token.split('-').some((segment) => wordMatches(tag, segment));
}

function wordMatches(tag, word) {
  return word === tag || word === `${tag}s` || word === `${tag}es`;
}

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function scoreDescriptor(descriptor, tokens) {
  let score = 0;
  for (const tag of descriptor.tags) {
    if (tokens.some((t) => tagMatches(tag, t))) score += 1;
  }
  return score;
}

// Progressive disclosure: the metadata view carries everything planning may
// use (id, name, tags, titles, related ids) plus leadershipVersion - never
// body fields (excellenceBar, signaturePractices, qualityGates,
// antiPatterns). Bodies load separately via loadLeadership.
function domainMetadata(descriptor) {
  const meta = structuredClone(descriptor);
  meta.leadershipVersion = meta.version;
  delete meta.excellenceBar;
  delete meta.signaturePractices;
  delete meta.qualityGates;
  delete meta.antiPatterns;
  return meta;
}

function listDomains() {
  return DOMAIN_DESCRIPTORS.map(domainMetadata).sort(byId);
}

function domainById(domainId) {
  const d = DOMAIN_DESCRIPTORS.find((x) => x.id === domainId);
  return d ? domainMetadata(d) : null;
}

// Load the leadership body for a domain bound to a dispatching step. Deep
// copy (registry stays immutable); null for unknown ids - callers fail
// closed on explicit unknown domains.
function loadLeadership(domainId) {
  const d = DOMAIN_DESCRIPTORS.find((x) => x.id === domainId);
  if (!d) return null;
  return {
    id: d.id,
    name: d.name,
    version: d.version,
    fallback: d.fallback === true,
    titleByRole: structuredClone(d.titleByRole),
    excellenceBar: d.excellenceBar,
    signaturePractices: [...d.signaturePractices],
    qualityGates: [...d.qualityGates],
    antiPatterns: [...d.antiPatterns],
    relatedDomains: [...d.relatedDomains],
    relatedCapabilities: [...d.relatedCapabilities],
    authorityNote: AUTHORITY_NOTE
  };
}

// Deterministic domain matching (same discipline as capability scoring):
// planning-time metadata only. The fallback domain never scores (no tags);
// when nothing is selected, fallbackDomainId names it so planners bind the
// diagnosed generalist-principal profile instead of dead-ending.
function matchDomains({ text } = {}) {
  const tokens = tokenize(text);
  const scored = DOMAIN_DESCRIPTORS
    .filter((d) => !d.fallback)
    .map((d) => ({ d, score: scoreDescriptor(d, tokens) }))
    .sort((a, b) => (b.score - a.score) || byId(a.d, b.d));
  const selected = scored.filter((s) => s.score > 0).map((s) => domainMetadata(s.d));
  const omitted = scored
    .filter((s) => s.score === 0)
    .map((s) => ({ id: s.d.id, reason: tokens.length ? 'no tag overlap with intent' : 'empty intent' }));
  return {
    selected,
    omitted,
    fallbackDomainId: selected.length ? null : FALLBACK_DOMAIN_ID
  };
}

function nonEmptyStrings(value) {
  return Array.isArray(value) && value.every((v) => typeof v === 'string' && v.trim().length > 0);
}

// SOP-06 §7 conformance for one descriptor. Returns issue strings; an empty
// array means conformant. Resolvability of related ids is checked by
// validateDomainLeaderships against the full registry.
function validateDomainLeadership(descriptor) {
  const issues = [];
  if (!descriptor || typeof descriptor !== 'object') return ['descriptor: not an object'];
  const id = descriptor.id;
  const at = (msg) => issues.push(`${id || '(missing id)'}: ${msg}`);

  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) at('id must be a kebab-case string');
  if (typeof descriptor.name !== 'string' || !descriptor.name.trim()) at('name is required');
  if (!Number.isInteger(descriptor.version) || descriptor.version < 1) {
    at('version must be a positive integer');
  }
  if (!Array.isArray(descriptor.tags) || descriptor.tags.some((t) => typeof t !== 'string' || !t)) {
    at('tags must be an array of non-empty strings');
  } else if (descriptor.fallback !== true && descriptor.tags.length === 0) {
    at('tags must be non-empty for non-fallback domains');
  }

  const titles = descriptor.titleByRole;
  if (!titles || typeof titles !== 'object' || Array.isArray(titles)) {
    at('titleByRole must be an object keyed by spine role');
  } else {
    for (const role of Object.keys(titles)) {
      if (!ROLE_IDS.includes(role)) at(`titleByRole key "${role}" is not a spine role`);
      if (typeof titles[role] !== 'string' || !titles[role].trim()) {
        at(`titleByRole.${role} must be a non-empty title`);
      }
    }
    for (const role of REQUIRED_TITLE_ROLES) {
      if (!titles[role]) at(`titleByRole must carry a lead title for ${role}`);
    }
  }

  if (typeof descriptor.excellenceBar !== 'string' || descriptor.excellenceBar.trim().length < 40) {
    at('excellenceBar must be at least 40 characters');
  }
  if (!nonEmptyStrings(descriptor.signaturePractices) || descriptor.signaturePractices.length !== 5) {
    at('signaturePractices must be exactly 5 non-empty strings');
  }
  if (!nonEmptyStrings(descriptor.qualityGates) || descriptor.qualityGates.length < 3) {
    at('qualityGates must be at least 3 non-empty strings');
  }
  if (!nonEmptyStrings(descriptor.antiPatterns) || descriptor.antiPatterns.length !== 3) {
    at('antiPatterns must be exactly 3 non-empty strings');
  }
  if (!Array.isArray(descriptor.relatedDomains)
    || descriptor.relatedDomains.some((r) => typeof r !== 'string' || !r)) {
    at('relatedDomains must be an array of domain ids');
  }
  if (!Array.isArray(descriptor.relatedCapabilities)
    || descriptor.relatedCapabilities.some((r) => typeof r !== 'string' || !r)) {
    at('relatedCapabilities must be an array of capability ids');
  }
  if (descriptor.fallback !== undefined && typeof descriptor.fallback !== 'boolean') {
    at('fallback must be a boolean when present');
  }
  return issues;
}

// Full-registry conformance: per-descriptor rules plus duplicate ids,
// related-domain/capability resolvability, and exactly one fallback.
function validateDomainLeaderships() {
  const issues = [];
  const ids = new Set();
  for (const d of DOMAIN_DESCRIPTORS) {
    issues.push(...validateDomainLeadership(d));
    if (ids.has(d.id)) issues.push(`${d.id}: duplicate domain id`);
    ids.add(d.id);
  }
  const capabilityIds = new Set(CAPABILITY_DESCRIPTORS.map((c) => c.id));
  let fallbacks = 0;
  for (const d of DOMAIN_DESCRIPTORS) {
    if (d.fallback === true) fallbacks += 1;
    for (const rel of d.relatedDomains) {
      if (rel === d.id) issues.push(`${d.id}: relatedDomains must not reference itself`);
      else if (!ids.has(rel)) issues.push(`${d.id}: relatedDomains references unknown domain "${rel}"`);
    }
    for (const rel of d.relatedCapabilities) {
      if (!capabilityIds.has(rel)) issues.push(`${d.id}: relatedCapabilities references unknown capability "${rel}"`);
    }
  }
  if (fallbacks !== 1) issues.push(`registry: expected exactly 1 fallback domain, found ${fallbacks}`);
  const fb = DOMAIN_DESCRIPTORS.find((d) => d.fallback === true);
  if (fb && fb.id !== FALLBACK_DOMAIN_ID) {
    issues.push(`registry: fallback domain must be "${FALLBACK_DOMAIN_ID}", found "${fb.id}"`);
  }
  return { ok: issues.length === 0, issues };
}

module.exports = {
  DOMAIN_DESCRIPTORS,
  DESCRIPTORS: DOMAIN_DESCRIPTORS,
  FALLBACK_DOMAIN_ID,
  ROLE_IDS,
  AUTHORITY_NOTE,
  listDomains,
  domainById,
  domainMetadata,
  loadLeadership,
  matchDomains,
  validateDomainLeadership,
  validateDomainLeaderships
};
