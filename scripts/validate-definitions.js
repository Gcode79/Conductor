'use strict';

// Phase 4 machine governance: definition conformance + generated surface map.
//
//   node scripts/validate-definitions.js           validate; (re)write docs/SURFACE-MAP.md
//   node scripts/validate-definitions.js --check   validate; fail if SURFACE-MAP.md drifted
//
// Validation reuses each registry's own conformance validator (roles are
// checked structurally here, SOP-02 fields), verifies every schema file in
// schemas/ parses and carries the expected $id/title/type, mechanically
// checks every registry instance against its schema (F-07, via
// scripts/schema-check.js), and renders the surface map plus the
// generated status block in docs/INDEX.md deterministically from the
// registries (F-12: derivable status is generated, never hand-synced). No dependencies, no network: the schema documents
// are the contract; the per-registry validators are their executable
// mirror, now answering to the same instances the schemas constrain.

const fs = require('node:fs');
const path = require('node:path');

const { checkInstance, unsupportedSchemaKeywords } = require('./schema-check');
const { ROLES } = require('../src/core/roles');
const { PROTOCOL_VERSION, ARMS, TASKS } = require('./iso/conductor-only-run');
const { DOMAIN_TASKS } = require('./iso/domain-benchmark-tasks');
const capability = require('../src/core/capability');
const domain = require('../src/core/domain');
const operatingContext = require('../src/core/context');
const rulesetModule = require('../src/core/ruleset');

const ROOT = path.resolve(__dirname, '..');
const SURFACE_MAP_PATH = path.join(ROOT, 'docs', 'SURFACE-MAP.md');
const INDEX_PATH = path.join(ROOT, 'docs', 'INDEX.md');
const STATUS_BLOCK_START = '<!-- generated:status:start -->';
const STATUS_BLOCK_END = '<!-- generated:status:end -->';
const ROLE_ORDER = ['Conductor', 'Scout', 'Architect', 'Builder', 'Verifier', 'Reviewer', 'Security'];

const EXPECTED_SCHEMAS = Object.freeze({
  'role.schema.json': 'Conductor role contract',
  'capability.schema.json': 'Conductor capability descriptor',
  'context.schema.json': 'Conductor operating context',
  'domain-leadership.schema.json': 'Conductor domain leadership descriptor',
  'ruleset.schema.json': 'Conductor common ruleset'
});

function validateRoles(issues) {
  const nonEmpty = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' && x.trim());
  for (const [key, r] of Object.entries(ROLES)) {
    const at = (m) => issues.push(`role ${key}: ${m}`);
    if (r.id !== key) at(`id "${r.id}" does not match registry key`);
    if (!r.delegationDescription || r.delegationDescription.length <= 40) at('delegationDescription must exceed 40 chars');
    if (!['premium', 'mid', 'cheap'].includes(r.modelTier)) at(`modelTier "${r.modelTier}" not in premium/mid/cheap`);
    for (const field of ['responsibilities', 'authority', 'requiredInputs', 'expectedOutputs', 'permittedOperations', 'prohibitedOperations', 'acceptanceCriteria', 'handoffRequirements', 'failureConditions', 'escalationConditions', 'process']) {
      if (!nonEmpty(r[field])) at(`${field} must be a non-empty string array`);
    }
    if (!r.outputContract || !r.outputContract.resultShape || !r.outputContract.verdictSemantics) at('outputContract requires resultShape + verdictSemantics');
    if (!r.example || r.example.length <= 20) at('example must exceed 20 chars');
    const limits = r.resourceLimits || {};
    if (!limits.maxSteps && !limits.maxCalls) at('resourceLimits must declare maxSteps and/or maxCalls');
    for (const k of ['maxSteps', 'maxCalls', 'maxCorrections']) {
      if (limits[k] !== undefined && (!Number.isInteger(limits[k]) || limits[k] < 0)) {
        at(`resourceLimits.${k} must be a non-negative integer when present`);
      }
    }
  }
  for (const role of ROLE_ORDER) {
    if (!ROLES[role]) issues.push(`role: required spine role "${role}" missing`);
  }
}

function validateSchemas(issues) {
  for (const [file, title] of Object.entries(EXPECTED_SCHEMAS)) {
    const full = path.join(ROOT, 'schemas', file);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
    } catch (e) {
      issues.push(`schema ${file}: unreadable/invalid JSON (${e.message})`);
      continue;
    }
    if (parsed.$id !== `conductor://schemas/${file}`) issues.push(`schema ${file}: $id must be conductor://schemas/${file}`);
    if (parsed.title !== title) issues.push(`schema ${file}: title must be "${title}"`);
    if (parsed.type !== 'object') issues.push(`schema ${file}: type must be "object"`);
    if (!parsed.properties || typeof parsed.properties !== 'object') issues.push(`schema ${file}: properties missing`);
    if (!Array.isArray(parsed.required) || parsed.required.length === 0) issues.push(`schema ${file}: required list missing`);
    for (const issue of unsupportedSchemaKeywords(parsed)) issues.push(`schema ${file}: ${issue}`);
  }
}

// F-07: schemas are executable contracts, not documentation. Every
// shipped instance must satisfy its schema; drift between a registry and
// its schema fails validation here (and therefore in CI via
// test/definition-conformance.test.js).
function validateInstances(issues) {
  const sweeps = [
    ['role', Object.values(ROLES), 'role.schema.json'],
    ['capability', capability.DESCRIPTORS, 'capability.schema.json'],
    ['domain', domain.DOMAIN_DESCRIPTORS, 'domain-leadership.schema.json'],
    ['context', operatingContext.CONTEXT_DESCRIPTORS, 'context.schema.json'],
    ['ruleset', [rulesetModule.COMMON_RULESET], 'ruleset.schema.json']
  ];
  for (const [kind, instances, file] of sweeps) {
    let schema;
    try {
      schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'schemas', file), 'utf8'));
    } catch (e) {
      issues.push(`${kind}: schema ${file} unreadable (${e.message})`);
      continue;
    }
    for (const instance of instances) {
      const label = `${kind} ${instance.id || instance.code || '(unnamed)'}`;
      for (const issue of checkInstance(instance, schema, label)) issues.push(issue);
    }
  }
}

function validateDefinitions() {
  const issues = [];
  validateRoles(issues);
  const caps = capability.validateCapabilityPlaybooks();
  if (!caps.ok) issues.push(...caps.issues.map((i) => `capability: ${i}`));
  const doms = domain.validateDomainLeaderships();
  if (!doms.ok) issues.push(...doms.issues.map((i) => `domain: ${i}`));
  const ctxs = operatingContext.validateContexts();
  if (!ctxs.ok) issues.push(...ctxs.issues.map((i) => `context: ${i}`));
  const rules = rulesetModule.validateRuleset();
  if (!rules.ok) issues.push(...rules.issues.map((i) => `ruleset: ${i}`));
  validateSchemas(issues);
  validateInstances(issues);
  return { ok: issues.length === 0, issues };
}

const cell = (v) => String(v == null || v === '' ? '—' : v).replace(/\|/g, '\\|');

function generateSurfaceMap() {
  const lines = [];
  lines.push('# Conductor surface map (generated)');
  lines.push('');
  lines.push('> GENERATED by `scripts/validate-definitions.js` — do not edit by hand.');
  lines.push('> Regenerate: `node scripts/validate-definitions.js` · Drift check: `node scripts/validate-definitions.js --check`');
  lines.push('');

  lines.push('## Spine roles (7)');
  lines.push('');
  lines.push('| Role | Tier | Permitted operations | Prohibited count |');
  lines.push('|---|---|---|---|');
  for (const role of ROLE_ORDER) {
    const r = ROLES[role];
    lines.push(`| ${cell(r.id)} | ${cell(r.modelTier)} | ${cell(r.permittedOperations.join(', '))} | ${r.prohibitedOperations.length} |`);
  }
  lines.push('');

  const caps = capability.listCapabilities();
  lines.push(`## Capabilities (${caps.length})`);
  lines.push('');
  lines.push('| Capability | Name | Required roles | Playbook |');
  lines.push('|---|---|---|---|');
  for (const c of caps) {
    lines.push(`| ${cell(c.id)} | ${cell(c.name)} | ${cell(c.requiredRoles.join(', '))} | v${c.playbookVersion} |`);
  }
  lines.push('');

  const doms = domain.listDomains();
  lines.push(`## Domains — leadership inheritance (${doms.length})`);
  lines.push('');
  lines.push('| Domain | Name | Builder lead | Verifier lead | Related capabilities |');
  lines.push('|---|---|---|---|---|');
  for (const d of doms) {
    lines.push(`| ${cell(d.id)} | ${cell(d.name)} | ${cell(d.titleByRole.Builder)} | ${cell(d.titleByRole.Verifier)} | ${cell(d.relatedCapabilities.join(', ') || '—')} |`);
  }
  lines.push('');

  const ctxs = operatingContext.listContexts();
  lines.push(`## Operating contexts (${ctxs.length})`);
  lines.push('');
  lines.push('| Context | Name | Favored operations | Evidence expectations |');
  lines.push('|---|---|---|---|');
  for (const c of ctxs) {
    lines.push(`| ${cell(c.id)} | ${cell(c.name)} | ${cell(c.favoredOperations.join(', '))} | ${cell(c.evidenceExpectations.join(', '))} |`);
  }
  lines.push('');

  const meta = rulesetModule.rulesetMetadata();
  lines.push('## Common ruleset');
  lines.push('');
  lines.push(`| Ruleset | Version | Rules | Categories | Digest |`);
  lines.push(`|---|---|---|---|---|`);
  lines.push(`| ${cell(meta.id)} | v${meta.version} | ${meta.ruleCount} | ${cell(meta.categories.join(', '))} | ${cell(meta.digest)} |`);
  lines.push('');
  lines.push('## Counts');
  lines.push('');
  lines.push(`- Roles: ${ROLE_ORDER.length} · Capabilities: ${caps.length} · Domains: ${doms.length} · Contexts: ${ctxs.length} · Rules: ${meta.ruleCount}`);
  lines.push('');
  return lines.join('\n');
}

// F-12 generated status block: derivable registry/harness state for
// docs/INDEX.md. Narrative status (e.g. slice execution state in spec
// headers) stays hand-written - it has no machine source - but every
// fact below is computed from the registries/definitions it describes,
// and --check fails when the committed block drifts.
function generateStatusBlock() {
  const caps = capability.listCapabilities();
  const doms = domain.listDomains();
  const ctxs = operatingContext.listContexts();
  const meta = rulesetModule.rulesetMetadata();
  const benchDomains = new Set(DOMAIN_TASKS.map((t) => t.domainId));
  return [
    STATUS_BLOCK_START,
    '<!-- GENERATED by scripts/validate-definitions.js - do not edit between markers. Regenerate: node scripts/validate-definitions.js -->',
    `Spine roles: ${ROLE_ORDER.length} \u00b7 Capabilities: ${caps.length} \u00b7 Domains: ${doms.length} \u00b7 Contexts: ${ctxs.length} \u00b7 Common ruleset: ${meta.id} v${meta.version} (${meta.ruleCount} rules)`,
    `Comparison harness: protocol v${PROTOCOL_VERSION} \u00b7 arms: ${ARMS.join(', ')} \u00b7 tasks: ${Object.keys(TASKS).join(', ')}`,
    `Slice-4 domain benchmarks: ${DOMAIN_TASKS.length} tasks across ${benchDomains.size} domains`,
    STATUS_BLOCK_END
  ].join('\n');
}

function applyStatusBlock(markdown) {
  const start = markdown.indexOf(STATUS_BLOCK_START);
  const end = markdown.indexOf(STATUS_BLOCK_END);
  if (start === -1 || end === -1 || end < start) return { markdown, applied: false };
  const block = generateStatusBlock();
  return { markdown: markdown.slice(0, start) + block + markdown.slice(end + STATUS_BLOCK_END.length), applied: true };
}

function main(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes('--check');
  const result = validateDefinitions();
  if (!result.ok) {
    console.error(JSON.stringify({ ok: false, stage: 'validate-definitions', issues: result.issues }, null, 2));
    return 1;
  }
  const rendered = generateSurfaceMap();
  const indexCurrent = fs.existsSync(INDEX_PATH) ? fs.readFileSync(INDEX_PATH, 'utf8') : null;
  const applied = indexCurrent === null ? { markdown: null, applied: false } : applyStatusBlock(indexCurrent);
  if (checkOnly) {
    const existing = fs.existsSync(SURFACE_MAP_PATH) ? fs.readFileSync(SURFACE_MAP_PATH, 'utf8') : null;
    if (existing !== rendered) {
      console.error(JSON.stringify({ ok: false, stage: 'surface-map-drift', error: 'docs/SURFACE-MAP.md is stale; run node scripts/validate-definitions.js' }, null, 2));
      return 1;
    }
    if (!applied.applied) {
      console.error(JSON.stringify({ ok: false, stage: 'status-block-markers', error: 'docs/INDEX.md lacks generated:status markers' }, null, 2));
      return 1;
    }
    if (applied.markdown !== indexCurrent) {
      console.error(JSON.stringify({ ok: false, stage: 'status-block-drift', error: 'docs/INDEX.md status block is stale; run node scripts/validate-definitions.js' }, null, 2));
      return 1;
    }
    console.log(JSON.stringify({ ok: true, stage: 'validate-definitions', mode: 'check', surfaceMap: 'docs/SURFACE-MAP.md', indexStatusBlock: true }));
    return 0;
  }
  if (!applied.applied) {
    console.error(JSON.stringify({ ok: false, stage: 'status-block-markers', error: 'docs/INDEX.md lacks generated:status markers; refusing partial write' }, null, 2));
    return 1;
  }
  fs.writeFileSync(SURFACE_MAP_PATH, rendered);
  fs.writeFileSync(INDEX_PATH, applied.markdown);
  console.log(JSON.stringify({ ok: true, stage: 'validate-definitions', mode: 'write', surfaceMap: 'docs/SURFACE-MAP.md', indexStatusBlock: true }));
  return 0;
}
if (require.main === module) {
  process.exitCode = main();
}

module.exports = { validateDefinitions, generateSurfaceMap, generateStatusBlock, applyStatusBlock, EXPECTED_SCHEMAS, SURFACE_MAP_PATH, INDEX_PATH };
