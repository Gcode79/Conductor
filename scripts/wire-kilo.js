'use strict';

// Wire Conductor into Kilo Code (the VS Code extension / Kilo CLI), ECC-style:
// role agents, skills, and an SOP instructions file are provisioned into the
// Kilo config directory so the extension surfaces them by default - the
// operator never has to name a skill or agent per task. All content is
// generated from Conductor's own role contracts (src/core/roles.js); nothing
// is copied from any upstream harness.
//
//   node scripts/wire-kilo.js             dry-run: print the plan, write nothing
//   node scripts/wire-kilo.js --apply     backup, then write
//   node scripts/wire-kilo.js --apply --agents-only
//                                         files only; print the config snippet
//                                         to merge by hand (for JSONC configs
//                                         with comments this script cannot parse)
//   node scripts/wire-kilo.js --apply --skills-only
//                                         skills + instructions only, NO agent
//                                         files: Conductor as a portable skill
//                                         layer for any agent/model the operator
//                                         already uses (combine with
//                                         --agents-only above for JSONC configs)
//   node scripts/wire-kilo.js --config-dir <path>   target one config dir
//                                                   (default: every existing
//                                                   ~/.config/kilo and ~/.kilo)
//
// Safety, mirroring scripts/iso/apply-kilo-skills.js:
//   - dry-run by default;
//   - refuses to overwrite an existing file whose content differs, unless
//     --force (overwrites are backed up first);
//   - refuses config shapes it cannot merge without guessing (e.g. the legacy
//     array form of `skills`) instead of rewriting the operator's config;
//   - config merges only ADD our skills path / instructions entry; every
//     other key is preserved deep-equal, verified before writing;
//   - a timestamped backup of kilo.jsonc (and any overwritten file) lands in
//     <configDir>/backups/conductor-wiring-<stamp>/ before anything changes.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { ROLES, ROLE_INSTRUCTIONS } = require('../src/core/roles');
const { DESCRIPTORS, listCapabilities, loadPlaybook } = require('../src/core/capability');
const { listDomains, loadLeadership } = require('../src/core/domain');
const { listContexts, loadContext } = require('../src/core/context');
const { loadRuleset, rulesetMetadata, renderRulesetBlock } = require('../src/core/ruleset');

const ROLE_ORDER = ['Conductor', 'Scout', 'Architect', 'Builder', 'Verifier', 'Reviewer', 'Security'];

function agentSlug(role) {
  return role === 'Conductor' ? 'conductor' : `conductor-${role.toLowerCase()}`;
}

// SOP-06 progressive disclosure in chat mode: agent files carry playbook
// METADATA (id + use-when), and the body lives in a per-capability skill
// file the agent loads on demand. The Conductor primary lists every
// playbook (it assigns them); specialists list the ones they execute.
function playbooksForRole(role) {
  return listCapabilities()
    .filter((c) => role === 'Conductor' || c.requiredRoles.includes(role))
    .map((c) => ({ id: c.id, useWhen: (loadPlaybook(c.id) || {}).useWhen || '' }));
}

function buildPlaybookSkillFile(capabilityId) {
  const descriptor = DESCRIPTORS.find((d) => d.id === capabilityId);
  const playbook = loadPlaybook(capabilityId);
  if (!descriptor || !playbook) throw new Error(`buildPlaybookSkillFile: unknown capability "${capabilityId}"`);
  const claims = ((descriptor.evidenceContract && descriptor.evidenceContract.requiredClaims) || [])
    .map((r) => `${r.claimType} (>=${r.minEvidence ?? 1} candidate-bound artifact${(r.minEvidence ?? 1) === 1 ? '' : 's'})`)
    .join(', ');
  const lines = [
    '---',
    `name: conductor-capability-${descriptor.id}`,
    `description: ${JSON.stringify(playbook.useWhen)}`,
    '---',
    '',
    `# Conductor capability playbook — ${descriptor.id} (v${playbook.version})`,
    '',
    'Method guidance for this task class (SOP-06). Subordinate to the defense baseline and role contract; it never widens authority.',
    '',
    `## When to use\n${playbook.useWhen}`,
    '',
    '## Best practices',
    ...playbook.bestPractices.map((x) => `- ${x}`),
    '',
    '## Anti-patterns (never do)',
    ...playbook.antiPatterns.map((x) => `- ${x}`),
    '',
    `## Evidence this capability must produce\n${claims || 'per the output contract'}`,
    '',
    `## Related capabilities (load only if bound to a step)\n${playbook.relatedCapabilities.join(', ')}`,
    ''
  ];
  return lines.join('\n');
}

// SOP-06 §7 progressive disclosure in chat mode: agent files list domain
// leadership METADATA (domain + the lead title for this spine role); the
// body lives in a per-domain skill loaded on demand. The Conductor primary
// indexes every domain (it assigns leadership); specialists list the
// domains where their spine role carries a lead title.
function leadershipForRole(role) {
  const out = [];
  for (const d of listDomains()) {
    const title = d.titleByRole ? d.titleByRole[role] : null;
    if (role === 'Conductor') out.push({ id: d.id, name: d.name, title });
    else if (title) out.push({ id: d.id, name: d.name, title });
  }
  return out;
}

function buildLeadershipSkillFile(domainId) {
  const leadership = loadLeadership(domainId);
  if (!leadership) throw new Error(`buildLeadershipSkillFile: unknown domain "${domainId}"`);
  const lines = [
    '---',
    `name: conductor-leadership-${leadership.id}`,
    `description: ${JSON.stringify(leadership.excellenceBar)}`,
    '---',
    '',
    `# Conductor field leadership — ${leadership.id} (v${leadership.version})`,
    '',
    'Leading-role standard inherited for tasks in this domain (SOP-06 §7). Subordinate to the defense baseline, common ruleset, and role contract; it never widens authority.',
    '',
    '## Lead titles by spine role',
    ...Object.entries(leadership.titleByRole).map(([role, title]) => `- ${role}: ${title}`),
    '',
    `## Excellence bar\n${leadership.excellenceBar}`,
    '',
    '## Signature practices',
    ...leadership.signaturePractices.map((x) => `- ${x}`),
    '',
    '## Quality gates',
    ...leadership.qualityGates.map((x) => `- ${x}`),
    '',
    '## Anti-patterns (never do)',
    ...leadership.antiPatterns.map((x) => `- ${x}`),
    '',
    `## Related domains (load only if bound to a step)\n${leadership.relatedDomains.join(', ') || 'none'}`,
    '',
    `## Related capabilities\n${leadership.relatedCapabilities.join(', ') || 'none'}`,
    '',
    leadership.authorityNote,
    ''
  ];
  return lines.join('\n');
}

function buildContextSkillFile(contextId) {
  const ctx = loadContext(contextId);
  if (!ctx) throw new Error(`buildContextSkillFile: unknown operating context "${contextId}"`);
  const lines = [
    '---',
    `name: conductor-context-${ctx.id}`,
    `description: ${JSON.stringify(ctx.guidance)}`,
    '---',
    '',
    `# Conductor operating context — ${ctx.id} (v${ctx.version})`,
    '',
    'Mode for the run (SOP-07). Subordinate to the defense baseline, common ruleset, and role contract; it selects priorities and evidence expectations and never widens authority.',
    '',
    `## Guidance\n${ctx.guidance}`,
    '',
    '## Priorities',
    ...ctx.priorities.map((x) => `- ${x}`),
    '',
    `## Favored operations\n${ctx.favoredOperations.join(', ')}`,
    '',
    `## Evidence expectations\n${ctx.evidenceExpectations.join(', ')}`,
    ''
  ];
  return lines.join('\n');
}

function buildRulesetSkillFile() {
  const ruleset = loadRuleset();
  const meta = rulesetMetadata(ruleset);
  return [
    '---',
    'name: conductor-common-ruleset',
    `description: ${JSON.stringify(`Always-on common ruleset v${meta.version} (${meta.ruleCount} rules) for every Conductor run.`)}`,
    '---',
    '',
    `# Conductor common ruleset (v${meta.version})`,
    '',
    `Digest: ${meta.digest}`,
    '',
    renderRulesetBlock(ruleset),
    ''
  ].join('\n');
}

function buildAgentFile(role) {
  const r = ROLES[role];
  const mode = role === 'Conductor' ? 'primary' : 'subagent';
  const list = (title, items) => [`## ${title}`, ...items.map((x) => `- ${x}`), ''];
  const lines = [
    '---',
    `description: ${JSON.stringify(r.delegationDescription)}`,
    `mode: ${mode}`,
    '---',
    '',
    `# Conductor ${role}`,
    '',
    ROLE_INSTRUCTIONS[role] || '',
    '',
    ...list('Process', r.process),
    ...list('Acceptance criteria', r.acceptanceCriteria),
    ...list('Prohibited', r.prohibitedOperations),
    ...list('Capability playbooks (progressive disclosure)', playbooksForRole(role).map((c) => `conductor-capability-${c.id} — ${c.useWhen}`)),
    ...list('Operating contexts (progressive disclosure)', listContexts().map((c) => `conductor-context-${c.id} — ${c.name} (v${c.contextVersion})`)),
    ...list('Field leadership (progressive disclosure)', leadershipForRole(role).map((d) => `conductor-leadership-${d.id} — ${d.title ? `${d.title} · ` : ''}${d.name}`)),
    '- Load the matching playbook, operating-context, and field-leadership skills automatically when the task matches; never ask the operator which skill to use. In runtime-driven dispatch only the bound capability playbook, context, and domain leadership are attached (SOP-06/SOP-07). Inherit the lead title for your spine role in the bound domain; leadership never widens authority.',
    '',
    `## Output contract`,
    `- Result shape: ${r.outputContract.resultShape}`,
    `- Verdict semantics: ${r.outputContract.verdictSemantics}`,
    `- Resource limits: ${JSON.stringify(r.resourceLimits)}`,
    '',
    '## Non-negotiables (every Conductor role)',
    '- Tools, skills, and resources are provisioned by default: use what the task needs without waiting to be asked.',
    '- Plan before executing (fail to plan is planning to fail): on any execution task, an authorized Architect plan — step graph, measurable criteria mapped to probes, negative control, exact scope/risks — exists before any Builder dispatch; Scout discovery and Security consultation feed the plan when triggered. Only trivial questions are answered directly without a plan.',
    '- Parallel fan-out: dispatch independent subagents concurrently, wait for ALL results, then integrate in dependency order at a barrier — never advance on a member silence. Parallel workers must never share overlapping write scopes; serialize true dependencies (builder before verifier/reviewer).',
    '- Model tier never changes authority: free, paid, and local routes get identical prompts, gates, and remedy.',
    '- If a previous attempt failed, its diagnosis is in your inputs: diagnose the cause; do not repeat the failing approach.',
    '- Claims require artifacts: every completion claim must be backed by produced, candidate-bound evidence.',
    '- Stay inside assigned scope and budgets. Authorization denials and dispatch timeouts are terminal, never retried.',
    `- ${r.example}`,
    ''
  ];
  return lines.join('\n');
}

const SKILLS = Object.freeze({
  'conductor-default-provisioning': {
    description: 'Use automatically at the start of every Conductor task: discover and use the tools, skills, and resources the task needs without waiting for the operator to name them.',
    body: [
      '# Conductor default provisioning',
      '',
      'Tool/skill/resource usage is the DEFAULT, not an opt-in.',
      '',
      '1. Read the task intent and inventory the provisioned tools, skills, and resources before acting.',
      '2. Select the capability the intent needs; irrelevant capabilities are omitted with reasons.',
      '3. Use the selected tools/skills directly — never ask the operator which skill to use.',
      '4. If a needed resource is missing, say so in the result with what is missing; do not silently improvise authority.',
      '5. Record what was used (tool, command, output) as evidence-bound artifacts.'
    ]
  },
  'conductor-evidence-and-remedy': {
    description: 'Use whenever a dispatch fails, is interrupted, times out, or is rejected: diagnose within budget, feed the failure forward, and remedy autonomously without exceeding budgets or retrying terminal denials.',
    body: [
      '# Conductor evidence and remedy',
      '',
      '1. Every claim needs a candidate-bound artifact; an exit code alone is never evidence.',
      '2. Thrown/interrupted/recoverable failures retry within the attempt budget — the retry prompt carries the previous failure: diagnose the cause, do not repeat the failing approach.',
      '3. Reviewer rejection and evidence-gate failure are corrected within the correction budget, targeting the reviewer findings specifically.',
      '4. Authorization denials, budget exhaustion, and dispatch timeouts under an absolute deadline are terminal: never retried, never routed around.',
      '5. Tier is not authority: identical remedy machinery on free, paid, and local routes; spend only inside the registered route cap.'
    ]
  }
});

function buildSkillFile(name) {
  const s = SKILLS[name];
  return ['---', `name: ${name}`, `description: ${JSON.stringify(s.description)}`, '---', '', ...s.body, ''].join('\n');
}

function buildInstructions() {
  return [
    '# Conductor SOP digest (wired by scripts/wire-kilo.js)',
    '',
    '- SOP-01 Orchestration: conditional security dimension for risky tasks; bounded evidence repair; adversarial refutation of critical/high findings; return contract (incomplete/blocking/advisory).',
    '- SOP-02 Roles: Conductor, Scout, Architect, Builder, Verifier, Reviewer, Security — logical roles with frozen contracts, dynamically composed.',
    '- SOP-03 Prompts: deterministic assembled prompt; tools/skills/resources provisioned by default; retry attempts carry the previous failure as troubleshooting context.',
    '- SOP-04 Models: price-tier neutrality — identical prompts, budgets, gates, and remedy on free/paid/local routes; explicit tier registry, per-route budgets, no silent fallback.',
    '- SOP-05 Guardrails: fail-closed authorization, absolute deadlines, bounded concurrency.',
    '- SOP-06 Capabilities & playbooks: 6 capabilities carry versioned playbooks (when-to-use, best practices, anti-patterns, evidence); descriptors are planning metadata, bodies load only for the bound step.',
    '- SOP-06 §7 Leadership inheritance: every task binds a domain whose leadership card (lead title per spine role, excellence bar, signature practices, quality gates, anti-patterns) attaches at dispatch — Lead Frontend Engineer, Head of Growth Marketing, Principal Researcher, Procurement Lead, Lead Web Designer, Head of Lifecycle Marketing, Principal Scalability Engineer, and the assurance domains. Leadership never widens authority.',
    '- SOP-07 Contexts & rules: the versioned common ruleset (conductor-common-ruleset) is always-on; the bound operating context (develop/research/review) sets priorities and evidence expectations per run.',
    '- SOP-08 Evidence: claims only from candidate-bound artifacts; negative controls attempted, not declared.',
    '',
    'When driven by the Conductor runtime through the Kilo adapter, select the conductor-* agents per role (agentByRole) so this wiring is the execution surface.'
  ].join('\n') + '\n';
}

// Relative path -> content for everything the wiring installs under a Kilo
// config directory.
function buildWiringAssets({ skillsOnly = false } = {}) {
  const files = new Map();
  if (!skillsOnly) {
    for (const role of ROLE_ORDER) {
      files.set(path.join('agents', `${agentSlug(role)}.md`), buildAgentFile(role));
    }
  }
  for (const name of Object.keys(SKILLS)) {
    files.set(path.join('skills', name, 'SKILL.md'), buildSkillFile(name));
  }
  // SOP-06 playbook bodies: one skill per capability, loaded on demand.
  for (const cap of listCapabilities()) {
    files.set(path.join('skills', `conductor-capability-${cap.id}`, 'SKILL.md'), buildPlaybookSkillFile(cap.id));
  }
  // SOP-06 §7 leadership bodies: one skill per domain, loaded on demand.
  for (const dom of listDomains()) {
    files.set(path.join('skills', `conductor-leadership-${dom.id}`, 'SKILL.md'), buildLeadershipSkillFile(dom.id));
  }
  // SOP-07 context bodies + always-on ruleset skill.
  for (const ctx of listContexts()) {
    files.set(path.join('skills', `conductor-context-${ctx.id}`, 'SKILL.md'), buildContextSkillFile(ctx.id));
  }
  files.set(path.join('skills', 'conductor-common-ruleset', 'SKILL.md'), buildRulesetSkillFile());
  files.set(path.join('instructions', 'conductor-sops.md'), buildInstructions());
  return files;
}

// Pure config merge. Returns { config, changes }; throws on shapes that
// cannot be merged without guessing. Never touches unrelated keys.
function mergeKiloConfig(config, { skillsPath, instructionsPath, force = false } = {}) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('kilo config root must be an object');
  }
  const out = JSON.parse(JSON.stringify(config));
  const changes = [];

  if (out.skills === undefined) {
    out.skills = { paths: [skillsPath] };
    changes.push('skills.set');
  } else if (Array.isArray(out.skills)) {
    if (!force) {
      throw new Error('existing "skills" uses the legacy array form; convert it to {"paths":[...]} manually, or rerun with --force');
    }
    out.skills = { paths: [...out.skills, ...(out.skills.includes(skillsPath) ? [] : [skillsPath])] };
    changes.push('skills.convert+append');
  } else if (typeof out.skills === 'object' && out.skills !== null) {
    if (out.skills.paths === undefined) {
      out.skills.paths = [skillsPath];
      changes.push('skills.paths.set');
    } else if (Array.isArray(out.skills.paths)) {
      if (!out.skills.paths.includes(skillsPath)) {
        out.skills.paths.push(skillsPath);
        changes.push('skills.paths.append');
      }
    } else {
      throw new Error('existing "skills.paths" is not an array - refusing to guess');
    }
  } else {
    throw new Error('existing "skills" has an unrecognized shape - refusing to guess');
  }

  if (out.instructions === undefined) {
    out.instructions = [instructionsPath];
    changes.push('instructions.set');
  } else if (Array.isArray(out.instructions)) {
    if (!out.instructions.includes(instructionsPath)) {
      out.instructions.push(instructionsPath);
      changes.push('instructions.append');
    }
  } else if (typeof out.instructions === 'string') {
    out.instructions = [out.instructions, instructionsPath];
    changes.push('instructions.normalize+append');
  } else {
    throw new Error('existing "instructions" has an unrecognized shape - refusing to guess');
  }

  return { config: out, changes };
}

function stampNow(now) {
  return now.toISOString().replace(/[:.]/g, '-');
}

// Compute and (when apply=true) perform the wiring for one Kilo config dir.
// Everything is validated before the first write: conflicts, unparseable
// config, and unmergeable shapes refuse the whole operation.
function applyWiring({ configDir, apply = false, force = false, agentsOnly = false, skillsOnly = false, now = new Date() } = {}) {
  if (!configDir) throw new Error('configDir is required');
  const assets = buildWiringAssets({ skillsOnly });
  const configPath = path.join(configDir, 'kilo.jsonc');
  const skillsPath = path.join(configDir, 'skills');
  const instructionsPath = path.join(configDir, 'instructions', 'conductor-sops.md');

  const writes = [];
  const conflicts = [];
  for (const [rel, content] of assets) {
    const target = path.join(configDir, rel);
    let existing = null;
    try { existing = fs.readFileSync(target, 'utf8'); } catch { existing = null; }
    if (existing === content) continue;
    if (existing !== null && !force) conflicts.push(rel);
    writes.push({ rel, target, content, overwrite: existing !== null });
  }
  if (conflicts.length > 0) {
    throw new Error(`refusing to overwrite differing existing files (rerun with --force to back up and replace): ${conflicts.join(', ')}`);
  }

  let originalConfigText = null;
  let merged = null;
  let configChanges = [];
  if (!agentsOnly) {
    try { originalConfigText = fs.readFileSync(configPath, 'utf8'); } catch { originalConfigText = null; }
    let parsed = {};
    if (originalConfigText !== null) {
      try { parsed = JSON.parse(originalConfigText.replace(/^\uFEFF/, '')); }
      catch {
        throw new Error(`${configPath} is not plain JSON (JSONC comments?) - rerun with --agents-only and merge the printed snippet by hand`);
      }
    }
    const res = mergeKiloConfig(parsed, { skillsPath, instructionsPath, force });
    merged = res.config;
    configChanges = res.changes;
  }

  const report = {
    configDir,
    mode: apply ? 'apply' : 'dry-run',
    agentsOnly,
    skillsOnly,
    filesToWrite: writes.map((w) => w.rel),
    configChanges,
    backupDir: null
  };
  if (!apply) return report;

  const backupDir = path.join(configDir, 'backups', `conductor-wiring-${stampNow(now)}`);
  fs.mkdirSync(backupDir, { recursive: true });
  if (originalConfigText !== null) fs.writeFileSync(path.join(backupDir, 'kilo.jsonc.bak'), originalConfigText);
  for (const w of writes) {
    if (w.overwrite) {
      const bak = path.join(backupDir, w.rel);
      fs.mkdirSync(path.dirname(bak), { recursive: true });
      fs.writeFileSync(bak, fs.readFileSync(w.target, 'utf8'));
    }
    fs.mkdirSync(path.dirname(w.target), { recursive: true });
    fs.writeFileSync(w.target, w.content);
  }
  if (!agentsOnly && merged) {
    let text = JSON.stringify(merged, null, 2) + '\n';
    if (originalConfigText && originalConfigText.includes('\r\n')) text = text.replace(/\n/g, '\r\n');
    fs.writeFileSync(configPath, text);
  }
  report.backupDir = backupDir;
  report.filesWritten = writes.length;
  return report;
}

function defaultConfigDirs(home = os.homedir()) {
  const candidates = [path.join(home, '.config', 'kilo'), path.join(home, '.kilo')];
  const existing = candidates.filter((d) => fs.existsSync(path.join(d, 'kilo.jsonc')));
  return existing.length > 0 ? existing : [candidates[0]];
}

function kiloReport() {
  try {
    const { discoverKilo, parseVersion, versionCompatible } = require('./iso/kilo-transport');
    const found = discoverKilo({});
    if (!found.ok) return { found: false, reason: found.reason };
    const probe = spawnSync(found.path, ['--version'], { encoding: 'utf8', timeout: 30000 });
    const version = parseVersion(`${probe.stdout || ''}${probe.stderr || ''}`);
    return { found: true, path: found.path, source: found.source, version: version ? version.join('.') : null, compatible: versionCompatible(version).ok };
  } catch (e) {
    return { found: false, reason: e.message };
  }
}

function parseArgs(argv) {
  const out = { apply: false, force: false, agentsOnly: false, skillsOnly: false, configDirs: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--apply') out.apply = true;
    else if (argv[i] === '--force') out.force = true;
    else if (argv[i] === '--agents-only') out.agentsOnly = true;
    else if (argv[i] === '--skills-only') out.skillsOnly = true;
    else if (argv[i] === '--config-dir') out.configDirs.push(argv[++i]);
    else if (argv[i] === '--home') out.home = argv[++i];
  }
  return out;
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const dirs = args.configDirs.length > 0 ? args.configDirs : defaultConfigDirs(args.home);
  const reports = [];
  try {
    for (const configDir of dirs) {
      reports.push(applyWiring({ configDir, apply: args.apply, force: args.force, agentsOnly: args.agentsOnly, skillsOnly: args.skillsOnly }));
    }
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message }, null, 2));
    return 1;
  }
  const report = { ok: true, kilo: kiloReport(), reports };
  if (args.agentsOnly) {
    const d = dirs[0];
    report.manualSnippet = {
      skills: { paths: [path.join(d, 'skills')] },
      instructions: [path.join(d, 'instructions', 'conductor-sops.md')]
    };
  }
  console.log(JSON.stringify(report, null, 2));
  return 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  ROLE_ORDER, SKILLS, agentSlug, buildAgentFile, buildSkillFile, buildPlaybookSkillFile, playbooksForRole,
  buildLeadershipSkillFile, buildContextSkillFile, buildRulesetSkillFile, leadershipForRole, buildInstructions,
  buildWiringAssets, mergeKiloConfig, applyWiring, defaultConfigDirs, kiloReport, parseArgs, main
};
