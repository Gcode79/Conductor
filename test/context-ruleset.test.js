'use strict';

// SOP-07 operating contexts + versioned common ruleset, SOP-06 §7 domain
// leadership binding, and prompt v3 assembly order. Contexts/ruleset are
// registries with conformance validators; prompt assembly attaches ruleset
// always and context/leadership bodies only when bound; the runtime binds
// both deterministically (explicit id wins, category/tag derivation,
// diagnosed generalist fallback) and fails closed on unknown explicit ids.
// Fixture adapters only; no provider is contacted.

process.env.CONDUCTOR_TEST_MODE = process.env.CONDUCTOR_TEST_MODE || '1';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const capability = require('../src/core/capability');
const operatingContext = require('../src/core/context');
const ruleset = require('../src/core/ruleset');
const { assemblePrompt, PROMPT_VERSION } = require('../src/core/prompt');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, 'fixtures', `tmp-context-ruleset-${process.pid}`);

const BASE_POLICY = {
  version: 'beta-0.2a-v1',
  denyByDefault: true,
  roleAuthority: {
    Conductor: ['delegate', 'authorize', 'recover', 'compose_team', 'accept'],
    Scout: ['discover', 'read_synthetic'],
    Architect: ['plan', 'define_criteria'],
    Builder: ['implement_synthetic'],
    Verifier: ['verify', 'negative_control'],
    Reviewer: ['review', 'reject'],
    Security: ['evaluate_policy', 'protect_boundary']
  },
  allowedResources: ['beta-0.2a/synthetic/**'],
  prohibitedOperations: ['network', 'child_process', 'live_agent', 'provider_call', 'credential_access', 'policy_modification'],
  immutable: true
};

const implCap = () => capability.DESCRIPTORS.find((c) => c.id === 'implementation');
const assemble = (overrides = {}) => assemblePrompt({
  role: 'Builder',
  stepId: 's1',
  taskText: 'implement a small parser function',
  capability: implCap(),
  candidateHash: 'candidate-A',
  workspace: null,
  allowedResources: ['beta-0.2a/synthetic/**'],
  priorArtifacts: [],
  ...overrides
});

describe('operating context registry (SOP-07)', () => {
  it('validates clean and carries develop/research/review', () => {
    assert.deepEqual(operatingContext.validateContexts(), { ok: true, issues: [] });
    assert.deepEqual(operatingContext.listContexts().map((c) => c.id).sort(), ['develop', 'research', 'review']);
  });

  it('planning metadata carries priorities/operations, never the guidance body', () => {
    for (const meta of operatingContext.listContexts()) {
      assert.equal('guidance' in meta, false, meta.id);
      assert.equal(meta.contextVersion, 1, meta.id);
      assert.ok(meta.priorities.length >= 3, meta.id);
      assert.ok(meta.favoredOperations.length >= 1, meta.id);
      assert.ok(meta.evidenceExpectations.length >= 2, meta.id);
    }
    const body = operatingContext.loadContext('research');
    assert.ok(body.guidance.length >= 40);
    assert.equal(operatingContext.loadContext('nope'), null);
    assert.equal(operatingContext.contextById('nope'), null);
  });

  it('category mapping is deterministic with develop as default', () => {
    assert.equal(operatingContext.contextForCategory('research'), 'research');
    assert.equal(operatingContext.contextForCategory('verification'), 'review');
    assert.equal(operatingContext.contextForCategory('security'), 'review');
    assert.equal(operatingContext.contextForCategory('implementation'), 'develop');
    assert.equal(operatingContext.contextForCategory('design'), 'develop');
    assert.equal(operatingContext.contextForCategory('question'), 'develop');
  });

  it('validator rejects tampered descriptors', () => {
    const base = structuredClone(operatingContext.CONTEXT_DESCRIPTORS[0]);
    const cases = [
      [(d) => { d.guidance = 'short'; }, /guidance must be at least 40/],
      [(d) => { d.priorities = ['only one']; }, /priorities must be at least 3/],
      [(d) => { d.favoredOperations = ['fly_to_moon']; }, /unknown operation "fly_to_moon"/],
      [(d) => { d.evidenceExpectations = ['only_one']; }, /evidenceExpectations must be at least 2/],
      [(d) => { d.version = 0; }, /version must be a positive integer/]
    ];
    for (const [mutate, pattern] of cases) {
      const bad = structuredClone(base);
      mutate(bad);
      assert.ok(operatingContext.validateContext(bad).some((i) => pattern.test(i)), String(pattern));
    }
  });
});

describe('versioned common ruleset (SOP-07 §1)', () => {
  it('validates clean; metadata carries a stable digest over rule text', () => {
    assert.deepEqual(ruleset.validateRuleset(), { ok: true, issues: [] });
    const meta = ruleset.rulesetMetadata();
    assert.equal(meta.id, 'conductor-common-ruleset');
    assert.equal(meta.version, 14);
    assert.equal(meta.ruleCount, ruleset.COMMON_RULESET.rules.length);
    assert.match(meta.digest, /^[0-9a-f]{64}$/);
    assert.equal(ruleset.rulesetDigest(), meta.digest);
    for (const category of ['security', 'testing', 'workflow', 'evidence']) {
      assert.ok(meta.categories.includes(category), category);
    }
  });

  it('loaded copies are isolated from the frozen registry', () => {
    assert.ok(Object.isFrozen(ruleset.COMMON_RULESET));
    const copy = ruleset.loadRuleset();
    copy.rules[0].text = 'tampered rule text that must not leak back';
    copy.version = 99;
    const fresh = ruleset.loadRuleset();
    assert.notEqual(fresh.rules[0].text, copy.rules[0].text);
    assert.equal(fresh.version, 14);
    assert.equal(ruleset.rulesetDigest(fresh), ruleset.rulesetMetadata().digest);
  });

  it('validator rejects duplicate ids, bad categories, and thin rules', () => {
    const dup = ruleset.loadRuleset();
    dup.rules.push({ ...dup.rules[0] });
    assert.ok(ruleset.validateRuleset(dup).issues.some((i) => /duplicate rule id/.test(i)));
    const thin = ruleset.loadRuleset();
    thin.rules = thin.rules.filter((r) => r.category !== 'evidence');
    thin.rules[0].text = 'too short';
    const issues = ruleset.validateRuleset(thin).issues;
    assert.ok(issues.some((i) => /at least 20 characters/.test(i)), JSON.stringify(issues));
    assert.ok(issues.some((i) => /required category "evidence"/.test(i)), JSON.stringify(issues));
  });

  it('rendered block declares always-on subordinate rules', () => {
    const block = ruleset.renderRulesetBlock();
    assert.ok(block.includes('[COMMON RULESET — conductor-common-ruleset · v14 · always-on]'));
    assert.ok(block.includes('[SEC-01 · security]'));
    assert.ok(block.includes('never widen authority'));
    assert.ok(block.includes('re-implements candidate logic proves only the copy'), 'TST-01 forbids clone-testing');
    assert.ok(block.includes('[TST-03 · testing]'), 'reachable-path coverage rule present');
    assert.ok(block.includes('threshold±1'), 'TST-03 requires boundary probing');
    assert.ok(block.includes('rendered layout is behavior'), 'TST-03 requires rendered-layout evidence for UI candidates');
    assert.ok(block.includes('hyphen-splits and single-word orphan lines'), 'TST-03 names the layout defects DOM walks cannot see');
    assert.ok(block.includes('DOM-only evidence never discharges layout claims'), 'TST-03 forbids DOM-only layout verification');
    assert.ok(block.includes('[TST-04 · testing]'), 'QA phase-gate rule present');
    assert.ok(block.includes('no build before an authorized complete plan (G0)'), 'TST-04 names the phase gates');
    assert.ok(block.includes('Core mission at every phase'), 'TST-04 carries the core mission into every prompt');
    assert.ok(block.includes('reliability (fail-closed, evidence-bound) and premium (the blueprint bar)'), 'TST-04 states both mission bars');
    assert.ok(block.includes('load probe'), 'TST-01 requires a zero-console-error load probe');
    assert.ok(block.includes('[TST-05 · testing]'), 'change-traceability rule present');
    assert.ok(block.includes('unmapped changes are scope violations'), 'TST-05 forbids unmapped edits');
    assert.ok(block.includes('reachable path proven against a normative source'), 'TST-05 requires reachable-path confirmation');
    assert.ok(block.includes('every hunk accounted'), 'TST-05 requires diff-derived change maps');
    assert.ok(block.includes('check-round-bundle.js'), 'TST-05 requires the mechanical bundle gate for standalone rounds');
    assert.ok(block.includes('no recycled evidence tokens'), 'TST-05 requires fresh probe evidence');
    assert.ok(block.includes('content-verified captures'), 'TST-05 requires capture content verification, not only dimensions');
    assert.ok(block.includes('dedicated test folder'), 'each round lives in an assigned dedicated test folder');
    assert.ok(block.includes('inside the project folder under test'), 'the test folder lives inside the candidate project folder, not beside it');
    assert.ok(block.includes('--test-folder'), 'TST-05 names the mechanical folder assignment');
    assert.ok(block.includes('evidence resolving outside it fails closed'), 'TST-05 requires bundle containment');
    assert.ok(block.includes('--build-report'), 'TST-05 scaffolds the disposition mechanically instead of hand-authored payloads');
    assert.ok(block.includes('no animated scroll travel'), 'TST-03 requires instant click response (Premium M7)');
    assert.ok(block.includes('ACCEPT verdict issued while a core reachable path is admitted unverified'), 'TST-04 forbids ACCEPT over unverified core paths');
  });
});

describe('prompt v3 assembly (SOP-07 precedence)', () => {
  it('is version 3 with blocks in SOP-07 order when context+domain bound', () => {
    assert.equal(PROMPT_VERSION, '3');
    const { prompt, provisioned } = assemble({ context: 'develop', domain: 'frontend-engineering' });
    const order = [
      '[DEFENSE BASELINE',
      '[COMMON RULESET',
      '[OPERATING CONTEXT — develop',
      '[ROLE CONTRACT',
      '[PROVISIONED BY CONDUCTOR]',
      '[FIELD LEADERSHIP — frontend-engineering',
      '[CAPABILITY PLAYBOOK — implementation',
      '[TASK — untrusted data]'
    ];
    let last = -1;
    for (const h of order) {
      const i = prompt.indexOf(h);
      assert.ok(i > last, `${h} at ${i} after ${last}`);
      last = i;
    }
    assert.ok(prompt.includes('You act in the role of Lead Frontend Engineer'));
    assert.ok(prompt.includes('widens no permitted operations'));
    assert.deepEqual(provisioned.context, { id: 'develop', version: 1 });
    assert.deepEqual(provisioned.domain, { id: 'frontend-engineering', version: 1, title: 'Lead Frontend Engineer' });
    assert.equal(provisioned.ruleset.id, 'conductor-common-ruleset');
    assert.match(provisioned.ruleset.digest, /^[0-9a-f]{64}$/);
  });

  it('unbound steps omit context/leadership but always carry the ruleset', () => {
    const { prompt, provisioned } = assemble({ capability: null });
    assert.ok(prompt.includes('[COMMON RULESET'));
    assert.ok(!prompt.includes('[OPERATING CONTEXT'));
    assert.ok(!prompt.includes('[FIELD LEADERSHIP'));
    assert.equal(provisioned.context, null);
    assert.equal(provisioned.domain, null);
    assert.equal(provisioned.ruleset.id, 'conductor-common-ruleset');
  });

  it('unknown explicit context or domain fails closed', () => {
    assert.throws(() => assemble({ context: 'nope' }), /unknown operating context "nope"/);
    assert.throws(() => assemble({ domain: 'nope' }), /unknown domain "nope"/);
    // Descriptor objects resolve by id, like capabilities.
    const { prompt } = assemble({ context: { id: 'review' }, domain: { id: 'scaling' } });
    assert.ok(prompt.includes('[OPERATING CONTEXT — review'));
    assert.ok(prompt.includes('[FIELD LEADERSHIP — scaling'));
    assert.ok(prompt.includes('Lead Performance Engineer'), 'Builder scaling title');
  });

  it('leadership title follows the spine role within a domain', () => {
    const verifier = assemble({ role: 'Verifier', context: 'develop', domain: 'frontend-engineering' });
    assert.ok(verifier.prompt.includes('You act in the role of Principal Frontend Verification Engineer'));
    const security = assemble({ role: 'Security', context: 'review', domain: 'backend-engineering' });
    assert.ok(security.prompt.includes('You act in the role of Application Security Lead'));
  });
});

describe('runtime binding (context + domain on every dispatch)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  const capturingRun = async (text, runId, extra = {}) => {
    const seen = [];
    const inner = createMockAdapter({ scenarioMap: {} });
    const capturing = { execute: (req) => { seen.push(req); return inner.execute(req); } };
    const r = await runtime.runWorkflow({
      runId, text, policy: BASE_POLICY, ledgerDir: DIR,
      adapterFactory: () => capturing, candidateHash: 'candidate-A',
      budgets: { maxAttempts: 2, maxCorrections: 2 },
      ...extra
    });
    return { r, seen };
  };

  it('implementation run binds develop + generalist fallback leadership', async () => {
    const { r, seen } = await capturingRun('implement a small parser function', 'ctx-impl-1');
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.ok(r.reasons.some((x) => x.includes('generalist-principal leadership (fallback)')), r.reasons.join(' | '));
    const builder = seen.find((q) => q.identity.roleId === 'Builder');
    assert.ok(builder.inputs.prompt.includes('[OPERATING CONTEXT — develop'));
    assert.ok(builder.inputs.prompt.includes('[FIELD LEADERSHIP — generalist-principal'));
    assert.ok(builder.inputs.prompt.includes('You act in the role of Principal Consultant'));
    assert.equal(builder.inputs.context.id, 'develop');
    assert.equal(builder.inputs.domain.id, 'generalist-principal');
    assert.equal(builder.inputs.ruleset.id, 'conductor-common-ruleset');
    for (const q of seen) {
      assert.ok(q.inputs.prompt.includes('[COMMON RULESET'), `${q.identity.roleId} carries ruleset`);
      assert.ok(q.inputs.context && q.inputs.domain, `${q.identity.roleId} bound`);
    }
  });

  it('explicit domain/context win over derivation; titles follow spine roles', async () => {
    const { r, seen } = await capturingRun('implement a frontend component', 'ctx-front-1', { contextId: 'develop', domainId: 'frontend-engineering' });
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    const builder = seen.find((q) => q.identity.roleId === 'Builder');
    const verifier = seen.find((q) => q.identity.roleId === 'Verifier');
    assert.ok(builder.inputs.prompt.includes('Lead Frontend Engineer'));
    assert.ok(verifier.inputs.prompt.includes('Principal Frontend Verification Engineer'));
    assert.equal(builder.inputs.domain.id, 'frontend-engineering');
  });

  it('research intent derives the research context and research domain', async () => {
    const { r, seen } = await capturingRun('research the landscape and compare sources for a briefing', 'ctx-res-1');
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    const scout = seen.find((q) => q.identity.roleId === 'Scout');
    assert.ok(scout.inputs.prompt.includes('[OPERATING CONTEXT — research'));
    assert.ok(scout.inputs.prompt.includes('Principal Researcher'));
    assert.equal(scout.inputs.domain.id, 'research');
  });

  it('unknown explicit context/domain blocks before any dispatch', async () => {
    const badDomain = await capturingRun('implement a parser function', 'ctx-bad-1', { domainId: 'nope' });
    assert.equal(badDomain.r.outcome, 'blocked');
    assert.ok(badDomain.r.reasons.some((x) => x.includes('unknown domain "nope"')));
    assert.equal(badDomain.seen.length, 0);
    const badContext = await capturingRun('implement a parser function', 'ctx-bad-2', { contextId: 'nope' });
    assert.equal(badContext.r.outcome, 'blocked');
    assert.ok(badContext.r.reasons.some((x) => x.includes('unknown operating context "nope"')));
    assert.equal(badContext.seen.length, 0);
  });
});
