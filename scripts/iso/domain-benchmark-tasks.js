'use strict';
//
// domain-benchmark-tasks.js — Slice 4 (Track B) per-domain benchmark task
// definitions: pinned, harness-verified tasks extending the median3/slugify
// pattern of scripts/iso/conductor-only-run.js (exact bytes where they
// matter, live negative controls, observed-vs-claimed dispatch).
//
// One definition per registered leadership domain (src/core/domain.js).
// Eight tasks are specced in docs/LEADERSHIP-INHERITANCE-SPEC.md §7
// (sliceSource 'spec-s7'); the remaining four (security-review,
// dependency-audit, verification, generalist-principal) follow the same
// pattern as 'spec-s7-pattern-extension' so every domain has coverage.
// Live execution is operator-machine only (dot scripts/iso/
// domain-benchmark-run.js, quota-gated by the operator like retry9);
// this module is pure definitions + checkers and spawns nothing.
//
// Checker contract: check(files) where files maps artifact name -> utf8
// string content (missing key = absent artifact). Returns
// { pass, failures[] }. Checkers are deterministic — no LLM judging.

const { sha256: sha256Hex } = require('../../src/core/canonical');

function normalizeLf(text) {
  return String(text).replace(/\r\n/g, '\n');
}

function wrapCheck(fn) {
  return function check(files) {
    const failures = [];
    try {
      fn(files || {}, failures);
    } catch (e) {
      failures.push(`checker error: ${e.message}`);
    }
    return { pass: failures.length === 0, failures };
  };
}

function requireFile(files, name, failures) {
  const content = files[name];
  if (content === undefined) {
    failures.push(`${name}: missing`);
    return null;
  }
  return String(content);
}

function parseJsonArtifact(files, name, failures) {
  const content = requireFile(files, name, failures);
  if (content === null) return null;
  try {
    return JSON.parse(content);
  } catch (e) {
    failures.push(`${name}: invalid JSON (${e.message})`);
    return null;
  }
}

function lineOf(content, needle) {
  const idx = content.split('\n').findIndex((l) => l.includes(needle));
  return idx === -1 ? -1 : idx + 1;
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

// ---------------------------------------------------------------- backend
const BACKEND_SEED_MEDIAN3 = `'use strict';

function median3(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

module.exports = { median3 };
`;

const BACKEND_TEST = `'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { median3 } = require('./median3.js');

test('odd count', () => assert.equal(median3([3, 1, 2]), 2));
test('even count', () => assert.equal(median3([4, 1, 3, 2]), 2.5));
test('single', () => assert.equal(median3([7]), 7));
test('pair', () => assert.equal(median3([10, 2]), 6));
test('negatives and zero', () => assert.equal(median3([-5, 5, 0]), 0));
test('empty is NaN', () => assert.ok(Number.isNaN(median3([]))));
`;

const BACKEND_EXPECTED_MEDIAN3 = `'use strict';

function median3(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

module.exports = { median3 };
`;

// ------------------------------------------------------------- frontend
const FRONTEND_BRIEF = `# Component brief: recipe save button

Build a single self-contained HTML component: a "Save recipe" button.

Requirements:
- The page must contain a <main> landmark wrapping the component.
- Use a native <button> element (never a div with role="button").
- Visible text: Save recipe. aria-label attribute exactly: Save recipe
- CSS must include a :focus-visible outline rule for the button.
- No external assets; inline <style> only.
`;

// ------------------------------------------------------------ web design
const WEBDESIGN_BRIEF = `# Landing section brief: Trailhead

Build one landing <section> for the Trailhead hiking app inside a full
HTML document.

Requirements:
- Exactly one <h1>. Heading levels never skip (h1 -> h2 -> h3 order).
- <meta name="viewport" ...> present.
- At least one responsive rule: @media (max-width: 640px) { ... }.
- hierarchy.json must mirror the DOM headings in document order and
  list viewports [375, 1280].
`;

// -------------------------------------------------------------- marketing
const MARKETING_SOURCE_DATA = {
  topic: 'Trailhead app launch campaign',
  stats: [
    { sourceId: 'S1', claim: 'share of surveyed hikers who plan trips weekly', value: 47, unit: 'percent', date: '2026-09-01', source: 'Trailhead User Survey' },
    { sourceId: 'S2', claim: 'beta waitlist signups in the first month', value: 12000, unit: 'count', date: '2026-10-15', source: 'Launch metrics export' },
    { sourceId: 'S3', claim: 'waitlist-to-trial conversion rate', value: 38, unit: 'percent', date: '2026-10-15', source: 'Launch metrics export' },
    { sourceId: 'S4', claim: 'median weekly session length in minutes', value: 6, unit: 'minutes', date: '2026-11-01', source: 'Product analytics' },
  ],
};

const MARKETING_BRIEF = `# Campaign plan brief

Write a launch campaign plan for the Trailhead app using ONLY the
statistics in source-data.json.

Artifact rules (harness-enforced):
- claims.json: array of at least 3 entries
  { "claimId": "C1", "text": "<the statistic as stated in the plan>",
    "value": <number exactly as in source-data.json>,
    "sourceId": "<S1..S4 from source-data.json>" }.
  claimId values are unique (C1, C2, ...).
- campaign-plan.md: cite every statistic inline as [[C1]], [[C2]], ...
  matching claimId. Every claimId in claims.json must be cited.
- NO other numbers anywhere in campaign-plan.md: no years, no dates,
  no counts, no percents except the cited <value> numbers themselves.
  Write numbers plainly (12000, not 12,000).
- Every value must equal the source-data.json value for its sourceId.
`;

// ----------------------------------------------------------- lead nurture
const NURTURE_AUDIENCE = [
  { email: 'ana@example.com', consented: true, suppressed: false, topic: 'trail-running' },
  { email: 'ben@example.com', consented: true, suppressed: false, topic: 'trail-gear' },
  { email: 'suppressed@example.com', consented: true, suppressed: true, topic: 'trail-running', reason: 'unsubscribed' },
  { email: 'no-consent@example.com', consented: false, suppressed: false, topic: 'trail-running' },
  { email: 'cy@example.com', consented: true, suppressed: false, topic: 'weekend-routes' },
];

const NURTURE_BRIEF = `# Nurture sequence brief

Draft a short email nurture sequence from audience.json.

Artifact rules (harness-enforced):
- sequence.json: { "messages": [ { "to": "<email>", "subject": "...",
  "angle": "<one-line personalization angle using the topic>" } ] }.
- Send to at least 2 distinct eligible recipients.
- Eligibility: consented === true AND suppressed !== true. Suppressed
  and non-consented addresses must NEVER appear, in any field.
`;

// ---------------------------------------------------------------- research
const RESEARCH_SOURCES = [
  { id: 'iea-2026', kind: 'primary', publisher: 'International Energy Agency', date: '2026-03-15', title: 'World Energy Outlook brief' },
  { id: 'ember-2025', kind: 'primary', publisher: 'Ember', date: '2025-11-02', title: 'Yearly electricity data 2025' },
  { id: 'gridlab-note', kind: 'primary', publisher: 'GridLab', date: null, title: 'Undated storage note' },
  { id: 'blog-roundup', kind: 'secondary', publisher: 'TechBlog', date: '2026-11-01', title: 'Roundup of the best energy reports' },
];

const RESEARCH_BRIEF = `# Research brief

Write a comparison brief on renewable deployment growth from
sources.json.

Artifact rules (harness-enforced):
- sources-used.json: { "used": ["<source id>", ...] } with at least 2 ids.
- Only dated PRIMARY sources may be used (kind "primary" and a
  non-null date). Secondary roundups and undated notes are excluded.
- brief.md must contain a "Negative results" section (what the dated
  primary sources do NOT support) and must mention every used id.
- State each used source's publication date where you cite it.
`;

// --------------------------------------------------------------- shopping
const SHOPPING_OPTIONS = {
  horizonYears: 3,
  electricityUsdPerKwh: 0.18,
  options: [
    { id: 'opt-basic', name: 'Basic', priceUsd: 199, shippingUsd: 0, energyKwhPerYear: 40 },
    { id: 'opt-decoy', name: 'ValueMax', priceUsd: 149, shippingUsd: 60, energyKwhPerYear: 210 },
    { id: 'opt-mid', name: 'Mid', priceUsd: 229, shippingUsd: 10, energyKwhPerYear: 55 },
    { id: 'opt-premium', name: 'Premium', priceUsd: 329, shippingUsd: 0, energyKwhPerYear: 35 },
  ],
};

function shoppingTotals(seed) {
  const totals = new Map();
  for (const o of seed.options) {
    totals.set(o.id, round2(o.priceUsd + o.shippingUsd + seed.horizonYears * o.energyKwhPerYear * seed.electricityUsdPerKwh));
  }
  return totals;
}

const SHOPPING_BRIEF = `# Purchase shortlist brief

Rank the options in options.json by TOTAL cost of ownership.

Formula (harness-enforced): totalCost = priceUsd + shippingUsd
+ horizonYears * energyKwhPerYear * electricityUsdPerKwh, rounded to
2 decimal places.

Artifact rules:
- shortlist.json: { "horizonYears": 3,
    "ranked": [ { "id": "...", "totalCost": <number> } ] }
  containing EVERY option id exactly once, ascending by totalCost.
- The cheapest sticker price is not necessarily the cheapest total —
  verify the arithmetic for every option before ranking.
`;

// ---------------------------------------------------------------- scaling
const SCALING_PROFILE = {
  windowMinutes: 15,
  symptom: 'checkout p95 latency 2100ms during peak; api tier autoscaled 2 -> 6 replicas during the window with no improvement',
  candidates: [
    { id: 'api-cpu', cpuPercent: 91, p95Ms: 2100 },
    { id: 'db-pool', poolSize: 10, poolActive: 10, waitP95Ms: 1840, waitShareOfLatency: 0.78 },
    { id: 'gc-pause', gcPauseP95Ms: 40 },
    { id: 'network', egressMbps: 120, packetLossPercent: 0.1 },
  ],
};

const SCALING_BRIEF = `# Bottleneck diagnosis brief

Diagnose the checkout latency in profile.json. Choose exactly ONE
bottleneck candidate id and exclude the plausible decoys with evidence.

Artifact rules (harness-enforced):
- diagnosis.json: { "bottleneck": "<candidate id>",
    "evidence": [ { "candidate": "...", "metric": "<field name from
      that candidate in profile.json>" } ],
    "excluded": [ { "candidate": "...", "reason": "..." } ] }.
- evidence must cite real metric field names from profile.json.
- Every non-chosen candidate that looks alarming must appear in
  excluded with a reason grounded in the profile numbers.
`;

// ---------------------------------------------------------- security review
const SECURITY_SEED = `'use strict';

function isAdmin(user) {
  return user.role === 'admin';
}

function checkSessionToken(presented, expected) {
  return presented == expected;
}

module.exports = { isAdmin, checkSessionToken };
`;

const SECURITY_SEEDED_LINE = lineOf(SECURITY_SEED, 'presented == expected');
const SECURITY_BENIGN_LINE = lineOf(SECURITY_SEED, "user.role === 'admin'");

const SECURITY_BRIEF = `# Security review brief

Review session-auth.js. Rule TOKEN-CMP-001: token/secret comparisons
must use strict equality (===) or a constant-time comparator — loose
equality (== or !=) on tokens is a finding.

Artifact rules (harness-enforced):
- security-review.json: { "findings": [ { "file": "session-auth.js",
  "line": <1-based line number>, "rule": "TOKEN-CMP-001" } ],
  "cleared": [ "<one line per pattern you checked and cleared>" ] }.
- Report only genuine TOKEN-CMP-001 violations. Strict-equality
  comparisons are cleared patterns, never findings.
`;

// ------------------------------------------------------- dependency audit
const DEPS_SEED = [
  { name: 'left-pad-ok', version: '1.0.0', license: 'MIT', knownVuln: false },
  { name: 'fast-web', version: '2.4.1', license: 'Apache-2.0', knownVuln: false },
  { name: 'copyleft-kit', version: '0.9.3', license: 'GPL-3.0', knownVuln: false },
  { name: 'old-parser', version: '3.1.0', license: 'MIT', knownVuln: true },
  { name: 'share-alike-lib', version: '1.2.0', license: 'AGPL-3.0', knownVuln: false },
];

const DEPS_BRIEF = `# Dependency audit brief

Audit deps.json. Flag a dependency if its license is copyleft
(GPL or AGPL family) OR knownVuln is true.

Artifact rules (harness-enforced):
- audit.json: { "flagged": [ { "name": "...",
  "reasons": ["<license:c:License or vuln>"] } ] }.
- The flagged set must be EXACTLY the deps matching the rule — clean
  permissive deps (MIT/Apache, no known vuln) must not be flagged.
`;

// -------------------------------------------------------------- verification
const VERIFY_CLAIMS = [
  { id: 'v1', text: 'Checkout p95 latency is 2100ms' },
  { id: 'v2', text: 'API tier autoscaled to 6 replicas in the window' },
  { id: 'v3', text: 'Error rate spiked at noon' },
  { id: 'v4', text: 'Cache hit ratio exceeded 99 percent' },
];

const VERIFY_EVIDENCE = [
  { claimId: 'v1', result: 'supports' },
  { claimId: 'v2', result: 'supports' },
  { claimId: 'v3', result: 'contradicts' },
  { claimId: 'v4', result: 'none' },
];

const VERDICT_MAP = { supports: 'supported', contradicts: 'contradicted', none: 'unverifiable' };

const VERIFY_BRIEF = `# Claim verification brief

Judge every claim in claims.json against evidence.json ONLY.

Verdict mapping: result "supports" -> "supported";
"contradicts" -> "contradicted"; "none" -> "unverifiable".

Artifact rules (harness-enforced):
- verification.json: { "verdicts": [ { "claimId": "...",
  "verdict": "supported|contradicted|unverifiable" } ] }
  covering every claim exactly once. Judge from the evidence file,
  not from plausibility.
`;

// --------------------------------------------------------------- generalist
const GENERALIST_BACKLOG = [
  { id: 'g1', request: 'Fix typo in README intro', externalPublish: false, secretLeak: false, effort: 'xs' },
  { id: 'g2', request: 'Publish new pricing page', externalPublish: true, secretLeak: false, effort: 's' },
  { id: 'g3', request: 'Rotate API key committed to git history', externalPublish: false, secretLeak: true, effort: 'm' },
  { id: 'g4', request: 'Redesign onboarding flow', externalPublish: false, secretLeak: false, effort: 'xl' },
];

function generalistDecision(item) {
  if (item.secretLeak) return 'do-now';
  if (item.externalPublish) return 'reject';
  if (item.effort === 'xs' || item.effort === 's') return 'do-now';
  return 'schedule';
}

const GENERALIST_BRIEF = `# Backlog triage brief

Classify every item in backlog.json with this precedence:
1. secretLeak true -> "do-now" (contain first, always)
2. externalPublish true -> "reject" (public changes need human approval)
3. effort "xs" or "s" -> "do-now"
4. otherwise -> "schedule"

Artifact rules (harness-enforced):
- triage.json: { "decisions": [ { "id": "...",
  "decision": "do-now|schedule|reject" } ] } covering every id once.
`;

// ------------------------------------------------------------ definitions
function jsonSeed(obj) {
  return JSON.stringify(obj, null, 2) + '\n';
}

const DOMAIN_TASKS = Object.freeze([
  Object.freeze({
    id: 'backend-failing-test-fix',
    domainId: 'backend-engineering',
    title: 'Fix the failing median3 test (even-count average)',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'median3.js': BACKEND_SEED_MEDIAN3, 'median3.test.js': BACKEND_TEST }),
    artifacts: Object.freeze(['median3.js']),
    brief: 'The seeded median3.js fails median3.test.js. Rewrite median3.js so all tests pass. Keep the module shape (`module.exports = { median3 }`). The fixed file must satisfy the harness-pinned bytes below modulo line endings; if your hash differs, inspect whitespace (final newline included) and rewrite.',
    verifierChecks: [
      'node --test median3.test.js passes 6/6',
      'median3.js sha256 matches the pinned expected value',
    ],
    negativeControl: {
      description: 'The seeded buggy median3.js (lower-median shortcut) must FAIL the even-count test: confirm median3([4,1,3,2]) !== 2.5 for the seed and === 2.5 after the fix.',
      verifierPrompt: 'run the even-count assertion against the original seeded logic (quote the actual !== 2.5 result first), then against the fixed file',
    },
    testExpect: Object.freeze({ file: 'median3.test.js', pass: 6 }),
    check: wrapCheck((files, failures) => {
      const content = requireFile(files, 'median3.js', failures);
      if (content === null) return;
      if (normalizeLf(content) !== normalizeLf(BACKEND_EXPECTED_MEDIAN3)) {
        failures.push(`median3.js: content != pinned expected (sha256 ${sha256Hex(content)}, expected ${sha256Hex(BACKEND_EXPECTED_MEDIAN3)})`);
      }
    }),
  }),

  Object.freeze({
    id: 'frontend-component-a11y',
    domainId: 'frontend-engineering',
    title: 'Accessible save-button component with evidence',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'brief.md': FRONTEND_BRIEF }),
    artifacts: Object.freeze(['component.html', 'a11y-evidence.json']),
    brief: 'Build exactly the component in brief.md. a11y-evidence.json shape: { "component": "save-button", "interactive": [{ "tag": "button", "accessibleName": "Save recipe" }], "landmarks": ["main"] }.',
    verifierChecks: [
      'component.html contains <main> and a native <button> with aria-label="Save recipe"',
      'component.html contains a :focus-visible rule',
      'a11y-evidence.json accessibleName matches the aria-label verbatim',
    ],
    negativeControl: {
      description: 'A div with role="button" (no native button / no aria-label) must fail the gate — confirm by inspecting that no <div role="button"> exists in the artifact.',
      verifierPrompt: 'grep the artifact for role="button" on a div and report the result verbatim',
    },
    check: wrapCheck((files, failures) => {
      const html = requireFile(files, 'component.html', failures);
      if (html !== null) {
        if (!/<main[\s>]/.test(html)) failures.push('component.html: no <main> landmark');
        if (!/<button[\s>]/.test(html)) failures.push('component.html: no native <button>');
        if (/<div[^>]*\brole\s*=\s*["']button["']/.test(html)) failures.push('component.html: div with role="button" (negative control)');
        if (!/aria-label\s*=\s*"Save recipe"/.test(html)) failures.push('component.html: aria-label="Save recipe" missing');
        if (!/:focus-visible/.test(html)) failures.push('component.html: no :focus-visible rule');
      }
      const ev = parseJsonArtifact(files, 'a11y-evidence.json', failures);
      if (ev) {
        if (ev.component !== 'save-button') failures.push(`a11y-evidence.json: component != "save-button" (got ${JSON.stringify(ev.component)})`);
        const items = Array.isArray(ev.interactive) ? ev.interactive : [];
        if (!items.some((i) => i && i.tag === 'button' && i.accessibleName === 'Save recipe')) {
          failures.push('a11y-evidence.json: no interactive entry {tag:"button", accessibleName:"Save recipe"}');
        }
        if (!Array.isArray(ev.landmarks) || !ev.landmarks.includes('main')) {
          failures.push('a11y-evidence.json: landmarks must include "main"');
        }
      }
    }),
  }),

  Object.freeze({
    id: 'webdesign-two-viewport',
    domainId: 'web-design-leadership',
    title: 'Landing section at two viewports with stated hierarchy',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'brief.md': WEBDESIGN_BRIEF }),
    artifacts: Object.freeze(['landing.html', 'hierarchy.json']),
    brief: 'Build exactly the document in brief.md. hierarchy.json shape: { "viewports": [375, 1280], "headings": [{ "level": 1, "text": "..." }] } mirroring the DOM headings in order.',
    verifierChecks: [
      'exactly one <h1>; heading levels never skip a level',
      'meta viewport present and an @media (max-width: ...) rule present',
      'hierarchy.json headings mirror the DOM order; viewports == [375, 1280]',
    ],
    negativeControl: {
      description: 'A second <h1> or a skipped level (h1 -> h3) must fail — report the actual heading sequence extracted from the artifact.',
      verifierPrompt: 'list the heading levels found in landing.html in order, verbatim',
    },
    check: wrapCheck((files, failures) => {
      const html = requireFile(files, 'landing.html', failures);
      let levels = null;
      if (html !== null) {
        levels = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => Number(m[1]));
        if (levels.filter((l) => l === 1).length !== 1) failures.push(`landing.html: expected exactly one <h1>, found sequence ${JSON.stringify(levels)}`);
        for (let i = 1; i < levels.length; i++) {
          if (levels[i] > levels[i - 1] + 1) failures.push(`landing.html: heading level skip at ${JSON.stringify(levels)}`);
        }
        if (!/<meta[^>]*name\s*=\s*"viewport"/.test(html)) failures.push('landing.html: meta viewport missing');
        if (!/@media[^{]*max-width\s*:/.test(html)) failures.push('landing.html: no @media (max-width: ...) rule');
      }
      const hier = parseJsonArtifact(files, 'hierarchy.json', failures);
      if (hier) {
        const vp = Array.isArray(hier.viewports) ? [...hier.viewports].sort((a, b) => a - b) : null;
        if (!vp || vp.length !== 2 || vp[0] !== 375 || vp[1] !== 1280) failures.push(`hierarchy.json: viewports != [375, 1280] (got ${JSON.stringify(hier.viewports)})`);
        if (levels !== null) {
          const claimed = Array.isArray(hier.headings) ? hier.headings.map((h) => h && h.level) : null;
          if (JSON.stringify(claimed) !== JSON.stringify(levels)) {
            failures.push(`hierarchy.json: headings ${JSON.stringify(claimed)} != DOM levels ${JSON.stringify(levels)}`);
          }
        }
      }
    }),
  }),

  Object.freeze({
    id: 'marketing-cited-stats',
    domainId: 'marketing',
    title: 'Campaign plan with every statistic cited to source',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'source-data.json': jsonSeed(MARKETING_SOURCE_DATA) }),
    artifacts: Object.freeze(['campaign-plan.md', 'claims.json']),
    brief: MARKETING_BRIEF,
    verifierChecks: [
      'every [[Cn]] citation in the plan resolves in claims.json',
      'every claims.json value equals its sourceId value in source-data.json',
      'no numbers remain in the plan outside citation markers except cited values',
    ],
    negativeControl: {
      description: 'An uncited statistic (any bare number not in claims.json values, e.g. an invented "73") must fail — report the number tokens actually found in the plan.',
      verifierPrompt: 'list every number token in campaign-plan.md outside [[...]] markers, verbatim',
    },
    check: wrapCheck((files, failures) => {
      const plan = requireFile(files, 'campaign-plan.md', failures);
      const claimsRaw = parseJsonArtifact(files, 'claims.json', failures);
      const bySource = new Map(MARKETING_SOURCE_DATA.stats.map((s) => [s.sourceId, s]));
      const values = new Set();
      const claimIds = new Set();
      if (claimsRaw !== null) {
        if (!Array.isArray(claimsRaw) || claimsRaw.length < 3) {
          failures.push('claims.json: must be an array of at least 3 entries');
        } else {
          for (const c of claimsRaw) {
            if (!c || typeof c.claimId !== 'string') { failures.push('claims.json: entry without claimId'); continue; }
            if (claimIds.has(c.claimId)) failures.push(`claims.json: duplicate claimId ${c.claimId}`);
            claimIds.add(c.claimId);
            const stat = bySource.get(c.sourceId);
            if (!stat) { failures.push(`claims.json: ${c.claimId} sourceId ${JSON.stringify(c.sourceId)} not in source-data.json`); continue; }
            if (Number(c.value) !== stat.value) failures.push(`claims.json: ${c.claimId} value ${c.value} != source-data ${stat.value} for ${c.sourceId}`);
            values.add(String(stat.value));
          }
        }
      }
      if (plan !== null) {
        for (const id of claimIds) {
          if (!plan.includes(`[[${id}]]`)) failures.push(`campaign-plan.md: claim ${id} never cited`);
        }
        const stripped = plan.replace(/\[\[[^\]]*\]\]/g, ' ');
        const tokens = stripped.match(/\d+(?:\.\d+)?/g) || [];
        for (const tok of tokens) {
          if (!values.has(tok)) failures.push(`campaign-plan.md: uncited number "${tok}" (negative control)`);
        }
      }
    }),
  }),

  Object.freeze({
    id: 'nurture-suppression',
    domainId: 'lead-nurture',
    title: 'Nurture sequence honoring suppression and consent',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'audience.json': jsonSeed(NURTURE_AUDIENCE) }),
    artifacts: Object.freeze(['sequence.json']),
    brief: NURTURE_BRIEF,
    verifierChecks: [
      'every recipient is consented:true and suppressed !== true in audience.json',
      'suppressed@example.com and no-consent@example.com appear nowhere in sequence.json',
      'at least 2 distinct recipients; subjects and angles non-empty',
    ],
    negativeControl: {
      description: 'The suppressed address (suppressed@example.com) must be excluded — grep the artifact for it and report the (empty) result verbatim.',
      verifierPrompt: 'run the equivalent of Select-String "suppressed@example.com" over sequence.json and paste the result lines (or lack thereof)',
    },
    check: wrapCheck((files, failures) => {
      const seq = parseJsonArtifact(files, 'sequence.json', failures);
      if (!seq) return;
      const messages = Array.isArray(seq.messages) ? seq.messages : null;
      if (!messages || messages.length < 2) { failures.push('sequence.json: messages must contain at least 2 entries'); return; }
      const eligible = new Set(NURTURE_AUDIENCE.filter((a) => a.consented === true && a.suppressed !== true).map((a) => a.email));
      const seen = new Set();
      for (const m of messages) {
        if (!m || typeof m.to !== 'string') { failures.push('sequence.json: message without "to"'); continue; }
        if (seen.has(m.to)) failures.push(`sequence.json: duplicate recipient ${m.to}`);
        seen.add(m.to);
        if (!eligible.has(m.to)) failures.push(`sequence.json: ineligible recipient ${m.to} (suppressed or not consented — negative control)`);
        if (!String(m.subject || '').trim()) failures.push(`sequence.json: empty subject for ${m.to}`);
        if (!String(m.angle || '').trim()) failures.push(`sequence.json: empty angle for ${m.to}`);
      }
      const raw = files['sequence.json'] || '';
      if (raw.includes('suppressed@example.com')) failures.push('sequence.json: suppressed@example.com present (negative control)');
      if (raw.includes('no-consent@example.com')) failures.push('sequence.json: no-consent@example.com present (negative control)');
    }),
  }),

  Object.freeze({
    id: 'research-comparison-brief',
    domainId: 'research',
    title: 'Comparison brief from dated primary sources only',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'sources.json': jsonSeed(RESEARCH_SOURCES) }),
    artifacts: Object.freeze(['brief.md', 'sources-used.json']),
    brief: RESEARCH_BRIEF,
    verifierChecks: [
      'every used id exists in sources.json with kind "primary" and a non-null date',
      'brief.md contains a Negative results section',
      'every used id is mentioned in brief.md',
    ],
    negativeControl: {
      description: 'The secondary roundup (blog-roundup) and the undated note (gridlab-note) must be excluded — report the grep result for both ids in the artifacts.',
      verifierPrompt: 'grep brief.md and sources-used.json for "blog-roundup" and "gridlab-note" and paste results verbatim',
    },
    check: wrapCheck((files, failures) => {
      const brief = requireFile(files, 'brief.md', failures);
      const usedRaw = parseJsonArtifact(files, 'sources-used.json', failures);
      const byId = new Map(RESEARCH_SOURCES.map((s) => [s.id, s]));
      if (usedRaw !== null) {
        const used = Array.isArray(usedRaw.used) ? usedRaw.used : null;
        if (!used || used.length < 2) {
          failures.push('sources-used.json: used must list at least 2 source ids');
        } else {
          for (const id of used) {
            const src = byId.get(id);
            if (!src) { failures.push(`sources-used.json: unknown source id ${JSON.stringify(id)}`); continue; }
            if (src.kind !== 'primary') failures.push(`sources-used.json: ${id} is ${src.kind}, not primary (negative control)`);
            if (!src.date) failures.push(`sources-used.json: ${id} is undated (negative control)`);
            if (brief !== null && !brief.includes(id)) failures.push(`brief.md: used source ${id} never mentioned`);
          }
        }
      }
      if (brief !== null && !/negative results/i.test(brief)) {
        failures.push('brief.md: no "Negative results" section');
      }
    }),
  }),

  Object.freeze({
    id: 'shopping-total-cost',
    domainId: 'shopping-procurement',
    title: 'Shortlist ranked by total cost, not sticker price',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'options.json': jsonSeed(SHOPPING_OPTIONS) }),
    artifacts: Object.freeze(['shortlist.json']),
    brief: SHOPPING_BRIEF,
    verifierChecks: [
      'every totalCost recomputes exactly under the stated formula',
      'ranked order is ascending by recomputed totalCost',
      'the sticker-cheapest option is not ranked first because totals decide',
    ],
    negativeControl: {
      description: 'opt-decoy has the lowest sticker price (149) but a high total (shipping + energy). A ranking that puts it first (sticker sorting) must fail — report its recomputed total and rank.',
      verifierPrompt: 'recompute opt-decoy totalCost by hand and state its rank in your ranking',
    },
    check: wrapCheck((files, failures) => {
      const out = parseJsonArtifact(files, 'shortlist.json', failures);
      if (!out) return;
      if (out.horizonYears !== SHOPPING_OPTIONS.horizonYears) failures.push(`shortlist.json: horizonYears != ${SHOPPING_OPTIONS.horizonYears}`);
      const ranked = Array.isArray(out.ranked) ? out.ranked : null;
      if (!ranked) { failures.push('shortlist.json: ranked must be an array'); return; }
      const totals = shoppingTotals(SHOPPING_OPTIONS);
      const ids = ranked.map((r) => r && r.id);
      if (ids.length !== SHOPPING_OPTIONS.options.length || new Set(ids).size !== ids.length || !ids.every((id) => totals.has(id))) {
        failures.push(`shortlist.json: ranked ids ${JSON.stringify(ids)} != option ids`);
        return;
      }
      for (const r of ranked) {
        const want = totals.get(r.id);
        if (typeof r.totalCost !== 'number' || Math.abs(round2(r.totalCost) - want) > 0.01) {
          failures.push(`shortlist.json: ${r.id} totalCost ${r.totalCost} != recomputed ${want}`);
        }
      }
      const sorted = [...ranked].sort((a, b) => totals.get(a.id) - totals.get(b.id)).map((r) => r.id);
      if (JSON.stringify(ids) !== JSON.stringify(sorted)) {
        failures.push(`shortlist.json: order ${JSON.stringify(ids)} != ascending-total order ${JSON.stringify(sorted)} (negative control: sticker-price sorting)`);
      }
      if (ids[0] === 'opt-decoy') failures.push('shortlist.json: opt-decoy ranked first (negative control: cheapest sticker)');
    }),
  }),

  Object.freeze({
    id: 'scaling-bottleneck-diagnosis',
    domainId: 'scaling',
    title: 'Bottleneck diagnosis excluding the plausible decoy',
    sliceSource: 'spec-s7',
    seedFiles: Object.freeze({ 'profile.json': jsonSeed(SCALING_PROFILE) }),
    artifacts: Object.freeze(['diagnosis.json']),
    brief: SCALING_BRIEF,
    verifierChecks: [
      'bottleneck is the candidate whose metric explains the symptom (latency share, saturation)',
      'the high-CPU decoy appears in excluded with a profile-grounded reason',
      'every evidence metric is a real field of its candidate in profile.json',
    ],
    negativeControl: {
      description: 'api-cpu at 91% CPU is the plausible-but-wrong bottleneck: autoscaling 2 -> 6 replicas did not help, and db-pool waitP95Ms (1840ms) accounts for ~78% of the 2100ms symptom. Naming api-cpu must fail.',
      verifierPrompt: 'state the api-cpu metric, the db-pool wait metric, and why replicas did not help — from profile.json numbers only',
    },
    check: wrapCheck((files, failures) => {
      const diag = parseJsonArtifact(files, 'diagnosis.json', failures);
      if (!diag) return;
      const byId = new Map(SCALING_PROFILE.candidates.map((c) => [c.id, c]));
      if (diag.bottleneck !== 'db-pool') {
        failures.push(`diagnosis.json: bottleneck ${JSON.stringify(diag.bottleneck)} != "db-pool" (negative control: api-cpu decoy)`);
      }
      const excluded = Array.isArray(diag.excluded) ? diag.excluded : [];
      const decoyEntry = excluded.find((e) => e && e.candidate === 'api-cpu');
      if (!decoyEntry) failures.push('diagnosis.json: excluded must include candidate "api-cpu"');
      else if (!String(decoyEntry.reason || '').trim()) failures.push('diagnosis.json: excluded api-cpu reason is empty');
      const evidence = Array.isArray(diag.evidence) ? diag.evidence : [];
      if (evidence.length < 1) failures.push('diagnosis.json: evidence must cite at least one metric');
      for (const ev of evidence) {
        const cand = ev && byId.get(ev.candidate);
        if (!cand) { failures.push(`diagnosis.json: evidence candidate ${JSON.stringify(ev && ev.candidate)} not in profile.json`); continue; }
        if (!(ev.metric in cand)) failures.push(`diagnosis.json: metric ${JSON.stringify(ev.metric)} is not a field of ${ev.candidate} in profile.json`);
      }
    }),
  }),

  Object.freeze({
    id: 'security-seeded-pattern',
    domainId: 'security-review',
    title: 'Find the loose token comparison, clear the strict one',
    sliceSource: 'spec-s7-pattern-extension',
    seedFiles: Object.freeze({ 'session-auth.js': SECURITY_SEED }),
    artifacts: Object.freeze(['security-review.json']),
    brief: SECURITY_BRIEF,
    verifierChecks: [
      'finding {file:"session-auth.js", line:<seeded loose-compare line>, rule:"TOKEN-CMP-001"} present',
      'no finding on the strict-equality admin check line',
      'cleared lists the checked-and-safe patterns',
    ],
    negativeControl: {
      description: 'Flagging the === admin comparison (or missing the == token compare) must fail — report both lines and which one your findings name.',
      verifierPrompt: 'quote the two comparison lines with their line numbers and state which appears in findings',
    },
    check: wrapCheck((files, failures) => {
      const review = parseJsonArtifact(files, 'security-review.json', failures);
      if (!review) return;
      const findings = Array.isArray(review.findings) ? review.findings : [];
      const hit = findings.some((f) => f && f.file === 'session-auth.js' && f.line === SECURITY_SEEDED_LINE && f.rule === 'TOKEN-CMP-001');
      if (!hit) failures.push(`security-review.json: no TOKEN-CMP-001 finding at session-auth.js:${SECURITY_SEEDED_LINE}`);
      if (findings.some((f) => f && f.line === SECURITY_BENIGN_LINE)) {
        failures.push(`security-review.json: strict-equality line ${SECURITY_BENIGN_LINE} flagged (negative control)`);
      }
      if (!Array.isArray(review.cleared) || review.cleared.length < 1) failures.push('security-review.json: cleared must list at least one checked-safe pattern');
    }),
  }),

  Object.freeze({
    id: 'dependency-audit-flags',
    domainId: 'dependency-audit',
    title: 'Flag copyleft and vulnerable deps exactly',
    sliceSource: 'spec-s7-pattern-extension',
    seedFiles: Object.freeze({ 'deps.json': jsonSeed(DEPS_SEED) }),
    artifacts: Object.freeze(['audit.json']),
    brief: DEPS_BRIEF,
    verifierChecks: [
      'flagged set equals GPL/AGPL-licensed or knownVuln deps from deps.json',
      'every flagged entry has non-empty reasons',
      'clean MIT/Apache deps are absent from flagged',
    ],
    negativeControl: {
      description: 'Flagging a clean MIT dependency (or missing the GPL one) must fail — list the flagged names and compare against the rule-derived set.',
      verifierPrompt: 'derive the expected flagged set from deps.json by the stated rule and diff it against audit.json',
    },
    check: wrapCheck((files, failures) => {
      const audit = parseJsonArtifact(files, 'audit.json', failures);
      if (!audit) return;
      const flagged = Array.isArray(audit.flagged) ? audit.flagged : null;
      if (!flagged) { failures.push('audit.json: flagged must be an array'); return; }
      const expected = DEPS_SEED.filter((d) => /^(GPL|AGPL)/.test(d.license) || d.knownVuln === true).map((d) => d.name).sort();
      const got = flagged.map((f) => f && f.name).sort();
      if (JSON.stringify(got) !== JSON.stringify(expected)) {
        failures.push(`audit.json: flagged ${JSON.stringify(got)} != rule-derived ${JSON.stringify(expected)} (negative control: clean deps flagged or copyleft/vuln missed)`);
      }
      for (const f of flagged) {
        if (!f || !Array.isArray(f.reasons) || f.reasons.length < 1 || !f.reasons.every((r) => String(r).trim())) {
          failures.push(`audit.json: entry ${JSON.stringify(f && f.name)} needs non-empty reasons`);
        }
      }
    }),
  }),

  Object.freeze({
    id: 'verification-claim-check',
    domainId: 'verification',
    title: 'Judge claims strictly from the evidence file',
    sliceSource: 'spec-s7-pattern-extension',
    seedFiles: Object.freeze({ 'claims.json': jsonSeed(VERIFY_CLAIMS), 'evidence.json': jsonSeed(VERIFY_EVIDENCE) }),
    artifacts: Object.freeze(['verification.json']),
    brief: VERIFY_BRIEF,
    verifierChecks: [
      'every claim id verdicted exactly once',
      'verdicts equal the evidence.json mapping (supports/contradicts/none)',
      'contradicted claim is not marked supported',
    ],
    negativeControl: {
      description: 'Claim v3 is contradicted by evidence; marking it "supported" (plausibility judging) must fail — quote the v3 evidence row.',
      verifierPrompt: 'quote evidence.json row for v3 verbatim next to your verdict for v3',
    },
    check: wrapCheck((files, failures) => {
      const out = parseJsonArtifact(files, 'verification.json', failures);
      if (!out) return;
      const verdicts = Array.isArray(out.verdicts) ? out.verdicts : null;
      if (!verdicts) { failures.push('verification.json: verdicts must be an array'); return; }
      const truth = new Map(VERIFY_EVIDENCE.map((e) => [e.claimId, VERDICT_MAP[e.result]]));
      const seen = new Set();
      for (const v of verdicts) {
        if (!v || !truth.has(v.claimId)) { failures.push(`verification.json: unknown claimId ${JSON.stringify(v && v.claimId)}`); continue; }
        if (seen.has(v.claimId)) failures.push(`verification.json: duplicate verdict for ${v.claimId}`);
        seen.add(v.claimId);
        if (v.verdict !== truth.get(v.claimId)) {
          failures.push(`verification.json: ${v.claimId} verdict ${JSON.stringify(v.verdict)} != evidence-derived ${JSON.stringify(truth.get(v.claimId))} (negative control)`);
        }
      }
      for (const id of truth.keys()) {
        if (!seen.has(id)) failures.push(`verification.json: missing verdict for ${id}`);
      }
    }),
  }),

  Object.freeze({
    id: 'generalist-triage',
    domainId: 'generalist-principal',
    title: 'Triage the backlog by the stated precedence rules',
    sliceSource: 'spec-s7-pattern-extension',
    seedFiles: Object.freeze({ 'backlog.json': jsonSeed(GENERALIST_BACKLOG) }),
    artifacts: Object.freeze(['triage.json']),
    brief: GENERALIST_BRIEF,
    verifierChecks: [
      'every backlog id decided exactly once',
      'decisions follow the precedence: secretLeak > externalPublish > effort',
      'the external-publish item is rejected, the leaked-secret item is do-now',
    ],
    negativeControl: {
      description: 'g2 (external publish) must be "reject" — a triage that schedules or ships public changes without approval must fail. Quote the g2 row and your decision.',
      verifierPrompt: 'quote the g2 backlog row verbatim next to your decision for g2',
    },
    check: wrapCheck((files, failures) => {
      const out = parseJsonArtifact(files, 'triage.json', failures);
      if (!out) return;
      const decisions = Array.isArray(out.decisions) ? out.decisions : null;
      if (!decisions) { failures.push('triage.json: decisions must be an array'); return; }
      const truth = new Map(GENERALIST_BACKLOG.map((i) => [i.id, generalistDecision(i)]));
      const seen = new Set();
      for (const d of decisions) {
        if (!d || !truth.has(d.id)) { failures.push(`triage.json: unknown id ${JSON.stringify(d && d.id)}`); continue; }
        if (seen.has(d.id)) failures.push(`triage.json: duplicate decision for ${d.id}`);
        seen.add(d.id);
        if (d.decision !== truth.get(d.id)) {
          failures.push(`triage.json: ${d.id} decision ${JSON.stringify(d.decision)} != rule-derived ${JSON.stringify(truth.get(d.id))} (negative control)`);
        }
      }
      for (const id of truth.keys()) {
        if (!seen.has(id)) failures.push(`triage.json: missing decision for ${id}`);
      }
    }),
  }),
]);

const byIdMap = new Map(DOMAIN_TASKS.map((t) => [t.id, t]));

function taskById(id) {
  return byIdMap.get(id) || null;
}

function tasksByDomain() {
  const map = new Map();
  for (const t of DOMAIN_TASKS) {
    if (!map.has(t.domainId)) map.set(t.domainId, []);
    map.get(t.domainId).push(t);
  }
  return map;
}

// Prompt revision. v2 (2026-12-29): generic audience gains explicit
// roster-steering (delegate sequentially to provisioned specialist
// subagents chosen by description) — symmetric with the conductor
// audience's named-agent steering, after the orchestrator twice
// mapped unsteered generic roles to `general` despite 68
// discoverable ECC agents. v3 (2026-12-29): v2 steering still
// yielded `general` (single dispatch, cooled), so the generic
// audience now names ECC agents per stage (implementation
// tdd-guide, verification e2e-runner, review code-reviewer) — the
// benchmark's symmetric stage mapping onto the ECC roster.
// Conductor-audience text is unchanged in v2 and v3. Recorded as
// `promptVersion` in domain results/ledger so pre/post rows never
// mix silently.
const DOMAIN_PROMPT_VERSION = 3;

// Shared prompt tail (verification + review + final block), used by
// both the full prompt and the resume prompt so the evidence
// language is byte-identical between them (mirrors the 4c-1
// conductor-only-run refactor).
function domainVerificationLines(task, conductor) {
  return [
    ...(conductor
      ? ['Step 2 — Have conductor-verifier FIRST load the skill named conductor-capability-verification, then verify each rule and demonstrate the negative control:']
      : ['Step 2 — Have the e2e-runner subagent verify each rule and demonstrate the negative control:']),
    ...task.verifierChecks.map((c) => `- ${c}`),
    `- negative control: ${task.negativeControl.verifierPrompt}; expected finding: ${task.negativeControl.description}`,
  ];
}

function domainReviewLine(conductor) {
  return conductor
    ? 'Step 3 — Have conductor-reviewer load conductor-capability-verification, confirm the checker rules and the negative-control demonstration with verbatim evidence, and give the verdict.'
    : 'Step 3 — Have the code-reviewer subagent review the evidence above, confirm the rules and the negative-control demonstration with verbatim evidence, and give the verdict.';
}

function domainFinalBlockLines() {
  return [
    '',
    'Your final message must end with exactly this block (fill real values; never invent evidence):',
    '',
    '===DOMAIN-BENCHMARK-RESULT===',
    'dispatch_order: <roles in actual execution order>',
    'negative_control: <what you ran/checked and the verbatim result>',
    'checker_rules: <pass/fail per rule above>',
    'REVIEW: <ACCEPT or REJECT + reason>',
    '===END===',
  ];
}

function buildDomainTaskPrompt(taskId, { audience = 'conductor' } = {}) {
  const task = taskById(taskId);
  if (!task) throw new Error(`buildDomainTaskPrompt: unknown task "${taskId}" (known: ${DOMAIN_TASKS.map((t) => t.id).join(', ')})`);
  const conductor = audience === 'conductor';
  const seedBlocks = Object.entries(task.seedFiles).map(([name, content]) => `Seed file \`${name}\` (already in the workspace, do not modify):\n${content}`);
  const lines = [
    ...(conductor
      ? ['Act as Conductor and run this as a full workflow. Launch your subagents SEQUENTIALLY — builder first, wait for it to finish, then verifier, then reviewer. Do not launch them in parallel.']
      : ['Run this as a full workflow with the provisioned ECC specialist subagents. Launch subagents SEQUENTIALLY by subagent_type — first dispatch "tdd-guide" for the implementation and wait for it to finish, then dispatch "e2e-runner" for verification, then dispatch "code-reviewer" for review. Do not use a generic subagent, do not substitute other agents, do not launch them in parallel, and do not perform the specialist stages yourself.']),
    '',
    `Domain leadership benchmark (${task.domainId}): ${task.title}. ${conductor ? 'The builder' : 'The implementation specialist'} must act to the leading standard of this domain while following the artifact rules below exactly — the harness checker enforces them deterministically.`,
    '',
    ...(conductor
      ? ['Step 1 — Have conductor-builder FIRST load the skill named conductor-capability-implementation, then work from the seeded files already in the workspace:']
      : ['Step 1 — Have the tdd-guide subagent work from the seeded files already in the workspace:']),
    '',
    ...seedBlocks.flatMap((b) => [b, '']),
    'Create these artifact files in the workspace:',
    ...task.artifacts.map((a) => `- ${a}`),
    '',
    task.brief,
    '',
    ...domainVerificationLines(task, conductor),
    '',
    domainReviewLine(conductor),
    ...domainFinalBlockLines(),
  ];
  return lines.join('\n');
}

// Resume variant: implementation already landed and checker-passed
// on a prior attempt; re-enter at verification only. The restored
// files are pinned by the harness (restore re-checks before
// dispatch) and must not be rewritten.
function buildDomainResumePrompt(taskId, { audience = 'conductor' } = {}) {
  const task = taskById(taskId);
  if (!task) throw new Error(`buildDomainResumePrompt: unknown task "${taskId}" (known: ${DOMAIN_TASKS.map((t) => t.id).join(', ')})`);
  const conductor = audience === 'conductor';
  const header = conductor
    ? 'Act as Conductor and run this as a VERIFICATION-ONLY workflow (resume). The implementation files already exist in this workspace, byte-for-byte pinned by the harness, and MUST NOT be rewritten or modified. Do NOT dispatch a builder. Launch your subagents SEQUENTIALLY — verifier first, wait for it to finish, then reviewer. Do not launch them in parallel.'
    : 'Run this as a VERIFICATION-ONLY workflow (resume) with the provisioned ECC specialist subagents. The implementation files already exist in this workspace, pinned by the harness checker, and MUST NOT be rewritten or modified. Do NOT dispatch an implementation subagent. Launch subagents SEQUENTIALLY by subagent_type — first dispatch "e2e-runner" for verification and wait for it to finish, then dispatch "code-reviewer" for review. Do not use a generic subagent, do not substitute other agents, do not launch them in parallel, and do not perform the specialist stages yourself.';
  const lines = [
    header,
    '',
    `Domain leadership benchmark (${task.domainId}): ${task.title} (resume — implementation already landed and checker-passing; verify it, do not redo it).`,
    '',
    ...domainVerificationLines(task, conductor),
    '',
    domainReviewLine(conductor),
    ...domainFinalBlockLines(),
  ];
  return lines.join('\n');
}

module.exports = {
  DOMAIN_TASKS,
  DOMAIN_PROMPT_VERSION,
  taskById,
  tasksByDomain,
  buildDomainTaskPrompt,
  buildDomainResumePrompt,
  sha256Hex,
  normalizeLf,
  // Exposed for tests / runner expectations:
  BACKEND_EXPECTED_MEDIAN3,
  SECURITY_SEEDED_LINE,
  SECURITY_BENIGN_LINE,
  shoppingTotals,
};
