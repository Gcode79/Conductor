'use strict';

// Intent classification and risk assessment. Deterministic keyword rules.
// Selects roles from task requirements - never a fixed full team.

const CATEGORY_RULES = Object.freeze([
  { category: 'design', patterns: ['design', 'visual', 'landing', 'interface', 'ui', 'ux', 'brand', 'creative'] },
  { category: 'security', patterns: ['security', 'injection', 'vulnerab', 'auth', 'xss', 'csrf', 'secret', 'audit'] },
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
  research: ['Conductor', 'Scout'],
  implementation: ['Conductor', 'Builder', 'Verifier'],
  verification: ['Conductor', 'Verifier', 'Reviewer'],
  design: ['Conductor', 'Scout', 'Architect', 'Reviewer'],
  security: ['Conductor', 'Security', 'Verifier', 'Reviewer']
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

  let category = 'question';
  for (const rule of CATEGORY_RULES) {
    if (rule.patterns.some((p) => lower.includes(p))) { category = rule.category; break; }
  }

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
