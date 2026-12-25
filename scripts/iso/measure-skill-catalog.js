'use strict';

// Measures the skill-catalog injection cost for the ECC skills path, so the
// integration can bound context growth. Read-only.

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(process.env.USERPROFILE, 'ECC', 'skills');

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

const skills = [];
for (const dir of fs.readdirSync(ROOT)) {
  const file = path.join(ROOT, dir, 'SKILL.md');
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  const fm = frontmatter(text);
  skills.push({
    name: fm.name || dir,
    description: fm.description || '',
    bytes: Buffer.byteLength(text, 'utf8'),
    descBytes: Buffer.byteLength(fm.description || '', 'utf8')
  });
}

const totalDesc = skills.reduce((a, s) => a + s.descBytes, 0);
const totalBody = skills.reduce((a, s) => a + s.bytes, 0);
const missing = skills.filter((s) => !s.description).map((s) => s.name);
const longest = [...skills].sort((a, b) => b.descBytes - a.descBytes).slice(0, 3);

console.log(JSON.stringify({
  skillCount: skills.length,
  catalogBytes: totalDesc,
  catalogChars: totalDesc,
  fullBodyBytes: totalBody,
  missingDescription: missing,
  longestDescriptions: longest.map((s) => ({ name: s.name, descBytes: s.descBytes })),
  note: 'Catalog cost is the sum of frontmatter descriptions, which is what a discovery listing injects. Bodies load only on activation.'
}, null, 2));
