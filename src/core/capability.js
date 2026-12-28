'use strict';

// Capability registry: deterministic descriptor matching.
// Registry is data; matching is keyword scoring over declared capability tags.
// No network, no model calls - fully offline.

const DESCRIPTORS = Object.freeze([
  {
    id: 'design-direction',
    name: 'Premium design direction',
    tags: ['design', 'visual', 'ui', 'ux', 'interface', 'premium', 'direction', 'creative'],
    requiredRoles: ['Scout', 'Architect', 'Reviewer'],
    permittedOperations: ['discover', 'plan', 'review'],
    riskTags: ['low'],
    evidenceContract: {
      requiredClaims: [
        { claimType: 'direction_rationale', minEvidence: 1 },
        { claimType: 'rendered_inspection', minEvidence: 1 }
      ]
    }
  },
  {
    id: 'security-review',
    name: 'Security review',
    tags: ['security', 'injection', 'vulnerab', 'secret', 'audit', 'auth', 'xss', 'csrf'],
    requiredRoles: ['Security', 'Verifier', 'Reviewer'],
    permittedOperations: ['evaluate_policy', 'verify', 'review'],
    riskTags: ['high'],
    evidenceContract: {
      requiredClaims: [
        { claimType: 'finding_with_location', minEvidence: 1 },
        { claimType: 'negative_control_attempted', minEvidence: 1 }
      ]
    }
  },
  {
    id: 'dependency-audit',
    name: 'Dependency and licensing audit',
    tags: ['dependency', 'licens', 'provenance', 'third-party', 'attribution'],
    requiredRoles: ['Scout', 'Security', 'Reviewer'],
    permittedOperations: ['discover', 'evaluate_policy', 'review'],
    riskTags: ['medium'],
    evidenceContract: {
      requiredClaims: [
        { claimType: 'license_identified', minEvidence: 1 },
        { claimType: 'attribution_recorded', minEvidence: 1 }
      ]
    }
  },
  {
    id: 'implementation',
    name: 'Synthetic implementation',
    tags: ['implement', 'function', 'parser', 'code', 'build', 'feature'],
    requiredRoles: ['Builder', 'Verifier'],
    permittedOperations: ['implement_synthetic', 'verify', 'review'],
    riskTags: ['low'],
    evidenceContract: {
      requiredClaims: [
        { claimType: 'artifact_produced', minEvidence: 1 },
        { claimType: 'test_executed', minEvidence: 1 }
      ]
    }
  },
  {
    id: 'research-discovery',
    name: 'Research and evidence discovery',
    tags: ['research', 'investigate', 'market', 'compare', 'landscape'],
    requiredRoles: ['Scout', 'Reviewer'],
    permittedOperations: ['discover', 'review'],
    riskTags: ['low'],
    evidenceContract: {
      requiredClaims: [{ claimType: 'source_cited', minEvidence: 1 }]
    }
  },
  {
    id: 'verification',
    name: 'Verification and acceptance',
    tags: ['verify', 'test', 'acceptance', 'evidence', 'validat', 'control'],
    requiredRoles: ['Verifier', 'Reviewer'],
    permittedOperations: ['verify', 'negative_control', 'review'],
    riskTags: ['medium'],
    evidenceContract: {
      requiredClaims: [
        { claimType: 'verification_methodology', minEvidence: 1 },
        { claimType: 'negative_control_attempted', minEvidence: 1 }
      ]
    }
  }
]);

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}
for (const d of DESCRIPTORS) deepFreeze(d);

function tokenize(text) {
  return String(text || '').toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean);
}

// Tags are matched as whole words or recognised inflections of the tag
// (design/designs/designing, license/licensed), plus an explicit stem list
// for tags that are deliberately truncated prefixes (vulnerab-, licens-,
// validat-, auth-, implement-). An earlier raw startsWith rule matched
// "secretary" to `secret` and "testify" to `test`.
const STEM_TAGS = new Set(['vulnerab', 'licens', 'validat', 'auth', 'implement']);
const INFLECTIONS = ['ation', 'ations', 'ment', 'ments', 'ity', 'ies', 'ing', 'ers', 'es', 'ed', 'ly', 'er', 'e', 'd', 's'];
function tagMatchesWord(tag, word) {
  if (word.length < 3) return false;
  if (word === tag) return true;
  if (STEM_TAGS.has(tag) && word.startsWith(tag)) return true;
  if (tag === 'verify' && word.startsWith('verifi')) return true;
  if (!word.startsWith(tag)) return false;
  const remainder = word.slice(tag.length);
  return INFLECTIONS.some((suf) => remainder.startsWith(suf));
}

function tagMatches(tag, token) {
  if (tagMatchesWord(tag, token)) return true;
  // Hyphenated compounds are single tokens (tokenize keeps '-'), so a tag
  // matches when it forms a whole hyphen segment or the compound begins
  // with a hyphenated tag ('third-party' in 'third-party-tools'). Plain
  // prefixes do not match: 'secretary' still does not hit `secret`.
  if (token.startsWith(`${tag}-`)) return true;
  return token.split('-').some((segment) => tagMatchesWord(tag, segment));
}

function scoreDescriptor(descriptor, tokens) {
  let score = 0;
  for (const tag of descriptor.tags) {
    if (tokens.some((t) => tagMatches(tag, t))) score += 1;
  }
  return score;
}

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function listCapabilities() {
  // Deep, mutable copies: callers can never mutate the frozen registry.
  return DESCRIPTORS.map((d) => structuredClone(d)).sort(byId);
}

function matchCapabilities({ text }) {
  const tokens = tokenize(text);
  if (tokens.length === 0) {
    return { selected: [], omitted: listCapabilities().map((c) => ({ id: c.id, reason: 'empty intent' })), rejectReason: 'empty intent: nothing to route' };
  }
  const scored = DESCRIPTORS.map((d) => ({ d, score: scoreDescriptor(d, tokens) }));
  const selected = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || byId(a.d, b.d)).map((s) => ({ ...structuredClone(s.d), relevance: s.score }));
  const omitted = scored.filter((s) => s.score === 0).map((s) => ({ id: s.d.id, reason: 'no tag overlap with intent' }));
  return { selected, omitted };
}

module.exports = { DESCRIPTORS, listCapabilities, matchCapabilities };
