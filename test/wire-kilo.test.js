'use strict';

// Kilo wiring (scripts/wire-kilo.js): ECC-style provisioning of Conductor
// role agents, skills, and SOP instructions into a Kilo config directory.
// Offline: generation and merge logic are pure/deterministic; apply tests
// run against a fixture-local temp config dir, never the operator's real
// Kilo configuration.

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  ROLE_ORDER, agentSlug, buildAgentFile, buildSkillFile, buildInstructions,
  buildPlaybookSkillFile, playbooksForRole,
  buildLeadershipSkillFile, buildContextSkillFile, buildRulesetSkillFile, leadershipForRole,
  buildWiringAssets, mergeKiloConfig, applyWiring, parseArgs
} = require('../scripts/wire-kilo');
const { listCapabilities } = require('../src/core/capability');
const { listDomains, loadLeadership } = require('../src/core/domain');
const { listContexts } = require('../src/core/context');
const { ROLES } = require('../src/core/roles');
const { createKiloAdapter } = require('../src/adapters/kilo-adapter');

const FX = path.join(__dirname, '..', 'fixtures', 'kilo-runs');
const kiloEvents = (name) => fs.readFileSync(path.join(FX, `${name}.jsonl`), 'utf8')
  .split('\n').filter(Boolean).map((l) => JSON.parse(l));

describe('wiring asset generation (from Conductor role contracts)', () => {
  it('generates one agent file per role plus two skills, one skill per capability playbook, domain leadership, operating context, ruleset, and the SOP instructions', () => {
    const files = buildWiringAssets();
    assert.equal(files.size, ROLE_ORDER.length + 3 + listCapabilities().length + listDomains().length + listContexts().length + 1);
    for (const role of ROLE_ORDER) {
      assert.ok(files.has(path.join('agents', `${agentSlug(role)}.md`)), role);
    }
    assert.ok(files.has(path.join('skills', 'conductor-default-provisioning', 'SKILL.md')));
    assert.ok(files.has(path.join('skills', 'conductor-evidence-and-remedy', 'SKILL.md')));
    assert.ok(files.has(path.join('instructions', 'conductor-sops.md')));
    for (const cap of listCapabilities()) {
      assert.ok(files.has(path.join('skills', `conductor-capability-${cap.id}`, 'SKILL.md')), cap.id);
    }
    for (const dom of listDomains()) {
      assert.ok(files.has(path.join('skills', `conductor-leadership-${dom.id}`, 'SKILL.md')), dom.id);
    }
    for (const ctx of listContexts()) {
      assert.ok(files.has(path.join('skills', `conductor-context-${ctx.id}`, 'SKILL.md')), ctx.id);
    }
    assert.ok(files.has(path.join('skills', 'conductor-common-ruleset', 'SKILL.md')));
    assert.ok(buildInstructions().includes('SOP-06 Capabilities & playbooks'));
  });

  it('agent files list playbook metadata only; playbook skills carry the bodies (SOP-06)', () => {
    const builder = buildAgentFile('Builder');
    assert.ok(builder.includes('conductor-capability-implementation'), 'builder lists its playbook');
    assert.ok(builder.includes('Capability playbooks (progressive disclosure)'));
    assert.ok(!builder.includes('smallest verifiable increments'), 'playbook body must not be inlined into the agent file');
    assert.equal(playbooksForRole('Conductor').length, listCapabilities().length, 'conductor lists every playbook');
    const skill = buildPlaybookSkillFile('implementation');
    assert.ok(skill.includes('name: conductor-capability-implementation'));
    assert.ok(skill.includes('smallest verifiable increments'), 'skill carries the body');
    assert.ok(skill.includes('## Anti-patterns (never do)'));
    assert.ok(skill.includes('artifact_produced'));
    assert.throws(() => buildPlaybookSkillFile('no-such-capability'), /unknown capability/);
  });

  it('agent files list leadership/context metadata only; leadership skills carry the bodies (SOP-06 §7, SOP-07)', () => {
    const builder = buildAgentFile('Builder');
    assert.ok(builder.includes('conductor-leadership-frontend-engineering'), 'builder lists frontend leadership');
    assert.ok(builder.includes('Lead Frontend Engineer'), 'builder carries its lead title');
    assert.ok(builder.includes('conductor-context-develop'), 'builder lists operating contexts');
    assert.ok(!builder.includes(loadLeadership('frontend-engineering').excellenceBar), 'leadership body must not be inlined into the agent file');
    assert.equal(leadershipForRole('Conductor').length, listDomains().length, 'conductor indexes every domain');
    const skill = buildLeadershipSkillFile('frontend-engineering');
    assert.ok(skill.includes('name: conductor-leadership-frontend-engineering'));
    assert.ok(skill.includes(loadLeadership('frontend-engineering').excellenceBar), 'skill carries the body');
    assert.ok(skill.includes('## Quality gates'));
    assert.ok(skill.includes('widens no permitted operations') || skill.includes('widens no'), 'authority guardrail present');
    assert.throws(() => buildLeadershipSkillFile('no-such-domain'), /unknown domain/);
    const ctx = buildContextSkillFile('research');
    assert.ok(ctx.includes('name: conductor-context-research'));
    assert.ok(ctx.includes('## Evidence expectations'));
    assert.throws(() => buildContextSkillFile('nope'), /unknown operating context/);
    const rules = buildRulesetSkillFile();
    assert.ok(rules.includes('name: conductor-common-ruleset'));
    assert.ok(rules.includes('[SEC-01 · security]'));
  });

  it('agent files carry trigger description, mode, process, and the non-negotiables - with no model pin', () => {
    const builder = buildAgentFile('Builder');
    assert.ok(builder.includes(`description: ${JSON.stringify(ROLES.Builder.delegationDescription)}`));
    assert.ok(builder.includes('mode: subagent'));
    assert.ok(!/^model:/m.test(builder), 'wired agents inherit the configured primary model - wiring never picks a billable route');
    for (const step of ROLES.Builder.process) assert.ok(builder.includes(step), step);
    assert.ok(builder.includes('provisioned by default'));
    assert.ok(builder.includes('previous attempt'));
    assert.ok(buildAgentFile('Conductor').includes('mode: primary'));
    assert.ok(buildAgentFile('Conductor').includes('independent subagents in parallel'), 'conductor carries the parallel fan-out protocol');
    assert.ok(buildAgentFile('Conductor').includes('plan before executing'), 'conductor carries the planning-first protocol');
    assert.ok(buildAgentFile('Architect').includes('Plan before'), 'every agent file carries the planning-first non-negotiable');
    assert.ok(builder.includes('Parallel fan-out'), 'parallel protocol in non-negotiables');
  });

  it('skills and instructions carry the default-provisioning and tier-neutrality standards', () => {
    const s1 = buildSkillFile('conductor-default-provisioning');
    assert.ok(s1.includes('name: conductor-default-provisioning'));
    assert.ok(s1.includes('never ask the operator which skill to use'));
    const s2 = buildSkillFile('conductor-evidence-and-remedy');
    assert.ok(s2.includes('terminal'));
    assert.ok(buildInstructions().includes('price-tier neutrality'));
  });
});

describe('kilo config merge (refuses to guess)', () => {
  const opts = { skillsPath: 'C:/kilo/skills', instructionsPath: 'C:/kilo/instructions/conductor-sops.md' };

  it('sets skills/instructions on a bare config and preserves unrelated keys deep-equal', () => {
    const before = { model: 'prov/model', permission: { bash: { '*': 'allow' } }, custom: [1, 2] };
    const { config, changes } = mergeKiloConfig(before, opts);
    assert.deepEqual(config.skills, { paths: ['C:/kilo/skills'] });
    assert.deepEqual(config.instructions, ['C:/kilo/instructions/conductor-sops.md']);
    assert.deepEqual(config.permission, before.permission);
    assert.deepEqual(config.custom, [1, 2]);
    assert.deepEqual(changes.sort(), ['instructions.set', 'skills.set']);
    assert.deepEqual(before.skills, undefined, 'input is not mutated');
  });

  it('appends to existing object-form skills and array instructions; idempotent when already wired', () => {
    const before = { skills: { paths: ['C:/other/skills'], urls: ['https://example.invalid/s'] }, instructions: ['C:/other.md'] };
    const once = mergeKiloConfig(before, opts);
    assert.deepEqual(once.config.skills.paths, ['C:/other/skills', 'C:/kilo/skills']);
    assert.deepEqual(once.config.skills.urls, ['https://example.invalid/s']);
    assert.deepEqual(once.config.instructions, ['C:/other.md', 'C:/kilo/instructions/conductor-sops.md']);
    const twice = mergeKiloConfig(once.config, opts);
    assert.deepEqual(twice.changes, []);
  });

  it('normalizes string instructions; refuses legacy array-form skills unless forced', () => {
    const { config } = mergeKiloConfig({ instructions: 'AGENTS.md' }, opts);
    assert.deepEqual(config.instructions, ['AGENTS.md', 'C:/kilo/instructions/conductor-sops.md']);
    assert.throws(() => mergeKiloConfig({ skills: ['C:/legacy'] }, opts), /legacy array form/);
    const forced = mergeKiloConfig({ skills: ['C:/legacy'] }, { ...opts, force: true });
    assert.deepEqual(forced.config.skills, { paths: ['C:/legacy', 'C:/kilo/skills'] });
  });
});

describe('applyWiring against a fixture-local config dir', () => {
  let tmp;
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(__dirname, 'fixtures', 'tmp-wire-kilo-')); });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const seedConfig = (obj) => fs.writeFileSync(path.join(tmp, 'kilo.jsonc'), JSON.stringify(obj, null, 2));

  it('dry-run writes nothing; apply writes assets + merged config with a backup; re-apply is idempotent', () => {
    seedConfig({ model: 'prov/model-x', customKey: true });
    const dry = applyWiring({ configDir: tmp });
    assert.equal(dry.mode, 'dry-run');
    assert.ok(dry.filesToWrite.length > 0);
    assert.equal(fs.existsSync(path.join(tmp, 'agents')), false, 'dry-run wrote files');
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'kilo.jsonc'), 'utf8')).skills, undefined);

    const applied = applyWiring({ configDir: tmp, apply: true });
    assert.equal(applied.filesWritten, applied.filesToWrite.length);
    assert.ok(fs.existsSync(path.join(tmp, 'agents', 'conductor-builder.md')));
    assert.ok(fs.existsSync(path.join(tmp, 'skills', 'conductor-default-provisioning', 'SKILL.md')));
    const cfg = JSON.parse(fs.readFileSync(path.join(tmp, 'kilo.jsonc'), 'utf8'));
    assert.equal(cfg.customKey, true, 'unrelated keys preserved');
    assert.deepEqual(cfg.skills.paths, [path.join(tmp, 'skills')]);
    const backup = fs.readFileSync(path.join(applied.backupDir, 'kilo.jsonc.bak'), 'utf8');
    assert.equal(JSON.parse(backup).customKey, true);

    const again = applyWiring({ configDir: tmp, apply: true });
    assert.deepEqual(again.filesToWrite, []);
    assert.deepEqual(again.configChanges, []);
  });

  it('refuses to overwrite a differing existing agent file unless forced (then backs it up)', () => {
    seedConfig({ model: 'prov/model-x' });
    applyWiring({ configDir: tmp, apply: true });
    const agentPath = path.join(tmp, 'agents', 'conductor-builder.md');
    fs.writeFileSync(agentPath, 'operator-edited content');
    assert.throws(() => applyWiring({ configDir: tmp, apply: true }), /refusing to overwrite/);
    assert.equal(fs.readFileSync(agentPath, 'utf8'), 'operator-edited content');
    const forced = applyWiring({ configDir: tmp, apply: true, force: true });
    assert.notEqual(fs.readFileSync(agentPath, 'utf8'), 'operator-edited content');
    const bak = fs.readFileSync(path.join(forced.backupDir, 'agents', 'conductor-builder.md'), 'utf8');
    assert.equal(bak, 'operator-edited content');
  });

  it('JSONC config (comments) refuses in merge mode but wires agents-only without touching the config', () => {
    fs.writeFileSync(path.join(tmp, 'kilo.jsonc'), '{\n  // operator comment\n  "model": "prov/model-x"\n}\n');
    assert.throws(() => applyWiring({ configDir: tmp, apply: true }), /not plain JSON/);
    const r = applyWiring({ configDir: tmp, apply: true, agentsOnly: true });
    assert.equal(r.agentsOnly, true);
    assert.ok(fs.existsSync(path.join(tmp, 'agents', 'conductor-builder.md')));
    assert.match(fs.readFileSync(path.join(tmp, 'kilo.jsonc'), 'utf8'), /operator comment/, 'config untouched in agents-only mode');
  });

  it('skills-only writes skills and instructions with merged config, no agent files', () => {
    seedConfig({ model: 'prov/model-x', customKey: true });
    const r = applyWiring({ configDir: tmp, apply: true, skillsOnly: true });
    assert.equal(r.skillsOnly, true);
    assert.equal(r.filesWritten, r.filesToWrite.length);
    assert.equal(r.filesToWrite.some((f) => f.startsWith('agents')), false, 'no agent files planned');
    assert.equal(fs.existsSync(path.join(tmp, 'agents')), false, 'no agents dir created');
    assert.ok(fs.existsSync(path.join(tmp, 'skills', 'conductor-default-provisioning', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(tmp, 'instructions', 'conductor-sops.md')));
    const cfg = JSON.parse(fs.readFileSync(path.join(tmp, 'kilo.jsonc'), 'utf8'));
    assert.equal(cfg.customKey, true, 'unrelated keys preserved');
    assert.deepEqual(cfg.skills.paths, [path.join(tmp, 'skills')]);
    assert.deepEqual(r.configChanges, ['skills.set', 'instructions.set']);
  });

  it('JSONC skills-only + agents-only writes skills, no agent files, config untouched', () => {
    fs.writeFileSync(path.join(tmp, 'kilo.jsonc'), '{\n  // operator comment\n  "model": "prov/model-x"\n}\n');
    assert.throws(() => applyWiring({ configDir: tmp, apply: true, skillsOnly: true }), /not plain JSON/);
    const r = applyWiring({ configDir: tmp, apply: true, skillsOnly: true, agentsOnly: true });
    assert.equal(r.skillsOnly, true);
    assert.equal(r.agentsOnly, true);
    assert.equal(fs.existsSync(path.join(tmp, 'agents')), false, 'no agent files in skills-only mode');
    assert.ok(fs.existsSync(path.join(tmp, 'skills', 'conductor-default-provisioning', 'SKILL.md')));
    assert.match(fs.readFileSync(path.join(tmp, 'kilo.jsonc'), 'utf8'), /operator comment/, 'config untouched in agents-only mode');
  });
});

describe('wire-kilo parseArgs', () => {
  it('defaults skillsOnly false and --skills-only sets it without affecting other flags', () => {
    assert.equal(parseArgs([]).skillsOnly, false);
    assert.equal(parseArgs(['--skills-only']).skillsOnly, true);
    const both = parseArgs(['--skills-only', '--agents-only', '--apply']);
    assert.equal(both.skillsOnly, true);
    assert.equal(both.agentsOnly, true);
    assert.equal(both.apply, true);
    assert.equal(parseArgs(['--agents-only']).skillsOnly, false);
  });
});

describe('kilo adapter agentByRole (runtime selects the wired agents)', () => {
  const MODEL = 'omniroute/gemini/gemini-3.1-flash-lite';
  const PROVENANCE = { source: 'test-snapshot', verifiedAt: new Date().toISOString(), maxAgeMs: 3600000 };
  const req = (roleId, stepId) => ({
    invocationId: 'inv-1',
    identity: { runId: 'wire-run', stepId, roleId, attempt: 1 },
    capabilityId: 'implementation',
    inputs: { candidateHash: 'candidate-A', text: 'implement x', workspace: path.join(__dirname, '..', 'fixtures', 'repo-template') }
  });

  it('mapped roles dispatch under their conductor-* agent; unmapped fall back to the role id', async () => {
    const calls = [];
    const transport = {
      async run(r) { calls.push(r); return { exitCode: 0, events: kiloEvents('success'), killed: null }; }
    };
    const a = createKiloAdapter({
      transport, model: MODEL, provider: 'omniroute',
      zeroCostModels: [MODEL], zeroCostProvenance: PROVENANCE,
      env: { CONDUCTOR_BACKEND: 'kilo' },
      agentByRole: { Builder: 'conductor-builder', Verifier: 'conductor-verifier' }
    });
    assert.equal((await a.execute(req('Builder', 's1'))).status, 'completed');
    assert.equal((await a.execute(req('Reviewer', 'r1'))).status, 'completed');
    assert.equal(calls[0].agent, 'conductor-builder');
    assert.equal(calls[1].agent, 'Reviewer');
  });
});
