'use strict';

// Actual ECC skill activation.
//
// A capability identifier is not evidence that a skill was loaded. This module
// locates the installed skill on disk, reads its instructions, computes a content
// digest and returns the instruction text that must be placed in the agent's
// execution context. A mandatory skill that cannot be resolved blocks dispatch
// rather than degrading to a name in a ledger.
//
// Instruction delivery is not model compliance. Compliance is established
// separately from the artifacts and behaviour the agent actually produces.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const REPO_ROOT = path.join(__dirname, '..', '..');

function skillRoots() {
  const configured = process.env.CONDUCTOR_SKILL_ROOTS;
  if (configured && configured.trim().length > 0) {
    return configured.split(path.delimiter).filter(Boolean);
  }
  const roots = [];
  if (process.env.USERPROFILE) roots.push(path.join(process.env.USERPROFILE, 'ECC', 'skills'));
  if (process.env.HOME) roots.push(path.join(process.env.HOME, 'ECC', 'skills'));
  roots.push(path.join(REPO_ROOT, 'skills'));
  return roots;
}

function digestOf(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z_-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].trim();
  }
  return out;
}

// SOPs declare logical skill names; the installed ECC catalog uses directory
// names. The alias map is explicit so a logical name can never silently resolve
// to an unrelated skill.
const SKILL_ALIASES = Object.freeze({
  'acceptance-criteria': 'verification-loop',
  'api-validation': 'api-design',
  'architecture-review': 'architecture-decision-records',
  'budget-enforcement': 'context-budget',
  'containment-review': 'security-review',
  'contract-design': 'contract-first',
  'design-direction': 'frontend-design-direction',
  'implementation': 'backend-patterns',
  'interaction-wiring': 'frontend-patterns',
  'migration-review': 'database-migrations',
  'negative-control': 'ai-regression-testing',
  'recovery': 'autonomous-loops',
  'rendered-inspection': 'browser-qa',
  'requirements-extraction': 'blueprint',
  'review': 'verification-loop',
  'schema-design': 'database-migrations',
  'verification': 'verification-loop'
});

// Resolve one skill by name. Returns the instructions and their digest, or a
// refusal that names the reason the skill could not be activated.
function resolveSkill(name) {
  if (typeof name !== 'string' || name.trim().length === 0) {
    return { ok: false, code: 'SKILL_NAME_REQUIRED', detail: String(name), skill: null };
  }
  const candidates = [name];
  const alias = SKILL_ALIASES[name];
  if (alias && alias !== name) candidates.push(alias);
  const searched = [];
  for (const candidate of candidates) {
    for (const root of skillRoots()) {
      const file = path.join(root, candidate, 'SKILL.md');
      searched.push(file);
      let text;
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch (err) {
        continue;
      }
      if (typeof text !== 'string' || text.trim().length === 0) continue;
      const fm = frontmatter(text);
      return {
        ok: true,
        code: 'SKILL_ACTIVATED',
        detail: null,
        skill: Object.freeze({
          name: fm.name || candidate,
          requestedAs: name,
          resolvedAs: candidate,
          path: file,
          digest: digestOf(text),
          bytes: Buffer.byteLength(text, 'utf8'),
          instructions: text
        })
      };
    }
  }
  return {
    ok: false,
    code: 'SKILL_UNRESOLVED',
    detail: `${name} not found in ${searched.length} root(s)`,
    skill: null
  };
}

// Activate every mandatory skill for a step. Any unresolved mandatory skill is a
// blocking condition: the caller must not dispatch.
function activateSkills(names) {
  const list = Array.isArray(names) ? names.filter((n) => typeof n === 'string' && n.length > 0) : [];
  if (list.length === 0) {
    return { ok: false, code: 'SKILL_SET_EMPTY', detail: 'no mandatory skills declared', activated: [], missing: [] };
  }
  const activated = [];
  const missing = [];
  for (const name of list) {
    const res = resolveSkill(name);
    if (res.ok) activated.push(res.skill);
    else missing.push({ name, code: res.code, detail: res.detail });
  }
  if (missing.length > 0) {
    return {
      ok: false,
      code: 'SKILL_UNRESOLVED',
      detail: missing.map((m) => m.name).join(','),
      activated,
      missing
    };
  }
  return { ok: true, code: 'SKILLS_ACTIVATED', detail: null, activated, missing: [] };
}

// Digest over the activated set, so an execution contract can bind the exact
// instruction bytes that were delivered.
function activationDigest(activated) {
  const list = Array.isArray(activated) ? activated : [];
  const canonical = list
    .map((s) => `${s.requestedAs || s.name}:${s.digest}`)
    .sort()
    .join('|');
  return digestOf(canonical);
}

module.exports = {
  SKILL_ALIASES,
  skillRoots,
  digestOf,
  frontmatter,
  resolveSkill,
  activateSkills,
  activationDigest
};
