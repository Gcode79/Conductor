'use strict';

// Capability registry: deterministic descriptor matching + SOP-06 playbooks.
// Registry is data; matching is keyword scoring over declared capability tags.
// No network, no model calls - fully offline.
//
// Progressive disclosure (SOP-06 section 3): descriptors (metadata) are
// always visible to planning; playbook content is loaded only for a selected
// capability bound to a step (loadPlaybook, consumed by prompt assembly).
// listCapabilities/matchCapabilities therefore return metadata only (with
// playbookVersion), never playbook bodies, so planning cannot depend on
// unloaded content. Scoring stays deterministic (SOP-06 section 4): playbook
// prose informs execution, never selection.

// F-07 single source: descriptor data lives in capability-descriptors.json
// (JSON-only values, loaded directly); this module freezes and serves
// it. Shape conformance against schemas/capability.schema.json is
// enforced in CI by scripts/validate-definitions.js.
const DESCRIPTORS = Object.freeze(
  structuredClone(require('./capability-descriptors.json'))
);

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

// Progressive disclosure (SOP-06 section 3): the metadata view of a
// descriptor carries everything planning may use (id, name, tags, roles,
// operations, evidence contract) plus the playbook VERSION — never the
// playbook body. Content loads separately via loadPlaybook, only for a
// capability bound to a dispatching step.
function descriptorMetadata(descriptor) {
  const meta = structuredClone(descriptor);
  const version = meta.playbook ? meta.playbook.version : null;
  delete meta.playbook;
  meta.playbookVersion = version;
  return meta;
}

function listCapabilities() {
  // Deep, mutable metadata copies: callers can never mutate the frozen
  // registry, and planning views never carry unloaded playbook content.
  return DESCRIPTORS.map(descriptorMetadata).sort(byId);
}

// Load the playbook body for reuse at dispatch time (prompt assembly).
// Returns a deep copy (the registry stays immutable) or null for an
// unknown capability id — callers fail closed on null.
function loadPlaybook(capabilityId) {
  const d = DESCRIPTORS.find((x) => x.id === capabilityId);
  return d ? structuredClone(d.playbook) : null;
}

// SOP-06 conformance (section 5): a playbook must carry When-to-Use,
// a best-practices checklist, anti-patterns, and resolvable related
// capabilities, at a positive integer version. Returns issue strings;
// an empty array means conformant.
function validatePlaybook(descriptor) {
  const id = descriptor && descriptor.id;
  const pb = descriptor && descriptor.playbook;
  if (!pb || typeof pb !== 'object') return [`${id}: missing playbook`];
  const issues = [];
  if (!Number.isInteger(pb.version) || pb.version < 1) issues.push(`${id}: playbook.version must be a positive integer`);
  if (typeof pb.useWhen !== 'string' || pb.useWhen.trim().length < 40) issues.push(`${id}: playbook.useWhen missing or too short`);
  if (!Array.isArray(pb.bestPractices) || pb.bestPractices.length !== 5 || !pb.bestPractices.every((x) => typeof x === 'string' && x.trim().length > 0)) {
    issues.push(`${id}: playbook.bestPractices must hold exactly 5 non-empty items (capability.schema.json)`);
  }
  if (!Array.isArray(pb.antiPatterns) || pb.antiPatterns.length !== 3 || !pb.antiPatterns.every((x) => typeof x === 'string' && x.trim().length > 0)) {
    issues.push(`${id}: playbook.antiPatterns must hold exactly 3 non-empty items (capability.schema.json)`);
  }
  if (!Array.isArray(pb.relatedCapabilities) || pb.relatedCapabilities.length < 1) {
    issues.push(`${id}: playbook.relatedCapabilities must name at least one capability`);
  } else {
    const known = new Set(DESCRIPTORS.map((d) => d.id));
    const seen = new Set();
    for (const rel of pb.relatedCapabilities) {
      if (rel === id) issues.push(`${id}: playbook.relatedCapabilities must not name itself`);
      else if (!known.has(rel)) issues.push(`${id}: playbook.relatedCapabilities names unknown capability "${rel}"`);
      else if (seen.has(rel)) issues.push(`${id}: playbook.relatedCapabilities duplicates "${rel}"`);
      seen.add(rel);
    }
  }
  return issues;
}

function validateCapabilityPlaybooks() {
  const issues = DESCRIPTORS.flatMap(validatePlaybook);
  return { ok: issues.length === 0, issues };
}

function matchedTags(descriptor, tokens) {
  return (descriptor.tags || []).filter((tag) => tokens.some((t) => tagMatches(tag, t)));
}

// Planning-phase skill evaluation (operator directive 2027-01-02,
// SOP-06 §6): Conductor evaluates EVERY available skill against the
// intent before selecting — score by tag overlap, plus the premium
// availability standard: a playbook must be SOP-06 §5-conformant or
// the skill is unavailable at planning time, excluded with its reason
// recorded, instead of failing mid-dispatch. Deterministic: ranked by
// score desc, then id asc. Selection here feeds planSteps binding;
// the per-step record (skillEvaluation) rides the plan into dispatch.
function evaluateCapabilities({ text, descriptors = DESCRIPTORS }) {
  const tokens = tokenize(text);
  const ranked = descriptors.map((d) => {
    const matched = matchedTags(d, tokens);
    const score = matched.length;
    const issues = validatePlaybook(d);
    const conformant = issues.length === 0;
    let disposition = 'rejected';
    let reason;
    if (score === 0) {
      reason = 'no tag overlap with intent';
    } else if (!conformant) {
      reason = `playbook non-conformant (SOP-06 §5): ${issues[0]}`;
    } else {
      disposition = 'selected';
      reason = `matched ${score} tag(s): ${matched.join(', ')}`;
    }
    return { id: d.id, score, matchedTags: matched, conformant, disposition, reason };
  }).sort((a, b) => b.score - a.score || byId(a, b));
  return { ranked, selectedIds: ranked.filter((r) => r.disposition === 'selected').map((r) => r.id) };
}

function matchCapabilities({ text }) {
  const tokens = tokenize(text);
  if (tokens.length === 0) {
    return { selected: [], omitted: listCapabilities().map((c) => ({ id: c.id, reason: 'empty intent' })), rejectReason: 'empty intent: nothing to route' };
  }
  const scored = DESCRIPTORS.map((d) => ({ d, score: scoreDescriptor(d, tokens) }));
  // Selected capabilities are returned as metadata only (progressive
  // disclosure): the playbook body loads at dispatch for the bound step.
  const selected = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score || byId(a.d, b.d)).map((s) => ({ ...descriptorMetadata(s.d), relevance: s.score }));
  const omitted = scored.filter((s) => s.score === 0).map((s) => ({ id: s.d.id, reason: 'no tag overlap with intent' }));
  return { selected, omitted };
}

module.exports = { DESCRIPTORS, listCapabilities, matchCapabilities, evaluateCapabilities, descriptorMetadata, loadPlaybook, validatePlaybook, validateCapabilityPlaybooks };
