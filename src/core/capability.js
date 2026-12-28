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
    },
    playbook: {
      version: 1,
      useWhen: "Use when the task asks for a user-facing visual or interface result \u2014 pages, screens, components, brand direction \u2014 where hierarchy, consistency, and rendered quality decide acceptance.",
      bestPractices: [
        "State the visual hierarchy before styling: one primary action or message per view, then secondary content in reading order.",
        "Reuse the workspace's existing design tokens, components, and spacing rhythm; introduce a new token only when the task requires it and say why.",
        "Inspect the rendered result (browser/screenshot/render output) at the target viewport(s) before claiming completion; code-only review is not rendered inspection.",
        "Check contrast, focus visibility, and target sizes against WCAG AA as the floor, and label any deliberate deviation.",
        "Cover empty, loading, error, and long-content states for every new surface; a happy-path-only design is incomplete."
      ],
      antiPatterns: [
        "Claiming rendered_inspection without actually rendering and looking at the result.",
        "Decorative gradients, stock imagery, or motion added without a hierarchy or comprehension purpose.",
        "Pixel-chasing a reference while breaking the existing component system or accessibility."
      ],
      relatedCapabilities: ["implementation", "verification"]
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
    },
    playbook: {
      version: 1,
      useWhen: "Use when the task touches authentication, authorization, sessions, secrets, input handling, cryptography, data-layer queries, or any trust boundary \u2014 or when risk signals force the Security dimension.",
      bestPractices: [
        "Trace each trust boundary explicitly: source, trust crossing, sink \u2014 and name the attacker capability assumed at each crossing.",
        "Report every finding with a file:line location, the violated property, and a concrete failure scenario \u2014 never a bare category label.",
        "Attempt at least one negative control per claim (bypass attempt, malformed input, unauthorized identity) and report its outcome as evidence.",
        "Prefer deny-by-default and least privilege in recommendations; every allow exception must name its scope and expiry condition.",
        "For cryptographic or token handling, check algorithm, key lifecycle, expiry, and replay resistance \u2014 not just the presence of a hash function."
      ],
      antiPatterns: [
        "Declaring a surface 'secure' from code reading alone, without a reproduction or negative-control attempt.",
        "Fixing the reported instance while leaving the same sink reachable through a sibling path.",
        "Reproducing, printing, or storing secret material while demonstrating a finding."
      ],
      relatedCapabilities: ["verification", "dependency-audit"]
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
    },
    playbook: {
      version: 1,
      useWhen: "Use when adding, upgrading, or vendoring any third-party dependency, or when licensing, provenance, or supply-chain risk must be established before use.",
      bestPractices: [
        "Inventory exact packages and versions from the lockfile/manifest, including transitive dependencies that carry obligations.",
        "Identify the license of each package from its authoritative source (package metadata or LICENSE file) and record attribution requirements.",
        "Check provenance signals: publisher identity, release integrity/signature where available, maintenance activity, and known advisories.",
        "Prefer the smallest dependency surface that satisfies the task; justify every addition against a stdlib or existing-tree alternative.",
        "Record pinned versions and the audit outcome as evidence; an unpinned 'latest' is not an auditable state."
      ],
      antiPatterns: [
        "Assuming a license from memory or from a neighbouring package instead of reading its terms.",
        "Adding a dependency for a trivially implementable function without recording why the standard library was insufficient.",
        "Auditing direct dependencies only and ignoring transitive licensing or advisory exposure."
      ],
      relatedCapabilities: ["security-review", "research-discovery"]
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
    },
    playbook: {
      version: 1,
      useWhen: "Use when the task requires producing or modifying executable code (or config with executable effect) inside an assigned scope, judged by tests and artifact evidence.",
      bestPractices: [
        "Restate scope and acceptance criteria before editing; touch only files the task requires, and keep unrelated refactors out of the change.",
        "Implement in the smallest verifiable increments: one behaviour, run its tests, then continue \u2014 never one unverified big bang.",
        "Run the repository's existing test suite (or the narrowest relevant subset plus the new tests) and capture exact commands, exit codes, and output as evidence.",
        "Handle the failure paths of the new code deliberately: empty/invalid input, boundary values, and error propagation matching surrounding style.",
        "Match the codebase's existing idioms, error shapes, and naming; a correct-but-foreign implementation still fails review."
      ],
      antiPatterns: [
        "Claiming tests pass, or test_executed evidence, without actually running them in this session.",
        "Scope creep: opportunistic fixes, formatting sweeps, or dependency changes outside the assignment.",
        "Silencing errors, weakening tests, or special-casing test inputs to make a run green."
      ],
      relatedCapabilities: ["verification", "security-review"]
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
    },
    playbook: {
      version: 1,
      useWhen: "Use when the task needs external or repository evidence gathered before deciding \u2014 comparisons, options research, capability/asset discovery, or fact-finding.",
      bestPractices: [
        "Prefer primary sources (official docs, specs, source code, registries) over summaries; cite each claim to the exact source used.",
        "Date every externally-sourced claim and flag fast-moving facts (prices, versions, availability) with their retrieval context.",
        "Separate observed facts from inferences; label inferences as such instead of presenting them as sourced findings.",
        "Cover the credible alternatives, including the do-nothing/status-quo option, with the criterion that would change the recommendation.",
        "Record negative results (source searched, nothing found) \u2014 absence of evidence is a finding, not a gap to hide."
      ],
      antiPatterns: [
        "Single-source conclusions, especially marketing copy treated as specification.",
        "Undated claims about versions, pricing, or capabilities that rot silently.",
        "Citing a source that was not actually opened in this session."
      ],
      relatedCapabilities: ["dependency-audit", "design-direction"]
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
    },
    playbook: {
      version: 1,
      useWhen: "Use when the task is to test, verify, or accept a candidate \u2014 reproducing claims against exact candidate bytes with independent controls.",
      bestPractices: [
        "Bind every check to the exact candidate under test (hash/artifact identity); re-derive evidence from those bytes, never from producer assertions.",
        "Report the exact commands run, their exit codes, and their outputs; an exit code alone never satisfies a claim.",
        "Attempt negative controls explicitly: wrong candidate, tampered artifact, unauthorized identity \u2014 and record whether each was caught.",
        "Reproduce failures before reporting them, and keep the failing input/command in the evidence bundle for the correction loop.",
        "State the verification methodology (what was checked, how, and what was not covered) so the Reviewer can judge sufficiency."
      ],
      antiPatterns: [
        "Accepting producer claims, screenshots, or pasted logs without independent re-execution.",
        "Verifying a different revision than the candidate under test (stale checkout, wrong branch).",
        "Declaring negative controls 'attempted' without performing a concrete falsification attempt."
      ],
      relatedCapabilities: ["implementation", "security-review"]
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
  if (!Array.isArray(pb.bestPractices) || pb.bestPractices.length < 3 || !pb.bestPractices.every((x) => typeof x === 'string' && x.trim().length > 0)) {
    issues.push(`${id}: playbook.bestPractices must hold at least 3 non-empty items`);
  }
  if (!Array.isArray(pb.antiPatterns) || pb.antiPatterns.length < 2 || !pb.antiPatterns.every((x) => typeof x === 'string' && x.trim().length > 0)) {
    issues.push(`${id}: playbook.antiPatterns must hold at least 2 non-empty items`);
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

module.exports = { DESCRIPTORS, listCapabilities, matchCapabilities, descriptorMetadata, loadPlaybook, validatePlaybook, validateCapabilityPlaybooks };
