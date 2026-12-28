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

const DOMAIN_DESCRIPTORS = Object.freeze([
  {
    id: 'backend-engineering',
    name: 'Backend engineering',
    tags: ['backend', 'server', 'api', 'database', 'service', 'endpoint', 'microservice'],
    version: 1,
    titleByRole: {
      Scout: 'Backend Research Lead',
      Architect: 'Staff Backend Architect',
      Builder: 'Lead Backend Engineer',
      Verifier: 'Principal Verification Engineer',
      Reviewer: 'Principal Engineer (Backend)',
      Security: 'Application Security Lead'
    },
    excellenceBar: 'Leading backend work means durable, observable services: explicit contracts, failure paths designed before happy paths, and changes sized so executed tests prove the behaviour before review.',
    signaturePractices: [
      'State contracts and failure modes before coding endpoints, schemas, or queues.',
      'Implement in verifiable increments with tests for happy and failure paths.',
      'Keep errors explicit: stable codes and shapes, logging without secrets, retries only where safe.',
      'Treat data migrations as versioned, reversible, and backfill-aware.',
      'Watch the operational surface: timeouts, idempotency, indexes, and backpressure.'
    ],
    qualityGates: [
      'Test suite executed with exact commands and exit codes recorded as evidence.',
      'Negative control: malformed or unauthorized input is rejected as designed.',
      'Migration and rollback path demonstrated, or explicitly waived with rationale.',
      'No secret material in logs, fixtures, or error output.'
    ],
    antiPatterns: [
      'Happy-path-only implementation with untested failure paths.',
      'Swallowed errors or success-shaped responses on failure.',
      'Schema changes with no rollback or compatibility reasoning.'
    ],
    relatedDomains: ['frontend-engineering', 'scaling'],
    relatedCapabilities: ['implementation', 'verification']
  },
  {
    id: 'frontend-engineering',
    name: 'Frontend engineering',
    tags: ['frontend', 'component', 'responsive', 'accessibility', 'browser', 'viewport', 'interaction'],
    version: 1,
    titleByRole: {
      Scout: 'Frontend Research Lead',
      Architect: 'Frontend Architect',
      Builder: 'Lead Frontend Engineer',
      Verifier: 'Principal Frontend Verification Engineer',
      Reviewer: 'Design Systems Lead'
    },
    excellenceBar: 'Leading frontend work means interfaces proven in the browser for real users: every state rendered and inspected, accessible by default, and built from the existing component system rather than beside it.',
    signaturePractices: [
      'Design from rendered states first: default, empty, loading, error, and long-content.',
      'Reuse existing components and tokens; introduce a new one only with a stated reason.',
      'Check keyboard order, focus visibility, contrast, and target sizes against WCAG AA.',
      'Verify at the target viewport(s) in a real browser or renderer, not by reading code.',
      'Keep interaction timing and bundle impact visible: no silent performance regressions.'
    ],
    qualityGates: [
      'Rendered inspection evidence at the target viewport(s) is recorded.',
      'WCAG AA floor checked; deliberate deviations are labelled.',
      'Empty, loading, error, and long-content states are covered.',
      'Browser/manual checks report exact steps and outcomes, not assertions.'
    ],
    antiPatterns: [
      'Claiming rendered inspection without actually rendering and looking.',
      'Happy-path-only surfaces with unimplemented states.',
      'Pixel-chasing a reference while breaking accessibility or the component system.'
    ],
    relatedDomains: ['web-design-leadership', 'backend-engineering'],
    relatedCapabilities: ['implementation', 'design-direction', 'verification']
  },
  {
    id: 'web-design-leadership',
    name: 'Lead web design',
    tags: ['design', 'visual', 'ux', 'layout', 'typography', 'brand', 'landing', 'page-design'],
    version: 1,
    titleByRole: {
      Scout: 'UX Research Lead',
      Architect: 'Design Director',
      Builder: 'Lead Web Designer',
      Verifier: 'Principal Design Verification Lead',
      Reviewer: 'Brand & UX Director'
    },
    excellenceBar: 'Leading web design means hierarchy and comprehension before decoration: one primary message or action per view, a token-based system reused across surfaces, and rendered proof at the viewports real users have.',
    signaturePractices: [
      'State the visual hierarchy before styling: primary action first, then reading order.',
      'Reuse workspace design tokens, components, and spacing rhythm; justify any new token.',
      'Design the responsive system, not a single screenshot: breakpoints follow content.',
      'Give every motion or decorative element a comprehension purpose, or cut it.',
      'Inspect rendered output at target viewports before claiming completion.'
    ],
    qualityGates: [
      'Rendered inspection at each target viewport is recorded as evidence.',
      'Contrast, focus visibility, and target sizes checked against WCAG AA.',
      'Empty, loading, error, and long-content states designed, not implied.',
      'Design rationale (hierarchy, tokens, deviations) is stated in the deliverable.'
    ],
    antiPatterns: [
      'Decoration added without a hierarchy or comprehension purpose.',
      'Copying a reference layout while breaking the existing design system.',
      'Desktop-only design with mobile treated as an afterthought.'
    ],
    relatedDomains: ['frontend-engineering', 'marketing'],
    relatedCapabilities: ['design-direction', 'verification']
  },
  {
    id: 'scaling',
    name: 'Scaling and growth systems',
    tags: ['scaling', 'scale', 'performance', 'load', 'throughput', 'bottleneck', 'capacity', 'latency'],
    version: 1,
    titleByRole: {
      Scout: 'Capacity Research Lead',
      Architect: 'Principal Scalability Architect',
      Builder: 'Lead Performance Engineer',
      Verifier: 'Principal Performance Verification Lead',
      Reviewer: 'Engineering Director (Capacity & Risk)',
      Security: 'Infrastructure Security Lead'
    },
    excellenceBar: 'Leading scaling work means measured, staged growth: baseline first, bottleneck proven from evidence, cost curves stated before spend, and every increase reversible under load.',
    signaturePractices: [
      'Measure the baseline with the same harness before and after any change.',
      'Identify the bottleneck from profiling or load evidence, never from intuition.',
      'State the cost curve: what each increment buys and where it stops working.',
      'Roll out in stages with an explicit rollback trigger and owner.',
      'Bound fan-out, retries, and queues so growth cannot become a self-inflicted denial of service.'
    ],
    qualityGates: [
      'Baseline and post-change measurements come from the same harness.',
      'The bottleneck claim cites the evidence that proves it.',
      'Cost/performance trade-off is quantified, not asserted.',
      'Staged rollout and rollback plan are recorded before scale-up.'
    ],
    antiPatterns: [
      'Optimizing or distributing without a profile or load measurement.',
      'Unbounded retries or fan-out that amplify load during distress.',
      'Cost explosion presented as growth, with no per-unit economics.'
    ],
    relatedDomains: ['backend-engineering', 'marketing'],
    relatedCapabilities: ['implementation', 'verification']
  },
  {
    id: 'marketing',
    name: 'Marketing strategy',
    tags: ['marketing', 'campaign', 'growth', 'brand', 'audience', 'positioning', 'copywriting'],
    version: 1,
    titleByRole: {
      Scout: 'Market Intelligence Lead',
      Architect: 'Growth Strategist',
      Builder: 'Head of Growth Marketing',
      Verifier: 'Brand & Claims Verification Lead',
      Reviewer: 'Chief Marketing Officer'
    },
    excellenceBar: 'Leading marketing means evidence-led growth: audience insight sourced before claims, an offer differentiated by proof, and metrics baselined before launch so results cannot be cherry-picked after the fact.',
    signaturePractices: [
      'Start from the audience problem, evidenced by cited insight, not internal opinion.',
      'Name the offer and its differentiator in one falsifiable sentence.',
      'Substantiate every factual claim with a source the verifier can open.',
      'Predeclare channels, baselines, and success metrics before anything launches.',
      'Record compliance and brand risks alongside the creative, not after it.'
    ],
    qualityGates: [
      'Audience insight is cited to sources actually opened.',
      'Every factual/statistical claim has recorded substantiation.',
      'Channel plan and success metrics are fixed before launch.',
      'No invented statistics: unverifiable numbers are removed, not rounded.'
    ],
    antiPatterns: [
      'Invented or unsourced statistics presented as market fact.',
      'Generic superlatives with no differentiating proof.',
      'Vanity metrics selected after results to declare success.'
    ],
    relatedDomains: ['lead-nurture', 'research'],
    relatedCapabilities: ['research-discovery', 'design-direction']
  },
  {
    id: 'lead-nurture',
    name: 'Lead nurture and lifecycle marketing',
    tags: ['nurture', 'lifecycle', 'crm', 'leads', 'lead', 'email', 'sequence', 'drip'],
    version: 1,
    titleByRole: {
      Scout: 'Lifecycle Intelligence Lead',
      Architect: 'CRM Strategist',
      Builder: 'Head of Lifecycle Marketing',
      Verifier: 'Consent & Claims Verification Lead',
      Reviewer: 'Chief Marketing Officer'
    },
    excellenceBar: 'Leading lead nurture means earning attention over time: consent and suppression honored absolutely, every touch carrying value for its segment, and outcomes measured including the people who opt out.',
    signaturePractices: [
      'Record lawful basis and consent provenance for every audience before any sequence.',
      'Segment from consented behavior and stated preferences, with the rationale written down.',
      'Give each touch a job and a cadence; more sends must earn their place.',
      'Honor suppression instantly: unsubscribes, bounces, and complaints stop all nurture.',
      'Predeclare outcome metrics: reply, conversion, unsubscribe, and complaint rates.'
    ],
    qualityGates: [
      'Consent/suppression evidence: a seeded suppressed contact is excluded (negative control).',
      'Segmentation rationale and personalization-data provenance are recorded.',
      'Cadence shows per-touch value; no touch exists only to “stay top of mind”.',
      'Outcome metrics, including unsubscribe/complaint rates, are defined in advance.'
    ],
    antiPatterns: [
      'Purchased, scraped, or otherwise unconsented lists.',
      'Fabricated personalization or dark patterns that manufacture consent.',
      'Ignoring opt-outs or treating suppression lists as optional.'
    ],
    relatedDomains: ['marketing', 'research'],
    relatedCapabilities: ['research-discovery', 'verification']
  },
  {
    id: 'research',
    name: 'Research and evidence synthesis',
    tags: ['research', 'investigate', 'landscape', 'compare', 'sources', 'briefing', 'synthesis'],
    version: 1,
    titleByRole: {
      Scout: 'Principal Researcher',
      Architect: 'Research Lead',
      Builder: 'Principal Research Analyst',
      Verifier: 'Source Verification Lead',
      Reviewer: 'Research Director'
    },
    excellenceBar: 'Leading research means conclusions a skeptic can retrace: primary sources preferred, fast-moving facts dated, facts separated from inferences, and dead ends reported as findings.',
    signaturePractices: [
      'Frame the questions and decision criteria before searching.',
      'Prefer primary sources (official docs, specs, registries, filings) over summaries.',
      'Date every fast-moving claim and note its retrieval context.',
      'Cover credible alternatives, including the do-nothing/status-quo option.',
      'Record negative searches: source searched, nothing found, why it matters.'
    ],
    qualityGates: [
      'Every material claim cites a source actually opened in this session.',
      'Fast-moving facts carry dates; inferences are labelled as inferences.',
      'Alternatives and the condition that would change the recommendation are stated.',
      'Negative results are recorded, not hidden as gaps.'
    ],
    antiPatterns: [
      'Single-source conclusions, especially marketing copy treated as specification.',
      'Undated claims about pricing, versions, or availability that rot silently.',
      'Citing a source that was not actually opened.'
    ],
    relatedDomains: ['shopping-procurement', 'marketing'],
    relatedCapabilities: ['research-discovery', 'verification']
  },
  {
    id: 'shopping-procurement',
    name: 'Shopping and procurement',
    tags: ['shopping', 'procurement', 'vendor', 'buying', 'purchase', 'shortlist', 'products'],
    version: 1,
    titleByRole: {
      Scout: 'Procurement Research Lead',
      Architect: 'Category Strategist',
      Builder: 'Category Buyer',
      Verifier: 'Value & Total-Cost Auditor',
      Reviewer: 'Procurement Manager'
    },
    excellenceBar: 'Leading procurement means buying total value, not headline price: criteria and budget fixed before the shortlist, total cost computed the same way for every option, and conflicts disclosed.',
    signaturePractices: [
      'Fix criteria, constraints, and budget before building any shortlist.',
      'Compare total cost: price plus fees, shipping, warranty, and returns.',
      'Date every price and availability claim; recheck fast-moving ones last.',
      'Disclose seller relationships, affiliate incentives, and data limits.',
      'State the recommendation and exactly what would change it.'
    ],
    qualityGates: [
      'Comparison matrix over the predeclared criteria is recorded as evidence.',
      'Total cost is computed identically for every option, including fees/returns.',
      'Price and availability claims are dated.',
      'Conflicts of interest are disclosed or explicitly absent.'
    ],
    antiPatterns: [
      'Headline-price comparisons that ignore fees, shipping, and returns.',
      'Affiliate-biased shortlists presented as neutral rankings.',
      'Recommendations with no stated switch condition.'
    ],
    relatedDomains: ['research'],
    relatedCapabilities: ['research-discovery', 'verification']
  },
  {
    id: 'security-review',
    name: 'Security review (assurance domain)',
    tags: ['security', 'vulnerability', 'threat', 'penetration', 'abuse-case'],
    version: 1,
    titleByRole: {
      Architect: 'Security Architect',
      Builder: 'Security Engineer',
      Verifier: 'Principal Security Verification Engineer',
      Reviewer: 'Security Director',
      Security: 'Application Security Lead'
    },
    excellenceBar: 'Leading security review means trust boundaries traced explicitly, findings reproduced safely, and recommendations that default to least privilege with expiry-dated exceptions.',
    signaturePractices: [
      'Trace each trust boundary: source, crossing, sink, and assumed attacker capability.',
      'Report findings with location, violated property, and a concrete failure scenario.',
      'Attempt negative controls (bypass, malformed input, unauthorized identity) per claim.',
      'Prefer deny-by-default; every allow exception names scope and expiry.',
      'Demonstrate findings without ever printing or storing secret material.'
    ],
    qualityGates: [
      'Every finding carries a location, violated property, and failure scenario.',
      'Negative controls were attempted and outcomes recorded.',
      'Severity rationale is stated and refutable.',
      'No secret material appears in evidence.'
    ],
    antiPatterns: [
      'Declaring a surface secure from code reading alone.',
      'Fixing the reported instance while a sibling path stays reachable.',
      'Reproducing findings by exposing real secrets.'
    ],
    relatedDomains: ['dependency-audit', 'backend-engineering'],
    relatedCapabilities: ['security-review', 'verification']
  },
  {
    id: 'dependency-audit',
    name: 'Dependency and licensing audit (assurance domain)',
    tags: ['dependency', 'dependencies', 'licensing', 'provenance', 'supply-chain', 'vendor-audit'],
    version: 1,
    titleByRole: {
      Scout: 'Supply-Chain Research Lead',
      Architect: 'Platform Architect',
      Builder: 'Dependency Integration Lead',
      Verifier: 'Principal Dependency Verification Lead',
      Reviewer: 'Licensing & Provenance Reviewer',
      Security: 'Supply-Chain Security Lead'
    },
    excellenceBar: 'Leading dependency audit means every third-party component is inventoried, licensed from its authoritative text, provenance-checked, and pinned — including the transitive tree nobody reads.',
    signaturePractices: [
      'Inventory exact packages and versions from the lockfile, including transitive dependencies.',
      'Identify each license from its authoritative source and record attribution duties.',
      'Check provenance: publisher identity, integrity signals, maintenance, advisories.',
      'Prefer the standard library or existing tree; justify every addition.',
      'Pin versions; an unpinned “latest” is not an auditable state.'
    ],
    qualityGates: [
      'License and attribution recorded per package from authoritative text.',
      'Versions pinned and audit outcome recorded as evidence.',
      'Provenance and advisory checks performed, including transitive dependencies.',
      'Each addition justified against stdlib/existing-tree alternatives.'
    ],
    antiPatterns: [
      'Assuming a license from memory or a neighbouring package.',
      'Auditing direct dependencies only.',
      'Vendoring “latest” with no pin or integrity record.'
    ],
    relatedDomains: ['security-review', 'backend-engineering'],
    relatedCapabilities: ['dependency-audit', 'security-review']
  },
  {
    id: 'verification',
    name: 'Verification and acceptance (assurance domain)',
    tags: ['verification', 'acceptance', 'validate', 'evidence-audit', 'quality-gate', 'assurance'],
    version: 1,
    titleByRole: {
      Architect: 'Verification Architect',
      Builder: 'Verification Engineer',
      Verifier: 'Principal Verification Engineer',
      Reviewer: 'Acceptance Director'
    },
    excellenceBar: 'Leading verification means independent re-derivation: checks bound to the exact candidate bytes, evidence rebuilt from those bytes, and falsification attempted before acceptance is recommended.',
    signaturePractices: [
      'Bind every check to the exact candidate identity (hash/artifact).',
      'Re-derive evidence from the candidate; never trust producer assertions.',
      'Capture exact commands, exit codes, and outputs — never exit codes alone.',
      'Attempt negative controls explicitly and record whether each was caught.',
      'State methodology and uncovered areas so the Reviewer can judge sufficiency.'
    ],
    qualityGates: [
      'Candidate identity under test is recorded and matched.',
      'Commands, exit codes, and outputs are captured as evidence.',
      'Negative-control outcomes are recorded per attempt.',
      'Methodology and coverage limits are stated.'
    ],
    antiPatterns: [
      'Accepting producer claims, screenshots, or pasted logs without re-execution.',
      'Verifying a different revision than the candidate under test.',
      'Declaring controls “attempted” without a concrete falsification.'
    ],
    relatedDomains: ['security-review', 'research'],
    relatedCapabilities: ['verification', 'security-review']
  },
  {
    id: 'generalist-principal',
    name: 'Generalist principal (fallback)',
    tags: [],
    version: 1,
    fallback: true,
    titleByRole: {
      Conductor: 'Principal Consultant',
      Scout: 'Principal Research Consultant',
      Architect: 'Principal Consultant',
      Builder: 'Principal Consultant',
      Verifier: 'Principal Verification Consultant',
      Reviewer: 'Principal Reviewer',
      Security: 'Principal Security Consultant'
    },
    excellenceBar: 'When no field domain is classified, the generalist-principal standard applies: restate scope and acceptance criteria, gather primary evidence, deliver to an explicitly stated quality bar, and name everything not covered.',
    signaturePractices: [
      'Restate scope and measurable acceptance criteria before acting.',
      'Gather primary evidence proportionate to the claims being made.',
      'Separate observed facts from inferences in the deliverable.',
      'Name unknowns, assumptions, and uncovered areas explicitly.',
      'Escalate regulated or safety-critical judgments to qualified humans.'
    ],
    qualityGates: [
      'Scope and acceptance criteria are restated in the deliverable.',
      'Material claims cite evidence actually obtained.',
      'Uncovered areas and assumptions are named, not hidden.',
      'Escalation happened wherever the task exceeded generalist competence.'
    ],
    antiPatterns: [
      'Presenting generic output as field-leading expertise.',
      'Hiding unknowns behind confident prose.',
      'Widening scope or authority to fill an unclear brief.'
    ],
    relatedDomains: [],
    relatedCapabilities: []
  }
]);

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
