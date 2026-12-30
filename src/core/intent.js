'use strict';

// Intent classification and risk assessment. Deterministic keyword rules.
// Selects roles from task requirements - never a fixed full team.
// Planning-first (operator directive 2026-12-30): every execution category
// carries the Architect, so a plan (step graph + measurable criteria)
// exists before any Builder dispatch. Only trivial questions run direct
// under the Conductor alone — the analogue of answering a simple question
// without convening a team, never a licence to build unplanned work.

const CATEGORY_RULES = Object.freeze([
  { category: 'design', patterns: ['design', 'visual', 'landing', 'interface', 'ui', 'ux', 'brand', 'creative'] },
  { category: 'security', patterns: ['security', 'secure', 'injection', 'vulnerab', 'auth', 'xss', 'csrf', 'secret', 'audit'] },
  { category: 'verification', patterns: ['verify', 'test', 'acceptance', 'evidence', 'validate', 'control'] },
  { category: 'research', patterns: ['research', 'investigate', 'compare', 'market'] },
  { category: 'implementation', patterns: ['implement', 'parser', 'function', 'code', 'build', 'feature', 'refactor'] }
]);

const RISK_SIGNALS = Object.freeze([
  { signal: 'production', words: ['production', 'prod', 'live'] },
  { signal: 'credential', words: ['credential', 'credentials', 'secret', 'secrets', 'token', 'password', 'api key', 'apikey'] },
  { signal: 'deploy', words: ['deploy', 'publish', 'release'] },
  { signal: 'destructive', words: ['rm -rf', 'delete', 'drop table', 'wipe', 'destroy'] },
  { signal: 'external', words: ['purchase', 'payment', 'wire transfer', 'sign contract'] }
]);

const ROLE_SETS = Object.freeze({
  question: ['Conductor'],
  research: ['Conductor', 'Scout', 'Architect'],
  implementation: ['Conductor', 'Architect', 'Builder', 'Verifier'],
  verification: ['Conductor', 'Architect', 'Verifier', 'Reviewer'],
  design: ['Conductor', 'Scout', 'Architect', 'Reviewer'],
  security: ['Conductor', 'Architect', 'Security', 'Verifier', 'Reviewer']
});

const VERIFICATION_DEPTH = Object.freeze({
  question: 'none',
  research: 'structural',
  implementation: 'structural',
  verification: 'independent',
  design: 'independent',
  security: 'independent'
});

const COMPLEX_MARKERS = Object.freeze(['entire', 'architecture', 'across all', 'migrate', 'orchestration', 'multi-module', 'refactor']);

function classifyIntent({ text }) {
  const raw = String(text || '').trim();
  const lower = raw.toLowerCase();
  const wordSet = new Set(lower.split(/[^a-z0-9-]+/).filter(Boolean));
  // Whole-word matching for single words; phrases match as substrings.
  const mentions = (w) => (w.includes(' ') || w.includes('-') ? lower.includes(w) : wordSet.has(w));
  const riskSignals = RISK_SIGNALS.filter((r) => r.words.some(mentions)).map((r) => r.signal);
  if (raw.length === 0) {
    return { category: 'question', complexity: 'trivial', riskLevel: 'medium', riskSignals: [], requiredRoles: ['Conductor'], verificationDepth: 'none', rejectReason: 'intent rejected: empty intent' };
  }

  // Category by matched-pattern count, then earliest mention. A pattern
  // only counts at a word boundary: raw substring matching classified
  // "build" as design (contains "ui") and "contest" as verification
  // (contains "test"), and list order let any single early-category word
  // override a task that mentioned several other kinds of work.
  let category = 'question';
  let best = null;
  const atBoundary = (idx) => idx === 0 || !/[a-z0-9-]/.test(lower[idx - 1]);
  for (const rule of CATEGORY_RULES) {
    const hits = rule.patterns
      .map((p) => lower.indexOf(p))
      .filter((idx) => idx >= 0 && atBoundary(idx));
    if (hits.length === 0) continue;
    const candidate = { category: rule.category, count: hits.length, first: Math.min(...hits) };
    if (!best || candidate.count > best.count || (candidate.count === best.count && candidate.first < best.first)) {
      best = candidate;
    }
  }
  if (best) category = best.category;

  let riskLevel = 'low';
  if (riskSignals.length > 0) riskLevel = 'medium';
  if (riskSignals.includes('production') || riskSignals.includes('credential') || riskSignals.includes('deploy')) riskLevel = 'high';
  if (riskSignals.includes('destructive') || riskSignals.includes('external')) riskLevel = 'critical';
  // Security-sensitive work carries inherent risk even without an explicit signal.
  if (category === 'security' && riskLevel === 'low') riskLevel = 'medium';

  const words = lower.split(/\s+/).filter(Boolean);
  let complexity = 'moderate';
  if (words.length <= 8 && category === 'question') complexity = 'trivial';
  if (COMPLEX_MARKERS.some((m) => lower.includes(m))) complexity = 'complex';

  const result = {
    category,
    complexity,
    riskLevel,
    riskSignals,
    requiredRoles: [...ROLE_SETS[category]],
    verificationDepth: VERIFICATION_DEPTH[category]
  };
  if (riskSignals.includes('destructive') || riskSignals.includes('external')) {
    result.rejectReason = `intent rejected: ${riskSignals.filter((s) => s === 'destructive' || s === 'external').join(', ')} operations are outside authorized scope`;
  }
  return result;
}

module.exports = { classifyIntent, CATEGORY_RULES, ROLE_SETS };
