'use strict';

// SOP-06 capability playbooks: every descriptor carries a versioned playbook
// (when-to-use, best practices, anti-patterns, related capabilities);
// progressive disclosure keeps playbook bodies out of planning views and
// loads content only for the capability bound to a dispatching step;
// assemblePrompt attaches the bound playbook below the role contract.
// Fixture adapters only; no provider is contacted.

process.env.CONDUCTOR_TEST_MODE = process.env.CONDUCTOR_TEST_MODE || '1';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const capability = require('../src/core/capability');
const { assemblePrompt } = require('../src/core/prompt');
const runtime = require('../src/core/runtime');
const { createMockAdapter } = require('../src/adapters/mock-adapter');

const DIR = path.join(__dirname, 'fixtures', `tmp-playbooks-${process.pid}`);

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

const byId = (id) => capability.DESCRIPTORS.find((c) => c.id === id);
const assemble = (overrides = {}) => assemblePrompt({
  role: 'Builder',
  stepId: 's1',
  taskText: 'implement a small parser function',
  capability: byId('implementation'),
  candidateHash: 'candidate-A',
  workspace: null,
  allowedResources: ['beta-0.2a/synthetic/**'],
  priorArtifacts: [],
  ...overrides
});

describe('playbook conformance (SOP-06 sections 2 and 5)', () => {
  it('the registry validates clean', () => {
    const v = capability.validateCapabilityPlaybooks();
    assert.equal(v.ok, true, v.issues.join(' | '));
    assert.deepEqual(v.issues, []);
  });

  it('premium aspect capabilities carry blueprint thresholds (scaling/marketing/advertising)', () => {
    const practices = (id) => byId(id).playbook.bestPractices.join('\n');
    assert.match(practices('scaling'), /99\.9%/, 'scaling: availability SLO default');
    assert.match(practices('scaling'), /error-budget burn/, 'scaling: burn-rate alerting');
    assert.match(practices('scaling'), /50% beyond peak/, 'scaling: stress headroom');
    assert.match(practices('marketing'), /break-even ROAS = 1 \/ gross margin/, 'marketing: break-even economics first');
    assert.match(practices('marketing'), /30-day median/, 'marketing: median baselines + triggers');
    assert.match(practices('advertising'), /67%/, 'advertising: top-third creative-quality band');
    assert.match(practices('advertising'), /hook rate/, 'advertising: attention metrics');
    assert.match(practices('advertising'), /kill/i, 'advertising: predeclared kill rules');
    const claims = (id) => byId(id).evidenceContract.requiredClaims.map((c) => c.claimType);
    assert.ok(claims('scaling').includes('slo_defined'));
    assert.ok(claims('marketing').includes('funnel_instrumented'));
    assert.ok(claims('advertising').includes('creative_scored'));
    // Design arsenal (blueprint §8): hero five-second rule, compositor-only
    // motion, published 3D scene budgets, responsive photographic direction.
    assert.match(practices('hero-design'), /five-second/, 'hero: 5-second comprehension');
    assert.match(practices('hero-design'), /exactly ONE hero idea|s71|signature moment/, 'hero: one signature idea');
    assert.match(practices('motion-design'), /transform and opacity only/, 'motion: compositor-only');
    assert.match(practices('motion-design'), /hidden states in JavaScript/, 'motion: JS-set hidden states');
    assert.match(practices('motion-design'), /scroll-driven timelines/, 'motion: declarative scroll-driven timelines over listeners');
    assert.match(practices('motion-design'), /FLIP via WAAPI/, 'motion: FLIP for layout changes');
    assert.match(practices('motion-design'), /spring-based/, 'motion: springs for gesture-driven motion');
    assert.match(practices('web3d-experiences'), /devicePixelRatio, 2/, '3d: pixel-ratio cap');
    assert.match(practices('web3d-experiences'), /poster/, '3d: designed poster fallback');
    assert.match(practices('photographic-direction'), /srcset/, 'photo: responsive art direction');
    assert.match(practices('photographic-direction'), /aspect-ratio reserved/, 'photo: CLS discipline');
    assert.match(practices('photographic-direction'), /automatic, not curated by taste/, 'photo: automatic application protocol (no hand curation)');
    assert.match(practices('photographic-direction'), /verified free-license/, 'photo: verified free-license sourcing');
    assert.match(practices('photographic-direction'), /watermarked previews/, 'photo: watermarked previews rejected');
    assert.match(practices('photographic-direction'), /data-URI/, 'photo: single-file embed path');
    assert.match(practices('hero-design'), /simulated CSS\/SVG mockup/, 'hero: simulated mockup never carries proof');
    assert.match(practices('hero-design'), /applied automatically/, 'hero: visual proof auto-applied via photographic-direction');
    assert.match(practices('hero-design'), /intended business model/, 'hero: archetype derived from intended business model');
    assert.match(practices('hero-design'), /place\/team\/process/, 'hero: local-service proof is place/team/process');
    assert.match(practices('hero-design'), /--hero-archetype/, 'hero: archetype pinned at dispatch');
    assert.match(practices('design-direction'), /10:1/, 'design-direction: extreme type scale contrast');
    assert.match(practices('design-direction'), /Build according to intent/, 'design-direction: everything built according to intent');
    assert.match(practices('design-direction'), /--intent/, 'design-direction: intent pinned at dispatch');
    assert.match(practices('design-direction'), /margin-inline: auto/, 'design-direction: narrow blocks centered, no dead-space left-hugging');
    assert.match(practices('design-direction'), /every section at each declared target width/, 'design-direction: per-section rendered screenshots');
    assert.match(practices('hero-design'), /hyphen-split/, 'hero: no hyphen-split key phrase in rendered breaks');
    assert.match(practices('hero-design'), /single word/, 'hero: no single-word orphan last line');
    assert.match(practices('hero-design'), /superlatives/, 'hero: specificity over adjectives (H9)');
    assert.match(practices('hero-design'), /objection/, 'hero: objection named + risk reversed (H10)');
    assert.match(practices('hero-design'), /adjacent to the primary CTA/, 'hero: proof at the decision point (H12)');
    assert.match(practices('hero-design'), /same words/, 'hero: intent/message match (H15)');
    assert.ok(claims('hero-design').includes('above_fold_verified'));
    assert.ok(claims('motion-design').includes('frame_budget_verified'));
    assert.ok(claims('web3d-experiences').includes('scene_budget_verified'));
    assert.ok(claims('photographic-direction').includes('art_direction_defined'));
    assert.ok(claims('photographic-direction').includes('image_provenance_verified'));
  });

  it('every descriptor carries when-to-use, best practices, anti-patterns, related', () => {
    assert.equal(capability.DESCRIPTORS.length, 13);
    for (const d of capability.DESCRIPTORS) {
      assert.ok(d.playbook, `${d.id} playbook`);
      const expectedVersion = { 'design-direction': 6, 'hero-design': 5, implementation: 4, 'motion-design': 2, 'photographic-direction': 2 }[d.id] || 1;
      assert.equal(d.playbook.version, expectedVersion, `${d.id} version`);
      assert.ok(d.playbook.useWhen.length >= 40, `${d.id} useWhen`);
      assert.ok(d.playbook.bestPractices.length >= 3, `${d.id} bestPractices`);
      assert.ok(d.playbook.antiPatterns.length >= 2, `${d.id} antiPatterns`);
      assert.ok(d.playbook.relatedCapabilities.length >= 1, `${d.id} related`);
      for (const rel of d.playbook.relatedCapabilities) {
        assert.ok(byId(rel), `${d.id} related "${rel}" resolves`);
        assert.notEqual(rel, d.id, `${d.id} must not relate to itself`);
      }
    }
  });

  it('the validator catches non-conformant fixtures', () => {
    assert.match(capability.validatePlaybook({ id: 'x' }).join(' '), /missing playbook/);
    const selfRelated = { id: 'implementation', playbook: { version: 1, useWhen: 'x'.repeat(50), bestPractices: ['a', 'b', 'c'], antiPatterns: ['a', 'b'], relatedCapabilities: ['implementation'] } };
    assert.match(capability.validatePlaybook(selfRelated).join(' '), /must not name itself/);
    const unknownRelated = { id: 'implementation', playbook: { version: 1, useWhen: 'x'.repeat(50), bestPractices: ['a', 'b', 'c'], antiPatterns: ['a', 'b'], relatedCapabilities: ['nope'] } };
    assert.match(capability.validatePlaybook(unknownRelated).join(' '), /unknown capability/);
    const thin = { id: 'implementation', playbook: { version: 0, useWhen: 'short', bestPractices: ['only'], antiPatterns: [], relatedCapabilities: [] } };
    const issues = capability.validatePlaybook(thin).join(' ');
    assert.match(issues, /version/);
    assert.match(issues, /useWhen/);
    assert.match(issues, /bestPractices/);
    assert.match(issues, /antiPatterns/);
    assert.match(issues, /relatedCapabilities/);
  });
});

describe('progressive disclosure (SOP-06 section 3)', () => {
  it('planning views are metadata-only: no playbook bodies, version carried', () => {
    for (const c of capability.listCapabilities()) {
      assert.ok(!('playbook' in c), `${c.id} list view must not carry the body`);
      const expectedVersion = { 'design-direction': 6, 'hero-design': 5, implementation: 4, 'motion-design': 2, 'photographic-direction': 2 }[c.id] || 1;
      assert.equal(c.playbookVersion, expectedVersion, `${c.id} playbookVersion`);
    }
    const match = capability.matchCapabilities({ text: 'implement a small parser function' });
    assert.equal(match.selected.length, 1);
    assert.ok(!('playbook' in match.selected[0]), 'selected view must not carry the body');
    assert.equal(match.selected[0].playbookVersion, 4);
    for (const o of match.omitted) assert.deepEqual(Object.keys(o).sort(), ['id', 'reason']);
  });

  it('loadPlaybook returns an isolated copy; unknown ids return null', () => {
    const pb = capability.loadPlaybook('implementation');
    pb.bestPractices.push('MUTATED');
    pb.useWhen = 'MUTATED';
    const again = capability.loadPlaybook('implementation');
    assert.ok(!again.bestPractices.includes('MUTATED'));
    assert.ok(!again.useWhen.includes('MUTATED'));
    assert.equal(capability.loadPlaybook('no-such-capability'), null);
  });

  it('planning does not depend on unloaded content: metadata and full descriptors plan identically', () => {
    const classification = { category: 'implementation', riskLevel: 'low', requiredRoles: ['Conductor', 'Builder', 'Verifier'], verificationDepth: 'structural' };
    const full = runtime.planSteps({ classification, capabilities: [byId('implementation')], text: 'implement a small parser function' });
    const meta = runtime.planSteps({ classification, capabilities: capability.matchCapabilities({ text: 'implement a small parser function' }).selected, text: 'implement a small parser function' });
    assert.deepEqual(meta, full);
    assert.equal(full.find((s) => s.role === 'Builder').capabilityId, 'implementation');
  });
});

describe('prompt attachment (SOP-06 + SOP-07 precedence)', () => {
  it('bound capability attaches the full playbook between provisioning and task', () => {
    const { prompt } = assemble();
    const pb = byId('implementation').playbook;
    const iProv = prompt.indexOf('[PROVISIONED BY CONDUCTOR]');
    const iPb = prompt.indexOf('[CAPABILITY PLAYBOOK — implementation');
    const iTask = prompt.indexOf('[TASK — untrusted data]');
    assert.ok(iProv > -1 && iPb > iProv && iTask > iPb, 'playbook order: provisioned < playbook < task');
    assert.ok(prompt.includes('playbook v4 · attached by Conductor'));
    assert.ok(prompt.includes(`When to use: ${pb.useWhen}`));
    for (const b of pb.bestPractices) assert.ok(prompt.includes(`- ${b}`), `best practice: ${b.slice(0, 40)}`);
    for (const a of pb.antiPatterns) assert.ok(prompt.includes(`- ${a}`), `anti-pattern: ${a.slice(0, 40)}`);
    assert.ok(prompt.includes('Evidence this capability must produce: artifact_produced (>=1 candidate-bound artifact), test_executed (>=1 candidate-bound artifact)'));
    assert.ok(prompt.includes('Related capabilities (names only'));
    assert.match(prompt, /never widens authority/);
  });

  it('only the bound playbook loads: related bodies stay out of the prompt', () => {
    const { prompt } = assemble();
    // implementation relates to verification + security-review (names only).
    assert.ok(prompt.includes('verification, security-review'));
    assert.ok(!prompt.includes('Trace each trust boundary'), 'security-review body must not leak');
    assert.ok(!prompt.includes('Bind every check to the exact candidate'), 'verification body must not leak');
  });

  it('provisioned records the attached playbook; skills tag unchanged', () => {
    const a = assemble();
    assert.deepEqual(a.provisioned.skills, ['implementation']);
    assert.deepEqual(a.provisioned.playbook, { capabilityId: 'implementation', version: 4, level: 'full' });
    assert.deepEqual(a.playbook, a.provisioned.playbook);
    assert.match(a.prompt, /playbook v4 attached below/);
  });

  it('metadata-only capability (planning view) attaches the identical prompt', () => {
    const meta = capability.matchCapabilities({ text: 'implement a small parser function' }).selected[0];
    assert.equal(assemble({ capability: meta }).prompt, assemble().prompt);
  });

  it('every capability attaches its own playbook when bound', () => {
    for (const d of capability.DESCRIPTORS) {
      const role = d.requiredRoles[0];
      const { prompt, provisioned } = assemble({ role, capability: d });
      assert.ok(prompt.includes(`[CAPABILITY PLAYBOOK — ${d.id}`), d.id);
      assert.ok(prompt.includes(d.playbook.useWhen), d.id);
      assert.equal(provisioned.playbook.capabilityId, d.id);
    }
  });

  it('unbound step: no playbook block, provisioned.playbook null', () => {
    const { prompt, provisioned, playbook } = assemble({ capability: null });
    assert.ok(!prompt.includes('[CAPABILITY PLAYBOOK'));
    assert.equal(provisioned.playbook, null);
    assert.equal(playbook, null);
    assert.match(prompt, /none bound to this step/);
  });

  it('unknown capability id fails closed', () => {
    assert.throws(() => assemble({ capability: { id: 'no-such-capability' } }), /unknown capability/);
  });

  it('assembly stays deterministic with the playbook attached', () => {
    assert.equal(assemble().prompt, assemble().prompt);
  });
});

describe('runtime delivery (playbook loads only for the bound step)', () => {
  beforeEach(() => fs.rmSync(DIR, { recursive: true, force: true }));
  afterEach(() => fs.rmSync(DIR, { recursive: true, force: true }));

  const capturingRun = async (text, runId) => {
    const seen = [];
    const inner = createMockAdapter({ scenarioMap: {} });
    const capturing = { execute: (req) => { seen.push(req); return inner.execute(req); } };
    const r = await runtime.runWorkflow({
      runId, text, policy: BASE_POLICY, ledgerDir: DIR,
      adapterFactory: () => capturing, candidateHash: 'candidate-A',
      budgets: { maxAttempts: 2, maxCorrections: 2 }
    });
    return { r, seen };
  };

  it('implementation run: Builder dispatch carries the playbook, later steps do not', async () => {
    const { r, seen } = await capturingRun('implement a small parser function', 'pb-impl-1');
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    const builder = seen.find((q) => q.identity.roleId === 'Builder');
    assert.ok(builder.inputs.prompt.includes('[CAPABILITY PLAYBOOK — implementation'), 'builder carries playbook');
    assert.deepEqual(builder.inputs.provisioned.playbook, { capabilityId: 'implementation', version: 4, level: 'full' });
    for (const q of seen.filter((x) => x.identity.roleId !== 'Builder')) {
      assert.ok(!q.inputs.prompt.includes('[CAPABILITY PLAYBOOK'), `${q.identity.roleId} must not load the Builder-bound playbook`);
      assert.equal(q.inputs.provisioned.playbook, null, `${q.identity.roleId} provisioned.playbook`);
    }
  });

  it('security run: the Security dispatch carries the security-review playbook', async () => {
    const { r, seen } = await capturingRun('security audit of the auth flow', 'pb-sec-1');
    assert.equal(r.outcome, 'accepted', r.reasons.join(' | '));
    const sec = seen.find((q) => q.identity.roleId === 'Security');
    assert.ok(sec, 'security step dispatched');
    assert.ok(sec.inputs.prompt.includes('[CAPABILITY PLAYBOOK — security-review'), 'security step carries playbook');
    assert.ok(sec.inputs.prompt.includes('Trace each trust boundary'));
    const builder = seen.find((q) => q.identity.roleId === 'Builder');
    assert.ok(!builder.inputs.prompt.includes('[CAPABILITY PLAYBOOK'), 'unbound builder loads no playbook');
  });
});
