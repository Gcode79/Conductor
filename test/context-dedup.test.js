'use strict';

// C-040 context deduplication (Milestone 5, formal review F-10):
// registry prompt sections (defense baseline, ruleset, context, role
// contract, leadership, playbook) repeated across dispatches in one run
// can be referenced instead of re-sent when the consumer shares run
// context (mock/offline replay). Opt-in via runWorkflow contextDedup;
// default off keeps SOP-03 complete-prompt semantics for live agents.
// Fixture adapters only; no provider is contacted.

process.env.CONDUCTOR_TEST_MODE = process.env.CONDUCTOR_TEST_MODE || '1';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const capability = require('../src/core/capability');
const { assemblePrompt, dedupePromptSections } = require('../src/core/prompt');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, 'fixtures', `tmp-context-dedup-${process.pid}`);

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
  context: 'develop',
  domain: 'backend-engineering',
  candidateHash: 'candidate-A',
  workspace: null,
  allowedResources: ['beta-0.2a/synthetic/**'],
  priorArtifacts: [],
  ...overrides
});

describe('prompt sections (dedup substrate)', () => {
  it('sections join back to the exact prompt', () => {
    const a = assemble();
    assert.deepEqual(
      a.sections.map((s) => s.id),
      ['defense-baseline', 'ruleset', 'context', 'role-contract', 'provisioned', 'leadership', 'playbook', 'task', 'inputs', 'constraints', 'output-contract', 'example']
    );
    assert.equal(a.sections.map((s) => s.text).join('\n\n'), a.prompt);
  });
});

describe('dedupePromptSections', () => {
  it('first pass is verbatim; identical repeats become referenced stubs', () => {
    const first = assemble();
    const seen = new Set();
    const pass1 = dedupePromptSections(first.sections, seen);
    assert.equal(pass1.dedupedIds.length, 0);
    assert.equal(pass1.savedChars, 0);
    assert.equal(pass1.sections.map((s) => s.text).join('\n\n'), first.prompt);

    const second = assemble({ taskText: 'implement a small parser function, differently worded' });
    const pass2 = dedupePromptSections(second.sections, seen);
    assert.ok(pass2.savedChars > 0, 'reduction must be measurable');
    for (const id of ['defense-baseline', 'ruleset', 'context', 'role-contract', 'leadership', 'playbook']) {
      assert.ok(pass2.dedupedIds.includes(id), `${id} deduped`);
    }
    const stubbed = pass2.sections.find((s) => s.id === 'ruleset');
    assert.match(stubbed.text, /^\[deduped section ruleset — identical to an earlier dispatch/);
    // Non-dedupable sections stay verbatim, including the changed task text.
    assert.equal(pass2.sections.find((s) => s.id === 'task').text, second.sections.find((s) => s.id === 'task').text);
    assert.ok(pass2.sections.find((s) => s.id === 'task').text.includes('differently worded'));
  });

  it('different role contract is not deduped (content differs)', () => {
    const seen = new Set();
    dedupePromptSections(assemble().sections, seen);
    const verifier = assemble({ role: 'Verifier', stepId: 'v1' });
    const pass = dedupePromptSections(verifier.sections, seen);
    assert.ok(pass.dedupedIds.includes('ruleset'), 'shared ruleset deduped');
    assert.ok(!pass.dedupedIds.includes('role-contract'), 'Verifier contract differs and stays full');
    assert.ok(pass.sections.find((s) => s.id === 'role-contract').text.includes('[ROLE CONTRACT — Verifier ·'));
  });
});

describe('runtime contextDedup (opt-in)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  const capturingRun = async (runId, extra = {}) => {
    const seen = [];
    const inner = createMockAdapter({ scenarioMap: {} });
    const capturing = { execute: (req) => { seen.push(req); return inner.execute(req); } };
    const r = await runtime.runWorkflow({
      runId, text: 'implement a small parser function', policy: BASE_POLICY, ledgerDir: DIR,
      adapterFactory: () => capturing, candidateHash: 'candidate-A',
      budgets: { maxAttempts: 2, maxCorrections: 2 },
      contextId: 'develop', domainId: 'backend-engineering',
      ...extra
    });
    return { r, seen };
  };

  it('default off: prompts are complete and metrics carry no dedup counters', async () => {
    const { r, seen } = await capturingRun('dedup-default-1');
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    assert.equal(r.metrics.dedupedChars, undefined);
    for (const q of seen) {
      assert.ok(!q.inputs.prompt.includes('deduped section'), `${q.identity.roleId} prompt must be full by default`);
      assert.ok(q.inputs.prompt.includes('[COMMON RULESET'), `${q.identity.roleId} carries ruleset`);
    }
  });

  it('on: repeats become references, accounting matches the char reduction, outcome unchanged', async () => {
    const plain = await capturingRun('dedup-off-2');
    const deduped = await capturingRun('dedup-on-2', { contextDedup: true });

    assert.equal(plain.r.outcome, 'accepted', plain.r.reasons.join(' | '));
    assert.equal(deduped.r.outcome, 'accepted', deduped.r.reasons.join(' | '));
    assert.ok(deduped.r.metrics.dedupedChars > 0, 'saved chars recorded');
    assert.ok(deduped.r.metrics.dedupedBlocks >= 3, `blocks recorded (${deduped.r.metrics.dedupedBlocks})`);

    const sum = (seen) => seen.reduce((n, q) => n + q.inputs.prompt.length, 0);
    const reduction = sum(plain.seen) - sum(deduped.seen);
    assert.ok(reduction > 0, 'dedup run sends fewer prompt chars');
    assert.equal(reduction, deduped.r.metrics.dedupedChars, 'accounting equals measured reduction (C-040 evidence)');

    // Planning-first: the Architect is now the first dispatch and carries
    // the full ruleset; the Builder (second dispatch) references it.
    const architect = deduped.seen.find((q) => q.identity.roleId === 'Architect');
    assert.ok(architect.inputs.prompt.includes('[COMMON RULESET'), 'first occurrence carries full ruleset');
    const builder = deduped.seen.find((q) => q.identity.roleId === 'Builder');
    assert.ok(builder.inputs.prompt.includes('deduped section ruleset'), 'later dispatch references the ruleset');
    const verifier = deduped.seen.find((q) => q.identity.roleId === 'Verifier');
    assert.ok(verifier.inputs.prompt.includes('deduped section ruleset'), 'later dispatch references the ruleset');
    assert.ok(!verifier.inputs.prompt.includes('[COMMON RULESET —'), 'full ruleset header not re-sent');
    assert.ok(verifier.inputs.prompt.includes('[ROLE CONTRACT — Verifier ·'), 'different role contract stays full');
  });

  it('seen-set is per-run: a new run starts with full prompts again', async () => {
    const first = await capturingRun('dedup-on-3a', { contextDedup: true });
    assert.equal(first.r.outcome, 'accepted', first.r.reasons.join(' | '));
    const second = await capturingRun('dedup-on-3b', { contextDedup: true });
    assert.equal(second.r.outcome, 'accepted', second.r.reasons.join(' | '));
    const architect = second.seen.find((q) => q.identity.roleId === 'Architect');
    assert.ok(architect.inputs.prompt.includes('[COMMON RULESET'), 'new run first dispatch is full again');
  });
});
